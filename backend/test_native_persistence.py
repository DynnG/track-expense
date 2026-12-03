"""Session regressions. Import fixtures that isolate all tests from user data."""
import time
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from backend.test_api import clean, close_test_database
from backend.app import app, engine, LoginSession, digest, NATIVE_IDLE_SECONDS, NATIVE_MAX_SECONDS

def login(client):
    response = client.post('/api/v1/mobile/auth/register', json={
        'name': 'Persistence test', 'email': 'persist@example.com', 'password': 'VeryGoodPass123!'
    })
    assert response.status_code == 201
    body = response.json()
    assert body['idle_timeout'] == NATIVE_IDLE_SECONDS
    assert body['expires_in'] == NATIVE_MAX_SECONDS
    return body['access_token']

def test_native_session_survives_new_client_and_two_days_idle():
    with TestClient(app) as first:
        token = login(first)
    with Session(engine) as db:
        current = db.get(LoginSession, digest('native:' + token))
        current.created -= 2 * 86400
        current.touched -= 2 * 86400
        db.commit()
    with TestClient(app) as restarted:
        headers = {'Authorization': 'Bearer ' + token}
        assert restarted.get('/api/v1/mobile/auth/me', headers=headers).status_code == 200
        with Session(engine) as db:
            assert db.get(LoginSession, digest('native:' + token)).touched >= int(time.time()) - 5
        assert restarted.post('/api/v1/mobile/auth/logout', headers=headers, json={}).status_code == 204
        assert restarted.get('/api/v1/mobile/auth/me', headers=headers).status_code == 401

def test_operator_cleanup_keeps_valid_native_session(monkeypatch):
    import runpy
    import sys
    with TestClient(app) as client:
        token = login(client)
        with Session(engine) as db:
            current = db.get(LoginSession, digest('native:' + token))
            current.created -= 2 * 86400
            current.touched -= 2 * 86400
            db.commit()
        monkeypatch.setattr(sys, 'argv', ['backend.admin', 'cleanup'])
        runpy.run_module('backend.admin', run_name='__main__')
        assert client.get('/api/v1/mobile/auth/me', headers={'Authorization': 'Bearer ' + token}).status_code == 200

@pytest.mark.parametrize('field,age', [('touched', NATIVE_IDLE_SECONDS), ('created', NATIVE_MAX_SECONDS)])
def test_native_session_still_expires_and_is_removed(field, age):
    with TestClient(app) as client:
        token = login(client)
        with Session(engine) as db:
            current = db.get(LoginSession, digest('native:' + token))
            setattr(current, field, int(time.time()) - age - 1)
            db.commit()
        assert client.get('/api/v1/mobile/auth/me', headers={'Authorization': 'Bearer ' + token}).status_code == 401
        with Session(engine) as db:
            assert db.get(LoginSession, digest('native:' + token)) is None
