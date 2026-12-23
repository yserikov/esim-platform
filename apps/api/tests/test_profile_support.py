import sqlite3
from base64 import b64encode
from io import BytesIO

from PIL import Image
from pydantic import SecretStr

from test_auth import ORIGIN, auth_env, login, send
from app.auth import AuthService

def test_profile_is_persisted_and_private(auth_env):
    client, settings, now, outbox, mailer = auth_env
    session = login(client, outbox).json()
    headers = {'Authorization': 'Bearer ' + session['access_token']}
    assert client.post('/api/me/profile', json={'display_name': 'Имя'}).status_code == 401
    response = client.post('/api/me/profile', headers=headers, json={'display_name': '  Миша  ', 'avatar': None})
    assert response.status_code == 200
    assert response.json()['user']['display_name'] == 'Миша'
    assert AuthService(settings, mailer=mailer, clock=lambda: now[0]).me(session['access_token']).display_name == 'Миша'
    assert client.post('/api/me/profile', headers=headers, json={'display_name': ' '}).status_code == 422
    assert client.post('/api/me/profile', headers=headers, json={'display_name': 'Миша', 'avatar': 'https://example.com/a.svg'}).status_code == 422
    assert client.get('/api/me', headers=headers).json()['user']['display_name'] == 'Миша'

