"""Admin views and mutations for the real bonus ledger and referral program."""
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID
import json

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from app.admin_auth import AdminSession, require_admin
from app.admin_data import AdminUser, order_users
from app.auth import AuthError
from app.loyalty import ManualBonusRequest, ProgramSettings, add_adjustment, available, iso, reconcile_reward, referral_spent, settings

router = APIRouter(prefix='/api/admin', tags=['admin-loyalty'], dependencies=[Depends(require_admin)])


class BonusOperation(BaseModel):
    id: str
    user: AdminUser
    kind: Literal['cashback', 'referral', 'manual']
    amount_kopecks: int
    status: Literal['pending', 'settled', 'cancelled', 'spent']
    reason: str
    esim: str | None = None
    order_id: str | None = None
    occurred_at: datetime


class AdminSavings(BaseModel):
    data: list[BonusOperation]
    users: list[AdminUser]
    balances: dict[str, int]
    enabled: bool


class AdminFriend(BaseModel):
    inviter: AdminUser
    friend: AdminUser
    created_at: datetime
    expires_at: datetime
    spent_kopecks: int
    goal_rub: int
    reward_bonuses: int
    status: Literal['saving', 'review', 'settled', 'expired']
    review_required: bool


class AdminFriends(BaseModel):
    data: list[AdminFriend]
    program: ProgramSettings


@router.get('/program-settings', response_model=ProgramSettings)
def program_settings(request: Request):
    order_users(request)
    with request.app.state.orders.store.db() as conn:
        return settings(conn)


@router.put('/program-settings', response_model=ProgramSettings)
def update_program(body: ProgramSettings, request: Request):
    order_users(request)
    with request.app.state.orders.store.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        conn.execute('''UPDATE loyalty_settings SET cashback_percent=?,friend_percent=?,referral_reward=?,referral_goal=?,referral_months=?,review_limit=? WHERE id=1''',
                     (body.cashback_percent, body.friend_percent, body.referral_reward, body.referral_goal, body.referral_months, body.review_limit))
        conn.commit()
    return body


@router.get('/savings', response_model=AdminSavings)
def admin_savings(request: Request, user_id: UUID | None = None):
    users = order_users(request, user_id)
    accounts = {str(user.id): user for user in users}
    service = request.app.state.orders
    with service.store.db() as conn:
        conn.execute('BEGIN')
        rows = conn.execute('''SELECT e.*,o.user_id,q.snapshot FROM savings_cashback_entries e
            JOIN owned_orders o ON o.id=e.order_id LEFT JOIN checkout_attempts a ON a.provider_order_id=o.id
            LEFT JOIN checkout_quotes q ON q.id=a.quote_id
            WHERE (? IS NULL OR o.user_id=?) AND (e.kind<>'pending' OR NOT EXISTS(
                SELECT 1 FROM savings_cashback_entries newer WHERE newer.order_id=e.order_id AND newer.kind IN ('settled','cancelled','refunded')))
            ORDER BY e.occurred_at DESC''', (str(user_id) if user_id else None, str(user_id) if user_id else None)).fetchall()
        adjustments = conn.execute('SELECT * FROM loyalty_adjustments WHERE ? IS NULL OR user_id=?',
            (str(user_id) if user_id else None,str(user_id) if user_id else None)).fetchall()
        balances = {key: max(0, available(conn, key)) for key in accounts}
    data = []
    for row in rows:
        if row['user_id'] not in accounts:
            continue
        kind = row['kind']
        esim = None
        if row['snapshot']:
            snapshot = json.loads(row['snapshot'])
            esim = snapshot.get('country', {}).get('display_name')
        data.append(BonusOperation(id=f"{row['order_id']}:{kind}", user=accounts[row['user_id']], kind='cashback',
            amount_kopecks=(-1 if kind == 'refunded' else 1)*row['amount_kopecks'],
            status='cancelled' if kind in ('cancelled','refunded') else kind,
            reason='Возврат заказа' if kind in ('cancelled','refunded') else 'Бонусы за покупку eSIM',
            order_id=row['order_id'], esim=esim, occurred_at=row['occurred_at']))
    for row in adjustments:
        if row['user_id'] not in accounts:
            continue
        data.append(BonusOperation(id=row['id'], user=accounts[row['user_id']], kind=row['kind'],
            amount_kopecks=row['amount_kopecks'], status='settled' if row['amount_kopecks']>=0 else 'cancelled' if row['kind']=='referral' else 'spent',
            reason=row['reason'], order_id=row['order_id'], occurred_at=row['occurred_at']))
    data.sort(key=lambda item: (item.occurred_at,item.id), reverse=True)
    return AdminSavings(data=data, users=users, balances=balances, enabled=service.cashback is not None)


