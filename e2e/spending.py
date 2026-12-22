"""Built UI → FastAPI with known prices: every learner sees amounts, one account sees everyone's."""

import json
import re
import secrets
import sys
from contextlib import contextmanager
from types import SimpleNamespace

import httpx
from accounts import create, exit_profile, register, sign_in
from anyio.from_thread import start_blocking_portal
from playwright.sync_api import expect
from support import LIVE, OUT, ROOT, STATIC, STUB, btn, fits, go, listen, open_panel, page_for, serve, submit

sys.path.insert(0, str(ROOT / "server"))

from coach.admin import set_budget  # noqa: E402
from coach.api import create_app  # noqa: E402
from coach.contracts import Submission  # noqa: E402
from coach.demo import Demo  # noqa: E402
from coach.ledger import Ledger, MemoryStore, book, new_secret, utc_now  # noqa: E402
from coach.members import Members, member_key  # noqa: E402
from coach.settings import Limits, Settings  # noqa: E402
from coach.studio_demo import StudioDemo  # noqa: E402

# Millionths of a US dollar, as the demo books them.
REPLY, VOICE, HEARD, FIX = 2400, 1900, 300, 3100
# The first amount of a line is zero. "US$0" alone would also be found in US$0.0024.
NOTHING = re.compile(r"^(今次|呢段對話) US\$0(?![.\d])")
# A recording without a microphone, in every browser.
MICROPHONE = """
  navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] })
  window.MediaRecorder = class {
    constructor(stream) { Object.assign(this, { stream, state: 'inactive', mimeType: 'audio/webm' }) }
    start() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      this.ondataavailable({ data: new Blob([new Uint8Array(6000)], { type: 'audio/webm' }) })
      this.onstop()
    }
  }"""
# The last of these elements stands between the top and the input, which covers the rest.
SEEN = """name => {
  const box = [...document.querySelectorAll(name)].at(-1)?.getBoundingClientRect()
  return box && box.top >= 0 && box.bottom <= document.querySelector('.talkInput').getBoundingClientRect().top
}"""


class Fixed(StudioDemo):
    """The answers and prices of the local demo behind the real, metered service."""

    def __init__(self):
        super().__init__("normal")
        self.fail = self.silent = False

    def prepare(self, task):
        return Demo("normal").prepare(task)

    async def generate(self, prepared, usage):
        if isinstance(prepared, Submission):
            return await Demo("normal").generate(prepared, usage)
        text = await super().generate(prepared, usage)
        return "{}" if self.fail else text

    async def listen(self, audio, kind, usage):
        text = await super().listen(audio, kind, usage)
        return "" if self.silent else text

    async def close(self):
        pass


def dollars(micro):
    return f"US${micro / 1e6:.4f}"


@contextmanager
def service(browser):
    """One page with a service of its own. `old` makes it the release before amounts, and
    `hold` keeps answers back until `release`, like a slow connection."""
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
    s = SimpleNamespace(
        store=store,
        ledger=ledger,
        members=Members(ledger),
        provider=Fixed(),
        password=new_secret(),
        calls=[],
        old=False,
        hold=False,
    )
    app = create_app(config, ledger=ledger, provider=s.provider)
    held = []

    def invite():
        code = secrets.token_urlsafe(18)
        s.members.invite(code)
        return code

    def total(who):
        uid = store.docs[member_key(who)]["uid"]
        return (store.docs.get("spending/" + uid) or {}).get("total", 0)

    with start_blocking_portal() as loop, page_for(browser, support="auto") as p:
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app))

        def answer(r, path):
            req = r.request
            if s.old and path.startswith("spend"):
                return r.fulfill(
                    status=404,
                    headers={"Access-Control-Allow-Origin": config.origin},
                    json={"code": "bad_route"},
                )
            reply = loop.call(
                client.send,
                client.build_request(
                    req.method, req.url, headers=req.all_headers(), content=req.post_data_buffer
                ),
            )
            headers, body = dict(reply.headers), reply.content
            if s.old:
                headers.pop("x-hiyori-spend", None)
                if path.startswith("members/"):
                    body = json.dumps({k: v for k, v in reply.json().items() if k != "spending"}).encode()
                    headers["content-length"] = str(len(body))
            return r.fulfill(status=reply.status_code, body=body, headers=headers)

        def route(r):
            req = r.request
            if req.url.startswith(STATIC):
                return serve(r, LIVE)
            if not req.url.startswith(STUB + "/v1/"):
                return r.fallback() if req.url.startswith("blob:") else r.abort()
            path = req.url.removeprefix(STUB + "/v1/")
            if req.method != "OPTIONS":
                s.calls.append(path)
                if s.hold:
                    return held.append((r, path))
            return answer(r, path)

        def release():
            s.hold = False
            while held:
                answer(*held.pop(0))

        s.p, s.invite, s.total, s.release = p, invite, total, release
        try:
            p.route("**/*", route)
            go(p, "play", STATIC)
            yield s
            texts = json.dumps(store.docs, default=str, ensure_ascii=False)
            assert "コーヒー" not in texts and "咩分別" not in texts
        finally:
            loop.call(client.aclose)