def test_support_messages_are_isolated(auth_env):
    client, _, _, outbox, _ = auth_env
    session = login(client, outbox).json()
    headers = {'Authorization': 'Bearer ' + session['access_token']}
    assert client.get('/api/support/messages').status_code == 401
    assert client.post('/api/support/messages', headers=headers, json={'text': ' '}).status_code == 422
    assert client.post('/api/support/messages', headers=headers, json={'text': 'Не работает интернет'}).status_code == 201
    result = client.get('/api/support/messages', headers=headers).json()
    assert len(result['messages']) == 1
    assert result['operator_connected'] is False
    challenge = send(client, 'second@example.com')
    other = client.post('/api/auth/email/verify', json={'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1], 'client': 'native'}).json()
    assert client.get('/api/support/messages', headers={'Authorization': 'Bearer ' + other['access_token']}).json()['messages'] == []


def test_operator_reply_and_legacy_history(auth_env):
    client, settings, _, outbox, _ = auth_env
    with sqlite3.connect(settings.auth_database_path) as db:
        db.execute('CREATE TABLE support_messages (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,text TEXT NOT NULL,created_at TEXT NOT NULL)')
    session = login(client, outbox).json()
    user_id = session['user']['id']
    customer = {'Authorization': 'Bearer ' + session['access_token']}
    path = f'/api/support/operator/accounts/{user_id}/messages'
    with sqlite3.connect(settings.auth_database_path) as db:
        db.execute("INSERT INTO support_messages (id,user_id,text,created_at) VALUES (?,?,?,?)",
                   ('legacy', user_id, 'Старое сообщение', '2020-01-01T10:00:00+00:00'))

    assert client.get(path, headers=customer).status_code == 404
    settings.support_operator_token = SecretStr('local-test-operator-key-' * 2)
    operator = {'Authorization': 'Bearer ' + settings.support_operator_token.get_secret_value()}
    assert client.get(path, headers=customer).status_code == 403
    assert client.get('/api/support/messages', headers=operator).status_code == 401
    assert client.post('/api/support/messages', headers=customer,
                       json={'text': 'Подмена', 'sender': 'operator'}).status_code == 422
    assert client.post('/api/support/messages', headers=customer, json={'text': 'Вопрос'}).json()['sender'] == 'customer'
    operator_history = client.get(path, headers=operator).json()
    assert [entry['sender'] for entry in operator_history['messages']] == ['customer', 'customer']
    assert operator_history['messages'][0]['id'] == 'legacy'
    reply = client.post(path, headers=operator, json={'text': 'Ответ'})
    assert reply.status_code == 201
    assert reply.json()['sender'] == 'operator'
    history = client.get('/api/support/messages', headers=customer).json()
    assert history['operator_connected'] is True
    assert [entry['text'] for entry in history['messages']] == ['Старое сообщение', 'Вопрос', 'Ответ']

    challenge = send(client, 'other-support@example.com')
    other = client.post('/api/auth/email/verify', json={
        'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1], 'client': 'native',
    }).json()
    assert client.get('/api/support/messages', headers={'Authorization': 'Bearer ' + other['access_token']}).json()['messages'] == []


def test_chat_images_and_read_receipts_in_both_directions(auth_env):
    client, settings, _, outbox, _ = auth_env
    settings.support_operator_token = SecretStr('local-test-operator-key-' * 2)
    operator = {'Authorization': 'Bearer ' + settings.support_operator_token.get_secret_value()}
    user = login(client, outbox).json()
    customer = {'Authorization': 'Bearer ' + user['access_token']}
    path = '/api/support/messages'
    operator_path = f"/api/support/operator/accounts/{user['user']['id']}/messages"

    image = BytesIO()
    Image.new('RGB', (32, 24), '#4d5cff').save(image, 'PNG')
    encoded = b64encode(image.getvalue()).decode()
    assert client.post(path, headers=customer, json={'image_base64': 'YWJjZA=='}).status_code == 422
    # No Content-Length is needed to enforce the upload limit.
    oversize = client.post(path, headers={**customer, 'Content-Type': 'application/json'},
                           content=iter([b' ' * 1_000_000] * 6))
    assert oversize.status_code == 413
    sent = client.post(path, headers=customer, json={'image_base64': encoded}).json()
    assert sent['text'] == ''
    assert sent['image'] == {'mime_type': 'image/png', 'width': 32, 'height': 24}
    assert sent['read_at'] is None

    customer_file = f"{path}/{sent['id']}/image"
    operator_file = f"{operator_path}/{sent['id']}/image"
    assert client.get(customer_file).status_code == 401
    assert client.get(operator_file, headers=customer).status_code == 403
    assert client.get(operator_file, headers=operator).content == image.getvalue()
    assert client.get(customer_file, headers=customer).headers['Cache-Control'] == 'private, no-store'
    assert client.post(path + '/read', headers=customer, json={'message_ids': [sent['id']]}).status_code == 204
    assert client.get(path, headers=customer).json()['messages'][0]['read_at'] is None
    assert client.post(operator_path + '/read', headers=operator, json={'message_ids': [sent['id']]}).status_code == 204
    read_at = client.get(path, headers=customer).json()['messages'][0]['read_at']
    assert read_at
    assert client.post(operator_path + '/read', headers=operator, json={'message_ids': [sent['id']]}).status_code == 204
    assert client.get(path, headers=customer).json()['messages'][0]['read_at'] == read_at

    reply = client.post(operator_path, headers=operator, json={'text': 'Ответ', 'image_base64': encoded}).json()
    assert client.get(f"{path}/{reply['id']}/image", headers=customer).content == image.getvalue()
    challenge = send(client, 'other-chat@example.com')
    other = client.post('/api/auth/email/verify', json={
        'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1], 'client': 'native',
    }).json()
    other_headers = {'Authorization': 'Bearer ' + other['access_token']}
    assert client.get(customer_file, headers=other_headers).status_code == 404
    assert client.post(path + '/read', headers=other_headers, json={'message_ids': [reply['id']]}).status_code == 204
    assert client.get(operator_path, headers=operator).json()['messages'][-1]['read_at'] is None
    assert client.post(path + '/read', headers=customer, json={'message_ids': [reply['id']]}).status_code == 204
    assert client.get(operator_path, headers=operator).json()['messages'][-1]['read_at']

    assert client.delete('/api/me', headers=customer).status_code == 204
    with sqlite3.connect(settings.auth_database_path) as db:
        assert db.execute('SELECT COUNT(*) FROM support_message_images').fetchone()[0] == 0


def test_admin_chat_receives_and_sends_images(auth_env):
    client, settings, _, outbox, _ = auth_env
    settings.admin_emails = {'admin@example.com'}
    settings.admin_origins = ['http://testserver']
    settings.admin_customer_data_enabled = True
    customer = login(client, outbox).json()
    customer_headers = {'Authorization': 'Bearer ' + customer['access_token']}
    user_id = customer['user']['id']
    path = '/api/support/messages'
    admin_path = f'/api/admin/users/{user_id}/support'
    image = BytesIO()
    Image.new('RGB', (32, 24), '#4d5cff').save(image, 'PNG')
    encoded = b64encode(image.getvalue()).decode()
    sent = client.post(path, headers=customer_headers, json={'image_base64': encoded}).json()
    admin_image = f"{admin_path}/{sent['id']}/image"
    assert client.get(admin_image, headers=customer_headers).status_code == 401
    origin = {'Origin': 'http://testserver'}
    challenge = client.post('/api/admin/auth/email/send-code', headers=origin, json={'email': 'admin@example.com'}).json()
    assert client.post('/api/admin/auth/email/verify', headers=origin, json={
        'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1],
    }).status_code == 200
    assert client.get('/api/admin/overview').json()['support_waiting'] == 1
    history = client.get(admin_path).json()['data']
    assert history[0]['image'] == {'mime_type': 'image/png', 'width': 32, 'height': 24}
    response = client.get(admin_image)
    assert response.content == image.getvalue()
    assert response.headers['Content-Type'] == 'image/png'
    assert response.headers['Cache-Control'] == 'private, no-store'
    assert client.post(admin_path, headers=origin, json={'image_base64': 'YWJjZA=='}).status_code == 422
    assert client.post(admin_path, headers=origin, json={'text': ' '}).status_code == 422
    oversize = client.post(admin_path, headers={**origin, 'Content-Type': 'application/json'},
                           content=iter([b' ' * 1_000_000] * 6))
    assert oversize.status_code == 413
    reply = client.post(admin_path, headers=origin, json={'image_base64': encoded})
    assert reply.status_code == 201, reply.text
    assert reply.json()['sender'] == 'operator'
    assert reply.json()['text'] == ''
    assert client.get('/api/admin/overview').json()['support_waiting'] == 0
    history = client.get(path, headers=customer_headers).json()['messages']
    assert history[-1]['id'] == reply.json()['id']
    assert history[-1]['image'] == sent['image']
    assert client.get(f"{path}/{reply.json()['id']}/image", headers=customer_headers).content == image.getvalue()
    challenge = send(client, 'other-admin-chat@example.com')
    other = client.post('/api/auth/email/verify', json={
        'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1], 'client': 'native',
    }).json()
    other_headers = {'Authorization': 'Bearer ' + other['access_token']}
    assert client.get(f"{path}/{reply.json()['id']}/image", headers=other_headers).status_code == 404
    assert client.get(f"/api/admin/users/{other['user']['id']}/support/{sent['id']}/image").status_code == 404


def test_notification_preferences_defaults_updates_and_account_isolation(auth_env):
    client, _, _, outbox, _ = auth_env
    session = login(client, outbox).json()
    headers = {'Authorization': 'Bearer ' + session['access_token']}
    path = '/api/me/notification-preferences'
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers).json() == {'essential': True, 'marketing': False}
    assert client.post(path, headers=headers, json={'category': 'marketing', 'enabled': 'true'}).status_code == 422
    assert client.post(path, headers={**headers, 'Origin': 'https://other.example'},
                       json={'category': 'marketing', 'enabled': True}).status_code == 403
    assert client.post(path, headers=headers, json={'category': 'essential', 'enabled': False}).json() == {
        'essential': False, 'marketing': False,
    }
    assert client.post(path, headers=headers, json={'category': 'marketing', 'enabled': True}).json() == {
        'essential': False, 'marketing': True,
    }
    assert client.get(path, headers=headers).json() == {'essential': False, 'marketing': True}

    challenge = send(client, 'second@example.com')
    other = client.post('/api/auth/email/verify', json={
        'challenge_id': challenge['challenge_id'], 'code': outbox[-1][1], 'client': 'native',
    }).json()
    assert client.get(path, headers={'Authorization': 'Bearer ' + other['access_token']}).json() == {
        'essential': True, 'marketing': False,
    }


def test_delete_account_removes_profile_and_revokes_all_sessions(auth_env):
    client, settings, now, outbox, _ = auth_env
    native = login(client, outbox).json()
    now[0] += 60
    web = login(client, outbox, 'web').json()
    headers = {**ORIGIN, 'Authorization': 'Bearer ' + web['access_token']}
    assert client.post('/api/me/profile', headers=headers, json={'display_name': 'Миша'}).status_code == 200
    assert client.post('/api/support/messages', headers=headers, json={'text': 'Сообщение'}).status_code == 201
    assert client.post('/api/me/coverage-subscriptions', headers=headers, json={'country_iso2': 'RU'}).status_code == 200
    assert client.post('/api/me/notification-preferences', headers=headers,
                       json={'category': 'marketing', 'enabled': True}).status_code == 200

    now[0] += 60
    challenge = send(client)
    old_code = outbox[-1][1]
    preflight = client.options('/api/me', headers={**ORIGIN, 'Access-Control-Request-Method': 'DELETE',
                                                   'Access-Control-Request-Headers': 'Authorization'})
    assert preflight.status_code == 200
    assert client.delete('/api/me', headers=ORIGIN).status_code == 401
    assert client.delete('/api/me', headers={**headers, 'Origin': 'https://other.example'}).status_code == 403
    deleted = client.delete('/api/me', headers=headers)
    assert deleted.status_code == 204
    assert client.cookies.get('tursim_refresh') is None
    assert client.get('/api/me', headers=headers).status_code == 401
    assert client.post('/api/auth/refresh', json={'client': 'native', 'refresh_token': native['refresh_token']}).status_code == 401
    assert client.post('/api/auth/email/verify', json={
        'challenge_id': challenge['challenge_id'], 'code': old_code, 'client': 'native',
    }).status_code == 400
    with sqlite3.connect(settings.auth_database_path) as db:
        for table in ('auth_users', 'auth_profiles', 'auth_sessions', 'coverage_subscriptions', 'support_messages',
                      'notification_preferences'):
            assert db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0

    now[0] += 60
    assert login(client, outbox).json()['user']['id'] != native['user']['id']
