"""Email-code authentication for local testing; SMTP secrets stay on the server."""
from contextlib import contextmanager
from datetime import datetime, timezone
from email.message import EmailMessage
from email.utils import parseaddr
import hashlib
import hmac
import logging
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.auth_models import (
    AuthErrorResponse, AuthUser, MeResponse, NotificationPreferences, NotificationPreferenceUpdate,
    ProfileUpdateRequest, RefreshRequest, SendCodeRequest, SendCodeResponse, SessionResponse, VerifyCodeRequest,
)
from app.config import Settings

ACCESS_TTL = 15 * 60
SESSION_TTL = 30 * 24 * 60 * 60
COOKIE_NAME = "tursim_refresh"
logger = logging.getLogger(__name__)


class AuthError(Exception):
    def __init__(self, status: int, code: str, message: str, retry_after: int | None = None):
        self.status, self.code, self.message, self.retry_after = status, code, message, retry_after


def send_smtp_code(settings: Settings, recipient: str, code: str, *, purpose: str = "user") -> None:
    message = EmailMessage()
    message["From"] = settings.mail_from
    message["To"] = recipient
    destination = "админку «Гигнали!»" if purpose == "admin" else "ТурСим"
    message["Subject"] = f"Код для входа в {destination}"
    minutes = settings.auth_otp_ttl_seconds // 60
    message.set_content(f"Ваш код для входа в {destination}: {code}\n\nКод действует {minutes} мин. Никому его не сообщайте.\nЕсли вы не запрашивали код, просто проигнорируйте письмо.")
    context = ssl.create_default_context()
    if settings.smtp_use_ssl:
        connection = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15, context=context)
    else:
        connection = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15)
    with connection as smtp:
        if not settings.smtp_use_ssl:
            smtp.ehlo()
            smtp.starttls(context=context)
            smtp.ehlo()
        smtp.login(settings.smtp_username.strip(), settings.smtp_password.get_secret_value().replace(" ", ""))
        refused = smtp.send_message(message)
        if refused:
            raise smtplib.SMTPRecipientsRefused(refused)


SCHEMA = """
CREATE TABLE IF NOT EXISTS auth_users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_profiles (
    user_id TEXT PRIMARY KEY REFERENCES auth_users(id), display_name TEXT NOT NULL, avatar TEXT
);
CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('essential', 'marketing')),
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    PRIMARY KEY (user_id, category)
);
CREATE TABLE IF NOT EXISTS support_messages (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL,
    sender TEXT NOT NULL DEFAULT 'customer' CHECK (sender IN ('customer', 'operator')),
    read_at TEXT
);
CREATE TABLE IF NOT EXISTS support_message_images (
    message_id TEXT PRIMARY KEY REFERENCES support_messages(id) ON DELETE CASCADE,
    mime_type TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, content BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS support_messages_history ON support_messages(user_id, created_at);
CREATE TABLE IF NOT EXISTS auth_challenges (
    id TEXT PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT NOT NULL,
    status TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'user'
);
CREATE INDEX IF NOT EXISTS auth_challenge_email ON auth_challenges(email, created_at);
CREATE TABLE IF NOT EXISTS auth_events (
    kind TEXT NOT NULL, email_key TEXT NOT NULL, ip_key TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_event_time ON auth_events(kind, created_at);
CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES auth_users(id),
    access_hash TEXT NOT NULL UNIQUE, refresh_hash TEXT NOT NULL UNIQUE,
    access_expires_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_pending_refresh (
    session_id TEXT PRIMARY KEY REFERENCES auth_sessions(id) ON DELETE CASCADE,
    refresh_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS home_banners (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL, caption TEXT NOT NULL, tone TEXT NOT NULL, target_url TEXT,
    placement TEXT NOT NULL DEFAULT 'top' CHECK (placement IN ('top', 'below_savings')),
    height INTEGER CHECK (height BETWEEN 80 AND 480),
    position INTEGER NOT NULL, enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    starts_at REAL, ends_at REAL, created_at REAL NOT NULL,
    image_id TEXT, image_type TEXT, image_content BLOB
);
PRAGMA user_version = 1;
"""


