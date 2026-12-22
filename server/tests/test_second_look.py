"""Questions written by a model are solved again without the key. Doubtful ones never reach a learner."""

import asyncio
import json
import re

import httpx
import pytest
from conftest import API, auth, build, configured, request_id, sign_in, web
from realtime import Realtime
from test_provider import output
from test_studio import DATA, ask, reply_for

from coach import studio, trial
from coach.ledger import Ledger, MemoryStore
from coach.provider import OpenAIProvider
from coach.settings import Limits
from coach.studio_demo import REPLIES

RIGHT = {}
for i, turn in enumerate(REPLIES["lesson"]["turns"]):
    RIGHT["lesson", f"{i}-listen"] = turn["choices"][0]["ja"]
    RIGHT["lesson", f"{i}-reply"] = turn["reply"]["ja"]
    RIGHT["lesson", f"{i}-blank"] = turn["blank"]["options"][0]
for i, quiz in enumerate(REPLIES["story"]["quiz"]):
    RIGHT["story", str(i)] = quiz["options"][0]["ja"]
for i, gap in enumerate(REPLIES["drill"]["questions"]):
    RIGHT["drill", str(i)] = gap["options"][0]


class OpenAI:
    """Writes the demo replies and solves its own questions, apart from the marked ones."""

    def __init__(self, wrong=(), second=(), check=None, broken=()):
        self.wrong, self.second, self.check, self.broken = wrong, second, check, broken
        self.papers, self.kinds = [], []

    async def __call__(self, request):
        if request.url.path == "/v1/audio/transcriptions":
            return httpx.Response(200, json={"text": trial.LINE})
        sent = json.loads(request.content)
        kind = sent["text"]["format"]["name"].removeprefix("hiyori_")
        self.kinds.append(kind)
        if kind in self.broken:
            return httpx.Response(500, json={"error": {"message": "synthetic"}})
        if kind != "check":
            return httpx.Response(200, json=output(json.dumps(reply_for(kind))))
        if self.check:
            return await self.check()
        paper = json.loads(sent["input"][0]["content"])
        self.papers.append((paper, sent))
        answers = []
        for q in paper["questions"]:
            kind = "lesson" if "scene" in paper else "story" if "text" in paper else "drill"
            right = [k for k, v in q["options"].items() if v == RIGHT[kind, q["id"]]]
            assert len(right) == 1 and sorted(q["options"]) == ["A", "B", "C"]
            others = [k for k in "ABC" if k != right[0]]
            best = others[0] if q["id"] in self.wrong else right[0]
            answers.append(
                {"id": q["id"], "best": best, "also": others[:1] if q["id"] in self.second else []}
            )
        return httpx.Response(200, json=output(json.dumps({"answers": answers})))


def service(upstream, realtime=None):
    config = configured(Limits(unlimited=True))
    adapter = OpenAIProvider(config, transport=httpx.MockTransport(upstream))
    if realtime:
        adapter.client.websocket_base_url = realtime.url
    return build(provider=adapter, config=config)


async def make(upstream, kind):
    s = service(upstream)
    async with web(s.app) as c:
        token = await sign_in(c, s.code)
        reply = await c.post("/v1/ai", headers=auth(token), json=ask(kind))
    return reply, next(v for k, v in s.store.docs.items() if k.startswith("requests/"))


async def test_confirmed_questions_stay_and_both_requests_are_counted():
    upstream = OpenAI()
    reply, row = await make(upstream, "lesson")
    turns = reply.json()["result"]["turns"]
    assert upstream.kinds == ["lesson", "check"]
    assert all(len(t["choices"]) == 3 and t["blank"] and t["skip"] == [] for t in turns)
    assert trial.kept("lesson", reply.json()["result"]) == 9
    alone, single = await make(OpenAI(broken=("check",)), "lesson")
    assert alone.status_code == 200 and row["cost"] > single["cost"]
    assert row["input_tokens"] == 2 * single["input_tokens"]
    paper, sent = upstream.papers[0]
    assert len(paper["questions"]) == 9 and sent["store"] is False and sent["text"]["format"]["strict"]
    # The examiner sees the questions and nothing that hints at the key.
    assert not re.search("why|others|note|explan|correct|answer_key", json.dumps(paper))


