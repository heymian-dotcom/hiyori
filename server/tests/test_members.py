import asyncio
import json
import secrets
from datetime import timedelta

from conftest import Clock, Counter, auth, configured, task, web

from coach.admin import issue, revoke
from coach.api import create_app
from coach.ledger import Ledger
from coach.members import Members
from coach.settings import Limits, Settings


def client(store, clock, mode="live"):
    ledger = Ledger(store, Limits(), clock)
    config = configured()
    provider = Counter() if mode == "live" else None
    app = create_app(
        config if provider else Settings(mode="members", origin=config.origin),
        ledger=ledger,
        provider=provider,
    )
    return web(app), Members(ledger), provider


def account(members, name):
    code = secrets.token_urlsafe(18)
    members.invite(code)
    return {"name": name, "password": secrets.token_urlsafe(16), "invite": code}


def signin(r):
    assert r.status_code == 200
    return auth(r.json()["token"])


def profile(level="N4"):
    return {
        "xp": 41,
        "level": level,
        "saved": ["1-0"],
        "done": [1],
        "days": {"2026-12-01": 30},
        "memory": {"1-0": {"rank": 2, "due": "2026-12-04"}},
        "rewards": ["2026-12-01"],
        "rounds": 1,
        "callProgress": {"aoki": [True]},
        "record": {
            "kind": "lesson",
            "lesson": 55,
            "hard": False,
            "steps": [
                {"id": "55-0", "mode": "listen", "order": [0, 1, 2]},
                {"id": "55-0", "mode": "reply", "order": [1, 2, 0]},
            ],
            "answers": [True],
            "at": 1,
            "selected": None,
        },
    }


async def test_independent_accounts_progress_quota_and_coach(stores, caplog):
    clock = Clock()
    a, members, provider = client(stores[0], clock)
    b, _, _ = client(stores[1], clock)
    data = account(members, "Jun.L")
    other = account(members, "同事二")
    async with a, b:
        assert (await a.post("/v1/demo-invite", json={})).status_code == 404
        assert (await a.post("/v1/login", json={})).status_code == 404
        assert (await a.get("/v1/progress")).status_code == 401
        assert (await a.put("/v1/progress", json={})).status_code == 401
        one = signin(await a.post("/v1/members/register", json=data))
        two = signin(await b.post("/v1/members/register", json=other))
        assert (await a.post("/v1/members/register", json={**data, "name": "more"})).status_code == 401
        save = {"revision": 0, "progress": profile("N1")}
        assert (await a.put("/v1/progress", headers=one, json=save)).json() == {"revision": 1}
        assert (await a.put("/v1/progress", headers=one, json=save)).json() == {"revision": 1}
        r = await b.get("/v1/progress", headers=two)
        assert r.json() == {"progress": None, "revision": 0}
        assert "no-store" in r.headers["cache-control"]
        assert (await b.get("/v1/progress?name=Jun.L", headers=two)).status_code == 422
        assert (await b.put("/v1/progress", headers=two, json={**save, "uid": "Jun.L"})).status_code == 422
        logindata = {"name": "jun.l", "password": data["password"]}
        assert (
            await a.post("/v1/members/login", json={**logindata, "password": other["password"]})
        ).status_code == 401
        fresh = await b.post("/v1/members/login", json=logindata)
        assert fresh.json()["progress"] == save["progress"]
        assert fresh.json()["coach_enabled"] is True
        assert (await a.post("/v1/coach", headers=one, json=task())).json()["remaining_today"] == 19
        assert provider.calls == 1
        assert (await b.get("/v1/session", headers=signin(fresh))).json()["remaining_today"] == 19
        assert (await b.get("/v1/session", headers=two)).json()["remaining_today"] == 20
        assert (await a.post("/v1/logout", headers=one)).status_code == 204
        assert (await a.get("/v1/progress", headers=one)).status_code == 401
        clock.now += timedelta(hours=1)
        assert (await b.get("/v1/progress", headers=two)).status_code == 401
    for value in [data["name"], data["invite"], data["password"], one["Authorization"][7:]]:
        assert value not in caplog.text
        if hasattr(stores[0], "docs"):
            # The name stands in one list, for the overview of AI costs. Nothing else is kept in clear.
            docs = {k: v for k, v in stores[0].docs.items() if k != "config/people"}
            assert value not in str(docs)
            if value != data["name"]:
                assert value not in str(stores[0].docs)


