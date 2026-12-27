from base64 import b64encode
from datetime import datetime, timezone
from io import BytesIO
import sqlite3
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

from app.main import create_app
from test_admin_auth import ADMIN_AUTH, ORIGIN, admin_env, send

ADMIN = "/api/admin/banners"
HOME = "/api/home/banners"


def image_bytes(color):
    buffer = BytesIO()
    Image.new("RGB", (4, 2), color).save(buffer, "PNG")
    return buffer.getvalue()


def test_admin_can_publish_schedule_update_and_hide_home_banners(admin_env):
    client, settings, outbox, now = admin_env
    campaign = {"title": "Скидка на поездку", "caption": "До конца недели", "target_url": "https://example.com/sale"}
    first = f"{ADMIN}/{uuid4()}"
    second = f"{ADMIN}/{uuid4()}"
    assert client.get(HOME).json() == {"data": []}
    assert client.post(first, json=campaign, headers=ORIGIN).status_code == 401
    assert client.post(ADMIN_AUTH + "/email/verify", json=send(client, outbox), headers=ORIGIN).status_code == 200
    assert client.post(first, json=campaign, headers={"Origin": "https://other.example"}).status_code == 403

    start = datetime.fromtimestamp(now[0] + 60, timezone.utc).isoformat()
    end = datetime.fromtimestamp(now[0] + 120, timezone.utc).isoformat()
    original = image_bytes("blue")
    body = {**campaign, "position": 5, "starts_at": start, "ends_at": end}
    saved = client.post(first, headers=ORIGIN, json={**body, "image_base64": b64encode(original).decode()})
    assert saved.status_code == 200
    scheduled = saved.json()
    assert scheduled["status"] == "scheduled"
    assert client.get(scheduled["image_path"]).content == original
    assert client.get(scheduled["image_path"].replace(ADMIN, HOME)).status_code == 404

    later = client.post(second, headers=ORIGIN, json={**campaign, "title": "Второй баннер", "position": 10}).json()
    assert [banner["id"] for banner in client.get(HOME).json()["data"]] == [later["id"]]
    changed = client.post(first, headers=ORIGIN, json={**body, "caption": "Новая подпись"}).json()
    assert changed["image_path"] == scheduled["image_path"]
    assert len(client.get(ADMIN).json()["data"]) == 2

    now[0] += 60
    public = client.get(HOME)
    promoted, fallback = public.json()["data"]
    assert public.headers["cache-control"] == "no-store"
    assert promoted["id"] == scheduled["id"] and fallback["id"] == later["id"]
    assert promoted["caption"] == "Новая подпись" and promoted["target_url"] == campaign["target_url"]
    assert set(promoted) == {"id", "title", "caption", "tone", "target_url", "image_path", "placement", "height"}
    assert promoted["placement"] == "top"
    img = client.get(promoted["image_path"])
    assert img.content == original and img.headers["content-type"] == "image/png"

    # A new API process reads the same data without using the provider.
    with TestClient(create_app(settings, auth_clock=lambda: now[0])) as restarted:
        assert restarted.get(HOME).json() == public.json()
        assert restarted.get(scheduled["image_path"]).status_code == 401
        assert restarted.get(promoted["image_path"]).content == original

    replacement = image_bytes("green")
    replaced = client.post(first, headers=ORIGIN, json={**body, "image_base64": b64encode(replacement).decode()}).json()
    replacement_path = replaced["image_path"].replace(ADMIN, HOME)
    assert replacement_path != promoted["image_path"]
    assert client.get(promoted["image_path"]).status_code == 404
    assert client.get(replacement_path).content == replacement

    assert client.post(first + "/visibility", headers=ORIGIN, json={"enabled": False}).json()["status"] == "disabled"
    assert client.get(replacement_path).status_code == 404
    assert client.post(first + "/visibility", headers=ORIGIN, json={"enabled": True}).json()["status"] == "active"
    now[0] += 60
    assert [banner["id"] for banner in client.get(HOME).json()["data"]] == [later["id"]]
    assert client.get(ADMIN).json()["data"][0]["status"] == "expired"
    assert client.get(replacement_path).status_code == 404
    assert client.post(first, headers=ORIGIN, json={**body, "image_base64": None}).json()["image_path"] is None


