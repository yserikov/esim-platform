"""Read-only views of the application database and provider catalog."""

import asyncio
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel

from app.admin_auth import require_admin
from app.auth import AuthError, SESSION_TTL
from app.auth_models import AuthErrorResponse
from app.models import CatalogCategoriesResponse, CatalogTariffsResponse
from app.order_models import OrderData, OrderEsim, OrderTariff, OrdersEnvelope
from app.support import BoundedSupportRoute, SupportMessage, SupportMessageRequest, SupportReadRequest, decode_image, mark_read, read_history, read_image, require_account, save_message

router = APIRouter(
    prefix="/api/admin", tags=["admin-data"], dependencies=[Depends(require_admin)], route_class=BoundedSupportRoute,
    responses={status: {"model": AuthErrorResponse} for status in (401, 403, 404, 502, 503, 504)},
)


class AdminOverview(BaseModel):
    users: int
    support_threads: int
    support_waiting: int = 0
    support_waiting_hour: int = 0


class AdminUser(BaseModel):
    id: UUID
    email: str
    display_name: str
    created_at: datetime
    last_login_at: datetime | None = None


class AdminUsers(BaseModel):
    data: list[AdminUser]
    has_more: bool


class AdminSupport(BaseModel):
    data: list[SupportMessage]


class AdminSupportThread(BaseModel):
    user: AdminUser
    last_message: str
    last_at: datetime
    unread_count: int


class AdminSupportThreads(BaseModel):
    data: list[AdminSupportThread]
    has_more: bool


AdminOrderStatus = Literal["not_activated", "active", "finished", "refunded", "pending_payment", "paid", "provisioning", "failed", "cancelled", "unknown"]


class AdminOrder(BaseModel):
    id: UUID
    order_number: int
    user: AdminUser
    esim: OrderEsim
    iccid: str | None = None
    tariff: OrderTariff
    total_amount: float
    currency: str
    payment_state: str
    status: AdminOrderStatus
    cashback_kopecks: int | None
    cashback_state: Literal["pending", "settled", "cancelled", "refunded"] | None
    created_at: datetime
    activated_at: datetime | None
    expires_at: datetime | None


class AdminOrders(BaseModel):
    data: list[AdminOrder]
    cashback_enabled: bool


def admin_user(row) -> AdminUser:
    return AdminUser(id=row["id"], email=row["email"], display_name=row["display_name"],
                     created_at=datetime.fromtimestamp(row["created_at"], timezone.utc),
                     last_login_at=datetime.fromtimestamp(row["last_login_at"], timezone.utc)
                     if "last_login_at" in row.keys() and row["last_login_at"] is not None else None)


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
        waiting = conn.execute("""SELECT COUNT(*) AS waiting,
            COALESCE(SUM(CASE WHEN last_at < ? THEN 1 ELSE 0 END), 0) AS older
            FROM (SELECT m.created_at AS last_at, m.sender FROM auth_users u
                JOIN support_messages m ON m.id=(SELECT id FROM support_messages WHERE user_id=u.id
                    ORDER BY created_at DESC,rowid DESC LIMIT 1)) WHERE sender='customer'""",
            (datetime.fromtimestamp(request.app.state.auth.clock() - 3600, timezone.utc).isoformat(),)).fetchone()
    return AdminOverview(users=row["users"], support_threads=row["support_threads"],
                         support_waiting=waiting["waiting"], support_waiting_hour=waiting["older"])


@router.get("/users", response_model=AdminUsers)
def users(request: Request, offset: int = Query(0, ge=0, le=2_147_483_647), support: bool = False,
          all_users: bool = False):
    with customer_db(request) as conn:
        rows = conn.execute(
            """SELECT u.id, u.email, u.created_at, COALESCE(p.display_name, '') AS display_name,
                      sessions.last_login_at
               FROM auth_users u LEFT JOIN auth_profiles p ON p.user_id=u.id
               LEFT JOIN (SELECT user_id, MAX(expires_at - ?) AS last_login_at
                          FROM auth_sessions GROUP BY user_id) sessions ON sessions.user_id=u.id
               WHERE NOT ? OR EXISTS (SELECT 1 FROM support_messages m WHERE m.user_id=u.id)
               ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?""",
            (SESSION_TTL, support, -1 if all_users else 51, 0 if all_users else offset),
        ).fetchall()
    return AdminUsers(
        data=[admin_user(row) for row in (rows if all_users else rows[:50])],
        has_more=not all_users and len(rows) > 50,
    )


