"""Account chat with authenticated attachments and read receipts."""

from base64 import b64decode
from binascii import Error as Base64Error
from datetime import datetime, timezone
from hmac import compare_digest
from io import BytesIO
from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.auth import AuthError, bearer, bearer_scheme, check_origin


Sender = Literal['customer', 'operator']
MAX_IMAGE_BYTES = 4 * 1024 * 1024
MAX_IMAGE_BASE64 = ((MAX_IMAGE_BYTES + 2) // 3) * 4
IMAGE_TYPES = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}


class BoundedSupportRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def route(request: Request):
            if request.method != 'POST':
                return await handler(request)
            limit = MAX_IMAGE_BASE64 + 20_000
            length = request.headers.get('content-length', '')
            if length.isdigit() and int(length) > limit:
                raise HTTPException(413, 'Превышен допустимый размер изображения.')
            received = 0

            async def receive():
                nonlocal received
                event = await request.receive()
                received += len(event.get('body', b''))
                if received > limit:
                    raise HTTPException(413, 'Превышен допустимый размер изображения.')
                return event

            return await handler(Request(request.scope, receive=receive))

        return route


class SupportMessageRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    text: str = Field(default='', max_length=2000)
    image_base64: str | None = Field(default=None, min_length=4, max_length=MAX_IMAGE_BASE64)

    @model_validator(mode='after')
    def require_content(self):
        self.text = self.text.strip()
        if not self.text and not self.image_base64:
            raise ValueError('Empty message')
        return self


class SupportReadRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    message_ids: list[UUID] = Field(min_length=1, max_length=100)


class SupportImage(BaseModel):
    mime_type: str
    width: int
    height: int


class SupportMessage(BaseModel):
    id: str
    text: str
    created_at: str
    sender: Sender
    status: Literal['saved'] = 'saved'
    read_at: str | None = None
    image: SupportImage | None = None


class SupportResponse(BaseModel):
    messages: list[SupportMessage]
    operator_connected: bool = False


router = APIRouter(tags=['support'], route_class=BoundedSupportRoute)


def operator_enabled(service):
    token = service.settings.support_operator_token.get_secret_value()
    return len(token) >= 32 and token.isascii() and len(token.split()) == 1 and token == token.strip()


def require_operator(request):
    service = request.app.state.auth
    if not operator_enabled(service):
        raise AuthError(404, 'operator_unavailable', 'Доступ оператора не настроен.')
    token = bearer(request)
    expected = service.settings.support_operator_token.get_secret_value()
    if not token or not compare_digest(token.encode(), expected.encode()):
        raise AuthError(403, 'operator_forbidden', 'Нет доступа к переписке.')


def require_session(request):
    token = bearer(request)
    if not token:
        raise AuthError(401, 'session_expired', 'Войдите по почте ещё раз.')
    return token


def require_account(conn, user_id):
    if conn.execute('SELECT 1 FROM auth_users WHERE id=?', (user_id,)).fetchone() is None:
        raise AuthError(404, 'support_account_not_found', 'Аккаунт не найден.')


def read_history(conn, user_id):
    rows = conn.execute(
        """SELECT m.id,m.text,m.created_at,m.sender,m.read_at,i.mime_type,i.width,i.height
        FROM support_messages m LEFT JOIN support_message_images i ON i.message_id=m.id
        WHERE m.user_id=? ORDER BY m.created_at DESC, m.rowid DESC LIMIT 100""",
        (user_id,),
    ).fetchall()
    return [
        SupportMessage(
            id=row['id'], text=row['text'], created_at=row['created_at'], sender=row['sender'], read_at=row['read_at'],
            image=SupportImage(mime_type=row['mime_type'], width=row['width'], height=row['height']) if row['mime_type'] else None,
        )
        for row in reversed(rows)
    ]


def decode_image(value: str | None) -> tuple[SupportImage, bytes] | None:
    if value is None:
        return None
    try:
        data = b64decode(value, validate=True)
        if 0 < len(data) <= MAX_IMAGE_BYTES:
            with Image.open(BytesIO(data), formats=list(IMAGE_TYPES)) as image:
                width, height = image.size
                if width * height <= 16_000_000 and not getattr(image, 'is_animated', False):
                    image.load()
                    return SupportImage(mime_type=IMAGE_TYPES[image.format], width=width, height=height), data
    except (Base64Error, ValueError, UnidentifiedImageError, OSError, Image.DecompressionBombError):
        pass
    raise AuthError(422, 'invalid_support_image', 'Прикрепите изображение JPEG, PNG или WebP до 4 МБ и 16 мегапикселей.')


