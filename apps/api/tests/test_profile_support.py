import sqlite3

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


def test_delete_account_removes_profile_and_revokes_all_sessions(auth_env):
    client, settings, now, outbox, _ = auth_env
    native = login(client, outbox).json()
    now[0] += 60
    web = login(client, outbox, 'web').json()
    headers = {**ORIGIN, 'Authorization': 'Bearer ' + web['access_token']}
    assert client.post('/api/me/profile', headers=headers, json={'display_name': 'Миша'}).status_code == 200
    assert client.post('/api/support/messages', headers=headers, json={'text': 'Сообщение'}).status_code == 201
    assert client.post('/api/me/coverage-subscriptions', headers=headers, json={'country_iso2': 'RU'}).status_code == 200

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
        for table in ('auth_users', 'auth_profiles', 'auth_sessions', 'coverage_subscriptions', 'support_messages'):
            assert db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0

    now[0] += 60
    assert login(client, outbox).json()['user']['id'] != native['user']['id']
