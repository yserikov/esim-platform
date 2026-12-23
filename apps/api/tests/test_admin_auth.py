import sqlite3

from fastapi.testclient import TestClient
import pytest

from app.admin_auth import COOKIE_NAME, SESSION_TTL
from app.config import Settings
from app.main import create_app

ADMIN = "admin@example.com"
ORIGIN = {"Origin": "https://admin.example.com"}
ADMIN_AUTH = "/api/admin/auth"


@pytest.fixture
def admin_env(tmp_path):
    settings = Settings(
        _env_file=None, auth_database_path=tmp_path / "auth.sqlite3", orders_database_path=tmp_path / "orders.sqlite3",
        auth_otp_secret="test-secret-not-for-real-use-" * 2,
        smtp_username="sender@example.com", smtp_password="smtp-test-password", mail_from="sender@example.com",
        admin_emails={ADMIN}, admin_origins=[ORIGIN["Origin"]], auth_cookie_secure=True,
    )
    outbox = []
    now = [1_800_000_000]
    with TestClient(create_app(settings, auth_mailer=lambda *mail: outbox.append(mail), auth_clock=lambda: now[0]),
                    base_url=ORIGIN["Origin"]) as client:
        yield client, settings, outbox, now


def send(client, outbox, prefix=ADMIN_AUTH):
    response = client.post(prefix + "/email/send-code", json={"email": ADMIN}, headers=ORIGIN if prefix == ADMIN_AUTH else {})
    assert response.status_code == 200
    return {"challenge_id": response.json()["challenge_id"], "code": outbox[-1][1]}


def test_admin_session_is_separate_and_logout_revokes_it(admin_env):
    client, settings, outbox, _ = admin_env
    assert client.get(ADMIN_AUTH + "/session").status_code == 401

    payload = send(client, outbox)
    assert client.post("/api/auth/email/verify", json={**payload, "client": "native"}).status_code == 400
    response = client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN)
    assert response.status_code == 200
    cookie = response.headers["Set-Cookie"]
    assert all(value in cookie for value in ("HttpOnly", "Secure", "SameSite=strict", "Path=/api/admin"))
    assert response.headers["Cache-Control"] == "no-store"
    assert client.get(ADMIN_AUTH + "/session").json() == response.json()
    assert client.get("/api/me").status_code == 401
    assert client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN).status_code == 400
    token = client.cookies.get(COOKIE_NAME)
    with sqlite3.connect(settings.auth_database_path) as db:
        assert db.execute("SELECT COUNT(*) FROM auth_users").fetchone()[0] == 0
        assert db.execute("SELECT token_hash FROM admin_sessions").fetchone()[0] != token
    assert client.post(ADMIN_AUTH + "/logout").status_code == 403
    assert client.post(ADMIN_AUTH + "/logout", headers=ORIGIN).status_code == 204
    assert client.get(ADMIN_AUTH + "/session", headers={"Cookie": f"{COOKIE_NAME}={token}"}).status_code == 401


def test_user_code_and_untrusted_origins_cannot_open_an_admin_session(admin_env):
    client, _, outbox, _ = admin_env
    payload = send(client, outbox, "/api/auth")
    assert client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN).status_code == 400
    assert client.post("/api/auth/email/verify", json={**payload, "client": "native"}).status_code == 200
    send_path = ADMIN_AUTH + "/email/send-code"
    assert client.post(send_path, json={"email": "visitor@example.com"}, headers=ORIGIN).status_code == 403
    assert client.post(send_path, json={"email": ADMIN}, headers={"Origin": "http://localhost:8081"}).status_code == 403
    assert len(outbox) == 1


def test_admin_permission_is_checked_on_verification_and_each_request(admin_env):
    client, settings, outbox, now = admin_env
    payload = send(client, outbox)
    settings.admin_emails.clear()
    assert client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN).status_code == 403
    settings.admin_emails.add(ADMIN)
    assert client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN).status_code == 200
    settings.admin_emails.clear()
    assert client.get(ADMIN_AUTH + "/session").status_code == 401
    settings.admin_emails.add(ADMIN)
    assert client.get(ADMIN_AUTH + "/session").status_code == 200
    now[0] += SESSION_TTL
    assert client.get(ADMIN_AUTH + "/session").status_code == 401


def test_admin_customer_views_require_session_and_explicit_source(admin_env):
    client, settings, outbox, _ = admin_env
    for path in ("/overview", "/users", "/catalog"):
        assert client.get("/api/admin" + path).status_code == 401
    payload = send(client, outbox)
    assert client.post(ADMIN_AUTH + "/email/verify", json=payload, headers=ORIGIN).status_code == 200
    response = client.get("/api/admin/users")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "admin_customer_data_disabled"
    settings.admin_customer_data_enabled = True
    response = client.get("/api/admin/users")
    assert response.status_code == 200
    assert response.json() == {"data": [], "has_more": False}
    assert response.headers["Cache-Control"] == "no-store"
    assert client.get("/api/admin/overview").json() == {"users": 0, "support_threads": 0, "support_waiting": 0, "support_waiting_hour": 0}
