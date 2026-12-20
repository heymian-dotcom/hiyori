"""Run in memory by default. Set HIYORI_TEST_EMULATOR=127.0.0.1:8937 to repeat on local Firestore."""

import asyncio
import os
import re
from datetime import timedelta
from uuid import uuid4

import pytest
from conftest import Clock, auth, build, request_id, sign_in, task, web

from coach.contracts import Problem
from coach.ledger import Ledger, MemoryStore, new_secret
from coach.settings import Limits

EMULATOR = os.getenv("HIYORI_TEST_EMULATOR")


@pytest.fixture(params=["memory", "firestore"] if EMULATOR else ["memory"])
def stores(request, monkeypatch):
    if request.param == "memory":
        shared = MemoryStore()
        yield shared, shared
        return

    if not re.fullmatch(r"127\.0\.0\.1:[0-9]{1,5}", EMULATOR):
        pytest.fail("Only a loopback Firestore emulator is allowed")
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", EMULATOR)
    from google.auth.credentials import AnonymousCredentials
    from google.cloud import firestore

    from coach.firestore import Firestore

    name = "hiyori-coach-" + uuid4().hex[:12]
    clients = [
        firestore.Client(project="demo-hiyori", credentials=AnonymousCredentials(), database=name)
        for _ in range(2)
    ]
    stores = tuple(Firestore(client) for client in clients)
    stores[0].run(lambda tx: tx.set("config/coach", {"enabled": True}))
    yield stores
    for client in clients:
        client.close()


async def test_two_services_two_tokens_one_uuid_even_after_midnight(stores):
    clock = Clock()
    s1, s2 = (build(store=store, clock=clock) for store in stores)
    data = task()
    async with web(s1.app) as a, web(s2.app) as b:
        one = await sign_in(a, s1.code)
        two = await sign_in(b, s1.code)
        first, second = await asyncio.gather(
            a.post("/v1/coach", headers=auth(one), json=data),
            b.post("/v1/coach", headers=auth(two), json=data),
        )
        assert sorted([first.status_code, second.status_code]) == [200, 409]
        assert s1.ledger.balance(one) == s2.ledger.balance(two) == 19
        clock.now += timedelta(seconds=31)  # crosses midnight Hong Kong time
        assert s1.ledger.balance(two) == 20
        retry = await b.post("/v1/coach", headers=auth(two), json={**data, "answer_ja": "別の回答です。"})
        assert retry.status_code == 409
        assert s1.provider.calls + s2.provider.calls == 1
        other = await sign_in(b, s2.code)
        assert (await b.post("/v1/coach", headers=auth(other), json=data)).status_code == 200
        assert s1.ledger.balance(one) == 20 and s2.ledger.balance(other) == 19


@pytest.mark.parametrize("global_cap", [False, True])
async def test_last_slot_reserved_atomically(stores, global_cap):
    limits = Limits(total_daily=1) if global_cap else Limits(daily=1)
    a, b = (build(store=store, limits=limits) for store in stores)
    one = a.ledger.login(a.code)["token"]
    two = b.ledger.login(b.code if global_cap else a.code)["token"]
    async with web(a.app) as x, web(b.app) as y:
        responses = await asyncio.gather(
            x.post("/v1/coach", headers=auth(one), json=task()),
            y.post("/v1/coach", headers=auth(two), json=task()),
        )
        assert sorted(r.status_code for r in responses) == [200, 429]
        assert a.provider.calls + b.provider.calls == 1
        assert a.ledger.balance(one) == b.ledger.balance(two) == 0
        assert next(r.json()["code"] for r in responses if r.status_code == 429) == "daily_limit"


def test_sliding_limits_and_global_switch(stores):
    clock = Clock()
    limits = Limits(per_minute=1, total_per_minute=2)
    services = [Ledger(x, limits, clock) for x in stores]
    a, b = services
    tokens = []
    for _ in range(3):
        code = new_secret()
        a.register(code)
        tokens.append(b.login(code)["token"])
    a.reserve(tokens[0], request_id())
    clock.now += timedelta(seconds=31)
    with pytest.raises(Problem, match="minute_limit"):
        b.reserve(tokens[0], request_id())
    b.reserve(tokens[1], request_id())
    with pytest.raises(Problem, match="minute_limit"):
        a.reserve(tokens[2], request_id())
    assert b.balance(tokens[2]) == 20
    clock.now += timedelta(seconds=30)
    b.reserve(tokens[2], request_id())
    assert b.balance(tokens[2]) == 19
    a.store.run(lambda tx: tx.set("config/coach", {"enabled": False}))
    with pytest.raises(Problem, match="disabled"):
        b.reserve(tokens[0], request_id())
    a.store.run(lambda tx: tx.delete("config/coach"))
    with pytest.raises(Problem, match="disabled"):
        b.reserve(tokens[0], request_id())