class AuthService:
    def __init__(self, settings: Settings, mailer=None, clock=None):
        self.settings = settings
        self.mailer = mailer
        self.clock = clock or time.time
        self._initialized = False
        self._lock = threading.Lock()

    @contextmanager
    def db(self):
        path = self.settings.auth_database_path
        with self._lock:
            if not self._initialized:
                path.parent.mkdir(parents=True, exist_ok=True)
                with sqlite3.connect(path, timeout=10) as conn:
                    conn.execute("PRAGMA journal_mode=WAL")
                    conn.executescript(SCHEMA)
                    conn.execute("BEGIN IMMEDIATE")
                    columns = {row[1] for row in conn.execute("PRAGMA table_info(support_messages)")}
                    if "sender" not in columns:
                        conn.execute("""ALTER TABLE support_messages ADD COLUMN
                            sender TEXT NOT NULL DEFAULT 'customer' CHECK (sender IN ('customer', 'operator'))""")
                    if "read_at" not in columns:
                        conn.execute("ALTER TABLE support_messages ADD COLUMN read_at TEXT")
                    columns = {row[1] for row in conn.execute("PRAGMA table_info(auth_challenges)")}
                    if "purpose" not in columns:
                        conn.execute("ALTER TABLE auth_challenges ADD COLUMN purpose TEXT NOT NULL DEFAULT 'user'")
                    columns = {row[1] for row in conn.execute("PRAGMA table_info(home_banners)")}
                    if "placement" not in columns:
                        conn.execute("""ALTER TABLE home_banners ADD COLUMN placement TEXT NOT NULL DEFAULT 'top'
                            CHECK (placement IN ('top', 'below_savings'))""")
                    if "height" not in columns:
                        conn.execute("ALTER TABLE home_banners ADD COLUMN height INTEGER CHECK (height BETWEEN 80 AND 480)")
                self._initialized = True
        conn = sqlite3.connect(path, timeout=10, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            yield conn
        finally:
            conn.close()

    def digest(self, value: str) -> str:
        return hmac.new(self.settings.auth_otp_secret.get_secret_value().encode(), value.encode(), hashlib.sha256).hexdigest()

    @staticmethod
    def token_hash(value: str) -> str:
        return hashlib.sha256(value.encode()).hexdigest()

    def require_secret(self):
        if len(self.settings.auth_otp_secret.get_secret_value()) < 32:
            raise AuthError(503, "auth_not_configured", "Вход временно недоступен.")

    def require_smtp(self):
        self.require_secret()
        sender = self.settings.mail_from
        if not (self.settings.smtp_host.strip() and self.settings.smtp_username.strip() and self.settings.smtp_password.get_secret_value().strip() and sender.strip()) or "\r" in sender or "\n" in sender or "@" not in parseaddr(sender)[1]:
            raise AuthError(503, "mail_not_configured", "Отправка кода временно недоступна.")

    def send_code(self, email: str, ip: str, *, purpose: str = "user") -> SendCodeResponse:
        self.require_smtp()
        now = int(self.clock())
        email_key, ip_key = self.digest("email:" + email.casefold()), self.digest("ip:" + ip)
        challenge_id = str(uuid4())
        code = f"{secrets.randbelow(1_000_000):06d}"
        code_hash = self.digest(f"otp:{challenge_id}:{email}:{code}")
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            latest = conn.execute("SELECT MAX(created_at) FROM auth_events WHERE kind='send' AND email_key=?", (email_key,)).fetchone()[0]
            if latest is not None and now - latest < 60:
                raise AuthError(429, "resend_too_soon", "Подождите перед повторной отправкой.", 60 - (now - latest))
            email_count = conn.execute("SELECT COUNT(*) FROM auth_events WHERE kind='send' AND email_key=? AND created_at>?", (email_key, now - 3600)).fetchone()[0]
            ip_count = conn.execute("SELECT COUNT(*) FROM auth_events WHERE kind='send' AND ip_key=? AND created_at>?", (ip_key, now - 3600)).fetchone()[0]
            if email_count >= 6 or ip_count >= 20:
                raise AuthError(429, "send_rate_limited", "Слишком много запросов. Попробуйте через час.", 3600)
            conn.execute("DELETE FROM auth_events WHERE created_at<?", (now - 86400,))
            conn.execute("DELETE FROM auth_challenges WHERE expires_at<?", (now - 86400,))
            conn.execute("DELETE FROM auth_sessions WHERE expires_at<=?", (now,))
            conn.execute("INSERT INTO auth_events VALUES ('send',?,?,?)", (email_key, ip_key, now))
            conn.execute(
                "INSERT INTO auth_challenges (id,email,code_hash,status,created_at,expires_at,purpose) VALUES (?,?,?,'pending',?,?,?)",
                (challenge_id, email, code_hash, now, now + self.settings.auth_otp_ttl_seconds, purpose),
            )
            conn.commit()
        try:
            if self.mailer is None:
                send_smtp_code(self.settings, email, code, purpose=purpose)
            else:
                self.mailer(email, code)
        except (smtplib.SMTPException, OSError) as error:
            if isinstance(error, smtplib.SMTPResponseException):
                smtp_codes = [error.smtp_code]
            elif isinstance(error, smtplib.SMTPRecipientsRefused):
                smtp_codes = sorted({code for code, _ in error.recipients.values()})
            else:
                smtp_codes = []
            # The SMTP response and traceback can contain credentials or message data.
            logger.warning(
                "Email code delivery failed: error=%s smtp_codes=%s errno=%s",
                type(error).__name__, smtp_codes, error.errno,
            )
            with self.db() as conn:
                conn.execute("UPDATE auth_challenges SET status='failed',code_hash='' WHERE id=?", (challenge_id,))
            raise AuthError(502, "mail_send_failed", "Не удалось отправить письмо. Попробуйте через минуту.", 60) from None
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            if conn.execute("SELECT 1 FROM auth_challenges WHERE id=?", (challenge_id,)).fetchone():
                conn.execute(
                    "UPDATE auth_challenges SET status='superseded',code_hash='' WHERE email=? AND purpose=? AND status='sent'",
                    (email, purpose),
                )
                conn.execute("UPDATE auth_challenges SET status='sent',expires_at=? WHERE id=?", (int(self.clock()) + self.settings.auth_otp_ttl_seconds, challenge_id))
            conn.commit()
        return SendCodeResponse(challenge_id=challenge_id, email=email, expires_in=self.settings.auth_otp_ttl_seconds, resend_after_seconds=60)

    def user(self, row) -> AuthUser:
        with self.db() as conn:
            profile = conn.execute("SELECT display_name, avatar FROM auth_profiles WHERE user_id=?", (row["id"],)).fetchone()
        return AuthUser(id=row["id"], email=row["email"], display_name=profile["display_name"] if profile else "", avatar=profile["avatar"] if profile else None, created_at=datetime.fromtimestamp(row["created_at"], timezone.utc))

    def new_session(self, conn, user, now: int):
        access, refresh = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        conn.execute("INSERT INTO auth_sessions VALUES (?,?,?,?,?,?)", (str(uuid4()), str(user.id), self.token_hash(access), self.token_hash(refresh), now + ACCESS_TTL, now + SESSION_TTL))
        return SessionResponse(user=user, access_token=access, expires_in=ACCESS_TTL, refresh_token=refresh), SESSION_TTL

    @contextmanager
    def verified_email(self, challenge_id: str, code: str, ip: str, *, purpose: str = "user"):
        self.require_secret()
        now, ip_key = int(self.clock()), self.digest("ip:" + ip)
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM auth_challenges WHERE id=? AND purpose=?", (challenge_id, purpose)).fetchone()
            email_key = self.digest("email:" + row["email"].casefold()) if row else ""
            ip_count = conn.execute("SELECT COUNT(*) FROM auth_events WHERE kind='verify' AND ip_key=? AND created_at>?", (ip_key, now - 300)).fetchone()[0]
            email_count = conn.execute("SELECT COUNT(*) FROM auth_events WHERE kind='verify' AND email_key=? AND created_at>?", (email_key, now - 3600)).fetchone()[0] if row else 0
            if ip_count >= 60 or email_count >= 10:
                raise AuthError(429, "verify_rate_limited", "Слишком много попыток. Попробуйте позже.", 3600 if email_count >= 10 else 300)
            conn.execute("INSERT INTO auth_events VALUES ('verify',?,?,?)", (email_key, ip_key, now))
            if not row or row["status"] != "sent" or row["expires_at"] <= now or row["attempts"] >= 5:
                conn.commit()
                raise AuthError(400, "code_invalid", "Код недействителен или истёк. Запросите новый.")
            expected = self.digest(f"otp:{challenge_id}:{row['email']}:{code}")
            if not hmac.compare_digest(expected, row["code_hash"]):
                conn.execute("UPDATE auth_challenges SET attempts=attempts+1 WHERE id=?", (challenge_id,))
                conn.commit()
                raise AuthError(400, "code_incorrect", "Неверный код. Проверьте письмо и попробуйте ещё раз.")
            conn.execute("UPDATE auth_challenges SET status='used',code_hash='' WHERE id=?", (challenge_id,))
            yield conn, row["email"], now
            conn.commit()

    def verify_code(self, challenge_id: str, code: str, ip: str):
        with self.verified_email(challenge_id, code, ip) as (conn, email, now):
            existing = conn.execute("SELECT * FROM auth_users WHERE email=?", (email,)).fetchone()
            if existing is None:
                conn.execute("INSERT INTO auth_users VALUES (?,?,?)", (str(uuid4()), email, now))
                existing = conn.execute("SELECT * FROM auth_users WHERE email=?", (email,)).fetchone()
            return self.new_session(conn, self.user(existing), now)

    def refresh(self, token: str, *, defer_rotation: bool = False):
        if defer_rotation:
            self.require_secret()
        now = int(self.clock())
        token_hash = self.token_hash(token)
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM auth_sessions WHERE refresh_hash=? AND expires_at>?", (token_hash, now)).fetchone()
            if row is None and defer_rotation:
                # A saved successor also proves the previous rotation completed on the device.
                row = self.pending_refresh_session(conn, token_hash, now)
            if row is None:
                raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
            user = self.user(conn.execute("SELECT * FROM auth_users WHERE id=?", (row["user_id"],)).fetchone())
            access = secrets.token_urlsafe(32)
            if defer_rotation:
                # Retries with the current token return the same successor without storing it in plaintext.
                refresh = self.digest("native-refresh:" + token)
                conn.execute("INSERT INTO auth_pending_refresh VALUES (?,?) "
                             "ON CONFLICT(session_id) DO UPDATE SET refresh_hash=excluded.refresh_hash",
                             (row["id"], self.token_hash(refresh)))
                current_hash = token_hash
            else:
                refresh = secrets.token_urlsafe(48)
                current_hash = self.token_hash(refresh)
                conn.execute("DELETE FROM auth_pending_refresh WHERE session_id=?", (row["id"],))
            conn.execute("UPDATE auth_sessions SET access_hash=?,refresh_hash=?,access_expires_at=? WHERE id=?", (self.token_hash(access), current_hash, now + ACCESS_TTL, row["id"]))
            conn.commit()
            return SessionResponse(user=user, access_token=access, expires_in=ACCESS_TTL, refresh_token=refresh), row["expires_at"] - now

    @staticmethod
    def pending_refresh_session(conn, token_hash: str, now: int):
        return conn.execute("SELECT s.* FROM auth_sessions s JOIN auth_pending_refresh p ON p.session_id=s.id "
                            "WHERE p.refresh_hash=? AND s.expires_at>?", (token_hash, now)).fetchone()

    def confirm_refresh(self, token: str):
        now, token_hash = int(self.clock()), self.token_hash(token)
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            pending = self.pending_refresh_session(conn, token_hash, now)
            if pending is not None:
                conn.execute("UPDATE auth_sessions SET refresh_hash=? WHERE id=?", (token_hash, pending["id"]))
                conn.execute("DELETE FROM auth_pending_refresh WHERE session_id=?", (pending["id"],))
            elif conn.execute("SELECT 1 FROM auth_sessions WHERE refresh_hash=? AND expires_at>?", (token_hash, now)).fetchone() is None:
                raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
            conn.commit()

    def account_row(self, conn, access: str):
        now = int(self.clock())
        row = conn.execute("SELECT u.* FROM auth_users u JOIN auth_sessions s ON s.user_id=u.id WHERE s.access_hash=? AND s.access_expires_at>? AND s.expires_at>?", (self.token_hash(access), now, now)).fetchone()
        if row is None:
            raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
        return row

    def me(self, access: str):
        with self.db() as conn:
            return self.user(self.account_row(conn, access))

    def account_exists(self, user_id: str) -> bool:
        with self.db() as conn:
            return conn.execute("SELECT 1 FROM auth_users WHERE id=?", (user_id,)).fetchone() is not None

    def delete_account(self, access: str):
        with self.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            user = self.account_row(conn, access)
            user_id = user["id"]
            if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='coverage_subscriptions'").fetchone():
                conn.execute("DELETE FROM coverage_subscriptions WHERE user_id=?", (user_id,))
            conn.execute("DELETE FROM support_messages WHERE user_id=?", (user_id,))
            conn.execute("DELETE FROM auth_profiles WHERE user_id=?", (user_id,))
            conn.execute("DELETE FROM auth_sessions WHERE user_id=?", (user_id,))
            conn.execute("DELETE FROM auth_challenges WHERE email=? AND purpose='user'", (user["email"],))
            conn.execute("DELETE FROM auth_users WHERE id=?", (user_id,))
            conn.commit()

    def logout(self, refresh: str | None, access: str | None):
        with self.db() as conn:
            refresh_hash = self.token_hash(refresh or "")
            conn.execute("DELETE FROM auth_sessions WHERE refresh_hash=? OR access_hash=? "
                         "OR id IN (SELECT session_id FROM auth_pending_refresh WHERE refresh_hash=?)",
                         (refresh_hash, self.token_hash(access or ""), refresh_hash))


def bearer(request: Request) -> str | None:
    value = request.headers.get("Authorization", "")
    scheme, _, token = value.partition(" ")
    return token if scheme.lower() == "bearer" and token and len(token) <= 256 else None


def check_origin(request: Request, required=False):
    origin = request.headers.get("origin")
    if (required and not origin) or (origin is not None and origin not in request.app.state.auth.settings.api_cors_origins):
        raise AuthError(403, "origin_not_allowed", "Запрос отклонён. Откройте приложение заново.")


def session_response(result, response: Response, client: str, settings: Settings):
    body, remaining = result
    response.headers["Cache-Control"] = "no-store"
    if client == "web":
        response.set_cookie(COOKIE_NAME, body.refresh_token, max_age=remaining, httponly=True, secure=settings.auth_cookie_secure, samesite="lax", path="/api/auth")
        body.refresh_token = None
    return body


bearer_scheme = HTTPBearer(auto_error=False)
router = APIRouter(tags=["auth"], responses={status: {"model": AuthErrorResponse} for status in (400, 401, 403, 422, 429, 502, 503)})


@router.post("/api/auth/email/send-code", response_model=SendCodeResponse)
def send_code(body: SendCodeRequest, request: Request, response: Response):
    check_origin(request)
    response.headers["Cache-Control"] = "no-store"
    return request.app.state.auth.send_code(body.email, request.client.host if request.client else "unknown")


@router.post("/api/auth/email/verify", response_model=SessionResponse)
def verify_code(body: VerifyCodeRequest, request: Request, response: Response):
    check_origin(request, required=body.client == "web")
    service = request.app.state.auth
    result = service.verify_code(str(body.challenge_id), body.code, request.client.host if request.client else "unknown")
    # The account is committed before the code is created in the orders database.
    # A temporary orders database failure must not invalidate a successful OTP.
    from app.loyalty import ensure_referral_code
    try:
        ensure_referral_code(request.app.state.orders.store, str(result[0].user.id))
    except (sqlite3.Error, OSError):
        logger.exception("Could not provision referral code during sign-in")
        # The referral summary endpoint repairs a missing code on the next visit.
    return session_response(result, response, body.client, service.settings)


@router.post("/api/auth/refresh", response_model=SessionResponse)
def refresh(body: RefreshRequest, request: Request, response: Response,
            refresh_mode: str | None = Header(default=None, alias="X-Tursim-Refresh-Mode")):
    check_origin(request, required=body.client == "web")
    token = request.cookies.get(COOKIE_NAME) if body.client == "web" else (body.refresh_token.get_secret_value() if body.refresh_token else None)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    service = request.app.state.auth
    return session_response(service.refresh(token, defer_rotation=body.client == "native" and refresh_mode == "confirm"),
                            response, body.client, service.settings)


@router.post("/api/auth/refresh/confirm", status_code=204, summary="Подтвердить сохранение нового токена на устройстве")
def confirm_refresh(body: RefreshRequest, request: Request, response: Response):
    check_origin(request)
    if body.client != "native" or not body.refresh_token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    request.app.state.auth.confirm_refresh(body.refresh_token.get_secret_value())
    response.headers["Cache-Control"] = "no-store"


@router.post("/api/auth/logout", status_code=204)
def logout(body: RefreshRequest, request: Request, response: Response):
    check_origin(request, required=body.client == "web")
    token = request.cookies.get(COOKIE_NAME) if body.client == "web" else (body.refresh_token.get_secret_value() if body.refresh_token else None)
    request.app.state.auth.logout(token, bearer(request))
    response.delete_cookie(COOKIE_NAME, path="/api/auth", httponly=True, secure=request.app.state.auth.settings.auth_cookie_secure, samesite="lax")
    response.headers["Cache-Control"] = "no-store"


@router.get("/api/me", response_model=MeResponse)
def me(request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    token = bearer(request)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    response.headers["Cache-Control"] = "no-store"
    return MeResponse(user=request.app.state.auth.me(token))


@router.post("/api/me/profile", response_model=MeResponse)
def update_profile(body: ProfileUpdateRequest, request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    token = bearer(request)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    service = request.app.state.auth
    with service.db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        user = service.account_row(conn, token)
        conn.execute("INSERT INTO auth_profiles(user_id, display_name, avatar) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name, avatar=excluded.avatar", (user["id"], body.display_name, body.avatar))
        conn.commit()
    response.headers["Cache-Control"] = "no-store"
    return MeResponse(user=service.me(token))


def read_notification_preferences(conn, user_id: str) -> NotificationPreferences:
    rows = conn.execute("SELECT category, enabled FROM notification_preferences WHERE user_id=?", (user_id,))
    return NotificationPreferences(**{row["category"]: bool(row["enabled"]) for row in rows})


@router.get("/api/me/notification-preferences", response_model=NotificationPreferences)
def get_notification_preferences(request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    token = bearer(request)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    service = request.app.state.auth
    with service.db() as conn:
        user = service.account_row(conn, token)
        preferences = read_notification_preferences(conn, user["id"])
    response.headers["Cache-Control"] = "no-store"
    return preferences


@router.post("/api/me/notification-preferences", response_model=NotificationPreferences)
def update_notification_preferences(body: NotificationPreferenceUpdate, request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    token = bearer(request)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    service = request.app.state.auth
    with service.db() as conn:
        conn.execute("BEGIN IMMEDIATE")
        user = service.account_row(conn, token)
        conn.execute(
            """INSERT INTO notification_preferences(user_id, category, enabled) VALUES (?, ?, ?)
            ON CONFLICT(user_id, category) DO UPDATE SET enabled=excluded.enabled""",
            (user["id"], body.category, body.enabled),
        )
        preferences = read_notification_preferences(conn, user["id"])
        conn.commit()
    response.headers["Cache-Control"] = "no-store"
    return preferences


@router.delete("/api/me", status_code=204)
def delete_account(request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    token = bearer(request)
    if not token:
        raise AuthError(401, "session_expired", "Войдите по почте ещё раз.")
    service = request.app.state.auth
    service.delete_account(token)
    response.delete_cookie(COOKIE_NAME, path="/api/auth", httponly=True, secure=service.settings.auth_cookie_secure, samesite="lax")
    response.headers["Cache-Control"] = "no-store"