@router.get("/users/{user_id}/support", response_model=AdminSupport)
def support_history(user_id: UUID, request: Request):
    with customer_db(request) as conn:
        require_account(conn, str(user_id))
        return AdminSupport(data=read_history(conn, str(user_id)))


@router.get("/support", response_model=AdminSupportThreads)
def support_threads(request: Request, offset: int = Query(0, ge=0)):
    with customer_db(request) as conn:
        rows = conn.execute('''SELECT u.id,u.email,u.created_at,COALESCE(p.display_name,'') AS display_name,
            m.text AS last_message,m.created_at AS last_at,
            (SELECT COUNT(*) FROM support_messages unread WHERE unread.user_id=u.id AND unread.sender='customer' AND unread.read_at IS NULL) AS unread_count
            FROM auth_users u LEFT JOIN auth_profiles p ON p.user_id=u.id
            JOIN support_messages m ON m.id=(SELECT id FROM support_messages WHERE user_id=u.id ORDER BY created_at DESC,rowid DESC LIMIT 1)
            ORDER BY m.created_at DESC,m.rowid DESC LIMIT 51 OFFSET ?''', (offset,)).fetchall()
    return AdminSupportThreads(data=[AdminSupportThread(user=admin_user(row), last_message=row['last_message'],
        last_at=row['last_at'], unread_count=row['unread_count']) for row in rows[:50]], has_more=len(rows)>50)


@router.post("/users/{user_id}/support", response_model=SupportMessage, status_code=201)
def support_reply(user_id: UUID, body: SupportMessageRequest, request: Request):
    attachment = decode_image(body.image_base64)
    with customer_db(request) as conn:
        conn.execute("BEGIN IMMEDIATE")
        require_account(conn, str(user_id))
        return save_message(conn, str(user_id), body, "operator", attachment)


@router.post("/users/{user_id}/support/read", status_code=204)
def support_read(user_id: UUID, body: SupportReadRequest, request: Request):
    with customer_db(request) as conn:
        conn.execute("BEGIN IMMEDIATE")
        require_account(conn, str(user_id))
        return mark_read(conn, str(user_id), "operator", body)


@router.get("/users/{user_id}/support/{message_id}/image", response_class=Response)
def support_image(user_id: UUID, message_id: UUID, request: Request):
    with customer_db(request) as conn:
        require_account(conn, str(user_id))
        return read_image(conn, str(user_id), message_id)


@router.get("/users/{user_id}/orders", response_model=OrdersEnvelope)
async def user_orders(user_id: UUID, request: Request, cursor: str | None = Query(None, max_length=1024)):
    with customer_db(request) as conn:
        if conn.execute("SELECT 1 FROM auth_users WHERE id=?", (str(user_id),)).fetchone() is None:
            raise AuthError(404, "admin_user_not_found", "Пользователь не найден.")
    return await request.app.state.orders.list(user_id, cursor, record_ownership=False)


def order_status(order: OrderData, now: datetime) -> AdminOrderStatus:
    if order.payment.state == "refunded":
        return "refunded"
    if order.state != "delivered":
        if order.state in ("pending_payment", "paid", "provisioning", "failed", "cancelled"):
            return order.state
        return "unknown"
    status = (order.esim_status or "").strip().lower()
    if status in ("expired", "depleted") or (order.expires_at and order.expires_at <= now):
        return "finished"
    if status == "active" or (order.activated_at and order.activated_at <= now):
        return "active"
    if status == "activated":
        # Match the mobile client's handling of premature provider activation.
        remaining = order.remaining
        total = order.tariff.data_amount
        factors = {"GB": 1000, "MB": 1, "KB": 0.001}
        if remaining and remaining.unit in factors and total.unit in factors:
            if remaining.amount * factors[remaining.unit] < total.amount * factors[total.unit]:
                return "active"
        return "not_activated"
    if status in ("issued", "installed", ""):
        return "not_activated"
    return "unknown"


