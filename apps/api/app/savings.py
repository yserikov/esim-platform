"""Credit and reverse purchase bonuses from verified provider payments."""
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from pydantic import AwareDatetime, BaseModel, NonNegativeInt

from app.order_models import OrderData
from app.order_store import OrderStore


class SavingsReferral(BaseModel):
    state: Literal["discount_pending", "discount_used"]
    spent_rub: NonNegativeInt


class SavingsHistoryEntry(BaseModel):
    id: str
    title: str
    amount_rub: float
    amount_kopecks: int | None = None
    amount_bonuses: float | None = None
    occurred_at: AwareDatetime
    pending: bool | None = None


class SavingsBalance(BaseModel):
    amount_rub: float
    pending_amount_rub: float | None = None
    available_kopecks: NonNegativeInt | None = None
    pending_kopecks: NonNegativeInt | None = None
    available_bonuses: float | None = None
    pending_bonuses: float | None = None
    referral: SavingsReferral | None = None
    history: list[SavingsHistoryEntry] | None = None


class CashbackStore:
    def __init__(self, orders: OrderStore, start_at: datetime):
        self.orders = orders
        self.start_at = start_at

    def due(self, now: int):
        with self.orders.db() as conn:
            return conn.execute("""
                SELECT o.id, o.user_id
                FROM owned_orders o LEFT JOIN savings_cashback_orders s ON s.order_id = o.id
                WHERE o.created_at >= ? AND (s.order_id IS NULL OR s.next_check_at <= ?)
                ORDER BY COALESCE(s.next_check_at, o.created_at), o.id
                LIMIT 20
            """, (int(self.start_at.timestamp()), now)).fetchall()

    def defer(self, order_id: str, next_check: int):
        with self.orders.db() as conn:
            conn.execute("""
                INSERT INTO savings_cashback_orders VALUES (?, ?)
                ON CONFLICT(order_id) DO UPDATE SET next_check_at = excluded.next_check_at
                WHERE savings_cashback_orders.next_check_at < excluded.next_check_at
            """, (order_id, next_check))

    def observe(self, order: OrderData, now: int):
        order_id = str(order.id)
        next_check = now + 60
        events = []
        with self.orders.db() as conn:
            conn.execute("BEGIN IMMEDIATE")
            previous = dict(conn.execute(
                "SELECT kind, amount_kopecks FROM savings_cashback_entries WHERE order_id = ?", (order_id,)
            ).fetchall())
            if order.created_at < self.start_at or order.payment.currency != "RUB":
                next_check = None
            elif order.payment.state == "refunded":
                next_check = None
                if "settled" in previous:
                    events.append(("refunded", previous["settled"]))
                else:
                    events.append(("cancelled", previous.get("pending", 0)))
            elif "refunded" in previous or "cancelled" in previous:
                # A concurrent or stale capture response cannot reopen a cancelled order.
                next_check = None
            elif "settled" in previous:
                next_check = now + 86400
            elif order.state == "cancelled":
                next_check = None
                events.append(("cancelled", previous.get("pending", 0)))
            elif order.payment.state == "captured":
                # The SDK reports major units. Ten hundredths of a bonus accrue
                # per ruble paid. Preserve amounts already recorded at the old rate.
                amount = previous.get("pending")
                if amount is None:
                    amount = int((Decimal(str(order.payment.amount_minor)) * 10).quantize(
                        Decimal("1"), rounding=ROUND_HALF_UP
                    ))
                if amount == 0:
                    next_check = None
                else:
                    events.append(("settled", amount))
                    next_check = now + 86400
            elif order.state == "failed" and order.payment.state == "failed" and "pending" not in previous:
                next_check = None

            conn.execute("""
                INSERT INTO savings_cashback_orders VALUES (?, ?)
                ON CONFLICT(order_id) DO UPDATE SET next_check_at = excluded.next_check_at
            """, (order_id, next_check))
            observed_at = datetime.fromtimestamp(now, timezone.utc).isoformat()
            conn.executemany("""
                INSERT INTO savings_cashback_entries VALUES (?, ?, ?, ?)
                ON CONFLICT(order_id, kind) DO NOTHING
            """, [(order_id, kind, amount, observed_at) for kind, amount in events])
            conn.commit()

    def balance(self, user_id: str) -> SavingsBalance:
        with self.orders.db() as conn:
            conn.execute("BEGIN")
            rows = conn.execute("""
                SELECT e.* FROM savings_cashback_entries e JOIN owned_orders o ON o.id = e.order_id
                WHERE o.user_id = ? AND (
                    e.kind IN ('settled', 'refunded') OR (e.kind = 'pending' AND NOT EXISTS (
                        SELECT 1 FROM savings_cashback_entries newer
                        WHERE newer.order_id = e.order_id AND newer.kind IN ('settled', 'cancelled')
                    ))
                )
                ORDER BY e.occurred_at DESC, e.order_id, e.kind
            """, (user_id,)).fetchall()
        available = pending = 0
        history = []
        for row in rows:
            kind = row["kind"]
            amount = row["amount_kopecks"]
            if kind == "pending":
                pending += amount
            else:
                amount = -amount if kind == "refunded" else amount
                available += amount
            if len(history) < 50:
                history.append(SavingsHistoryEntry(
                    id=f'{row["order_id"]}:{kind}',
                    title="Списание бонусов при возврате" if kind == "refunded" else "Бонусы за покупку eSIM",
                    amount_rub=amount / 100, amount_kopecks=amount, amount_bonuses=amount / 100,
                    occurred_at=row["occurred_at"], pending=kind == "pending",
                ))
        return SavingsBalance(amount_rub=available / 100, pending_amount_rub=pending / 100,
                              available_kopecks=available, pending_kopecks=pending,
                              available_bonuses=available / 100, pending_bonuses=pending / 100, history=history)
