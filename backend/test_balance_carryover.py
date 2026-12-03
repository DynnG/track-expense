from datetime import date, datetime, timezone
from decimal import Decimal
import importlib

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from backend.test_api import app, engine, account, category, transaction, Transaction, clean, close_test_database

api = importlib.import_module('backend.app')


@pytest.fixture(autouse=True)
def fixed_today(monkeypatch):
    monkeypatch.setattr(api, 'financial_today', lambda: date(2027, 1, 3))


def income(client, headers, amount, day, description='Allowance'):
    response = transaction(client, headers, amount, day, type='INCOME', category_id=category(client, 'INCOME'), description=description)
    assert response.status_code == 201, response.text
    return response.json()


def monthly(client, month):
    response = client.get('/api/v1/reports/monthly', params={'month': month})
    assert response.status_code == 200, response.text
    return response.json()


def test_carryover_allowance_empty_months_refresh_and_year_transition():
    with TestClient(app) as client:
        headers = account(client)
        income(client, headers, '5000.00', '2026-11-15')
        assert transaction(client, headers, '3500.00', '2026-11-20').status_code == 201
        nov = monthly(client, '2026-11')
        assert (nov['opening_balance'], nov['income'], nov['available_balance'], nov['expense'], nov['closing_balance']) == ('0.00', '5000.00', '5000.00', '3500.00', '1500.00')
        dec = monthly(client, '2026-12')
        assert (dec['opening_balance'], dec['income'], dec['balance']) == ('1500.00', '0.00', '1500.00')
        income(client, headers, '5000.00', '2026-12-01')
        assert transaction(client, headers, '2000.00', '2026-12-02').status_code == 201
        dec = monthly(client, '2026-12')
        assert (dec['available_balance'], dec['closing_balance'], dec['net_change']) == ('6500.00', '4500.00', '3000.00')
        for month in ['2027-01', '2027-02', '2027-07', '2028-01']:
            report = monthly(client, month)
            assert report['opening_balance'] == report['balance'] == '4500.00'
            assert report['income'] == report['expense'] == '0.00'
        for month in ['2026-11', '2026-12', '2026-11', '2026-12']:
            assert monthly(client, month)['balance'] == ('1500.00' if month.endswith('11') else '4500.00')
        login = client.post('/api/v1/auth/login', json={'email': 'one@example.com', 'password': 'VeryGoodPass123!'})
        assert login.status_code == 200
        assert monthly(client, '2027-01')['balance'] == '4500.00'
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(Transaction)) == 4
        # Charts still represent genuine monthly flows, never carryover income.
        assert sum(Decimal(row['income']) for row in dec['trends']) == Decimal('10000.00')


def test_history_corrections_recompute_all_later_balances_and_tracking_start():
    with TestClient(app) as client:
        headers = account(client)
        received = income(client, headers, '100.00', '2026-01-01')
        spent = transaction(client, headers, '20.00', '2026-01-02').json()
        assert monthly(client, '2026-12')['balance'] == '80.00'  # Outside six-month chart window.
        fields = {key: value for key, value in spent.items() if key != 'id'}
        assert client.patch('/api/v1/transactions/' + spent['id'], headers=headers, json={**fields, 'amount': '30.00'}).status_code == 200
        assert monthly(client, '2026-12')['balance'] == '70.00'
        assert client.delete('/api/v1/transactions/' + spent['id'], headers=headers).status_code == 204
        assert monthly(client, '2026-12')['balance'] == '100.00'
        fields = {key: value for key, value in received.items() if key != 'id'}
        assert client.patch('/api/v1/transactions/' + received['id'], headers=headers, json={**fields, 'amount': '150.25', 'transaction_date': '2026-02-01'}).status_code == 200
        assert monthly(client, '2026-01')['balance'] == '0.00'
        assert monthly(client, '2027-01')['balance'] == '150.25'
        assert client.get('/api/v1/reports/range').json()['tracking_start_date'] == '2026-02-01'
        assert client.delete('/api/v1/transactions/' + received['id'], headers=headers).status_code == 204
        assert monthly(client, '2027-01')['balance'] == '0.00'
        assert client.get('/api/v1/reports/range').json()['tracking_start_date'] is None