@router.post('/savings/adjust', response_model=AdminSavings)
def manual_bonus(body: ManualBonusRequest, request: Request, admin: AdminSession = Depends(require_admin)):
    order_users(request, body.user_id)
    service = request.app.state.orders
    if not service.cashback:
        raise AuthError(503, 'savings_unavailable', 'Программа бонусов пока недоступна.')
    reason = body.reason.strip()
    if not reason or not body.amount_kopecks:
        raise AuthError(422, 'bonus_invalid', 'Укажите сумму и основание операции.')
    user_id = str(body.user_id)
    key = 'manual:' + str(body.id)
    with service.store.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        existing = conn.execute('SELECT * FROM loyalty_adjustments WHERE id=?', (key,)).fetchone()
        if existing:
            if existing['amount_kopecks'] != body.amount_kopecks or existing['user_id'] != user_id or existing['reason'] != reason:
                raise AuthError(409, 'bonus_conflict', 'Операция с таким идентификатором уже существует.')
        else:
            if body.amount_kopecks < 0 and available(conn,user_id) + body.amount_kopecks < 0:
                raise AuthError(409, 'bonus_insufficient', 'Недостаточно бонусов для списания.')
            add_adjustment(conn,key,user_id,'manual',body.amount_kopecks,reason,int(service.clock()),admin.email)
        conn.commit()
    return admin_savings(request, body.user_id)


@router.get('/friends', response_model=AdminFriends)
def admin_friends(request: Request):
    accounts = {str(user.id): user for user in order_users(request)}
    service = request.app.state.orders
    now = int(service.clock())
    data = []
    with service.store.db() as conn:
        conn.execute('BEGIN')
        program = settings(conn)
        for row in conn.execute('SELECT * FROM loyalty_referrals ORDER BY created_at DESC'):
            if row['friend_id'] not in accounts or row['inviter_id'] not in accounts:
                continue
            spent = referral_spent(conn, row['friend_id'])
            status = 'settled' if row['reward_active'] else 'review' if row['review_required'] and spent >= row['goal']*100 else 'expired' if row['expires_at'] < now else 'saving'
            data.append(AdminFriend(inviter=accounts[row['inviter_id']], friend=accounts[row['friend_id']],
                created_at=iso(row['created_at']), expires_at=iso(row['expires_at']), spent_kopecks=spent,
                goal_rub=row['goal'], reward_bonuses=row['reward'], status=status, review_required=bool(row['review_required'])))
    return AdminFriends(data=data, program=program)


@router.post('/friends/{friend_id}/approve', response_model=AdminFriends)
def approve_friend(friend_id: UUID, request: Request):
    order_users(request, friend_id)
    service = request.app.state.orders
    if not service.cashback:
        raise AuthError(503, 'savings_unavailable', 'Программа бонусов пока недоступна.')
    with service.store.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row = conn.execute('SELECT * FROM loyalty_referrals WHERE friend_id=?', (str(friend_id),)).fetchone()
        if not row:
            raise AuthError(404, 'referral_not_found', 'Приглашение не найдено.')
        conn.execute('UPDATE loyalty_referrals SET review_required=0 WHERE friend_id=?', (str(friend_id),))
        row = conn.execute('SELECT * FROM loyalty_referrals WHERE friend_id=?', (str(friend_id),)).fetchone()
        reconcile_reward(conn,row,int(service.clock()))
        conn.commit()
    return admin_friends(request)
