"""Persistent loyalty rules, bonus adjustments and referral accounting."""
from calendar import monthrange
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
import secrets
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.auth import AuthError


class ProgramSettings(BaseModel):
    model_config = ConfigDict(extra='forbid')
    cashback_percent: int = Field(ge=0, le=100)
    friend_percent: int = Field(ge=0, le=100)
    referral_reward: int = Field(ge=0, le=1_000_000)
    referral_goal: int = Field(ge=1, le=1_000_000)
    referral_months: int = Field(ge=1, le=120)
    review_limit: int = Field(ge=1, le=10000)


class ReferralCodeRequest(BaseModel):
    code: str = Field(min_length=1, max_length=64)


class ManualBonusRequest(BaseModel):
    id: UUID
    user_id: UUID
    amount_kopecks: int = Field(ge=-100_000_000, le=100_000_000)
    reason: str = Field(min_length=1, max_length=200)


def settings(conn):
    row = conn.execute('SELECT * FROM loyalty_settings WHERE id=1').fetchone()
    return ProgramSettings.model_validate({key: row[key] for key in ProgramSettings.model_fields})


def amount_minor(rubles, percent=100):
    return int((Decimal(str(rubles)) * percent).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def iso(now):
    return datetime.fromtimestamp(now, timezone.utc).isoformat()


def available(conn, user_id):
    purchases = conn.execute('''SELECT COALESCE(SUM(CASE e.kind WHEN 'settled' THEN e.amount_kopecks
        WHEN 'refunded' THEN -e.amount_kopecks ELSE 0 END),0) FROM savings_cashback_entries e
        JOIN owned_orders o ON o.id=e.order_id WHERE o.user_id=?''', (user_id,)).fetchone()[0]
    adjustments = conn.execute('SELECT COALESCE(SUM(amount_kopecks),0) FROM loyalty_adjustments WHERE user_id=?', (user_id,)).fetchone()[0]
    return purchases + adjustments


def add_adjustment(conn, key, user_id, kind, amount, reason, now, actor=None, order_id=None):
    conn.execute('INSERT OR IGNORE INTO loyalty_adjustments VALUES (?,?,?,?,?,?,?,?)',
                 (key, user_id, kind, amount, reason, iso(now), actor, order_id))


def get_code(conn, user_id):
    existing = conn.execute('SELECT code FROM referral_codes WHERE user_id=?', (user_id,)).fetchone()
    if existing:
        return existing['code']
    code = secrets.token_hex(6).upper()
    while conn.execute('SELECT 1 FROM referral_codes WHERE code=?', (code,)).fetchone():
        code = secrets.token_hex(6).upper()
    conn.execute('INSERT INTO referral_codes VALUES (?,?)', (user_id, code))
    return code


def ensure_referral_code(store, user_id):
    with store.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        code = get_code(conn, user_id)
        conn.commit()
        return code


def month_start(now):
    return int(datetime.fromtimestamp(now, timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0).timestamp())


def expiration(now, months):
    date = datetime.fromtimestamp(now, timezone.utc)
    year, month = divmod(date.year * 12 + date.month - 1 + months, 12)
    return int(date.replace(year=year, month=month+1, day=min(date.day, monthrange(year, month+1)[1])).timestamp())


def apply_referral(conn, friend, raw_code, now):
    code = raw_code.strip().upper()
    inviter = conn.execute('SELECT user_id FROM referral_codes WHERE code=?', (code,)).fetchone()
    if not inviter or inviter['user_id'] == friend:
        raise AuthError(422, 'referral_invalid', 'Код друга недействителен.')
    inviter = inviter['user_id']
    current = conn.execute('SELECT * FROM loyalty_referrals WHERE friend_id=?', (friend,)).fetchone()
    if current:
        if current['inviter_id'] == inviter:
            return
        raise AuthError(409, 'referral_already_applied', 'Код друга уже применён.')
    if conn.execute('SELECT 1 FROM owned_orders WHERE user_id=?', (friend,)).fetchone() or conn.execute(
        'SELECT 1 FROM checkout_attempts WHERE user_id=? AND state IN (\'creating\',\'uncertain\',\'created\')', (friend,)).fetchone():
        raise AuthError(409, 'referral_too_late', 'Код можно применить только до первой покупки.')
    # Reject reciprocal and longer invitation cycles.
    ancestor = inviter
    while ancestor:
        if ancestor == friend:
            raise AuthError(422, 'referral_invalid', 'Нельзя создать циклическое приглашение.')
        row = conn.execute('SELECT inviter_id FROM loyalty_referrals WHERE friend_id=?', (ancestor,)).fetchone()
        ancestor = row['inviter_id'] if row else None
    program = settings(conn)
    count = conn.execute('SELECT COUNT(*) FROM loyalty_referrals WHERE inviter_id=? AND created_at>=?', (inviter, month_start(now))).fetchone()[0]
    conn.execute('''INSERT INTO loyalty_referrals(friend_id,inviter_id,created_at,expires_at,friend_percent,reward,goal,review_required)
        VALUES (?,?,?,?,?,?,?,?)''', (friend, inviter, now, expiration(now, program.referral_months), program.friend_percent,
        program.referral_reward, program.referral_goal, int(count >= program.review_limit)))


def referral_spent(conn, friend):
    return conn.execute('SELECT COALESCE(SUM(amount_kopecks),0) FROM referral_payments WHERE friend_id=? AND refunded=0', (friend,)).fetchone()[0]


def reconcile_reward(conn, referral, now):
    spent = referral_spent(conn, referral['friend_id'])
    active = bool(referral['reward_active'])
    eligible = spent >= referral['goal'] * 100 and not referral['review_required']
    if eligible == active:
        return
    version = referral['reward_version'] + 1
    amount = referral['reward'] * 100 * (1 if eligible else -1)
    add_adjustment(conn, f"referral:{referral['friend_id']}:{version}", referral['inviter_id'], 'referral', amount,
                   'Бонус за друга' if eligible else 'Корректировка бонуса за друга', now)
    conn.execute('UPDATE loyalty_referrals SET reward_active=?,reward_version=? WHERE friend_id=?',
                 (int(eligible), version, referral['friend_id']))


def observe_referral(conn, order, now):
    owner = conn.execute('SELECT user_id FROM owned_orders WHERE id=?', (str(order.id),)).fetchone()
    if not owner:
        return
    friend = owner['user_id']
    referral = conn.execute('SELECT * FROM loyalty_referrals WHERE friend_id=?', (friend,)).fetchone()
    if not referral or order.payment.currency != 'RUB':
        return
    order_id = str(order.id)
    if order.payment.state == 'refunded':
        conn.execute('INSERT OR IGNORE INTO referral_payments VALUES (?,?,?,1)', (order_id, friend, amount_minor(order.payment.amount_minor)))
        conn.execute('UPDATE referral_payments SET refunded=1 WHERE order_id=?', (order_id,))
        if referral['first_order_id'] == order_id:
            first = conn.execute('SELECT amount_kopecks FROM loyalty_adjustments WHERE id=?', ('friend-first:' + friend,)).fetchone()
            if first:
                add_adjustment(conn, 'friend-refund:' + friend, friend, 'referral', -first['amount_kopecks'], 'Возврат первой eSIM', now, order_id=order_id)
        reconcile_reward(conn, referral, now)
    elif order.payment.state == 'captured' and referral['created_at'] <= order.created_at.timestamp() <= referral['expires_at']:
        conn.execute('INSERT OR IGNORE INTO referral_payments VALUES (?,?,?,0)', (order_id, friend, amount_minor(order.payment.amount_minor)))
        payment = conn.execute('SELECT refunded FROM referral_payments WHERE order_id=?', (order_id,)).fetchone()
        if not payment['refunded'] and referral['first_order_id'] is None:
            conn.execute('UPDATE loyalty_referrals SET first_order_id=? WHERE friend_id=?', (order_id, friend))
            add_adjustment(conn, 'friend-first:' + friend, friend, 'referral', amount_minor(order.payment.amount_minor, referral['friend_percent']),
                           'Бонус за первую eSIM по коду друга', now, order_id=order_id)
        reconcile_reward(conn, referral, now)
