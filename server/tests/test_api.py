import asyncio
from datetime import timedelta

import pytest
from conftest import LOCAL, PAGES, auth, build, sign_in, task, web

from coach.api import create_app
from coach.ledger import new_secret
from coach.settings import Limits, Settings


async def test_closed_by_default_even_with_unrelated_provider_env(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", new_secret())
    monkeypatch.setenv("OPENAI_MODEL", "irrelevant")
    assert Settings.from_env() == Settings()
    async with web(create_app()) as client:
        assert (await client.get("/healthz")).json() == {"status": "ok", "mode": "off"}
        assert (await client.post("/v1/login", json={})).status_code == 503
        assert (await client.post("/v1/coach", json=task())).status_code == 503
        for url in ("/openapi.json", "/docs", "/api/calls", "/v1/demo"):
            assert (await client.get(url)).status_code == 404


@pytest.mark.parametrize(
    "bad",
    [
        {"OPENAI_API_KEY": ""},
        {"OPENAI_MODEL": ""},
        {"COACH_DATABASE": "(default)"},
        {"COACH_ORIGIN": PAGES + "/hiyori"},
        {"COACH_ORIGIN": "*"},
        {"COACH_ORIGIN": LOCAL},
        {"COACH_DATABASE": "other"},
        {"COACH_DAILY": "0"},
        {"COACH_QUOTA": "unlimted"},
        {"COACH_PROJECT": ""},
        {"COACH_SESSION_SECONDS": "99999"},
        {"FIRESTORE_EMULATOR_HOST": "127.0.0.1:8937"},
        {"OPENAI_BASE_URL": "https://untrusted.invalid"},
        {"OPENAI_CUSTOM_HEADERS": "x:1"},
        {"OPENAI_LOG": "debug"},
    ],
)
def test_live_must_be_explicit_and_complete(monkeypatch, bad):
    key = new_secret()
    conf = {
        "COACH_MODE": "live",
        "COACH_PROJECT": "hiyori-demo",
        "COACH_DATABASE": "hiyori-coach",
        "OPENAI_API_KEY": key,
        "OPENAI_MODEL": "test-model",
        "COACH_ORIGIN": PAGES,
    }
    for k, v in conf.items():
        monkeypatch.setenv(k, v)
    assert Settings.from_env().mode == "off"
    monkeypatch.setenv("COACH_ENABLE_LIVE", "yes")
    cfg = Settings.from_env()
    assert cfg.mode == "live" and key not in repr(cfg)
    assert not cfg.limits.unlimited
    monkeypatch.setenv("COACH_QUOTA", "unlimited")
    assert Settings.from_env().limits.unlimited
    monkeypatch.delenv("COACH_QUOTA")
    for k, v in bad.items():
        monkeypatch.setenv(k, v)
    with pytest.raises(RuntimeError):
        Settings.from_env()


async def test_mock_loopback_only_has_no_live_login(monkeypatch):
    monkeypatch.setenv("COACH_MODE", "mock")
    monkeypatch.setenv("COACH_MOCK_ORIGIN", PAGES)
    with pytest.raises(RuntimeError):
        Settings.from_env()
    monkeypatch.delenv("COACH_MOCK_ORIGIN")
    cfg = Settings.from_env()
    assert cfg.api_key == cfg.model == cfg.project == ""
    app = create_app(cfg)
    async with web(app, origin=PAGES) as client:
        assert (await client.post("/v1/demo", json={})).status_code == 403
    async with web(app, origin=LOCAL) as client:
        assert (await client.post("/v1/login", json={})).status_code == 404
        assert (await client.post("/v1/demo", json={"name": "Iris"})).status_code == 422
        r = await client.post("/v1/demo", json={})
        headers = auth(r.json()["token"])
        for scenario, status in [
            ("unavailable", 503),
            ("expired", 401),
            ("quota", 429),
            ("version", 409),
            ("duplicate", 409),
            ("timeout", 504),
            ("invalid", 502),
            ("normal", 200),
        ]:
            response = await client.post(
                "/v1/coach", headers={**headers, "X-Hiyori-Demo": scenario}, json=task()
            )
            assert response.status_code == status
            assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    "origin", [None, "null", LOCAL, PAGES + "/hiyori", PAGES + ".invalid", "https://example.invalid"]
)
async def test_wrong_origin_is_blocked_independently_of_browser_cors(service, origin):
    token = service.ledger.login(service.code)["token"]
    async with web(service.app, origin) as client:
        for endpoint, data in [("login", {"code": service.code}), ("logout", {}), ("coach", task())]:
            response = await client.post("/v1/" + endpoint, headers=auth(token), json=data)
            assert response.status_code == 403 and response.json() == {"code": "origin_denied"}
            assert "access-control-allow-origin" not in response.headers
        preflight = await client.options("/v1/coach", headers={"Access-Control-Request-Method": "POST"})
        assert preflight.status_code in {400, 405} and "access-control-allow-origin" not in preflight.headers
        assert service.ledger.balance(token) == 20
        assert service.provider.calls == 0


