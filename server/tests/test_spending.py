"""What AI costs: told to each learner with every answer, and to one appointed account for everybody."""

import asyncio
import json
import secrets
from datetime import UTC, datetime

import httpx
import pytest
from conftest import Clock, auth, configured, request_id, web
from realtime import Realtime
from test_provider import output
from test_studio import CLIP, ask

from coach import ledger as books
from coach import voices
from coach.admin import set_budget
from coach.api import create_app
from coach.ledger import HK, Ledger, MemoryStore, book, sums
from coach.members import Members
from coach.provider import OpenAIProvider
from coach.settings import Limits
from coach.studio_demo import REPLIES

ANSWER = json.dumps(REPLIES["ask"])


class OpenAI:
    """Answers one question and hears one sentence, with the token counts a bill is made from."""

    def __init__(self, seconds=3.2):
        self.seconds = seconds
        self.status = 200

    async def __call__(self, request):
        if self.status != 200:
            return httpx.Response(self.status, json={"error": {"message": "synthetic"}})
        if request.url.path == "/v1/audio/transcriptions":
            usage = {"type": "duration", "seconds": self.seconds}
            return httpx.Response(200, json={"text": "はい。", "languages": [], "usage": usage})
        return httpx.Response(200, json=output(ANSWER))


class Team:
    def __init__(self, store, realtime=None, upstream=None, clock=None, model="gpt-5.4-mini"):
        self.clock = clock or Clock()
        self.upstream = upstream or OpenAI()
        config = configured(Limits(unlimited=True))
        object.__setattr__(config, "model", model)
        provider = OpenAIProvider(config, transport=httpx.MockTransport(self.upstream))
        if realtime:
            provider.client.websocket_base_url = realtime.url
        self.store = store
        self.ledger = Ledger(store, config.limits, self.clock)
        self.members = Members(self.ledger)
        self.app = create_app(config, ledger=self.ledger, provider=provider)
        self.passwords = {}

    async def join(self, client, name):
        code = secrets.token_urlsafe(18)
        self.members.invite(code)
        password = self.passwords[name] = secrets.token_urlsafe(16)
        r = await client.post(
            "/v1/members/register", json={"name": name, "password": password, "invite": code}
        )
        assert r.status_code == 200, r.text
        return auth(r.json()["token"])

    async def login(self, client, name):
        r = await client.post("/v1/members/login", json={"name": name, "password": self.passwords[name]})
        assert r.status_code == 200, r.text
        self.told = r.json()["spending"]
        return auth(r.json()["token"])

    def id(self):
        return request_id(self.clock.now)


def spent(response):
    assert response.headers["access-control-expose-headers"] == "X-Hiyori-Spend"
    return [int(n) for n in response.headers["x-hiyori-spend"].split(",")]


async def test_every_answer_says_what_it_cost_and_what_was_spent_so_far(stores):
    async with Realtime() as realtime:
        team = Team(stores[0], realtime)
        async with web(team.app) as c:
            me = await team.join(c, "Mei")
            r = await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
            price = voices.text_cost("gpt-5.4-mini", output(ANSWER)["usage"])
            assert r.status_code == 200 and spent(r) == [price] * 4
            line = {"text": "はい、分(わ)かりました。", "voice": "f1", "request_id": team.id()}
            r = await c.post("/v1/speech", headers=me, json=line)
            voice = spent(r)[0]
            assert r.headers["content-type"] == "audio/mpeg" and voice > 1000
            assert spent(r) == [voice, *[price + voice] * 3]
            clip = {"audio": CLIP, "type": "webm", "request_id": team.id()}
            r = await c.post("/v1/transcribe", headers=me, json=clip)
            # The length that OpenAI bills, 3.2 seconds, and not a guess from the file size.
            heard = int(3.2 / 60 * 0.0045 * 1e6) + 1
            assert spent(r) == [heard, *[price + voice + heard] * 3]
            mine = (await c.get("/v1/spend", headers=me)).json()
            # The next sign-in brings the same, so that the page has nothing to ask for.
            await team.login(c, "Mei")
            assert team.told == mine
    everything = price + voice + heard
    assert mine == {
        "today": everything,
        "month": everything,
        "total": everything,
        "since": team.clock.now.astimezone(HK).date().isoformat(),
        "viewer": False,
    }
    assert team.ledger.budget(fresh=True)["used_usd"] == round(everything / 1e6, 4)