async def test_a_wrong_key_or_a_second_right_answer_removes_only_that_question():
    upstream = OpenAI(wrong=("0-listen", "1-reply"), second=("2-blank",))
    turns = (await make(upstream, "lesson"))[0].json()["result"]["turns"]
    assert [len(t["choices"]) for t in turns] == [0, 3, 3]
    assert [t["skip"] for t in turns] == [[], ["reply"], []]
    assert [bool(t["blank"]) for t in turns] == [True, True, False]
    quiz = (await make(OpenAI(second=("1",)), "story"))[0].json()["result"]["quiz"]
    assert [q["question"] for q in quiz] == [REPLIES["story"]["quiz"][i]["question"] for i in (0, 2)]
    left = (await make(OpenAI(wrong=("0", "3")), "drill"))[0].json()["result"]["questions"]
    assert len(left) == len(REPLIES["drill"]["questions"]) - 2
    # A drill without one sound question is no drill.
    everything = tuple(str(i) for i in range(5))
    reply, row = await make(OpenAI(wrong=everything), "drill")
    assert reply.status_code == 502 and reply.json()["code"] == "invalid_feedback" and row["cost"] > 0


@pytest.mark.parametrize("fault", ["text", "status", "slow"])
async def test_a_failed_examiner_does_not_cost_the_learner_a_finished_lesson(monkeypatch, fault):
    async def check():
        if fault == "slow":
            await asyncio.sleep(30)
        if fault == "status":
            return httpx.Response(429, json={"error": {"message": "synthetic"}})
        return httpx.Response(200, json=output("{}"))

    if fault == "slow":
        # Only the time left to the examiner is cut short.
        real = asyncio.timeout
        monkeypatch.setattr("coach.api.asyncio.timeout", lambda s: real(0.2 if s <= 12 else s))
    reply, row = await make(OpenAI(check=check), "lesson")
    assert reply.status_code == 200 and row["status"] == "ok"
    assert trial.kept("lesson", {"turns": [{"skip": [], **t} for t in reply.json()["result"]["turns"]]}) == 9


def test_the_position_of_the_right_option_is_shuffled():
    made = {"questions": REPLIES["drill"]["questions"]}
    seen = {tuple(studio.exam("drill", made)[1].values()) for _ in range(40)}
    assert len(seen) > 5
    assert studio.exam("talk", {}) == ({"questions": []}, {})


async def test_the_trial_uses_every_feature_and_reports_what_fails(capsys):
    assert set(trial.KINDS) == set(DATA) == set(studio.KINDS)
    for kind, (_, level, data) in trial.KINDS.items():
        data = {"image": trial.picture()} if kind == "photo" else data
        studio.StudioRequest.read({"kind": kind, "level": level, "request_id": request_id(), "data": data})
    async with Realtime() as realtime:
        s = service(OpenAI(), realtime)
        async with web(s.app) as c:
            token = await sign_in(c, s.code)
        assert await trial.Trial(API, token, httpx.ASGITransport(app=s.app)).run() == []
    text = capsys.readouterr().out
    assert text.count("✓") == 13 and "保留 9 / 9 題" in text and token not in text
    # The owner sees what the trial really cost, from the same counts as the bill.
    booked = sum(v.get("cost", 0) for k, v in s.store.docs.items() if k.startswith("requests/"))
    assert f"今次試用使費 US${booked / 1e6:.3f}" in text and booked > 10_000
    assert not any(k.startswith("spending/") for k in s.store.docs)
    # One feature is broken, and speech answers with other words.
    async with Realtime(*["いいえ。"] * 4) as realtime:
        s = service(OpenAI(broken=("story",)), realtime)
        async with web(s.app) as c:
            token = await sign_in(c, s.code)
        failed = await trial.Trial(API, token, httpx.ASGITransport(app=s.app)).run()
        again = await trial.Trial(API, token, httpx.ASGITransport(app=s.app)).run(["即興会話"])
    assert sorted(failed) == sorted(["お話メーカー", "朗讀同聽寫"]) and again == []
    assert "misread" in capsys.readouterr().out


@pytest.mark.parametrize(
    "new,old,expected",
    [([], [], ([], [])), (["a"], ["a"], (["a"], [])), (["a", "b"], ["b"], (["a", "b"], ["a"]))],
)
def test_the_trial_code_is_withdrawn_and_failures_are_compared(monkeypatch, new, old, expected):
    store = MemoryStore()
    ledger = Ledger(store, Limits())
    tried = []

    class Fake:
        def __init__(self, url, token, transport):
            self.url = url
            assert ledger.balance(token)

        async def run(self, only=None):
            tried.append((self.url, only))
            return new if only is None else old

    monkeypatch.setattr(trial, "Trial", Fake)
    assert trial.try_ai(ledger, "new", "old") == expected
    assert tried == [("new", None)] + ([("old", new)] if new else [])
    assert not [k for k in store.docs if k.startswith("codes/")]
    session = next(k for k in store.docs if k.startswith("sessions/"))
    assert store.docs[session]["code_key"] not in store.docs