def say(p, count, text="コーヒーをください。"):
    p.locator(".talkInput textarea").fill(text)
    p.locator(".talkInput .primary").click()
    expect(p.locator(".bubble.mine")).to_have_count(count)


def learner(browser, name):
    with service(browser) as s:
        p = s.p
        # The page is published before the owner has updated the service.
        s.old = True
        create(p, "美怡", s.password, invite=s.invite())
        register(p)
        go(p, "ai/ask", STATIC)
        # It must not promise amounts that do not come.
        expect(p.locator(".studioConsent li")).to_have_count(4)
        p.locator(".studioConsent .primary").click()
        p.locator(".askSamples button").first.click()
        p.locator(".answered").wait_for()
        expect(p.locator(".aiCost")).to_have_count(0)
        go(p, "ai", STATIC)
        p.locator(".studioGrid").wait_for()
        expect(p.locator(".mySpending")).to_have_count(0)
        exit_profile(p)
        s.old = False
        spent = s.total("美怡")
        assert spent == REPLY

        # Agreeing to use AI includes that the owner sees amounts next to a name.
        before = len(s.calls)
        sign_in(p, "美怡", s.password)
        p.wait_for_timeout(200)
        assert s.calls[before:] == ["members/login"]  # Nothing is asked for on its own.
        go(p, "ai", STATIC)
        expect(p.locator(".studioConsent")).to_contain_text("你嘅登入名同金額會存入資料庫")
        expect(p.locator(".studioConsent")).to_contain_text("管理員同佢指定嘅帳戶見到每人用咗幾多")
        p.locator(".studioConsent .primary").click()
        expect(p.locator(".mySpending dd b")).to_have_text([dollars(spent)] * 3)
        expect(p.locator(".teamLink")).to_have_count(0)
        fits(p)
        p.screenshot(path=str(OUT / (name + "-spend-hub.png")), full_page=True)

        # Every reply names its price, with the voice that reads it.
        go(p, "ai/talk", STATIC)
        p.locator(".sceneCard").first.click()
        line = p.locator(".talkInput .aiCost")
        expect(line).to_contain_text(NOTHING)
        for n in (1, 2):
            say(p, n)
            price = p.locator(".bubble.theirs").nth(n).locator(".paid")
            expect(price).to_have_text(dollars(REPLY + VOICE))
            spent = s.total("美怡")
            expect(line).to_contain_text("今日 " + dollars(spent))
        talk = spent - REPLY
        expect(line).to_contain_text("呢段對話 " + dollars(talk))
        fits(p)
        p.screenshot(path=str(OUT / (name + "-spend-talk.png")))
        before = len(s.calls)
        p.locator(".bubble.theirs").nth(1).locator(".sound").first.click()
        p.wait_for_timeout(300)
        assert len(s.calls) == before  # The same sentence again is free.

        # Stepping out keeps the sum of this conversation, and starting again resets it.
        go(p, "home", STATIC)
        go(p, "ai/talk", STATIC)
        expect(line).to_contain_text("呢段對話 " + dollars(talk))
        p.locator(".talkInput .hint").last.click()
        p.locator(".talkReview").wait_for()
        spent += REPLY
        expect(p.locator(".talkReview .aiCost")).to_contain_text("呢段對話 " + dollars(talk + REPLY))
        expect(p.locator(".talkReview .aiCost")).to_contain_text("今日 " + dollars(spent))
        # A review is read from its beginning.
        expect(p.locator(".talkReview h2")).to_be_in_viewport()
        btn(p, "もう一度話す").click()
        expect(line).to_contain_text(NOTHING)

        # Any other room, and an answer that could not be used.
        go(p, "ai/ask", STATIC)
        bar = p.locator(".studioRoom > .aiCost")
        expect(bar).to_contain_text(NOTHING)
        expect(bar).to_contain_text("今日 " + dollars(spent))
        p.locator(".studioAsk input").fill("は同が有咩分別？")
        p.locator(".studioAsk .primary").click()
        spent += REPLY
        expect(bar).to_contain_text(
            re.compile("今次 " + re.escape(dollars(REPLY)) + ".*今日 " + re.escape(dollars(spent)))
        )
        s.provider.fail = True
        p.locator(".studioAsk input").fill("は同が有咩分別？")
        p.locator(".studioAsk .primary").click()
        p.locator(".studioError").wait_for()
        s.provider.fail = False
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
        assert s.total("美怡") == spent

        # Nobody sees the others without being appointed, even with the address.
        go(p, "ai/team", STATIC)
        expect(p.locator(".studioError")).to_contain_text("管理員指定")
        expect(p.locator(".teamPeople")).to_have_count(0)
    print(name, "amounts beside every answer and in every room OK", flush=True)


