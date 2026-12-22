"""Release checks for an operator-issued group and uncapped corrections."""

import asyncio
import json
import secrets
from datetime import timedelta

import pytest
from conftest import Clock, Counter, auth, configured, task, web

from coach import studio
from coach.admin import issue_team, revoke
from coach.api import create_app
from coach.demo import fixture
from coach.ledger import Ledger, digest
from coach.members import invite_key
from coach.settings import Limits


class InstantCounter(Counter):
    async def generate(self, prepared, usage):
        self.calls += 1
        return json.dumps(fixture(prepared), ensure_ascii=False)


def batch(folder, names):
    folder.chmod(0o700)
    return folder / ("team-" + digest(",".join(sorted(names)))[:16] + ".secret")


async def test_all_six_accounts_cross_previous_limits(stores, tmp_path, capsys):
    labels = [f"learner{i}" for i in range(6)]
    source = batch(tmp_path, labels)
    clock = Clock()
    limits = Limits(unlimited=True)
    ledger, second = [Ledger(store, limits, clock) for store in stores]
    assert issue_team(ledger, source, labels) == 6
    private = source.with_suffix(".txt")
    records = json.loads(source.read_text())
    codes = [records[name][1] for name in labels]
    assert len(set(codes)) == 6
    assert all(p.stat().st_mode & 0o777 == 0o600 for p in tmp_path.iterdir())
    assert all(
        name + "\n" + code + "\n" in private.read_text() for name, code in zip(labels, codes, strict=True)
    )
    assert issue_team(second, source, labels[::-1]) == 6
    assert json.loads(source.read_text()) == records
    provider = InstantCounter()
    app = create_app(configured(limits), ledger=ledger, provider=provider)
    async with web(app) as page:
        page.headers["Accept"] = "application/json"
        flag = await page.get("/v1/capabilities")
        assert flag.json() == {"corrections": "unlimited"} and provider.calls == 0
        assert flag.headers["x-hiyori-progress"] == "3"
        assert flag.headers["x-hiyori-studio"] == studio.VERSION and flag.headers["x-hiyori-build"] == ""
        assert "x-hiyori-progress" in flag.headers["access-control-expose-headers"].lower()
        assert flag.headers["cache-control"] == "no-store"
        assert (
            await page.get("/v1/capabilities", headers={"Origin": "https://wrong.invalid"})
        ).status_code == 403
        users = []
        for i, code in enumerate(codes):
            data = {"name": f"player{i}", "invite": code, "password": secrets.token_urlsafe(16)}
            ticket = await page.post("/v1/members/register", json=data)
            assert ticket.status_code == 200
            body = ticket.json()
            assert body["coach_enabled"] and body["remaining_today"] == "unlimited"
            assert body["progress"] is None and body["revision"] == 0
            user = auth(body["token"])
            users.append(user)
            assert (
                await page.put(
                    "/v1/progress",
                    headers=user,
                    json={
                        "progress": {
                            "xp": i + 1,
                            "level": "N3",
                            "saved": [],
                            "done": [],
                            "days": {},
                            "memory": {},
                            "rewards": [],
                            "rounds": 0,
                        },
                        "revision": 0,
                    },
                )
            ).status_code == 200
        assert (await page.post("/v1/members/register", json=data)).json()["code"] == "invalid_invite"
        assert issue_team(second, source, labels) == 0
        assert all(code not in private.read_text() for code in codes)
        assert not any(capsys.readouterr())
        # A fixed clock makes this exceed the old individual and shared
        # minute and day budgets. No counters need to be read or updated.
        for i in range(48):
            user = users[0 if i < 42 else i - 42]
            response = await page.post("/v1/coach", headers=user, json=task())
            assert response.status_code == 200 and response.json()["remaining_today"] == "unlimited"
        for i, user in enumerate(users):
            r = await page.get("/v1/progress", headers=user)
            assert r.json()["progress"]["xp"] == i + 1
            assert (await page.get("/v1/session", headers=user)).json() == {"remaining_today": "unlimited"}
        assert stores[1].run(lambda tx: tx.get("limits/all")) is None
        if hasattr(stores[0], "docs"):
            limits_docs = [k for k in stores[0].docs if k.startswith("limits/")]
            assert limits_docs == ["limits/logins"]
            assert len([k for k in stores[0].docs if k.startswith("requests/")]) == 48
            assert all(raw not in str(stores[0].docs) for raw in codes + labels)
        # Two identical concurrent requests still dispatch just once.
        same = task()
        responses = await asyncio.gather(
            *[page.post("/v1/coach", headers=users[0], json=same) for _ in range(2)]
        )
        assert sorted(r.status_code for r in responses) == [200, 409]
        assert provider.calls == 49
        assert (await page.post("/v1/coach", json=task())).status_code == 401
        stores[1].run(lambda tx: tx.set("config/coach", {"enabled": False}))
        assert (await page.get("/v1/capabilities")).json() == {"corrections": "disabled"}
        assert (await page.post("/v1/coach", headers=users[3], json=task())).status_code == 503
        assert provider.calls == 49