def order_users(request: Request, user_id: UUID | None = None):
    with customer_db(request) as conn:
        rows = conn.execute(
            """SELECT u.id, u.email, u.created_at, COALESCE(p.display_name, '') AS display_name
               FROM auth_users u LEFT JOIN auth_profiles p ON p.user_id=u.id
               WHERE ? IS NULL OR u.id=? ORDER BY u.id""",
            (str(user_id) if user_id else None, str(user_id) if user_id else None),
        ).fetchall()
    if user_id and not rows:
        raise AuthError(404, "admin_user_not_found", "Пользователь не найден.")
    return [admin_user(row) for row in rows]


def cashback_entries(service, user_id: UUID | None = None):
    with service.store.db() as conn:
        rows = conn.execute(
            """SELECT o.user_id, e.order_id, e.kind, e.amount_kopecks
               FROM savings_cashback_entries e JOIN owned_orders o ON o.id=e.order_id
               WHERE ? IS NULL OR o.user_id=?""",
            (str(user_id) if user_id else None, str(user_id) if user_id else None),
        ).fetchall()
    entries = {}
    for row in rows:
        entries.setdefault((row["user_id"], row["order_id"]), {})[row["kind"]] = row["amount_kopecks"]
    return entries


def admin_order(user: AdminUser, order: OrderData, entries, now: datetime) -> AdminOrder:
    ledger = entries.get((str(user.id), str(order.id)), {})
    cashback_state = next((kind for kind in ("refunded", "cancelled", "settled", "pending") if kind in ledger), None)
    amount = ledger.get(cashback_state) if cashback_state in ("settled", "pending") else None
    return AdminOrder(id=order.id, order_number=order.order_number, user=user, esim=order.esim,
                      iccid=(order.provision.iccid.strip() or None) if order.provision else None,
                      tariff=order.tariff, total_amount=order.total_amount_minor, currency=order.total_currency,
                      payment_state=order.payment.state, status=order_status(order, now),
                      cashback_kopecks=amount, cashback_state=cashback_state,
                      created_at=order.created_at, activated_at=order.activated_at, expires_at=order.expires_at)


@router.get("/orders", response_model=AdminOrders)
async def orders(request: Request, user_id: UUID | None = None):
    users = order_users(request, user_id)
    service = request.app.state.orders
    semaphore = asyncio.Semaphore(5)

    async def read_order(user, order_id):
        async with semaphore:
            return user, await service.read_provider_order(user.id, order_id, admin_view=True)

    async def read_user(user):
        cursor = None
        seen_cursors, seen_orders = set(), set()
        result = []
        while True:
            async with semaphore:
                page = await service.list(user.id, cursor, record_ownership=False)
            ids = [order.id for order in page.data if order.id not in seen_orders]
            seen_orders.update(ids)
            result.extend(await asyncio.gather(*(read_order(user, order_id) for order_id in dict.fromkeys(ids))))
            if not page.meta.has_more:
                return result
            cursor = page.meta.next_cursor
            if not cursor or cursor in seen_cursors:
                raise AuthError(502, "invalid_orders_response", "Не удалось получить все страницы заказов поставщика.")
            seen_cursors.add(cursor)

    pairs = [item for group in await asyncio.gather(*(read_user(user) for user in users)) for item in group]
    entries = cashback_entries(service, user_id)
    now = datetime.fromtimestamp(service.clock(), timezone.utc)
    result = [admin_order(user, order, entries, now) for user, order in pairs]
    result.sort(key=lambda order: (order.created_at, order.order_number, str(order.id)), reverse=True)
    return AdminOrders(data=result, cashback_enabled=service.cashback is not None)


@router.get("/users/{user_id}/orders/{order_id}", response_model=AdminOrder)
async def order_detail(user_id: UUID, order_id: UUID, request: Request):
    user = order_users(request, user_id)[0]
    service = request.app.state.orders
    order = await service.read_provider_order(user.id, order_id, admin_view=True)
    return admin_order(user, order, cashback_entries(service, user_id), datetime.fromtimestamp(service.clock(), timezone.utc))


@router.get("/catalog", response_model=CatalogCategoriesResponse)
async def catalog(request: Request):
    return await request.app.state.catalog.get_categories()


@router.get("/catalog/{esim_id}/tariffs", response_model=CatalogTariffsResponse)
async def tariffs(esim_id: UUID, request: Request):
    return await request.app.state.catalog.get_tariffs(str(esim_id))
