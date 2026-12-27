"""Editable promotional cards on the app's home screen."""

from datetime import datetime, timezone
from sqlite3 import Row
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, HttpUrl, StringConstraints, field_validator, model_validator

from app.admin_auth import require_admin
from app.auth import AuthError
from app.support import BoundedImageRoute, MAX_IMAGE_BASE64, decode_image

Tone = Literal["blue", "lime", "neutral"]
Placement = Literal["top", "below_savings"]
Status = Literal["active", "scheduled", "expired", "disabled"]


class BannerContent(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    caption: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = ""
    tone: Tone = "blue"
    target_url: HttpUrl | None = None
    placement: Placement = "top"
    height: int | None = Field(default=None, ge=80, le=480, strict=True, description="Card height in logical pixels; null uses automatic sizing.")

    @field_validator("target_url")
    @classmethod
    def https_destination(cls, url: HttpUrl | None):
        if url is not None and (url.scheme != "https" or url.username is not None or url.password is not None):
            raise ValueError("An HTTPS link without credentials is required")
        return url


class BannerSettings(BannerContent):
    position: int = Field(default=100, ge=0, le=9999)
    enabled: bool = True
    starts_at: AwareDatetime | None = None
    ends_at: AwareDatetime | None = None


class BannerWrite(BannerSettings):
    model_config = ConfigDict(extra="forbid")
    # Omitted keeps the image, null removes it, and base64 replaces it.
    image_base64: str | None = Field(default=None, min_length=4, max_length=MAX_IMAGE_BASE64)

    @model_validator(mode="after")
    def validate_period(self):
        if self.starts_at is not None and self.ends_at is not None and self.starts_at >= self.ends_at:
            raise ValueError("The end must follow the start")
        return self


class BannerVisibility(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool


class HomeBanner(BannerContent):
    id: UUID
    image_path: str | None


class AdminBanner(BannerSettings):
    id: UUID
    image_path: str | None
    status: Status


class HomeBanners(BaseModel):
    data: list[HomeBanner]


class AdminBanners(BaseModel):
    data: list[AdminBanner]


admin_router = APIRouter(
    prefix="/api/admin/banners", tags=["admin-banners"],
    dependencies=[Depends(require_admin)], route_class=BoundedImageRoute,
)
public_router = APIRouter(prefix="/api/home/banners", tags=["home-banners"])

FIELDS = "id, title, caption, tone, target_url, placement, height, position, enabled, starts_at, ends_at, image_id"
ACTIVE = "enabled = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at > ?)"
ORDER = "ORDER BY placement = 'below_savings', position, created_at DESC, id"
NO_CACHE = {"Cache-Control": "no-store"}


def image_path(row: Row, base: str) -> str | None:
    if row["image_id"]:
        return f"{base}/{row['id']}/image/{row['image_id']}"
    return None


def timestamp(value: datetime | None) -> float | None:
    return value.timestamp() if value is not None else None


def date(value: float | None) -> datetime | None:
    return datetime.fromtimestamp(value, timezone.utc) if value is not None else None


def admin_banner(row: Row, now: float) -> AdminBanner:
    status: Status = "active"
    if not row["enabled"]:
        status = "disabled"
    elif row["ends_at"] is not None and row["ends_at"] <= now:
        status = "expired"
    elif row["starts_at"] is not None and row["starts_at"] > now:
        status = "scheduled"
    values = dict(row)
    values.update(starts_at=date(row["starts_at"]), ends_at=date(row["ends_at"]))
    return AdminBanner(**values, image_path=image_path(row, admin_router.prefix), status=status)


def not_found() -> AuthError:
    return AuthError(404, "banner_not_found", "Баннер не найден.")


@admin_router.get("", response_model=AdminBanners)
def list_admin_banners(request: Request):
    service = request.app.state.auth
    now = service.clock()
    with service.db() as conn:
        rows = conn.execute(f"SELECT {FIELDS} FROM home_banners {ORDER}").fetchall()
    return AdminBanners(data=[admin_banner(row, now) for row in rows])


@admin_router.post("/{banner_id}", response_model=AdminBanner)
def save_banner(banner_id: UUID, body: BannerWrite, request: Request, require_existing: bool = False):
    try:
        attachment = decode_image(body.image_base64)
    except AuthError as error:
        raise AuthError(error.status, "invalid_banner_image", error.message) from error
    service = request.app.state.auth
    now = service.clock()
    banner_id = str(banner_id)
    with service.db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        if require_existing and conn.execute("SELECT 1 FROM home_banners WHERE id = ?", (banner_id,)).fetchone() is None:
            raise not_found()
        conn.execute(
            """INSERT INTO home_banners
               (id, title, caption, tone, target_url, placement, height, position, enabled, starts_at, ends_at, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET title=excluded.title, caption=excluded.caption, tone=excluded.tone,
                 target_url=excluded.target_url, position=excluded.position, enabled=excluded.enabled,
                 starts_at=excluded.starts_at, ends_at=excluded.ends_at,
                 placement=COALESCE(?, home_banners.placement),
                 height=CASE WHEN ? THEN excluded.height ELSE home_banners.height END""",
            (banner_id, body.title, body.caption, body.tone, str(body.target_url) if body.target_url else None,
             body.placement, body.height, body.position, body.enabled, timestamp(body.starts_at), timestamp(body.ends_at), now,
             body.placement if "placement" in body.model_fields_set else None, "height" in body.model_fields_set),
        )
        if "image_base64" in body.model_fields_set:
            image = (str(uuid4()), attachment[0].mime_type, attachment[1]) if attachment else (None, None, None)
            conn.execute("UPDATE home_banners SET image_id=?, image_type=?, image_content=? WHERE id=?", (*image, banner_id))
        row = conn.execute(f"SELECT {FIELDS} FROM home_banners WHERE id = ?", (banner_id,)).fetchone()
        conn.commit()
    return admin_banner(row, now)


@admin_router.delete("/{banner_id}", status_code=204)
def delete_banner(banner_id: UUID, request: Request):
    with request.app.state.auth.db() as conn:
        conn.execute("DELETE FROM home_banners WHERE id = ?", (str(banner_id),))


@admin_router.post("/{banner_id}/visibility", response_model=AdminBanner)
def set_visibility(banner_id: UUID, body: BannerVisibility, request: Request):
    service = request.app.state.auth
    with service.db() as conn:
        row = conn.execute(
            f"UPDATE home_banners SET enabled = ? WHERE id = ? RETURNING {FIELDS}",
            (body.enabled, str(banner_id)),
        ).fetchone()
    if row is None:
        raise not_found()
    return admin_banner(row, service.clock())


@public_router.get("", response_model=HomeBanners)
def list_home_banners(request: Request, response: Response):
    response.headers.update(NO_CACHE)
    service = request.app.state.auth
    now = service.clock()
    with service.db() as conn:
        rows = conn.execute(f"SELECT {FIELDS} FROM home_banners WHERE {ACTIVE} {ORDER}", (now, now)).fetchall()
    return HomeBanners(data=[HomeBanner(**dict(row), image_path=image_path(row, public_router.prefix)) for row in rows])


def read_image(service, banner_id: UUID, image_id: UUID, *, public: bool) -> Response:
    where = "id = ? AND image_id = ?"
    params = (str(banner_id), str(image_id))
    if public:
        now = service.clock()
        where += f" AND {ACTIVE}"
        params += (now, now)
    with service.db() as conn:
        row = conn.execute(f"SELECT image_type, image_content FROM home_banners WHERE {where}", params).fetchone()
    if row is None:
        raise not_found()
    return Response(row["image_content"], media_type=row["image_type"],
                    headers={**NO_CACHE, "X-Content-Type-Options": "nosniff"})


@admin_router.get("/{banner_id}/image/{image_id}", response_class=Response)
def admin_banner_image(banner_id: UUID, image_id: UUID, request: Request):
    return read_image(request.app.state.auth, banner_id, image_id, public=False)


@public_router.get("/{banner_id}/image/{image_id}", response_class=Response)
def home_banner_image(banner_id: UUID, image_id: UUID, request: Request):
    return read_image(request.app.state.auth, banner_id, image_id, public=True)
