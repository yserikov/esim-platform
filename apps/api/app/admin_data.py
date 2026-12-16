"""Read-only views of the application database and provider catalog."""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel

from app.admin_auth import require_admin
from app.auth import AuthError
from app.auth_models import AuthErrorResponse
from app.models import CatalogCategoriesResponse, CatalogTariffsResponse
from app.order_models import OrdersEnvelope
from app.support import SupportMessage, read_history, require_account

router = APIRouter(
    prefix="/api/admin", tags=["admin-data"], dependencies=[Depends(require_admin)],
    responses={status: {"model": AuthErrorResponse} for status in (401, 403, 404, 502, 503, 504)},
)


class AdminOverview(BaseModel):
    users: int
    support_threads: int


class AdminUser(BaseModel):
    id: UUID
    email: str
    display_name: str
    created_at: datetime


class AdminUsers(BaseModel):
    data: list[AdminUser]
    has_more: bool


class AdminSupport(BaseModel):
    data: list[SupportMessage]


def customer_db(request: Request):
    service = request.app.state.auth
    if not service.settings.admin_customer_data_enabled:
        raise AuthError(503, "admin_customer_data_disabled", "Рабочая база клиентов для админки не подключена.")
    if not service.settings.auth_database_path.is_file():
        raise AuthError(503, "admin_customer_db_missing", "Файл рабочей базы клиентов недоступен.")
    return service.db()


@router.get("/overview", response_model=AdminOverview)
def overview(request: Request):
    with customer_db(request) as conn:
        row = conn.execute(
            """SELECT (SELECT COUNT(*) FROM auth_users) AS users,
                      (SELECT COUNT(DISTINCT user_id) FROM support_messages
                       JOIN auth_users ON auth_users.id=support_messages.user_id) AS support_threads"""
        ).fetchone()
    return AdminOverview(users=row["users"], support_threads=row["support_threads"])


@router.get("/users", response_model=AdminUsers)
def users(request: Request, offset: int = Query(0, ge=0, le=2_147_483_647), support: bool = False):
    with customer_db(request) as conn:
        rows = conn.execute(
            """SELECT u.id, u.email, u.created_at, COALESCE(p.display_name, '') AS display_name
               FROM auth_users u LEFT JOIN auth_profiles p ON p.user_id=u.id
               WHERE NOT ? OR EXISTS (SELECT 1 FROM support_messages m WHERE m.user_id=u.id)
               ORDER BY u.created_at DESC, u.id DESC LIMIT 51 OFFSET ?""",
            (support, offset),
        ).fetchall()
    return AdminUsers(
        data=[AdminUser(id=row["id"], email=row["email"], display_name=row["display_name"],
                        created_at=datetime.fromtimestamp(row["created_at"], timezone.utc)) for row in rows[:50]],
        has_more=len(rows) > 50,
    )


@router.get("/users/{user_id}/support", response_model=AdminSupport)
def support_history(user_id: UUID, request: Request):
    with customer_db(request) as conn:
        require_account(conn, str(user_id))
        return AdminSupport(data=read_history(conn, str(user_id)))


@router.get("/users/{user_id}/orders", response_model=OrdersEnvelope)
async def user_orders(user_id: UUID, request: Request, cursor: str | None = Query(None, max_length=1024)):
    with customer_db(request) as conn:
        if conn.execute("SELECT 1 FROM auth_users WHERE id=?", (str(user_id),)).fetchone() is None:
            raise AuthError(404, "admin_user_not_found", "Пользователь не найден.")
    return await request.app.state.orders.list(user_id, cursor, record_ownership=False)


@router.get("/catalog", response_model=CatalogCategoriesResponse)
async def catalog(request: Request):
    return await request.app.state.catalog.get_categories()


@router.get("/catalog/{esim_id}/tariffs", response_model=CatalogTariffsResponse)
async def tariffs(esim_id: UUID, request: Request):
    return await request.app.state.catalog.get_tariffs(str(esim_id))