async def test_answers_that_finish_together_are_all_counted(stores):
    """A reply, its voice and a dictation can end at the same moment."""
    team = Team(stores[0])
    async with web(team.app) as c:
        me = await team.join(c, "Mei")
        replies = await asyncio.gather(
            *(c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id())) for _ in range(6))
        )
        one = spent(replies[0])[0]
        assert [r.status_code for r in replies] == [200] * 6 and one > 0
        assert (await c.get("/v1/spend", headers=me)).json()["total"] == 6 * one
        # Each answer carries the sums at its own moment, so the largest is the newest.
        assert sorted(spent(r)[3] for r in replies) == [n * one for n in range(1, 7)]
    assert team.ledger.budget(fresh=True)["used_usd"] == round(6 * one / 1e6, 4)


async def test_a_refusal_is_free_and_a_lost_answer_is_counted(stores):
    team = Team(stores[0])
    async with web(team.app) as c:
        me = await team.join(c, "Mei")
        team.upstream.status = 500
        r = await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
        assert r.status_code == 502 and spent(r) == [0, 0, 0, 0]
        team.upstream.status = 200
        spoken = json.dumps({"answer": 1})
        original, globals()["ANSWER"] = ANSWER, spoken
        try:
            r = await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
        finally:
            globals()["ANSWER"] = original
        # An unusable answer was still produced, and OpenAI bills it.
        assert r.status_code == 502 and spent(r)[0] > 0 and len(set(spent(r))) == 1


def test_days_and_months_end_at_midnight_in_hong_kong():
    row = None
    for moment, cost in (
        (datetime(2026, 12, 31, 15, 59, tzinfo=UTC), 100),  # 23:59 in Hong Kong
        (datetime(2026, 12, 31, 16, 0, tzinfo=UTC), 7),  # New Year
        (datetime(2027, 1, 1, 3, 0, tzinfo=UTC), 3),
    ):
        row = book(row, moment, cost)
    assert sums(row, datetime(2027, 1, 1, 4, 0, tzinfo=UTC)) == {"today": 10, "month": 10, "total": 110}
    assert sums(row, datetime(2027, 1, 2, 4, 0, tzinfo=UTC)) == {"today": 0, "month": 10, "total": 110}
    assert sums(row, datetime(2027, 2, 2, 4, 0, tzinfo=UTC)) == {"today": 0, "month": 0, "total": 110}
    assert row["months"] == {"2026-12": 100, "2027-01": 10}
    assert sums(None, datetime(2027, 1, 1, tzinfo=UTC)) == {"today": 0, "month": 0, "total": 0}