def test_batch_is_not_renewed_or_reactivated(stores, tmp_path):
    names = ["sample1", "sample2", "sample3"]
    f = batch(tmp_path, names)
    clock = Clock()
    ledger = Ledger(stores[0], Limits(), clock)
    assert issue_team(ledger, f, names) == 3
    records = json.loads(f.read_text())
    one, two, _ = records.values()
    before = stores[1].run(lambda tx: tx.get(invite_key(two[1])))
    assert before["expires_at"] == clock.now + timedelta(days=7)
    revoke(ledger, f.with_name(one[0]))
    clock.now += timedelta(days=6)
    assert issue_team(ledger, f, names) == 2
    assert one[1] not in f.with_suffix(".txt").read_text()
    assert stores[1].run(lambda tx: tx.get(invite_key(two[1]))) == before
    clock.now += timedelta(days=1)
    assert issue_team(ledger, f, names) == 0
    f.unlink()
    with pytest.raises(ValueError, match="missing"):
        issue_team(ledger, f, names)


def test_invalid_rosters_do_not_create_any_files(service, tmp_path):
    for names in [["u1"], ["u1", "u1"], ["u1", "path/user"], ["test", "user\nname"], ["u1", "$HOME"]]:
        with pytest.raises(ValueError):
            issue_team(service.ledger, batch(tmp_path, names), names)
        assert not list(tmp_path.iterdir())


def test_ambiguous_commit_reuses_original_codes(service, tmp_path, monkeypatch):
    names = ["u1", "u2"]
    f = batch(tmp_path, names)
    run = service.store.run

    def interrupted(action):
        result = run(action)
        if action.__name__ == "commit":
            raise TimeoutError
        return result

    monkeypatch.setattr(service.store, "run", interrupted)
    with pytest.raises(TimeoutError):
        issue_team(service.ledger, f, names)
    assert not f.with_suffix(".txt").exists()
    before = f.read_bytes()
    monkeypatch.setattr(service.store, "run", run)
    assert issue_team(service.ledger, f, names) == 2 and before == f.read_bytes()
    assert len([k for k in service.store.docs if k.startswith("invitations/")]) == 2


async def test_legacy_member_can_redeem_and_log_back_in_on_new_client(service):
    from coach.members import Members

    config = configured(Limits(unlimited=True))
    ledger = Ledger(service.store, config.limits)
    app = create_app(config, ledger=ledger, provider=service.provider)
    invite = secrets.token_urlsafe(18)
    Members(ledger).invite(invite)
    credentials = {"name": "legacy", "password": secrets.token_urlsafe(20)}
    async with web(app) as page:
        original = (await page.post("/v1/members/register", json={**credentials, "invite": invite})).json()
        assert original["remaining_today"] == 0 and not original["coach_enabled"]
        assert (await page.get("/v1/progress", headers=auth(original["token"]))).status_code == 200
        fresh = (
            await page.post("/v1/members/login", headers={"Accept": "application/json"}, json=credentials)
        ).json()
        assert fresh["remaining_today"] == "unlimited" and fresh["coach_enabled"]