def test_zero_negative_precision_and_user_isolation():
    with TestClient(app) as a, TestClient(app) as b:
        headers = account(a)
        income(a, headers, '0.30', '2026-11-15')
        transaction(a, headers, '0.10', '2026-11-16')
        transaction(a, headers, '0.20', '2026-11-17')
        assert monthly(a, '2026-12')['balance'] == '0.00'
        transaction(a, headers, '1.25', '2026-11-18')
        assert monthly(a, '2027-01')['opening_balance'] == '-1.25'
        other = account(b, 'two@example.com')
        income(b, other, '999.00', '2020-01-01')
        assert monthly(a, '2027-01')['balance'] == '-1.25'
        assert monthly(b, '2027-01')['balance'] == '999.00'
        assert a.get('/api/v1/reports/range').json()['tracking_start_date'] == '2026-11-15'


def test_manual_carryover_is_flagged_never_silently_reclassified():
    with TestClient(app) as client:
        headers = account(client)
        income(client, headers, '100.00', '2026-11-01')
        manual = income(client, headers, '100.00', '2026-12-01', 'Remaining balance from last month')
        report = monthly(client, '2026-12')
        assert (report['opening_balance'], report['income'], report['balance']) == ('100.00', '100.00', '200.00')
        assert report['carryover_review']['count'] == 1
        assert report['carryover_review']['amount'] == '100.00'
        assert report['carryover_review']['items'][0] == manual
        assert client.get('/api/v1/transactions/' + manual['id']).json() == manual
        daily = client.get('/api/v1/reports/daily?day=2026-12-01').json()
        assert daily['carryover_review']['items'][0]['id'] == manual['id']
        assert daily['closing_balance'] == report['closing_balance']


def test_tracking_range_clamps_months_and_preserves_zero_spend_days():
    with TestClient(app) as client:
        headers = account(client)
        income(client, headers, '100.00', '2026-11-15')
        assert client.get('/api/v1/reports/range?month=2026-10').json()['range_start'] is None
        november = monthly(client, '2026-11')
        assert [day['date'] for day in november['days']] == [f'2026-11-{number:02}' for number in range(15, 31)]
        december = monthly(client, '2026-12')
        assert len(december['days']) == 31 and all(row['expense'] == '0.00' for row in december['days'])
        january = monthly(client, '2027-01')
        assert [day['date'] for day in january['days']] == ['2027-01-01', '2027-01-02', '2027-01-03']
        assert monthly(client, '2027-02')['days'] == []
        first = client.get('/api/v1/reports/daily?day=2026-11-15').json()
        assert len(first['days']) == 1 and first['previous'] is None
        no_spend = client.get('/api/v1/reports/daily?day=2026-11-16').json()
        assert no_spend['state'] == 'available' and no_spend['expense'] == '0.00'
        assert no_spend['opening_balance'] == no_spend['closing_balance'] == '100.00'
        for day, state in [('2026-11-14', 'before_tracking'), ('2027-01-04', 'future')]:
            result = client.get('/api/v1/reports/daily', params={'day': day}).json()
            assert result['state'] == state and result['days'] == [] and result['previous'] is None
            records = client.get('/api/v1/transactions', params={'day': day, 'month': day[:7]}).json()
            assert records['total'] == 0
            assert len(client.get('/api/v1/reports/export', params={'day': day}).text.strip().splitlines()) == 1


def test_no_records_future_entries_legacy_dates_and_timezone(monkeypatch):
    with TestClient(app) as client:
        headers = account(client)
        assert monthly(client, '2026-12')['days'] == []
        assert client.get('/api/v1/reports/daily?day=2027-01-01').json()['state'] == 'no_records'
        income(client, headers, '10.00', '2027-01-05')
        assert client.get('/api/v1/reports/range').json()['range_start'] is None
        assert client.get('/api/v1/transactions?month=2027-01&day=2027-01-05').json()['items'] == []
        assert len(client.get('/api/v1/reports/export?month=2027-01').text.strip().splitlines()) == 1
        # A malformed legacy date cannot establish a fictitious tracking start.
        user = client.get('/api/v1/auth/me').json()
        with Session(engine) as db:
            db.add(Transaction(user_id=user['id'], category_id=category(client), type='EXPENSE', amount=Decimal('1.00'), transaction_date='2026-02-30', description='Legacy date'))
            db.commit()
        assert client.get('/api/v1/reports/range').json()['tracking_start_date'] == '2027-01-05'
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 11, 30, 16, 1, tzinfo=timezone.utc).astimezone(tz)
    monkeypatch.undo()
    monkeypatch.setattr(api, 'datetime', Clock)
    assert api.financial_today() == date(2026, 12, 1)