async def test_only_the_appointed_account_sees_names_and_amounts(stores):
    team = Team(stores[0])
    async with web(team.app) as c:
        alex, mei, jun = [await team.join(c, name) for name in ("Alex", "美怡", "Jun.L")]
        for person, count in ((alex, 1), (mei, 3)):
            for _ in range(count):
                r = await c.post("/v1/ai", headers=person, json=ask("ask", request_id=team.id()))
        one = spent(r)[0]
        for person in (alex, mei, jun):
            r = await c.get("/v1/spend/team", headers=person)
            assert r.status_code == 403 and r.json() == {"code": "not_allowed"}
        with pytest.raises(LookupError):
            team.members.appoint(["Alexa"])
        team.members.appoint(["alex"])
        assert (await c.get("/v1/spend", headers=alex)).json()["viewer"] is True
        await team.login(c, "Alex")
        assert team.told["viewer"] is True
        await team.login(c, "Jun.L")
        assert team.told["viewer"] is False and team.told["total"] == 0
        assert (await c.get("/v1/spend", headers=mei)).json()["viewer"] is False
        assert (await c.get("/v1/spend/team", headers=mei)).status_code == 403
        r = await c.get("/v1/spend/team", headers=alex)
        seen = r.json()
        assert "no-store" in r.headers["cache-control"]
        assert [(p["name"], p["total"]) for p in seen["people"]] == [
            ("美怡", 3 * one),
            ("Alex", one),
            ("Jun.L", 0),
        ]
        # Amounts and names, and nothing about what anyone practised or when.
        assert all(set(p) == {"name", "today", "month", "total", "months"} for p in seen["people"])
        assert set(seen) == {"day", "since", "budget", "people", "other"} and seen["other"] == 0
        assert seen["people"][0]["months"] == {seen["day"][:7]: 3 * one} and seen["people"][2]["months"] == {}
        assert seen["budget"] == {"limit_usd": 200, "used_usd": round(4 * one / 1e6, 4)}
        # Taking the right away, or blocking the account, ends it at once.
        team.members.appoint([])
        assert (await c.get("/v1/spend/team", headers=alex)).status_code == 403
        team.members.appoint(["Alex", "美怡"])
        assert (await c.get("/v1/spend/team", headers=mei)).status_code == 200
        team.members.disable("Alex")
        assert (await c.get("/v1/spend/team", headers=alex)).status_code == 401
        with pytest.raises(LookupError):
            team.members.appoint(["Alex"])


async def test_the_right_belongs_to_the_account_and_not_to_the_name():
    team = Team(MemoryStore())
    async with web(team.app) as c:
        # Appointing somebody who has not registered yet would hand it to whoever takes the name.
        with pytest.raises(LookupError):
            team.members.appoint(["Alex"])
        await team.join(c, "Alex")
        team.members.appoint(["Alex"])
        uid = next(v for k, v in team.store.docs.items() if k.startswith("members/"))["uid"]
        assert team.store.docs["config/viewers"] == {"uids": [uid]}
        # A new password through a reset code keeps the same account.
        code = secrets.token_urlsafe(18)
        team.members.invite(code, "Alex")
        password = secrets.token_urlsafe(16)
        r = await c.post("/v1/members/register", json={"name": "Alex", "password": password, "invite": code})
        assert (await c.get("/v1/spend/team", headers=auth(r.json()["token"]))).status_code == 200


async def test_spending_from_before_the_count_is_shown_apart(stores):
    team = Team(stores[0])
    team.store.run(lambda tx: tx.set("config/spend-3", {"micro": 120_000}))
    async with web(team.app) as c:
        alex = await team.join(c, "Alex")
        team.members.appoint(["Alex"])
        r = await c.post("/v1/ai", headers=alex, json=ask("ask", request_id=team.id()))
        one = spent(r)[0]

        async def seen(limit, used, total):
            reply = (await c.get("/v1/spend/team", headers=alex)).json()
            assert reply["people"][0]["total"] == total
            assert abs(reply["other"] - 120_000) <= 100
            assert reply["budget"]["limit_usd"] == limit
            assert abs(reply["budget"]["used_usd"] * 1e6 - used) <= 100
            # Learners are told the same budget and nothing about the overview.
            status = (await c.get("/v1/ai/status", headers=alex)).json()
            assert set(status["budget"]) == {"limit_usd", "used_usd"}

        await seen(200, 120_000 + one, one)
        # The owner starts the budget again. What was spent before does not disappear.
        set_budget(team.ledger, 200, restart=True)
        await seen(200, 0, one)
        await c.post("/v1/ai", headers=alex, json=ask("ask", request_id=team.id()))
        await seen(200, one, 2 * one)
        # Another limit changes nothing else, and a second start adds to the first.
        set_budget(team.ledger, 300)
        await seen(300, one, 2 * one)
        set_budget(team.ledger, 300, restart=True)
        await seen(300, 0, 2 * one)