def test_logout_code_revocation_and_expiry_cross_instances(stores):
    clock = Clock()
    a, b = (Ledger(s, Limits(), clock) for s in stores)
    code = new_secret()
    a.register(code)
    one, two, three = [a.login(code)["token"] for _ in range(3)]
    b.logout(one)
    with pytest.raises(Problem, match="session_expired"):
        a.reserve(one, request_id())
    assert b.balance(two) == 20
    a.revoke(code)
    with pytest.raises(Problem, match="invalid_code"):
        b.login(code)
    for token in (two, three):
        with pytest.raises(Problem, match="session_expired"):
            b.reserve(token, request_id())
    other = new_secret()
    b.register(other)
    token = a.login(other)["token"]
    clock.now += timedelta(seconds=1800)
    with pytest.raises(Problem, match="session_expired"):
        b.reserve(token, request_id())


def test_defaults_and_anonymous_expiring_rows():
    s = build()
    assert s.config.limits.daily == 20 and s.config.limits.total_daily == 40
    first = s.ledger.login(s.code)["token"]
    second_code = new_secret()
    s.ledger.register(second_code)
    second = s.ledger.login(second_code)["token"]
    third_code = new_secret()
    s.ledger.register(third_code)
    third = s.ledger.login(third_code)["token"]
    s.clock.now += timedelta(minutes=1)
    for _ in range(5):
        for _ in range(4):
            for token in (first, second):
                key, _ = s.ledger.reserve(token, request_id())
                s.ledger.finish(key, "ok", 41, {"input_tokens": 101, "output_tokens": 12, "ignored": "x"})
        s.clock.now += timedelta(minutes=1)
    for token in (first, second, third):
        with pytest.raises(Problem, match="daily_limit"):
            s.ledger.reserve(token, request_id())
    for key, doc in s.store.docs.items():
        if not key.startswith(("codes/", "config/")):
            assert "expires_at" in doc
        if key.startswith("requests/"):
            assert set(doc) == {
                "status",
                "elapsed_ms",
                "input_tokens",
                "output_tokens",
                "started_at",
                "expires_at",
            }
    assert all(
        secret not in str(s.store.docs) for secret in (first, second, third, s.code, second_code, third_code)
    )


@pytest.mark.parametrize("committed", [False, True])
async def test_unknown_transaction_outcome_never_starts_or_repeats_a_model_call(committed):
    class Ambiguous(MemoryStore):
        lost = False

        def run(self, op):
            if op.__name__ == "take" and not self.lost:
                self.lost = True
                if committed:
                    super().run(op)
                raise TimeoutError
            return super().run(op)

    s = build(store=Ambiguous())
    async with web(s.app) as client:
        token = await sign_in(client, s.code)
        r = await client.post("/v1/coach", headers=auth(token), json=task())
        assert r.status_code == (409 if committed else 503)
        assert s.ledger.balance(token) == (19 if committed else 20)
        assert s.provider.calls == 0


def test_long_expired_replay_is_rejected_even_after_ttl_deletion():
    s = build()
    now = s.clock.now
    original = request_id(now)
    token = s.ledger.login(s.code)["token"]
    key, _ = s.ledger.reserve(token, original)
    s.clock.now += timedelta(days=8)
    s.store.run(lambda tx: tx.delete(key))
    fresh = s.ledger.login(s.code)["token"]
    for stale in (original, request_id(s.clock.now + timedelta(days=2))):
        with pytest.raises(Problem, match="request_expired"):
            s.ledger.reserve(fresh, stale)
    assert s.ledger.balance(fresh) == 20


def test_operator_totals_by_hong_kong_date_without_answers(stores):
    from coach.admin import summarize, usage
    from coach.ledger import HK

    service = build(store=stores[0])
    token = service.ledger.login(service.code)["token"]
    day = service.clock.now.astimezone(HK).date()
    first, _ = service.ledger.reserve(token, request_id())
    service.ledger.finish(first, "ok", 90, {"input_tokens": 420, "output_tokens": 72})
    service.clock.now += timedelta(minutes=1)
    second, _ = service.ledger.reserve(token, request_id())
    service.ledger.finish(second, "timeout", 500, {})

    def report(date):
        if isinstance(stores[1], MemoryStore):
            rows = [
                v
                for k, v in stores[1].docs.items()
                if k.startswith("requests/") and v["started_at"].astimezone(HK).date() == date
            ]
            return summarize(rows, date)
        return usage(stores[1].client, date)

    a = report(day)
    b = report(day + timedelta(days=1))
    assert a["statuses"] == {"ok": 1}
    assert a["totals"] == {
        "reservations": 1,
        "with_token_counts": 1,
        "input_tokens": 420,
        "output_tokens": 72,
        "elapsed_ms": 90,
    }
    assert b["statuses"] == {"timeout": 1} and b["totals"]["with_token_counts"] == 0


def test_only_definite_firestore_read_aborts_get_a_fresh_transaction(monkeypatch):
    from unittest.mock import Mock

    from google.api_core.exceptions import Aborted, DeadlineExceeded
    from google.cloud import firestore

    from coach.firestore import Firestore

    store = Firestore(Mock())
    wrapped = Mock(side_effect=[Aborted("aborted on read"), 123])
    monkeypatch.setattr(firestore, "transactional", lambda _: wrapped)
    assert store.run(lambda _: 123) == 123
    assert wrapped.call_count == 2
    wrapped.reset_mock()
    wrapped.side_effect = DeadlineExceeded("unknown commit outcome")
    with pytest.raises(DeadlineExceeded):
        store.run(lambda _: 456)
    assert wrapped.call_count == 1
