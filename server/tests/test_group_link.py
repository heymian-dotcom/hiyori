"""One private fragment, a separate single-use seat and password per member."""

import asyncio
import json
import secrets
from datetime import timedelta

import pytest
from conftest import Clock, Counter, auth, configured, web

from coach.admin import issue_team, revoke
from coach.api import create_app
from coach.contracts import Problem
from coach.ledger import Ledger, digest
from coach.members import Credentials, Join, Members, group_key, invite_key, member_key
from coach.settings import Limits

NAMES = [f"teammate{i}" for i in range(6)]
STATUS = "/v1/groups/status"
REGISTER = "/v1/groups/register"


def private_batch(folder):
    folder.chmod(0o700)
    return folder / ("team-" + digest(",".join(sorted(NAMES)))[:16] + ".secret")


def signup(name, invite):
    return {"name": name, "invite": invite, "password": secrets.token_urlsafe(20)}


async def test_group_link_open_preview_register_six_and_login(stores, tmp_path, capsys):
    clock = Clock()
    limits = Limits(unlimited=True, logins_per_minute=100)
    primary, secondary = [Ledger(s, limits, clock) for s in stores]
    provider = Counter()
    app = create_app(configured(limits), ledger=secondary, provider=provider)
    invite = secrets.token_urlsafe(18)
    group_id = digest(invite)
    check = {"group_id": group_id}
    path = private_batch(tmp_path)
    async with web(app) as client:
        client.headers["Accept"] = "application/json"
        assert (await client.post(STATUS, json=check)).json() == {"state": "pending"}
        assert (
            await client.post(STATUS, json=check, headers={"Origin": "https://wrong.invalid"})
        ).status_code == 403
        assert (await client.post(STATUS + "?q=1", json=check)).status_code == 422
        for bad in ({"group_id": invite}, {**check, "name": NAMES[0]}, {}, {"group_id": "h" * 64}):
            assert (await client.post(STATUS, json=bad)).status_code == 422
        assert issue_team(primary, path, NAMES, group_id=group_id) == 6
        assert not path.with_suffix(".txt").exists()
        for _ in range(2):
            status = await client.post(STATUS, json=check)
            assert status.headers["cache-control"] == "no-store"
            assert status.json() == {"state": "ready"}
        doc = secondary.store.run(lambda tx: tx.get(group_key(group_id)))
        assert invite not in str(doc)
        assert all(n not in str(doc) for n in NAMES)
        assert doc["expires_at"] == clock.now + timedelta(days=7)
        for route, data in [
            (REGISTER, signup("outsider", invite)),
            (REGISTER, signup(NAMES[0], secrets.token_urlsafe(18))),
            ("/v1/members/register", signup(NAMES[0], invite)),
            (REGISTER, signup(NAMES[0], group_id[:24])),
        ]:
            result = await client.post(route, json=data)
            assert result.status_code == 401 and result.json() == {"code": "invalid_invite"}
        assert (await client.post(REGISTER, json=signup(NAMES[0], group_id))).status_code == 422
        assert issue_team(secondary, path, NAMES[::-1], group_id=group_id) == 6

        credentials = []
        for i, name in enumerate(NAMES):
            data = signup(name.upper(), invite)
            ticket = await client.post(REGISTER, json=data)
            assert ticket.status_code == 200
            session = ticket.json()
            assert session["coach_enabled"] and session["remaining_today"] == "unlimited"
            assert session["progress"] is None
            progress = {
                "xp": i + 10,
                "level": "N3",
                "saved": [],
                "done": [],
                "days": {},
                "memory": {},
                "rewards": [],
                "rounds": 0,
            }
            headers = auth(session["token"])
            assert (
                await client.put("/v1/progress", headers=headers, json={"revision": 0, "progress": progress})
            ).status_code == 200
            assert (await client.post(REGISTER, json=signup(name, invite))).status_code == 401
            credentials.append({"name": name, "password": data["password"]})
        assert issue_team(primary, path, NAMES, group_id=group_id) == 0
        assert provider.calls == 0
        assert not any(capsys.readouterr())
        clock.now += timedelta(days=7)
        assert (await client.post(STATUS, json=check)).json() == {"state": "expired"}
        primary.store.run(lambda tx: tx.delete(group_key(group_id)))
        assert (await client.post(STATUS, json=check)).json() == {"state": "expired"}
        assert issue_team(secondary, path, NAMES, group_id=group_id) == 0
        assert secondary.store.run(lambda tx: tx.get(group_key(group_id))) is None
        assert (await client.post(REGISTER, json=signup(NAMES[0], invite))).status_code == 401
        for i, data in enumerate(credentials):
            other = credentials[(i + 1) % 6]
            bad = await client.post("/v1/members/login", json={**data, "password": other["password"]})
            assert bad.status_code == 401
            session = (await client.post("/v1/members/login", json=data)).json()
            assert session["progress"]["xp"] == i + 10
        assert provider.calls == 0


