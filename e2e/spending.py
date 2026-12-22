"""Built UI → FastAPI with known prices: every learner sees amounts, one account sees everyone's."""

import json
import re
import secrets
import sys

import httpx
from accounts import create, exit_profile, register, sign_in
from anyio.from_thread import start_blocking_portal
from playwright.sync_api import expect
from support import LIVE, OUT, ROOT, STATIC, STUB, btn, fits, go, listen, open_panel, page_for, serve, submit

sys.path.insert(0, str(ROOT / "server"))

from coach.api import create_app  # noqa: E402
from coach.contracts import Submission  # noqa: E402
from coach.demo import Demo  # noqa: E402
from coach.ledger import Ledger, MemoryStore, book, digest, new_secret, utc_now  # noqa: E402
from coach.members import Members, handle  # noqa: E402
from coach.settings import Limits, Settings  # noqa: E402
from coach.studio_demo import StudioDemo  # noqa: E402

REPLY, VOICE, FIX = 2400, 1900, 3100  # Millionths of a US dollar, as the demo books them.


class Fixed(StudioDemo):
    """The answers and prices of the local demo behind the real, metered service."""

    def __init__(self):
        super().__init__("normal")
        self.fail = False

    def prepare(self, task):
        return Demo("normal").prepare(task)

    async def generate(self, prepared, usage):
        if isinstance(prepared, Submission):
            return await Demo("normal").generate(prepared, usage)
        text = await super().generate(prepared, usage)
        return "{}" if self.fail else text

    async def close(self):
        pass


def dollars(micro):
    return f"US${micro / 1e6:.4f}"