def apart(browser, name):
    """An amount belongs to what it was paid for, wherever the learner goes in the meantime."""
    with service(browser) as s:
        p = s.p
        p.add_init_script(MICROPHONE)
        p.reload()
        create(p, "Mei", s.password, invite=s.invite())
        register(p)
        go(p, "ai/talk", STATIC)
        p.locator(".studioConsent .primary").click()
        p.locator(".sceneCard").first.click()
        line = p.locator(".talkInput .aiCost")
        bar = p.locator(".studioRoom > .aiCost")
        price = p.locator(".bubble.theirs").nth(1).locator(".paid")
        both = dollars(REPLY + VOICE)
        say(p, 1)
        expect(price).to_have_text(both)
        p.wait_for_function(SEEN, arg=".bubble.theirs")
        say(p, 2)
        p.wait_for_function(SEEN, arg=".bubble.theirs")
        expect(line).to_contain_text("呢段對話 " + dollars(2 * (REPLY + VOICE)))
        p.evaluate("() => { navigator.mediaDevices.getUserMedia = async () => { throw Error('denied') } }")
        p.wait_for_timeout(800)  # The page has come to rest.
        p.locator(".talkInput .mic").click()
        p.wait_for_function(SEEN, arg=".studioError")
        p.evaluate("() => {" + MICROPHONE + "}")

        # Opening another room is free, and a story read there is not a part of the reply.
        go(p, "ai/story", STATIC)
        expect(bar).to_contain_text(NOTHING)
        p.locator(".themeGrid button").first.click()
        expect(bar).to_contain_text("今次 " + dollars(REPLY))
        p.locator(".storyText .sound").first.click()
        expect(bar).to_contain_text("今次 " + both)
        go(p, "ai/talk", STATIC)
        expect(price).to_have_text(both)

        # What was dictated and not sent stays in its own conversation.
        for _ in range(2):
            p.locator(".talkInput .mic").click()
        expect(p.locator(".talkInput textarea")).to_have_value("コーヒーをください。")
        expect(line).to_contain_text("呢段對話 " + dollars(2 * (REPLY + VOICE) + HEARD))
        btn(p, "← 場面を選ぶ").click()
        # From far down the list a scene still opens at its description.
        p.locator(".sceneCard").last.click()
        expect(p.locator(".talkBrief h1")).to_be_in_viewport()
        expect(line).to_contain_text(NOTHING)
        say(p, 1)
        expect(price).to_have_text(both)

        # A scene made to order is the first thing paid for in its conversation.
        btn(p, "← 場面を選ぶ").click()
        p.locator("#scene-idea").fill("同上司去食飯")
        p.locator(".studioAsk .primary").click()
        expect(line).to_contain_text("呢段對話 " + dollars(REPLY))

        # Cancelling stops the wait and not the bill, and it never touches what is typed next.
        go(p, "ai/ask", STATIC)
        spent = s.total("Mei")
        question = p.locator(".studioAsk input")
        s.hold = True
        question.fill("は同が有咩分別？")
        p.locator(".studioAsk .primary").click()
        btn(p, "キャンセル").click()
        expect(p.locator(".studioError")).to_contain_text("照計使費")
        expect(bar).to_contain_text(NOTHING)
        question.fill("第二條問題")
        s.release()
        spent += REPLY
        expect(bar).to_contain_text("今次 " + dollars(REPLY))
        expect(bar).to_contain_text("今日 " + dollars(spent))
        expect(question).to_have_value("第二條問題")
        expect(p.locator(".answered")).to_have_count(0)
        s.hold = True
        p.locator(".studioAsk .primary").click()
        p.locator(".studioBusy").wait_for()
        go(p, "ai/game", STATIC)
        s.release()
        spent += REPLY
        expect(bar).to_contain_text(NOTHING)
        expect(bar).to_contain_text("今日 " + dollars(spent))
        # The note about a cancelled essay does not follow to the next topic.
        go(p, "ai/write", STATIC)
        p.locator(".writingList button").first.click()
        p.locator(".writeBox textarea").fill("今日は会議がありました。")
        s.hold = True
        p.locator(".writeBox .primary").click()
        btn(p, "キャンセル").click()
        expect(p.locator(".studioError")).to_have_count(1)
        btn(p, "← 別のテーマ 揀第二題").click()
        p.locator(".writingList button").nth(1).click()
        expect(p.locator(".writeBox textarea")).to_have_value("")
        expect(p.locator(".studioError")).to_have_count(0)
        s.release()
        spent += REPLY
        expect(bar).to_contain_text("今日 " + dollars(spent))
        go(p, "call/aoki", STATIC)
        listen(p)
        open_panel(p)
        s.hold = True
        submit(p, "日本時間の午後四時までにお願いします。")
        btn(p, "キャンセル").click()
        s.release()
        spent += FIX
        expect(p.locator(".coach .aiCost")).to_contain_text("今次 " + dollars(FIX))
        expect(p.locator(".coach .aiCost")).to_contain_text("今日 " + dollars(spent))
        expect(p.locator(".coachNotes")).to_have_count(0)

        # In an ordinary lesson: a recording in which nothing was heard is paid for as well.
        s.provider.silent = True
        go(p, "home", STATIC)
        p.locator(".sentence button.link").click()
        for _ in range(2):
            p.locator(".recorder .mic").click()
        p.locator(".recorder .primary.compact").click()
        p.locator(".studioError").wait_for()
        checked = p.locator(".practice .aiCost").last
        expect(checked).to_contain_text("今次 " + dollars(HEARD))
        # The question about the same sentence has its own amount, and the check keeps its own.
        p.locator(".askAi").first.click()
        window = p.locator(".modal .aiCost")
        expect(window).to_contain_text(NOTHING)
        p.locator(".sentenceHelp .secondary").click()
        expect(window).to_contain_text("今次 " + dollars(REPLY))
        p.locator(".modal .iconBtn").first.click()
        expect(checked).to_contain_text("今次 " + dollars(HEARD))

        # A lesson made by AI shows the amounts in its window too, and again its own afterwards.
        go(p, "ai/lesson", STATIC)
        p.locator(".studioAsk input").fill("薬局")
        p.locator(".studioAsk .primary").click()
        p.locator(".saveMade").click()
        expect(bar).to_contain_text("今次 " + dollars(REPLY))
        p.locator(".askAi").first.click()
        p.locator(".sentenceHelp .secondary").click()
        p.locator(".sentenceHelp .sound").first.click()
        expect(window).to_contain_text("今次 " + both)
        expect(window).to_be_visible()
        fits(p)
        p.locator(".modal .iconBtn").first.click()
        expect(bar).to_contain_text("今次 " + dollars(REPLY))
        # Opening a kept lesson is free.
        btn(p, "← 一覧に戻る 返回").click()
        p.locator(".madeList button").first.click()
        p.locator(".pointCard").wait_for()
        expect(bar).to_contain_text(NOTHING)
        assert s.total("Mei") == spent + HEARD + 3 * REPLY + VOICE
    print(name, "amounts kept apart, cancelled answers counted OK", flush=True)