async def test_only_one_winner_for_same_seat_and_distinct_names_are_independent(stores, tmp_path):
    limits = Limits(unlimited=True)
    ledgers = [Ledger(s, limits) for s in stores]
    path = private_batch(tmp_path)
    code = secrets.token_urlsafe(18)
    issue_team(ledgers[0], path, NAMES, group_id=digest(code))
    apps = [create_app(configured(limits), ledger=item, provider=Counter()) for item in ledgers]
    creds = [signup(NAMES[0], code), signup(NAMES[0].upper(), code)]
    async with web(apps[0]) as first, web(apps[1]) as second:
        answers = await asyncio.gather(
            first.post(REGISTER, json=creds[0]), second.post(REGISTER, json=creds[1])
        )
        assert sorted(r.status_code for r in answers) == [200, 401]
        for row, r in zip(creds, answers, strict=True):
            login = {k: v for k, v in row.items() if k != "invite"}
            assert (await first.post("/v1/members/login", json=login)).status_code == r.status_code
        one, two = await asyncio.gather(
            first.post(REGISTER, json=signup(NAMES[1], code)),
            second.post(REGISTER, json=signup(NAMES[2], code)),
        )
        assert one.status_code == two.status_code == 200
    assert issue_team(ledgers[1], path, NAMES, group_id=digest(code)) == 3


def test_preexisting_batch_withdrawal_and_expiry_cannot_be_bypassed(stores, tmp_path):
    clock = Clock()
    primary, secondary = [Ledger(s, Limits(), clock) for s in stores]
    path = private_batch(tmp_path)
    assert issue_team(primary, path, NAMES) == 6
    records = json.loads(path.read_text())
    original = records[NAMES[0]][1]
    people = Members(primary)
    data = signup(NAMES[0], original)
    people.join(Join(**data))
    revoke(primary, path.with_name(records[NAMES[1]][0]))
    group = secrets.token_urlsafe(18)
    group_id = digest(group)
    clock.now += timedelta(days=5)
    assert issue_team(secondary, path, NAMES, group_id=group_id) == 4
    assert primary.store.run(lambda tx: tx.get(group_key(group_id)))["expires_at"] == clock.now + timedelta(
        days=2
    )
    with pytest.raises(ValueError):
        issue_team(primary, path, NAMES, group_id=digest("different"))
    revoke(secondary, path.with_name(records[NAMES[2]][0]))
    for name in NAMES[:3]:
        with pytest.raises(Problem, match="invalid_invite"):
            people.join_group(Join(**signup(name, group)))
    people.login(Credentials(name=data["name"], password=data["password"]))
    people.join_group(Join(**signup(NAMES[3], group)))
    child = invite_key(records[NAMES[3]][1])
    assert secondary.store.run(lambda tx: tx.get(child)) is None
    clock.now += timedelta(days=2)
    assert issue_team(primary, path, NAMES, group_id=group_id) == 0
    with pytest.raises(Problem, match="invalid_invite"):
        people.join_group(Join(**signup(NAMES[4], group)))


def test_group_cannot_be_used_as_an_individual_code_or_reset(service, tmp_path):
    people = Members(service.ledger)
    path = private_batch(tmp_path)
    raw = secrets.token_urlsafe(18)
    for bad in (raw, "x" * 64, "0" * 65, "0" * 63, "0" * 64 + "\n"):
        with pytest.raises(ValueError):
            issue_team(service.ledger, path, NAMES, group_id=bad)
    assert not list(tmp_path.iterdir())
    invite = secrets.token_urlsafe(18)
    people.invite(invite)
    person = signup(NAMES[0], invite)
    people.join(Join(**person))
    issue_team(service.ledger, path, NAMES, group_id=digest(raw))
    before = service.store.docs[member_key(NAMES[0])]
    with pytest.raises(Problem, match="name_taken"):
        people.join_group(Join(**signup(NAMES[0], raw)))
    code = json.loads(path.read_text())[NAMES[1]][1]
    with pytest.raises(Problem, match="invalid_invite"):
        people.join(Join(**signup("outsider", code)))
    assert service.store.docs[member_key(NAMES[0])] == before
    reset = secrets.token_urlsafe(18)
    people.invite(reset, NAMES[0])
    with pytest.raises(Problem, match="invalid_invite"):
        people.join_group(Join(**signup(NAMES[0], reset)))
    people.join(Join(**signup(NAMES[0], reset)))
    assert service.store.docs[member_key(NAMES[0])]["uid"] == before["uid"]