async def test_live_must_use_https_and_separate_authorization(service):
    async with web(service.app, base_url="http://hiyori.invalid") as client:
        assert (await client.post("/v1/login", json={"code": service.code})).status_code == 403
    async with web(service.app) as client:
        preflight = await client.options(
            "/v1/coach",
            headers={
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers["access-control-allow-origin"] == PAGES
        assert (await client.post("/v1/demo", json={})).status_code == 404
        for headers in ({}, auth("Amanda"), auth(service.code), auth(new_secret())):
            r = await client.post("/v1/coach", headers=headers, json=task())
            assert r.status_code == 401
        for data in [{"code": "Iris"}, {"code": new_secret()}, {"code": service.code, "user": "Amanda"}]:
            assert (await client.post("/v1/login", json=data)).status_code == 401
        response = await client.post("/v1/login", json={"code": service.code})
        assert response.headers["cache-control"] == "no-store"
        assert "set-cookie" not in response.headers
        assert set(response.json()) == {"token", "expires_at", "remaining_today"}
        token = response.json()["token"]
        assert token != service.code
        assert (
            await client.post("/v1/coach", headers={**auth(token), "X-Hiyori-Demo": "normal"}, json=task())
        ).status_code == 422
        assert (
            await client.post("/v1/coach?debug=true", headers=auth(token), json=task())
        ).status_code == 422
        assert (await client.get("/v1/session", headers=auth(token))).json() == {"remaining_today": 20}
        assert (await client.post("/v1/logout", headers=auth(token))).status_code == 204
        assert (await client.post("/v1/coach", headers=auth(token), json=task())).status_code == 401
        token = await sign_in(client, service.code)
        service.clock.now += timedelta(hours=1)
        assert (await client.post("/v1/coach", headers=auth(token), json=task())).status_code == 401
        assert service.provider.calls == 0


async def test_login_rate_limit_includes_malformed_attempts():
    s = build(limits=Limits(logins_per_minute=2))
    async with web(s.app) as client:
        assert (await client.post("/v1/login", json={"code": "Iris"})).status_code == 401
        assert (await client.post("/v1/login", content="")).status_code == 422
        r = await client.post("/v1/login", json={"code": s.code})
        assert r.status_code == 429 and r.json() == {"code": "login_limit"}
        s.clock.now += timedelta(seconds=61)
        assert await sign_in(client, s.code)


async def test_reject_untrusted_or_outdated_content_before_charging(service, caplog):
    probe = new_secret()
    async with web(service.app) as client:
        token = await sign_in(client, service.code)
        headers = auth(token)
        invalid = [
            {"exercise_id": "phone-aoki-7"},
            {"exercise_id": None},
            {"level": "N5"},
            {"answer_ja": ""},
            {"answer_ja": "\t\n\u3000\u200b "},
            {"answer_ja": 0},
            {"answer_ja": False},
            {"answer_ja": ["日"]},
            {"answer_ja": None},
            {"answer_ja": "\x00"},
            {"answer_ja": "𠮷" * 401},
            {"answer_ja": {}},
            {"request_id": "123"},
            {"request_id": "00000000-0000-0000-0000-000000000000"},
        ] + [
            {field: probe}
            for field in [
                "model",
                "system",
                "url",
                "learner",
                "role",
                "goals",
                "reply",
                "quota",
                "audio",
                "name",
            ]
        ]
        for extra in invalid:
            r = await client.post("/v1/coach", headers=headers, json={**task(), **extra})
            assert r.status_code == 422
            assert list(r.json()) == ["code"] and probe not in r.text
        for raw in ["{}", "not json", '{"x":0,"x":1}', "[]", " " * 8200, "{" * 1200, b"\xff"]:
            r = await client.post(
                "/v1/coach", headers={**headers, "Content-Type": "application/json"}, content=raw
            )
            assert r.status_code == 422
        r = await client.post("/v1/coach", headers=headers, json=task(catalog_version="v1"))
        assert r.status_code == 409 and r.json() == {"code": "catalog_changed"}
        assert service.ledger.balance(token) == 20
        assert not any(k.startswith("requests/") for k in service.store.docs)
        assert service.provider.calls == 0
        for key in (probe, service.code, token):
            assert key not in caplog.text


async def test_fail_closed_on_store_outage(service, monkeypatch, caplog):
    def broken(_):
        raise OSError(service.code)

    token = service.ledger.login(service.code)["token"]
    monkeypatch.setattr(service.store, "run", broken)
    async with web(service.app) as client:
        r = await client.post("/v1/coach", headers=auth(token), json=task())
        assert r.status_code == 503 and r.json() == {"code": "unavailable"}
        assert service.provider.calls == 0 and service.code not in caplog.text


async def test_duplicate_storm_and_limit_are_not_a_way_to_retry(service):
    async with web(service.app) as client:
        token = await sign_in(client, service.code)
        data = task()
        responses = await asyncio.gather(
            *[client.post("/v1/coach", headers=auth(token), json=data) for _ in range(16)]
        )
        assert [r.status_code for r in responses].count(409) == 15
        assert service.provider.calls == 1 and service.ledger.balance(token) == 19


async def test_preparation_failure_is_safe_without_charging(service, monkeypatch, caplog):
    secret = new_secret()

    def broken(_task):
        raise RuntimeError(secret)

    monkeypatch.setattr(service.provider, "prepare", broken)
    async with web(service.app) as client:
        token = await sign_in(client, service.code)
        r = await client.post("/v1/coach", headers=auth(token), json=task())
        assert r.status_code == 503 and r.json() == {"code": "unavailable"}
        assert service.ledger.balance(token) == 20
        assert not service.provider.calls
        assert secret not in caplog.text


async def test_all_levels_use_identical_goals_and_only_change_the_register(service):
    async with web(service.app) as client:
        token = await sign_in(client, service.code)
        results = []
        for level in ("N4", "N3", "N2", "N1"):
            response = await client.post("/v1/coach", headers=auth(token), json=task(level=level))
            assert response.status_code == 200
            results.append(response.json()["feedback"]["checks"])
        assert all(result == results[0] for result in results)
