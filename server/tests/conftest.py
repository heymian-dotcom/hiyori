"""All network tests stay in-process or on a deliberately named local emulator."""

import os
import re
import secrets
import socket
from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest

from coach.api import create_app
from coach.contracts import VERSION
from coach.demo import Demo
from coach.ledger import Ledger, MemoryStore, new_secret
from coach.settings import Limits, Settings

PAGES = "https://heymian-dotcom.github.io"
LOCAL = "http://127.0.0.1:5173"
API = "https://hiyori.invalid"


@pytest.fixture(autouse=True)
def isolate(monkeypatch):
    for name in list(os.environ):
        if name.startswith(("COACH_", "OPENAI_", "GOOGLE_", "FIRESTORE_")):
            monkeypatch.delenv(name)
    original = socket.socket.connect

    def local_only(s, address):
        if s.family in (socket.AF_INET, socket.AF_INET6) and address[0] not in {"127.0.0.1", "::1"}:
            raise AssertionError("Nonlocal network disabled in tests")
        return original(s, address)

    monkeypatch.setattr(socket.socket, "connect", local_only)

    async def fail_http(*args):
        raise AssertionError("Unexpected HTTP transport")

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", fail_http)


def request_id(when=None):
    milliseconds = int((when or datetime.now(UTC)).timestamp() * 1000)
    return str(UUID(f"{milliseconds:012x}7" + uuid4().hex[13:]))


def task(key="phone-aoki-1", answer="日本時間の午後四時までにお願いします。", **changes):
    return {
        "exercise_id": key,
        "catalog_version": VERSION,
        "level": "N3",
        "answer_ja": answer,
        "request_id": request_id(),
        **changes,
    }


def web(app, origin=PAGES, base_url=API):
    return httpx.AsyncClient(
        base_url=base_url,
        transport=httpx.ASGITransport(app=app),
        headers={"Origin": origin} if origin else {},
    )


def auth(token):
    return {"Authorization": "Bearer " + token}


async def sign_in(client, code):
    response = await client.post("/v1/login", json={"code": code})
    assert response.status_code == 200
    return response.json()["token"]


class Clock:
    def __init__(self):
        self.now = datetime.now(UTC).replace(hour=15, minute=59, second=30, microsecond=0)

    def __call__(self):
        return self.now


class Counter(Demo):
    def __init__(self):
        super().__init__("normal")
        self.calls = 0

    async def generate(self, prepared, usage):
        self.calls += 1
        return await super().generate(prepared, usage)

    async def close(self):
        pass


def configured(limits=None, **changes):
    return Settings(
        mode="live",
        origin=PAGES,
        limits=limits or Limits(),
        model="test-structured",
        api_key=secrets.token_urlsafe(40),
        openai_project="proj_mock",
        **changes,
    )


def build(provider=None, store=None, limits=None, clock=None, config=None):
    config = config or configured(limits)
    store = store or MemoryStore()
    clock = clock or Clock()
    ledger = Ledger(store, config.limits, clock)
    code = new_secret()
    ledger.register(code)
    provider = provider or Counter()
    app = create_app(config, ledger=ledger, provider=provider, legacy_codes=True)
    return SimpleNamespace(
        config=config, store=store, app=app, ledger=ledger, code=code, provider=provider, clock=clock
    )


@pytest.fixture
def service():
    return build()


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