def owner(browser, name):
    """The appointed account sees names and amounts, also while AI is paused."""
    with service(browser) as s:
        p, store = s.p, s.store
        create(p, "美怡", s.password, invite=s.invite())
        register(p)
        go(p, "ai/ask", STATIC)
        p.locator(".studioConsent .primary").click()
        p.locator(".askSamples button").first.click()
        p.locator(".answered").wait_for()
        exit_profile(p)
        create(p, "Alex", s.password, invite=s.invite())
        register(p)
        p.locator(".profile").click()
        p.locator(".memberId").wait_for()
        expect(p.locator(".teamLink")).to_have_count(0)
        s.members.appoint(["alex"])
        exit_profile(p)
        sign_in(p, "Alex", s.password)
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
        since = store.docs["config/people"]["since"].replace("-", "/")
        p.locator(".profile").click()
        p.locator(".modal .teamLink").click()
        expect(p.locator(".modal")).to_have_count(0)
        rows = p.locator(".teamPeople > li")
        amounts = rows.locator(".teamRow > strong")
        expect(rows).to_have_count(5)
        expect(rows.locator(".teamRow > b")).to_have_text(
            ["Kenji", "Sakura.T", "Longest-Name.In_The-Team1", "Bo", "美怡"]
        )
        expect(amounts.first).to_have_text("US$7.39")
        # Whoever used AI before the count began is not said to have used nothing.
        expect(p.locator(".teamIdle").first).to_have_text("未有使費紀錄：Alex、Nono")
        expect(p.locator(".teamIdle").last).to_contain_text("US$0.08")
        expect(p.locator(".teamNote")).to_contain_text(f"{since} 開始逐人計算，之前嘅使費只計入「總共」")
        tiles = p.locator(".teamPeriods button")
        everything = sum(people.values()) + 160_000 + REPLY + 77_000
        expect(tiles.last.locator("b")).to_have_text(f"US${everything / 1e6:.2f}")
        expect(p.locator(".teamBudget p b")).to_have_text(f"US${everything / 1e6:.2f}")
        assert p.locator(".budgetTrack").get_attribute("aria-valuenow") == str(everything // 2_000_000)
        # The bar and the figure under it say the same.
        share = p.evaluate("""() => { const [track, bar] = document.querySelectorAll('.teamRow i')
          return bar.getBoundingClientRect().width / track.getBoundingClientRect().width }""")
        assert abs(share - 7_385_000 / everything) < 0.01
        fits(p)
        p.screenshot(path=str(OUT / (name + "-spend-team.png")), full_page=True)
        rows.first.locator("summary").click()
        expect(rows.first.locator("dl")).to_contain_text("2026 年 11 月")
        tiles.first.click()
        expect(amounts.first).to_have_text("US$7.35")
        expect(amounts.last).to_have_text("<US$0.01")
        expect(p.locator(".teamIdle")).to_have_text("今日未有使費紀錄：Alex、Nono")
        # An earlier month is still there after a new one has begun.
        month = p.locator(".teamMonths")
        month.select_option("2026-11")
        expect(p.locator(".teamSpending h2").first).to_have_text("每人用咗幾多（2026 年 11 月）")
        expect(amounts).to_have_text(["US$0.04"] * 4)
        expect(p.locator('.teamPeriods [aria-pressed="true"]')).to_have_count(0)
        tiles.last.click()
        expect(month).to_have_value("")

        # Starting the budget again does not make anything look unspent.
        expect(p.locator(".teamBudget")).not_to_contain_text("由零重新計過")
        set_budget(s.ledger, 200, restart=True)
        btn(p, "更新").click()
        expect(p.locator(".teamBudget p b")).to_have_text("US$0")
        expect(p.locator(".teamBudget")).to_contain_text("由零重新計過")
        expect(tiles.last.locator("b")).to_have_text(f"US${everything / 1e6:.2f}")

        # A near-empty and an empty budget say so in words, not only in colour.
        store.docs["config/spend-0"] = {"micro": everything}
        set_budget(s.ledger, 14)
        btn(p, "更新").click()
        expect(p.locator(".teamBudget > small")).to_contain_text("就嚟用完")
        set_budget(s.ledger, 5)
        btn(p, "更新").click()
        expect(p.locator(".teamBudget > small")).to_contain_text("預算用完")

        # The owner pauses AI and signs in to see who has spent so much.
        store.docs["config/coach"] = {"enabled": False}
        exit_profile(p)
        sign_in(p, "Alex", s.password)
        p.locator(".profile").click()
        p.locator(".modal .teamLink").click()
        expect(rows).to_have_count(5)
        go(p, "ai/ask", STATIC)
        expect(p.locator(".studioClosed")).to_contain_text("AI 暫停緊")
        expect(p.locator(".studioClosed .teamLink")).to_have_count(1)
        exit_profile(p)
        sign_in(p, "美怡", s.password)
        go(p, "ai/team", STATIC)
        expect(p.locator(".studioClosed")).to_contain_text("AI 暫停緊")
        expect(p.locator(".teamLink")).to_have_count(0)
        exit_profile(p)
        store.docs["config/coach"] = {"enabled": True}

        # Taking the right away removes the amounts from the screen.
        sign_in(p, "Alex", s.password)
        go(p, "ai/team", STATIC)
        expect(rows).to_have_count(5)
        s.members.appoint([])
        btn(p, "更新").click()
        expect(p.locator(".studioError")).to_contain_text("管理員指定")
        expect(p.locator(".teamPeople")).to_have_count(0)
    print(name, "everyone's amounts for one account, also while paused OK", flush=True)


def spending(browser, name):
    learner(browser, name)
    apart(browser, name)
    owner(browser, name)