async def test_single_redemption_and_competing_phones(stores):
    clock = Clock()
    a, m, _ = client(stores[0], clock)
    b, _, _ = client(stores[1], clock)
    invite = account(m, "teamA")
    async with a, b:
        attempts = await asyncio.gather(
            *[
                c.post("/v1/members/register", json={**invite, "name": name})
                for c, name in [(a, "teamA"), (b, "teamB")]
            ]
        )
        assert sorted(x.status_code for x in attempts) == [200, 401]
        headers = signin(next(x for x in attempts if x.status_code == 200))
        saves = await asyncio.gather(
            *[
                c.put("/v1/progress", headers=headers, json={"revision": 0, "progress": profile(level)})
                for c, level in [(a, "N4"), (b, "N3")]
            ]
        )
        assert sorted(x.status_code for x in saves) == [200, 409]
        current = (await b.get("/v1/progress", headers=headers)).json()
        assert current["revision"] == 1
        assert current["progress"] == profile("N4" if saves[0].status_code == 200 else "N3")
        assert (
            await a.put("/v1/progress", headers=headers, json={"revision": 1, "progress": profile("N2")})
        ).json() == {"revision": 2}


async def test_expiry_reset_without_cross_account_access_and_revocation(stores):
    clock = Clock()
    a, m, _ = client(stores[0], clock)
    b, n, _ = client(stores[1], clock)
    async with a, b:
        old = account(m, "Sora")
        clock.now += timedelta(days=8)
        assert (await a.post("/v1/members/register", json=old)).status_code == 401
        data = account(m, "Sora")
        headers = signin(await a.post("/v1/members/register", json=data))
        assert (
            await a.put("/v1/progress", headers=headers, json={"revision": 0, "progress": profile()})
        ).status_code == 200
        same = account(n, "ＳＯＲＡ")
        assert (await b.post("/v1/members/register", json=same)).status_code == 409
        assert (await b.post("/v1/members/register", json={**same, "name": "SomeoneElse"})).status_code == 200
        reset = {**data, "password": secrets.token_urlsafe(20), "invite": secrets.token_urlsafe(18)}
        n.invite(reset["invite"], "sora")
        assert (await a.get("/v1/progress", headers=headers)).status_code == 401
        assert (await a.post("/v1/coach", headers=headers, json=task())).status_code == 401
        assert (
            await a.post("/v1/members/login", json={"name": data["name"], "password": data["password"]})
        ).status_code == 401
        assert (
            await b.post("/v1/members/register", json={**reset, "name": "SomeoneElse"})
        ).status_code == 401
        result = await b.post("/v1/members/register", json=reset)
        new = signin(result)
        assert result.json()["progress"] == profile()
        assert (await b.post("/v1/members/register", json=reset)).status_code == 401
        m.disable("Sora")
        assert (await b.get("/v1/progress", headers=new)).status_code == 401


async def test_disabled_coach_does_not_lock_saved_games(service):
    for mode in ("members", "live"):
        clock = Clock()
        c, m, provider = client(service.store, clock, mode)
        if provider:
            m.store.run(lambda tx: tx.set("config/coach", {"enabled": False}))
        async with c:
            saved = await c.post("/v1/members/register", json=account(m, "user-" + mode))
            headers = signin(saved)
            assert saved.json()["coach_enabled"] is False
            assert (await c.post("/v1/coach", headers=headers, json=task())).status_code == 503
            assert (
                await c.put("/v1/progress", headers=headers, json={"revision": 0, "progress": profile()})
            ).status_code == 200
            assert (await c.get("/v1/progress", headers=headers)).json()["progress"] == profile()
            assert not provider or provider.calls == 0