def save_message(conn, user_id, body: SupportMessageRequest, sender: Sender, attachment):
    image = attachment[0] if attachment else None
    message = SupportMessage(id=str(uuid4()), text=body.text, created_at=datetime.now(timezone.utc).isoformat(),
                             sender=sender, image=image)
    conn.execute(
        'INSERT INTO support_messages (id,user_id,text,created_at,sender) VALUES (?,?,?,?,?)',
        (message.id, user_id, message.text, message.created_at, message.sender),
    )
    if attachment:
        conn.execute(
            'INSERT INTO support_message_images (message_id,mime_type,width,height,content) VALUES (?,?,?,?,?)',
            (message.id, image.mime_type, image.width, image.height, attachment[1]),
        )
    conn.commit()
    return message


def read_image(conn, user_id, message_id):
    image = conn.execute(
        """SELECT i.mime_type,i.content FROM support_message_images i
        JOIN support_messages m ON m.id=i.message_id WHERE m.user_id=? AND m.id=?""",
        (user_id, str(message_id)),
    ).fetchone()
    if not image:
        raise AuthError(404, 'support_image_not_found', 'Изображение не найдено.')
    return Response(image['content'], media_type=image['mime_type'],
                    headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})


def mark_read(conn, user_id, reader: Sender, body: SupportReadRequest):
    ids = tuple(str(value) for value in dict.fromkeys(body.message_ids))
    placeholders = ','.join('?' for _ in ids)
    conn.execute(
        f"""UPDATE support_messages SET read_at=?
        WHERE user_id=? AND sender<>? AND read_at IS NULL AND id IN ({placeholders})""",
        (datetime.now(timezone.utc).isoformat(), user_id, reader, *ids),
    )
    conn.commit()
    return Response(status_code=204, headers={'Cache-Control': 'no-store'})


@router.get('/api/support/messages', response_model=SupportResponse)
def messages(request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    token = require_session(request)
    service = request.app.state.auth
    with service.db() as conn:
        user = service.account_row(conn, token)
        history = read_history(conn, user['id'])
    response.headers['Cache-Control'] = 'no-store'
    return SupportResponse(messages=history, operator_connected=operator_enabled(service) or (
        service.settings.admin_customer_data_enabled and bool(service.settings.admin_emails)))


@router.post('/api/support/messages', response_model=SupportMessage, status_code=201)
def send(body: SupportMessageRequest, request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    token = require_session(request)
    service = request.app.state.auth
    if body.image_base64 is not None:
        service.me(token)
    attachment = decode_image(body.image_base64)
    with service.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        user = service.account_row(conn, token)
        message = save_message(conn, user['id'], body, 'customer', attachment)
    response.headers['Cache-Control'] = 'no-store'
    return message


@router.post('/api/support/messages/read', status_code=204)
def customer_read(body: SupportReadRequest, request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    token = require_session(request)
    service = request.app.state.auth
    with service.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        user = service.account_row(conn, token)
        return mark_read(conn, user['id'], 'customer', body)


@router.get('/api/support/messages/{message_id}/image', response_class=Response)
def customer_image(message_id: UUID, request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    token = require_session(request)
    service = request.app.state.auth
    with service.db() as conn:
        user = service.account_row(conn, token)
        return read_image(conn, user['id'], message_id)


operator_path = '/api/support/operator/accounts/{account_id}/messages'


@router.get(operator_path, response_model=SupportResponse)
def operator_messages(account_id: UUID, request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    require_operator(request)
    user_id = str(account_id)
    with request.app.state.auth.db() as conn:
        require_account(conn, user_id)
        history = read_history(conn, user_id)
    response.headers['Cache-Control'] = 'no-store'
    return SupportResponse(messages=history, operator_connected=True)


@router.post(operator_path, response_model=SupportMessage, status_code=201)
def operator_reply(account_id: UUID, body: SupportMessageRequest, request: Request, response: Response, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    require_operator(request)
    attachment = decode_image(body.image_base64)
    user_id = str(account_id)
    with request.app.state.auth.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        require_account(conn, user_id)
        message = save_message(conn, user_id, body, 'operator', attachment)
    response.headers['Cache-Control'] = 'no-store'
    return message


@router.post(operator_path + '/read', status_code=204)
def operator_read(account_id: UUID, body: SupportReadRequest, request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    check_origin(request)
    require_operator(request)
    user_id = str(account_id)
    with request.app.state.auth.db() as conn:
        conn.execute('BEGIN IMMEDIATE')
        require_account(conn, user_id)
        return mark_read(conn, user_id, 'operator', body)


@router.get(operator_path + '/{message_id}/image', response_class=Response)
def operator_image(account_id: UUID, message_id: UUID, request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
    require_operator(request)
    with request.app.state.auth.db() as conn:
        return read_image(conn, str(account_id), message_id)