async def test_the_list_of_names_is_read_last(monkeypatch):
    """A whole team may sign in for the first time at the same moment. Firestore repeats a
    transaction on its own only if the conflict with another one shows after the last read."""
    team = Team(MemoryStore())
    steps = []
    for name in ("get", "set"):
        original = getattr(books._MemoryTransaction, name)

        def watched(self, key, *data, name=name, original=original):
            steps.append((name, key))
            return original(self, key, *data)

        monkeypatch.setattr(books._MemoryTransaction, name, watched)
    async with web(team.app) as c:
        for begin in (team.join, team.login):
            steps.clear()
            await begin(c, "Mei")
            last = max(i for i, (name, _) in enumerate(steps) if name == "get")
            assert steps[last] == ("get", "config/people")
            assert all(name == "set" for name, _ in steps[last + 1 :])


async def test_somebody_who_was_signed_in_during_the_update_is_listed_after_the_next_sign_in():
    team = Team(MemoryStore())
    async with web(team.app) as c:
        alex, mei = await team.join(c, "Alex"), await team.join(c, "Mei")
        team.members.appoint(["Alex"])
        # Accounts that registered before names were kept.
        del team.store.docs["config/people"]
        r = await c.post("/v1/ai", headers=mei, json=ask("ask", request_id=team.id()))
        seen = (await c.get("/v1/spend/team", headers=alex)).json()
        assert seen["people"] == [] and seen["other"] >= spent(r)[0] - 100
        await team.login(c, "Mei")
        await team.login(c, "Mei")
        seen = (await c.get("/v1/spend/team", headers=alex)).json()
        (mei,) = seen["people"]
        assert mei["name"] == "Mei" and mei["today"] == mei["month"] == mei["total"] == spent(r)[0]


async def test_bookkeeping_is_done_once_and_trouble_never_hides_an_answer(monkeypatch):
    team = Team(MemoryStore())
    async with web(team.app) as c:
        me = await team.join(c, "Mei")
        r = await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
        one = spent(r)[0]
        # The answer to a commit can get lost. The second attempt finds it done and adds nothing.
        key = next(k for k in team.store.docs if k.startswith("requests/"))
        uid = next(k for k in team.store.docs if k.startswith("spending/")).split("/")[1]
        again = team.ledger.finish(key, "ok", 5, {"cost": one}, uid)
        assert again == {"today": one, "month": one, "total": one}
        monkeypatch.setattr(team.ledger, "finish", lambda *_: 1 / 0)
        monkeypatch.setattr("coach.api.asyncio.sleep", lambda _: real_sleep(0))
        r = await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
        # The amount of this answer is known. The sums are left out instead of guessed.
        assert r.status_code == 200 and spent(r) == [one]


async def real_sleep(_):
    return None


async def test_names_are_kept_in_one_place_and_only_while_ai_is_in_use():
    team = Team(MemoryStore())
    async with web(team.app) as c:
        me = await team.join(c, "Jun.L")
        await c.post("/v1/ai", headers=me, json=ask("ask", request_id=team.id()))
        await team.login(c, "Jun.L")
    holders = [k for k, v in team.store.docs.items() if "Jun.L" in str(v)]
    assert holders == ["config/people"]
    accounts = [v for k, v in team.store.docs.items() if k.startswith("spending/")]
    assert len(accounts) == 1 and set(accounts[0]) == {"total", "months", "day", "today"}
    # A service without AI has nothing to count and keeps no names.
    quiet = Ledger(MemoryStore(), Limits(), Clock())
    members = Members(quiet, coaching=False)
    code = secrets.token_urlsafe(18)
    members.invite(code)
    from coach.members import Join

    members.join(Join(name="Jun.L", password="synthetic-password", invite=code))
    assert "Jun.L" not in str(quiet.store.docs)


def test_reading_several_documents_at_once(stores):
    store = stores[0]
    store.run(lambda tx: [tx.set("spending/a", {"total": 1}), tx.set("spending/b", {"total": 2})])
    assert store.read(["spending/b", "spending/none", "spending/a"]) == {
        "spending/b": {"total": 2},
        "spending/none": None,
        "spending/a": {"total": 1},
    }
    assert store.read([]) == {}