async def test_bad_progress_and_session_boundaries(service):
    c, m, _ = client(service.store, Clock())
    async with c:
        h = signin(await c.post("/v1/members/register", json=account(m, "Aya")))
        for changes in (
            {"password": "bad"},
            {"name": "someone"},
            {"xp": True},
            {"xp": -1},
            {"level": "N0"},
            {"saved": ["<script>"]},
            {"answer_ja": "test"},
            {"record": {"at": 0}},
            {"callProgress": {"aoki": [True] * 3}},
            {"callProgress": {"no": [True]}},
            {"readings": {"189": {"rank": 1, "due": "2026-01-01"}}},
            {"memory": {"1-0": {"rank": 1, "due": "2026-02-29"}}},
            {"avatar": "../oops"},
            {"studyTopic": "private"},
            {"dailyTarget": 10.0},
            {"record": {**profile()["record"], "at": 9}},
        ):
            r = await c.put(
                "/v1/progress", headers=h, json={"revision": 0, "progress": {**profile(), **changes}}
            )
            assert r.status_code == 422 and r.json() == {"code": "invalid_progress"}
        assert (await c.put("/v1/progress", headers=h, content=json.dumps(profile()))).status_code == 422
        assert (await c.get("/v1/progress", headers=h)).json()["revision"] == 0
        assert (
            await c.get("/v1/progress", headers={**h, "Origin": "https://unauthorized.invalid"})
        ).status_code == 403
        guest = service.ledger.login(service.code)
        assert (await c.get("/v1/progress", headers=auth(guest["token"]))).status_code == 401


def test_operator_invitation_lifecycle(service, tmp_path, capsys):
    private = tmp_path / "test.secret"
    tmp_path.chmod(0o700)
    issue(service.ledger, private, invitation=True)
    text = private.read_text().strip()
    assert len(text) == 24 and text not in str(service.store.docs)
    assert private.stat().st_mode & 0o777 == 0o600
    revoke(service.ledger, private)
    assert not any(k.startswith("invitations/") for k in service.store.docs)
    assert not any(capsys.readouterr())


async def test_skill_schedules_roundtrip_without_downgrade_by_legacy_client(stores):
    api, members, _ = client(stores[0], Clock())
    async with api as c:
        authz = signin(await c.post("/v1/members/register", json=account(members, "Scheduler")))

        async def put(revision, data):
            return await c.put("/v1/progress", headers=authz, json={"revision": revision, "progress": data})

        old = profile()
        assert (await put(0, old)).json() == {"revision": 1}
        due = {"rank": 0, "due": "2026-12-20"}
        tomorrow = {"rank": 1, "due": "2026-12-21"}
        skills = {"55-0": {"listen": due, "speak": due, "flash": tomorrow, "order": tomorrow}}
        new = {**old, "skillMemory": skills, "memory": {**old["memory"], "55-0": due}}
        assert (await put(1, new)).json() == {"revision": 2}
        assert (await put(1, new)).json() == {"revision": 2}
        # A legacy client knows the latest revision after login, but strips unfamiliar fields.
        for lost in [old, {**old, "skillMemory": {}}, {**old, "skillMemory": {"55-0": {"flash": tomorrow}}}]:
            result = await put(2, lost)
            assert result.status_code == 409 and result.json()["code"] == "progress_changed"
        assert (await c.get("/v1/progress", headers=authz)).json() == {"revision": 2, "progress": new}
        updated = {**new, "skillMemory": {"55-0": {**skills["55-0"], "listen": tomorrow}}}
        assert (await put(2, updated)).json() == {"revision": 3}
        assert (await c.get("/v1/progress", headers=authz)).json()["progress"] == updated