def spending(browser, name):
    config = Settings(
        mode="live",
        limits=Limits(unlimited=True),
        origin="https://pages.invalid",
        model="synthetic",
        api_key=new_secret(),
        openai_project="proj_synthetic",
    )
    store = MemoryStore()
    ledger = Ledger(store, config.limits)
    members = Members(ledger)
    provider = Fixed()
    app = create_app(config, ledger=ledger, provider=provider)
    old = [False]
    calls = []
    password = new_secret()

    def invite():
        code = secrets.token_urlsafe(18)
        members.invite(code)
        return code

    def uid(who):
        return store.docs["members/" + digest(handle(who))]["uid"]

    with start_blocking_portal() as loop, page_for(browser, support="auto") as p:
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app))

        def route(r):
            req = r.request
            if req.url.startswith(STATIC):
                return serve(r, LIVE)
            if not req.url.startswith(STUB + "/v1/"):
                return r.fallback() if req.url.startswith("blob:") else r.abort()
            path = req.url.removeprefix(STUB + "/v1/")
            if req.method != "OPTIONS":
                calls.append(path)
            if old[0] and path.startswith("spend"):
                return r.fulfill(
                    status=404,
                    headers={"Access-Control-Allow-Origin": config.origin},
                    json={"code": "bad_route"},
                )
            answer = loop.call(
                client.send,
                client.build_request(
                    req.method, req.url, headers=req.all_headers(), content=req.post_data_buffer
                ),
            )
            headers, body = dict(answer.headers), answer.content
            if old[0]:
                headers.pop("x-hiyori-spend", None)
                if path.startswith("members/"):
                    body = json.dumps({k: v for k, v in answer.json().items() if k != "spending"}).encode()
                    headers["content-length"] = str(len(body))
            return r.fulfill(status=answer.status_code, body=body, headers=headers)

        def total(who):
            return (store.docs.get("spending/" + uid(who)) or {}).get("total", 0)

        def say(text, count):
            p.locator(".talkInput textarea").fill(text)
            p.locator(".talkInput .primary").click()
            expect(p.locator(".bubble.mine")).to_have_count(count)

        try:
            p.route("**/*", route)

            # The page is published before the owner has updated the service.
            old[0] = True
            go(p, "play", STATIC)
            create(p, "美怡", password, invite=invite())
            register(p)
            go(p, "ai/ask", STATIC)
            p.locator(".studioConsent .primary").click()
            p.locator(".askSamples button").first.click()
            p.locator(".answered").wait_for()
            expect(p.locator(".aiCost")).to_have_count(0)
            go(p, "ai", STATIC)
            p.locator(".studioGrid").wait_for()
            expect(p.locator(".mySpending")).to_have_count(0)
            exit_profile(p)
            old[0] = False
            spent = total("美怡")
            assert spent == REPLY

            # Agreeing to use AI includes that the owner sees amounts.
            before = len(calls)
            sign_in(p, "美怡", password)
            p.wait_for_timeout(200)
            assert calls[before:] == ["members/login"]  # Nothing is asked for on its own.
            go(p, "ai", STATIC)
            expect(p.locator(".studioConsent")).to_contain_text("管理員見到每人用咗幾多")
            p.locator(".studioConsent .primary").click()
            expect(p.locator(".mySpending dd b")).to_have_text([dollars(spent)] * 3)
            expect(p.locator(".teamLink")).to_have_count(0)
            fits(p)
            p.screenshot(path=str(OUT / (name + "-spend-hub.png")), full_page=True)

            # Every reply names its price, with the voice that reads it.
            go(p, "ai/talk", STATIC)
            p.locator(".sceneCard").first.click()
            line = p.locator(".talkInput .aiCost")
            expect(line).to_contain_text("呢段對話 US$0 ")
            for n in (1, 2):
                say("コーヒーをください。", n)
                spent += REPLY + VOICE if n == 1 else REPLY
                price = p.locator(".bubble.theirs").nth(n).locator(".paid")
                expect(price).to_have_text(dollars(REPLY + VOICE if n == 1 else REPLY + VOICE))
                spent = total("美怡")
                expect(line).to_contain_text("今日 " + dollars(spent))
            talk = spent - REPLY
            expect(line).to_contain_text("呢段對話 " + dollars(talk))
            fits(p)
            p.screenshot(path=str(OUT / (name + "-spend-talk.png")))
            before = len(calls)
            p.locator(".bubble.theirs").nth(1).locator(".sound").first.click()
            p.wait_for_timeout(300)
            assert len(calls) == before  # The same sentence again is free.

            # Stepping out keeps the sum of this conversation, and starting again resets it.
            go(p, "home", STATIC)
            go(p, "ai/talk", STATIC)
            expect(line).to_contain_text("呢段對話 " + dollars(talk))
            p.locator(".talkInput .hint").last.click()
            p.locator(".talkReview").wait_for()
            spent += REPLY
            expect(p.locator(".talkReview .aiCost")).to_contain_text("呢段對話 " + dollars(talk + REPLY))
            expect(p.locator(".talkReview .aiCost")).to_contain_text("今日 " + dollars(spent))
            btn(p, "もう一度話す").click()
            expect(line).to_contain_text("呢段對話 US$0 ")

            # Any other room, and an answer that could not be used.
            go(p, "ai/ask", STATIC)
            bar = p.locator(".studioRoom > .aiCost")
            expect(bar).to_contain_text("今日 " + dollars(spent))
            p.locator(".studioAsk input").fill("は同が有咩分別？")
            p.locator(".studioAsk .primary").click()
            spent += REPLY
            expect(bar).to_contain_text(
                re.compile("今次 " + re.escape(dollars(REPLY)) + ".*今日 " + re.escape(dollars(spent)))
            )
            provider.fail = True
            p.locator(".studioAsk input").fill("は同が有咩分別？")
            p.locator(".studioAsk .primary").click()
            p.locator(".studioError").wait_for()
            provider.fail = False
            spent += REPLY
            expect(bar).to_contain_text("今日 " + dollars(spent))
            fits(p)
            p.screenshot(path=str(OUT / (name + "-spend-room.png")))

            # Corrections of a written answer.
            go(p, "call/aoki", STATIC)
            listen(p)
            open_panel(p)
            submit(p, "日本時間の午後四時までにお願いします。")
            p.locator(".coachNotes").wait_for()
            spent += FIX
            expect(p.locator(".coach .aiCost")).to_contain_text("今次 " + dollars(FIX))
            expect(p.locator(".coach .aiCost")).to_contain_text("今日 " + dollars(spent))
            fits(p)
            assert total("美怡") == spent

            # Nobody sees the others without being appointed, even with the address.
            go(p, "ai/team", STATIC)
            expect(p.locator(".studioError")).to_contain_text("管理員指定")
            expect(p.locator(".teamPeople")).to_have_count(0)
            exit_profile(p)

            # The owner's account gets its entry with the next sign-in.
            create(p, "Alex", password, invite=invite())
            register(p)
            p.locator(".profile").click()
            p.locator(".memberId").wait_for()
            expect(p.locator(".teamLink")).to_have_count(0)
            members.appoint(["alex"])
            exit_profile(p)
            sign_in(p, "Alex", password)
            now = utc_now()
            people = {
                "Kenji": 7_345_000,
                "Sakura.T": 3_200_500,
                "Longest-Name.In_The-Team1": 910_000,
                "Bo": 1300,
            }
            names = store.docs["config/people"]["names"]
            for who, amount in people.items():
                key = secrets.token_hex(16)
                names[key] = who
                store.docs["spending/" + key] = book(
                    {"months": {"2026-11": 40_000}, "total": 40_000}, now, amount
                )
            names[secrets.token_hex(16)] = "Nono"
            shared = store.docs.get("config/spend-0", {"micro": 0})["micro"]
            store.docs["config/spend-0"] = {"micro": shared + sum(people.values()) + 4 * 40_000 + 77_000}
            p.locator(".profile").click()
            p.locator(".modal .teamLink").click()
            expect(p.locator(".modal")).to_have_count(0)
            rows = p.locator(".teamPeople > li")
            expect(rows).to_have_count(5)
            expect(rows.locator("summary > b")).to_have_text(
                ["Kenji", "Sakura.T", "Longest-Name.In_The-Team1", "Bo", "美怡"]
            )
            expect(rows.first.locator("summary > strong")).to_have_text("US$7.39")
            expect(p.locator(".teamIdle").first).to_have_text("總共未用過：Alex、Nono")
            expect(p.locator(".teamIdle").last).to_contain_text("US$0.08")
            tiles = p.locator(".teamPeriods button")
            everything = sum(people.values()) + 160_000 + spent + 77_000
            expect(tiles.last.locator("b")).to_have_text(f"US${everything / 1e6:.2f}")
            expect(p.locator(".teamBudget p b")).to_have_text(f"US${everything / 1e6:.2f}")
            assert p.locator(".budgetTrack").get_attribute("aria-valuenow") == str(everything // 2_000_000)
            fits(p)
            p.screenshot(path=str(OUT / (name + "-spend-team.png")), full_page=True)
            rows.first.locator("summary").click()
            expect(rows.first.locator("dl")).to_contain_text("2026 年 11 月")
            tiles.first.click()
            expect(rows.first.locator("summary > strong")).to_have_text("US$7.35")
            expect(rows.last.locator("summary > strong")).to_have_text("<US$0.01")
            expect(p.locator(".teamIdle")).to_have_count(1)

            # A near-empty and an empty budget say so in words, not only in colour.
            store.docs["config/budget"] = {"usd": 14}
            btn(p, "更新").click()
            expect(p.locator(".teamBudget small")).to_contain_text("就嚟用完")
            store.docs["config/budget"] = {"usd": 5}
            btn(p, "更新").click()
            expect(p.locator(".teamBudget small")).to_contain_text("預算用完")
            # Taking the right away removes the amounts from the screen.
            members.appoint([])
            btn(p, "更新").click()
            expect(p.locator(".studioError")).to_contain_text("管理員指定")
            expect(p.locator(".teamPeople")).to_have_count(0)
            exit_profile(p)
            texts = json.dumps(store.docs, default=str, ensure_ascii=False)
            assert "コーヒー" not in texts and "咩分別" not in texts
        finally:
            loop.call(client.aclose)
    print(name, "amounts for every learner, everyone's for one account OK", flush=True)