def test_invalid_banner_data_does_not_replace_published_content(admin_env):
    client, _, outbox, _ = admin_env
    assert client.post(ADMIN_AUTH + "/email/verify", json=send(client, outbox), headers=ORIGIN).status_code == 200
    path = f"{ADMIN}/{uuid4()}"
    assert client.post(path, headers=ORIGIN, json={"title": "Публикация"}).status_code == 200
    invalid = [
        {"target_url": "javascript:alert(1)"},
        {"target_url": "http://example.com"},
        {"starts_at": "2027-01-03T00:00:00Z", "ends_at": "2027-01-02T00:00:00Z"},
        {"image_base64": b64encode(b"not an image").decode()},
        {"height": 79},
        {"height": 481},
        {"height": 160.5},
    ]
    for fields in invalid:
        result = client.post(path, headers=ORIGIN, json={"title": "Замена", **fields})
        assert result.status_code == 422
        assert client.get(HOME).json()["data"][0]["title"] == "Публикация"


def test_delete_removes_a_banner_and_its_image_and_prevents_stale_edits(admin_env):
    client, _, outbox, _ = admin_env
    path = f"{ADMIN}/{uuid4()}"
    assert client.delete(path, headers=ORIGIN).status_code == 401
    assert client.post(ADMIN_AUTH + "/email/verify", json=send(client, outbox), headers=ORIGIN).status_code == 200
    saved = client.post(path, headers=ORIGIN, json={
        "title": "Удаляемый баннер", "image_base64": b64encode(image_bytes("blue")).decode(),
    }).json()
    image = saved["image_path"].replace(ADMIN, HOME)
    assert client.delete(path, headers={"Origin": "https://other.example"}).status_code == 403
    assert client.get(image).status_code == 200
    response = client.delete(path, headers=ORIGIN)
    assert response.status_code == 204 and not response.content
    assert client.delete(path, headers=ORIGIN).status_code == 204
    assert client.get(ADMIN).json()["data"] == []
    assert client.get(HOME).json()["data"] == []
    assert client.get(image).status_code == 404
    assert client.get(saved["image_path"]).status_code == 404
    assert client.post(path + "?require_existing=true", headers=ORIGIN, json={"title": "Старая правка"}).status_code == 404


def test_banner_placement_defaults_for_existing_rows_and_can_be_changed(admin_env):
    client, settings, outbox, now = admin_env
    assert client.post(ADMIN_AUTH + "/email/verify", json=send(client, outbox), headers=ORIGIN).status_code == 200
    path = f"{ADMIN}/{uuid4()}"
    content = {"title": "Первый баннер", "position": 10}
    assert client.post(path, headers=ORIGIN, json=content).json()["placement"] == "top"

    # Reproduce the schema stored by the previous API version.
    with sqlite3.connect(settings.auth_database_path) as db:
        db.execute("ALTER TABLE home_banners DROP COLUMN placement")
    with TestClient(create_app(settings, auth_clock=lambda: now[0]), base_url=ORIGIN["Origin"], cookies=client.cookies) as upgraded:
        assert upgraded.get(HOME).json()["data"][0]["placement"] == "top"
        moved = upgraded.post(path, headers=ORIGIN, json={**content, "placement": "below_savings"})
        assert moved.json()["placement"] == "below_savings"
        assert upgraded.post(path, headers=ORIGIN, json=content).json()["placement"] == "below_savings"
        for title, placement, position in (("Верхний", "top", 100), ("Нижний перед первым", "below_savings", 5)):
            response = upgraded.post(f"{ADMIN}/{uuid4()}", headers=ORIGIN,
                                     json={"title": title, "placement": placement, "position": position})
            assert response.status_code == 200
        assert [(banner["title"], banner["placement"]) for banner in upgraded.get(HOME).json()["data"]] == [
            ("Верхний", "top"), ("Нижний перед первым", "below_savings"), ("Первый баннер", "below_savings"),
        ]


def test_banner_height_preserves_automatic_sizing_and_can_be_set_or_reset(admin_env):
    client, settings, outbox, now = admin_env
    assert client.post(ADMIN_AUTH + "/email/verify", json=send(client, outbox), headers=ORIGIN).status_code == 200
    path = f"{ADMIN}/{uuid4()}"
    content = {"title": "Изменяемая высота", "placement": "below_savings"}
    assert client.post(path, headers=ORIGIN, json=content).json()["height"] is None

    with sqlite3.connect(settings.auth_database_path) as db:
        db.execute("ALTER TABLE home_banners DROP COLUMN height")
    with TestClient(create_app(settings, auth_clock=lambda: now[0]), base_url=ORIGIN["Origin"], cookies=client.cookies) as upgraded:
        assert upgraded.get(HOME).json()["data"][0]["height"] is None
        assert upgraded.post(path, headers=ORIGIN, json={**content, "height": 240}).json()["height"] == 240
        assert upgraded.get(HOME).json()["data"][0]["height"] == 240
        assert upgraded.post(path, headers=ORIGIN, json=content).json()["height"] == 240
        assert upgraded.post(path, headers=ORIGIN, json={**content, "height": None}).json()["height"] is None
        assert upgraded.get(HOME).json()["data"][0]["height"] is None
