"""Email-code login and browser sessions for the admin API."""

import secrets
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.security import APIKeyCookie
from pydantic import BaseModel, ConfigDict, Field

from app.auth import AuthError
from app.auth_models import AuthErrorResponse, SendCodeRequest, SendCodeResponse

SESSION_TTL = 8 * 60 * 60
COOKIE_NAME = "tursim_admin_session"
COOKIE_PATH = "/api/admin"
session_cookie = APIKeyCookie(name=COOKIE_NAME, auto_error=False)


class AdminVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    challenge_id: UUID
    code: str = Field(pattern=r"^[0-9]{6}$")


class AdminSession(BaseModel):
    email: str
    expires_at: int = Field(description="Unix timestamp in seconds")


def check_admin_origin(request: Request):
    origin = request.headers.get("origin")
    if origin is None and request.method in {"GET", "HEAD"}:
        return
    if origin not in request.app.state.auth.settings.admin_origins:
        raise AuthError(403, "origin_not_allowed", "Откройте админку по разрешённому адресу.")


def require_admin(request: Request, response: Response, token: str | None = Depends(session_cookie)) -> AdminSession:
    check_admin_origin(request)
    if not token or len(token) > 256:
        raise AuthError(401, "session_expired", "Войдите в админку по почте.")
    service = request.app.state.auth
    with service.db() as conn:
        session = conn.execute(
            "SELECT email, expires_at FROM admin_sessions WHERE token_hash=? AND expires_at>?",
            (service.token_hash(token), int(service.clock())),
        ).fetchone()
    if session is None or session["email"] not in service.settings.admin_emails:
        raise AuthError(401, "session_expired", "Войдите в админку по почте.")
    response.headers["Cache-Control"] = "no-store"
    return AdminSession(email=session["email"], expires_at=session["expires_at"])


router = APIRouter(
    prefix="/api/admin/auth",
    tags=["admin-auth"],
    dependencies=[Depends(check_admin_origin)],
    responses={status: {"model": AuthErrorResponse} for status in (400, 401, 403, 422, 429, 502, 503)},
)


@router.post("/email/send-code", response_model=SendCodeResponse)
def send_code(body: SendCodeRequest, request: Request, response: Response):
    service = request.app.state.auth
    if not service.settings.admin_emails:
        raise AuthError(503, "admin_not_configured", "Вход в админку ещё не настроен.")
    if body.email not in service.settings.admin_emails:
        raise AuthError(403, "admin_access_denied", "Вход для этого адреса недоступен.")
    response.headers["Cache-Control"] = "no-store"
    return service.send_code(body.email, request.client.host if request.client else "unknown", purpose="admin")


@router.post("/email/verify", response_model=AdminSession)
def verify_code(body: AdminVerifyRequest, request: Request, response: Response):
    service = request.app.state.auth
    token = secrets.token_urlsafe(32)
    ip = request.client.host if request.client else "unknown"
    with service.verified_email(str(body.challenge_id), body.code, ip, purpose="admin") as (conn, email, now):
        if email not in service.settings.admin_emails:
            raise AuthError(403, "admin_access_denied", "Вход для этого адреса недоступен.")
        expires_at = now + SESSION_TTL
        conn.execute("DELETE FROM admin_sessions WHERE expires_at<=?", (now,))
        conn.execute("INSERT INTO admin_sessions VALUES (?,?,?)", (service.token_hash(token), email, expires_at))
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(
        COOKIE_NAME, token, max_age=SESSION_TTL, httponly=True,
        secure=service.settings.auth_cookie_secure, samesite="strict", path=COOKIE_PATH,
    )
    return AdminSession(email=email, expires_at=expires_at)


@router.get("/session", response_model=AdminSession)
def session(admin: AdminSession = Depends(require_admin)):
    return admin


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, token: str | None = Depends(session_cookie)):
    service = request.app.state.auth
    if token and len(token) <= 256:
        with service.db() as conn:
            conn.execute("DELETE FROM admin_sessions WHERE token_hash=?", (service.token_hash(token),))
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(
        COOKIE_NAME, path=COOKIE_PATH, httponly=True, secure=service.settings.auth_cookie_secure, samesite="strict",
    )
