"""Guest journey tests. Run after npm run travel:build. No production accounts, mic or AI are used."""

import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

TRAVEL = Path(__file__).resolve().parents[1]
KEY = "tabibiyori-progress-1:guest"
OUT = Path(os.getenv("TRAVEL_TEST_DIR", TRAVEL.parent / "test-results/travel"))
OUT.mkdir(parents=True, exist_ok=True)
CATALOG = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {index} from './src/content.js'; console.log(JSON.stringify(index))",
        ],
        cwd=TRAVEL,
    )
)
passes = []
server_unreachable = Event()
hold_download = Event()
resume_download = Event()
transfers = []
transient_failure = Event()


def ok(name):
    passes.append(name)
    print("PASS", name, flush=True)


@contextmanager
def site(dist=None):
    live = os.getenv("TRAVEL_URL")
    if live:
        yield live
        return
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp) / "hiyori"
        folder.mkdir()
        (folder / "travel").symlink_to(
            Path(dist or os.environ.get("TRAVEL_DIST", TRAVEL / "dist")).resolve(), target_is_directory=True
        )

        class Handler(SimpleHTTPRequestHandler):
            def __init__(self, *a, **kw):
                super().__init__(*a, directory=tmp, **kw)

            def handle(self):
                if server_unreachable.is_set():
                    self.connection.shutdown(socket.SHUT_RDWR)
                    return
                super().handle()

            def log_message(self, *a):
                pass

            def do_GET(self):
                if self.headers.get("X-Trip-Download") == "1":
                    transfers.append(self.path)
                    if "/packs/" in self.path:
                        if hold_download.is_set() and len(transfers) > 3:
                            resume_download.wait(10)
                        elif transient_failure.is_set():
                            transient_failure.clear()
                            self.send_error(503)
                            return
                super().do_GET()

            def copyfile(self, src, dst):
                try:
                    super().copyfile(src, dst)
                except (BrokenPipeError, ConnectionResetError):
                    pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        try:
            Thread(target=server.serve_forever, daemon=True).start()
            yield "http://127.0.0.1:" + str(server.server_port) + "/hiyori/travel/"
        finally:
            server.shutdown()
            server.server_close()


def data(p):
    return p.evaluate("k=>JSON.parse(localStorage.getItem(k))", KEY)


def game(p, id):
    return data(p)["runs"][id]


def snap(p, name):
    p.evaluate("document.fonts.ready")
    p.evaluate("Promise.all([...document.images].map(i=>i.decode()))")
    p.wait_for_timeout(400)
    p.screenshot(path=OUT / (name + ".png"))


def fits(p):
    size = p.evaluate(
        """()=>[innerWidth,document.documentElement.scrollWidth, ...Array.from(document.querySelectorAll("dialog[open],.sheet")).map(d=>d.scrollWidth-d.clientWidth)]"""
    )
    assert size[0] + 1 >= size[1] and all(n <= 1 for n in size[2:]), (size, p.url)
    # Scrolling a long lesson to its last control must leave it above the mobile bar.
    if p.locator(".verdict .primary").count():
        p.evaluate("scrollTo(0,document.body.scrollHeight)")
        top = p.locator("nav").bounding_box()
        c = p.locator(".verdict .primary").bounding_box()
        assert c["y"] + c["height"] <= top["y"] + 1, (p.url, c, top)


def init(browser, base, w=390, route="#map"):
    p = browser.new_context(
        viewport={"width": w, "height": 844},
        is_mobile=w <= 790,
        has_touch=w <= 790,
        locale="zh-HK",
        accept_downloads=True,
    ).new_page()
    p.set_default_timeout(15000)
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.on(
        "request",
        lambda req: errors.append(req.url) if not req.url.startswith((base, "data:", "blob:")) else None,
    )
    p.on(
        "response",
        lambda res: (
            errors.append((res.url, res.status))
            if res.status >= 400 and not res.url.endswith("favicon.ico")
            else None
        ),
    )
    p.add_init_script("""window.voiceEvents=[];
      const Player=window.Audio;
      window.Audio=function(...args){
        const player=new Player(...args);
        player.addEventListener('playing',()=>voiceEvents.push({key:player.src.split('/').pop(),rate:player.playbackRate}));
        return player
      }""")
    p.goto(base + route)
    p.locator(".hero" if route == "#map" else ".townHero").wait_for()
    p.evaluate("document.fonts.ready")
    return p, errors


def listen(p, selector, key, rate=1):
    before = p.evaluate("voiceEvents.length")
    p.locator(selector).first.click()
    p.wait_for_function("n=>voiceEvents.length>n", arg=before, timeout=12000)
    last = p.evaluate("voiceEvents.at(-1)")
    assert last["key"] == key + ".mp3" and abs(last["rate"] - rate) < 0.01, last


def named(p, name):
    return p.get_by_role("button", name=name, exact=True)


def choose(p, order, v, kind="reply"):
    p.locator(".options button").nth(order[kind].index(v)).click()
    p.locator(".verdict" if v == 0 else ".tryAgain").wait_for()


def tile(p, order, v):
    p.locator(".tiles button").nth(order["build"].index(v)).click()


def advance(p, selector):
    p.locator(".verdict .primary").click()
    p.locator(selector).first.wait_for()


def flow(browser, base, engine):
    p, errors = init(browser, base)
    p.evaluate("localStorage.setItem('hiyori-guest-v2', 'preserve-existing-work-save')")
    fits(p)
    assert p.locator("nav button").count() == 4
    assert not re.search("Amanda|Iris|内.?監査|AI 会話|社長|会社", p.locator("body").inner_text())
    snap(p, engine + "-map")
    p.locator(".locked .stopCard").first.click()
    expect(p.locator("dialog")).to_contain_text("羽田空港")
    fits(p)
    p.locator("dialog .linkBtn").click()
    expect(p.locator(".script h1")).to_have_text("東京駅")
    p.goto(base + "#game/t02")
    p.locator(".hero").wait_for()
    assert data(p) is None
    p.locator(".cities button").last.click()
    expect(p.locator(".hero h1")).to_contain_text("大阪")
    snap(p, engine + "-osaka")
    for i in range(5):
        p.locator(".levels button").nth(i).click()
        assert data(p)["level"] == "N" + str(5 - i)
        assert p.locator(".station").count() == 5
        assert p.locator(".locked").count() == 4
    p.locator(".levels button").first.click()
    p.locator(".cities button").first.click()
    p.locator(".bigStart").click()
    p.locator(".briefing").wait_for()
    named(p, "先にことばを見る 2 語").click()
    assert p.locator(".wordPreview .phrase").count() == 2
    listen(p, ".wordPreview .sound:not(.round)", "t01w0", 0.75)
    p.locator(".wordPreview .save").first.click()
    assert data(p)["saved"] == ["t01w0"]
    assert data(p)["days"] == {}
    p.locator(".modes button").last.click()
    fits(p)
    p.locator(".briefing .primary").click()
    p.locator(".freeSpeak").wait_for()
    assert p.locator(".model,.options,.partner .quote,.playing").count() == 0
    assert "我要去品川" not in p.locator("main").inner_text()
    assert "t011.mp3" not in str(p.evaluate("voiceEvents"))
    ok(engine + " lock, book preview, 10 routes, skip, audio speed, mode and bookmarks")
    listen(p, ".audioPrimary", "t010")
    snap(p, engine + "-speak")
    r = game(p, "t01")
    p.locator(".back").click()
    p.locator(".bigStart").click()
    p.locator(".briefing .primary").click()
    p.locator(".freeSpeak").wait_for()
    assert game(p, "t01") == r
    p.locator(".freeSpeak .primary").click()
    p.locator(".options").wait_for()
    assert p.locator(".model").count() == 0
    order = r["order"]
    p.reload()
    p.locator(".options").wait_for()
    assert game(p, "t01")["order"] == order
    choose(p, order, 2)
    expect(p.locator(".tryAgain")).to_contain_text("新宿")
    assert p.locator(".model").count() == 0
    p.reload()
    p.locator(".options button.bad").wait_for()
    assert game(p, "t01")["misses"] == [2]
    choose(p, order, 0)
    listen(p, ".model .sound", "t011")
    expect(p.locator(".model")).to_contain_text("我要去品川")
    fits(p)
    advance(p, ".listenQuestion")
    assert game(p, "t01")["scores"] == [False]
    assert p.locator(".options button:disabled").count() == 3
    listen(p, ".listenQuestion .sound", "t01q")
    assert p.locator(".options button:disabled").count() == 3
    listen(p, ".audioPrimary", "t012")
    choose(p, order, 1, "listen")
    choose(p, order, 0, "listen")
    assert p.locator(".partner .quote").count() == 1
    ok(
        engine
        + " save/resume before speaking, before choice and after miss, model only after success, real MP3 listening"
    )
    advance(p, ".tiles")
    for tileID in (2, 0, 1):
        tile(p, order, tileID)
    named(p, "確認する").click()
    p.locator(".fact").wait_for()
    for tileID in (0, 1):
        tile(p, order, tileID)
    p.reload()
    p.locator(".tiles").wait_for()
    assert game(p, "t01")["input"] == [0, 1]
    tile(p, order, 2)
    named(p, "確認する").click()
    advance(p, ".exchange")
    assert p.locator(".myLine .phrase").count() == 0
    named(p, "お手本を見る").click()
    assert p.locator(".myLine .phrase").count() == 2
    # No mic required.
    p.locator(".modes button").first.click()
    choose(p, order, 1, "bonus")
    choose(p, order, 0, "bonus")
    listen(p, ".fact .sound", "t01k")
    fits(p)
    advance(p, ".result")
    assert data(p)["stamps"]["t01"]["stars"] == 1
    assert next(iter(data(p)["days"].values()))["xp"] == 40
    assert p.locator(".grade .good").count() == 0
    snap(p, engine + "-result")
    p.locator(".result .outline").click()
    p.locator(".reviewItem").first.wait_for()
    assert p.locator(".reviewItem").count() == 5
    p.locator(".reviewItem").filter(has_text="聞き取り").click()
    p.locator(".partner .tiny").click()
    review = data(p)["drills"]["t01.listen"]
    assert review["hint"]
    p.reload()
    p.locator(".options").wait_for()
    assert review == data(p)["drills"]["t01.listen"]
    choose(p, review["order"], 0, "listen")
    advance(p, ".result")
    assert data(p)["reviews"]["t01.listen"]["rank"] == 0
    p.locator(".result .primary").click()
    p.locator(".reviewItem").filter(has_text="聞き取り").click()
    listen(p, ".partner .audioPrimary", "t012")
    choose(p, data(p)["drills"]["t01.listen"]["order"], 0, "listen")
    advance(p, ".result")
    assert data(p)["reviews"]["t01.listen"]["rank"] == 1
    assert data(p)["reviews"]["t01.talk"]["rank"] == 0
    assert next(iter(data(p)["days"].values()))["xp"] == 45
    p.locator("nav button").first.click()
    expect(p.locator(".active .stopTitle")).to_contain_text("東京駅")
    assert p.locator(".locked").count() == 3
    ok(engine + " tile retry, self-assessment, bonus, stars, XP, unlocks, independent single-skill review")
    p.locator("nav button").nth(1).click()
    box = p.locator(".searchBar input")
    box.fill("救護車")
    assert p.locator(".bookEntry").count() >= 2
    p.locator(".entryLabel button").first.click()
    assert p.locator("dialog ruby").count() == 0
    listen(p, "dialog .audioPrimary", "p002v")
    p.locator("dialog .round").first.click()
    box.fill("キャッシュレス決済なしテスト")
    assert p.locator(".bookEntry").count() == 0
    box.fill("しながわ")
    p.locator(".bookEntry").first.wait_for()
    box.fill("にっぽんばし")
    p.locator(".bookEntry").first.wait_for()
    box.fill("USJ")
    expect(p.locator(".bookEntry").first).to_contain_text("環球城站")
    box.fill("澀谷")
    expect(p.locator(".bookEntry").filter(has_text="あなた").first).to_contain_text("ハチ")
    box.fill("119")
    expect(p.locator(".safety")).to_contain_text("110")
    assert p.locator(".bookEntry").count() == 2
    p.locator(".bookTabs button").last.click()
    assert p.locator(".bookEntry").count() == 1
    p.locator(".bookTabs button").nth(1).click()
    assert p.locator(".scriptLink").count() == 50
    p.locator(".pills button").last.click()
    assert p.locator(".scriptLink").count() == 25
    p.locator(".scriptLink").first.click()
    p.locator(".script").wait_for()
    p.locator(".script .tiny").first.click()
    assert p.locator(".myLine .phrase").count() == 0
    p.locator(".script .tiny").first.click()
    prev = p.evaluate("voiceEvents.length")
    named(p, "会話を通して聞く").click()
    p.wait_for_function("n=>voiceEvents.length>=n+4", arg=prev, timeout=20000)
    assert [r["key"] for r in p.evaluate("voiceEvents.slice(-4)")] == [
        "o010.mp3",
        "o011.mp3",
        "o012.mp3",
        "o013.mp3",
    ]
    p.locator("nav button").nth(2).click()
    p.locator(".album .cities button").first.click()
    p.locator(".stamps button").first.click()
    expect(p.locator("dialog")).to_contain_text("京急")
    p.locator("dialog .round").first.click()
    ok(
        engine
        + " phrase search, full screen, bookmarks, city filters, four-line continuous playback, passport"
    )
    p.locator(".settings").click()
    p.locator("dialog .speed select").select_option("1.2")
    p.locator("dialog input[role=switch]").nth(2).check()
    p.locator("dialog input[role=switch]").first.uncheck()
    backup = p.locator("dialog details").filter(has_text="備份與還原")
    backup.locator("summary").click()
    saved = data(p)
    with p.expect_download() as download_info:
        named(p, "下載備份").click()
    download = download_info.value
    assert json.loads(download.path().read_text()) == saved
    inp = p.locator("dialog input[type=file]")
    inp.set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b'{"version":0}'})
    p.locator("dialog [role=alert]").wait_for()
    assert data(p) == saved
    inp.set_input_files(
        {"name": "trip.json", "mimeType": "application/json", "buffer": download.path().read_bytes()}
    )
    named(p, "確定還原").click()
    p.locator(".hero").wait_for()
    assert data(p) == saved
    assert p.locator(".latin").count() > 0
    assert p.locator("ruby").count() == 0
    assert p.evaluate("localStorage.getItem('hiyori-guest-v2')") == "preserve-existing-work-save"
    assert set(p.evaluate("Object.keys(localStorage)")) == {KEY, "hiyori-guest-v2"}
    assert not errors, errors
    p.context.close()
    ok(
        engine
        + " preferences, backup download and import, invalid-file rejection, old record isolation, no external requests"
    )


def layout(browser, base, engine):
    p, errors = init(browser, base, 320)
    for w in [320, 375, 430, 768, 791, 900, 1140, 1440]:
        p.set_viewport_size({"width": w, "height": 780})
        for path, element in [
            ("map", ".hero"),
            ("visit/o21", ".briefing"),
            ("passport", ".album"),
            ("book", ".bookEntries"),
            ("book/o25", ".script"),
            ("kana", ".syllables"),
            ("review", ".reviewPage"),
            ("book/constructor", ".bookEntries"),
        ]:
            p.goto(base + "#" + path)
            p.locator(element).wait_for()
            fits(p)
        p.locator(".settings").click()
        p.locator("dialog").wait_for()
        fits(p)
        p.locator("dialog .round").first.click()
    assert not errors, errors
    p.context.close()
    ok(engine + " eight widths and narrow controls across main pages")


def train(browser, base, engine):
    p, errors = init(browser, base, 355)
    p.locator(".kanaLink").click()
    p.locator(".bookTabs button").last.click()
    listen(p, ".letters button", "kana-a")
    p.locator(".kanaSet .tiny").first.click()
    for n in range(10):
        if n % 2 == 0:
            p.locator(".quiz .audioPrimary").click()
        p.locator(".quizGrid button").first.click()
        p.locator(".quiz .primary").click()
    expect(p.locator(".quiz h2")).to_contain_text("正解")
    assert len(data(p)["kana"]) == 1
    named(p, "五十音へ").click()
    p.locator(".back").click()
    p.goto(base + "#game/o21")
    p.locator(".briefing .primary").click()
    p.locator(".options").wait_for()
    fits(p)
    choose(p, game(p, "o21")["order"], 0)
    advance(p, ".listenQuestion")
    listen(p, ".audioPrimary", "o212")
    choose(p, game(p, "o21")["order"], 0, "listen")
    advance(p, ".tiles")
    fits(p)
    for v in range(3):
        tile(p, game(p, "o21")["order"], v)
    named(p, "確認する").click()
    advance(p, ".recorder")
    p.locator(".modes button").last.click()
    choose(p, game(p, "o21")["order"], 0, "bonus")
    advance(p, ".result")
    assert data(p)["stamps"]["o21"]["stars"] == 3
    p.locator(".result .primary").click()
    expect(p.locator(".destination")).to_contain_text("千日前")
    p.locator(".briefing .primary").click()
    assert p.url.endswith("#game/o22")
    p.locator(".back").click()
    p.locator(".hero").wait_for()
    assert not errors, errors
    p.context.close()
    ok(engine + " kana quiz, N1 direct lesson link, practice mode, perfect clear and next stop")


def account(browser, base, engine):
    from hashlib import sha256

    assert urlsplit(base).hostname in ("localhost", "127.0.0.1")
    p = browser.new_page(viewport={"width": 375, "height": 805}, is_mobile=True, has_touch=True)
    p.set_default_timeout(15000)
    errors = []
    requests = []

    def guard(route):
        url = route.request.url
        if url.startswith(base):
            return route.continue_()
        if url != "https://asia-northeast1-demo-travel-local.cloudfunctions.net/tabiCoach":
            errors.append(url)
            return route.abort()
        inp = route.request.post_data_json
        requests.append(inp["action"])
        allowed = (
            route.request.headers["authorization"] == "Bearer fixture-A"
            and inp["pass"] == "TB1-" + "Z" * 43
        )
        reply = (
            {"ok": True}
            if inp["action"] == "verify"
            else {
                "reply": "お一人ですか。",
                "natural": "品川までお願いします。",
                "meaning": "一位嗎？",
                "tip": "まで 前面放目的地。",
            }
        )
        route.fulfill(
            status=200 if allowed else 403,
            headers={"Access-Control-Allow-Origin": "*"},
            json=reply if allowed else {"error": "pass"},
        )

    p.on("pageerror", lambda err: errors.append(str(err)))
    p.route("**/*", guard)
    p.goto(base + "#map")
    p.locator(".cities button").last.click()
    assert data(p)["city"] == "osaka"
    p.locator("nav button").last.click()
    assert p.locator(".membership").count() == 1
    assert p.locator("textarea").count() == 0

    def signin(name):
        p.evaluate("v=>window.testUser=v", name)
        p.locator(".membership button.outline").click()
        number = sha256(("tabibiyori/v1/demo-travel-local/" + name).encode()).hexdigest()[:24].upper()
        expect(p.locator(".chat code")).to_have_text(number)
        return KEY.replace("guest", "member-" + number)

    def signout():
        p.locator(".settings").click()
        named(p, "ログアウト").click()
        p.locator("dialog").wait_for(state="hidden")

    def sendpass(letter):
        p.locator("input[type=password]").fill("TB1-" + letter * 43)
        named(p, "コードを確認").click()

    key = signin("A")
    fits(p)
    sendpass("W")
    p.locator("[role=alert]").wait_for()
    assert p.locator("textarea").count() == 0
    sendpass("Z")
    p.locator("textarea").wait_for()
    fits(p)
    assert p.locator(".chat select option").count() == 10
    assert requests == ["verify", "verify"]
    p.locator(".chat .save").click()
    p.locator(".chat textarea").fill("品川まで。")
    named(p, "送信する").click()
    expect(p.locator(".chat .exchange")).to_contain_text("お一人ですか。")
    p.locator(".chat summary").click()
    expect(p.locator(".chat .exchange")).to_contain_text("まで 前面放目的地。")
    assert requests == ["verify", "verify", "turn"]
    storage = p.evaluate("JSON.stringify([localStorage,sessionStorage])")
    for secret in ["TB1-", "fixture-A", "お一人ですか。", "品川まで。", "まで 前面放"]:
        assert secret not in storage
    assert p.evaluate("key=>JSON.parse(localStorage[key]).saved", key) == ["t010"]
    assert data(p)["saved"] == []
    named(p, "会話を消す").click()
    assert p.locator(".myLine").count() == 0
    named(p, "コードを忘れる").click()
    p.locator("input[type=password]").wait_for()
    signout()
    p.locator(".membership").wait_for()
    assert p.locator("textarea").count() == 0
    key2 = signin("B")
    assert key != key2
    sendpass("Z")
    p.locator("[role=alert]").wait_for()
    assert requests.count("turn") == 1
    p.locator("nav button").first.click()
    expect(p.locator(".hero h1")).to_contain_text("東京")
    p.locator(".levels button").last.click()
    assert p.evaluate("key=>JSON.parse(localStorage[key]).saved", key2) == []
    signout()
    expect(p.locator(".hero h1")).to_contain_text("大阪")
    assert not errors, errors
    p.context.close()
    ok(
        engine
        + " no real accounts, two simulated users, bound code, conversation, sign-out, separate device saves and no transcript persistence"
    )


def mic(browser, base, engine):
    """Browser MediaRecorder and Blob playback with a silent, synthetic microphone."""
    assert urlsplit(base).hostname in ("localhost", "127.0.0.1")
    p, errors = init(browser, base)
    p.evaluate("""()=>{
      window.micTracks=[]
      window.micMode='deny'
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async opts=>{
        if(!opts.audio || opts.video || micMode==='deny') throw new Error('no permission')
        const ctx=window.micCtx??=new AudioContext()
        await ctx.resume()
        const out=ctx.createMediaStreamDestination()
        const silent=ctx.createConstantSource()
        silent.offset.value=0
        silent.connect(out)
        silent.start()
        micTracks.push(out.stream.getAudioTracks()[0])
        if (micMode==='wait') await new Promise(r=>window.micReady=r)
        return out.stream
      }})
    }""")
    p.locator(".bigStart").click()
    p.locator(".modes button").last.click()
    p.locator(".briefing .primary").click()
    named(p, "録音する").click()
    expect(p.locator(".recorder")).to_contain_text("マイクが使えません")
    if not p.evaluate("typeof MediaRecorder==='function'"):
        p.locator(".freeSpeak .primary").click()
        p.locator(".options").wait_for()
        assert not errors, errors[:3]
        p.context.close()
        ok(engine + " no MediaRecorder in this engine, verified the microphone-free fallback only")
        return
    p.evaluate("window.micMode='wait'")
    named(p, "録音する").click()
    p.wait_for_function("typeof window.micReady==='function'")
    p.locator(".settings").click()
    named(p, "閉じる").click()
    p.evaluate("micReady()")
    p.wait_for_function("micTracks[0].readyState==='ended'")
    assert p.locator(".recording").count() == 0
    p.evaluate("window.micMode='allow'")
    named(p, "録音する").click()
    p.locator(".recording").wait_for()
    p.wait_for_timeout(700)
    p.locator(".recording").click()
    named(p, "自分の声").click()
    p.wait_for_function("voiceEvents.length===1")
    assert not p.evaluate("voiceEvents.at(-1).key.includes('.mp3')")
    named(p, "録り直す").click()
    p.locator(".recording").wait_for()
    p.wait_for_timeout(400)
    p.locator(".settings").click()
    p.wait_for_function("micTracks.every(t=>t.readyState==='ended')")
    named(p, "閉じる").click()
    p.locator(".recorder button").first.click()
    p.locator(".recording").wait_for()
    p.locator(".freeSpeak .primary").click()
    p.wait_for_function("micTracks.length===4&&micTracks.every(t=>t.readyState==='ended')")
    assert "blob:" not in str(data(p)) and "audio/" not in str(data(p))
    assert not errors, errors[:3]
    p.context.close()
    ok(
        engine
        + " optional mic denied, deferred permission, local recording, replay and release on overlay and navigation"
    )


def conflict(browser, base, engine):
    p, errors = init(browser, base)
    second = p.context.new_page()
    second.goto(base + "#map")
    second.locator(".hero").wait_for()
    p.locator(".cities button").last.click()
    second.locator(".levels button").last.click()
    expect(second.locator(".warning")).to_contain_text("另一個分頁")
    assert data(p)["city"] == "osaka" and data(p)["level"] == "N5"
    second.reload()
    expect(second.locator(".hero h1")).to_contain_text("大阪")
    assert second.locator(".warning").count() == 0
    second.close()
    p.evaluate("k=>localStorage.setItem(k,'bad save')", KEY)
    p.reload()
    expect(p.locator(".warning")).to_contain_text("保留原檔")
    p.locator(".levels button").last.click()
    assert p.evaluate("k=>localStorage.getItem(k)", KEY) == "bad save"
    p.evaluate("localStorage.setItem('other-app','preserved')")
    p.locator(".settings").click()
    p.locator("dialog details").filter(has_text="備份與還原").locator("summary").click()
    named(p, "清除呢份學習同旅遊記錄").click()
    named(p, "取消").click()
    assert p.evaluate("k=>localStorage.getItem(k)", KEY) == "bad save"
    named(p, "清除呢份學習同旅遊記錄").click()
    named(p, "確定清除學習同旅遊記錄").click()
    p.locator("dialog").wait_for(state="hidden")
    assert data(p) is None and p.evaluate("localStorage.getItem('other-app')") == "preserved"
    p.locator(".levels button").last.click()
    assert data(p)["level"] == "N1"
    assert not errors, errors[:3]
    p.context.close()
    ok(engine + " concurrent and unreadable saves preserved, local removal requires a second confirmation")


def offline(browser, base, engine):
    assert urlsplit(base).hostname in ("localhost", "127.0.0.1")
    p, errors = init(browser, base, 375)
    p.locator(".cities button").last.click()
    p.locator(".levels button").nth(2).click()
    p.evaluate("localStorage.setItem('other-app','no touch')")
    p.evaluate("caches.open('other-app')")
    assert p.evaluate("navigator.serviceWorker.getRegistrations().then(list=>list.length)") == 0
    p.locator(".settings").click()
    p.locator(".offline summary").click()
    transfers.clear()
    resume_download.clear()
    hold_download.set()
    named(p, "下載教材同語音").click()
    p.wait_for_function("document.querySelector('.transfer progress')?.value>8")
    named(p, "暫停").click()
    expect(p.locator(".offline")).to_contain_text("已暫停")
    assert not p.locator(".offline .ready").count()
    assert p.evaluate("navigator.serviceWorker.getRegistrations().then(list=>list.length)") == 0
    hold_download.clear()
    resume_download.set()
    transient_failure.set()
    transfers.clear()
    named(p, "下載教材同語音").click()
    p.locator(".offline .ready").wait_for(timeout=105000)
    assert not transient_failure.is_set()
    assert len(errors) == 1 and errors[0][1] == 503 and "/packs/" in errors[0][0], errors
    assert transfers.count(urlsplit(errors[0][0]).path) == 2, transfers
    errors.clear()
    assert len(transfers) <= 60 and not any(path.endswith(".mp3") for path in transfers), transfers
    p.locator("dialog .round").first.click()
    assert p.evaluate("navigator.serviceWorker.getRegistrations().then(list=>list.map(x=>x.scope))") == [
        base
    ]
    assert p.evaluate("caches.keys()") == ["other-app"]
    p.reload()
    p.locator(".hero").wait_for()
    p.wait_for_function("navigator.serviceWorker.controller!==null")
    # WebKit's synthetic offline flag can terminate navigation before the worker.
    # Drop every TCP connection to our only server instead and confirm a fresh network
    # request fails. The web page and audio must now come entirely from local storage.
    server_unreachable.set()
    if engine != "webkit" or os.getenv("SIMULATE_NETWORK_DROP"):
        p.context.set_offline(True)
    assert p.evaluate("fetch('./pack.json?probe=offline',{cache:'no-store'}).then(()=>false,()=>true)")
    p.reload()
    p.locator(".hero").wait_for()
    expect(p.locator(".hero h1")).to_contain_text("大阪")
    other = p.context.new_page()
    other.goto(base + "#map")
    expect(other.locator(".hero h1")).to_contain_text("大阪")
    other.close()
    assert p.evaluate("document.querySelector('.hero img').decode().then(()=>true)")
    r = p.evaluate(
        """async()=>{const r=await fetch('./audio/o110.mp3',{headers:{Range:'bytes=12-72'}});return [r.status,(await r.arrayBuffer()).byteLength,r.headers.get('Content-Range')]}"""
    )
    assert r[0:2] == [206, 61] and r[2].startswith("bytes 12-72/"), r
    p.locator(".bigStart").click()
    p.locator(".briefing .primary").click()
    listen(p, ".audioPrimary", "o110")
    choose(p, game(p, "o11")["order"], 0)
    submitted = game(p, "o11")
    p.reload()
    p.locator(".verdict").wait_for()
    assert game(p, "o11") == submitted
    listen(p, ".model .sound", "o111")
    another = p.context.new_page()
    another.goto(base + "#visit/t01")
    expect(another.locator(".destination h1")).to_contain_text("羽田空港")
    another.close()
    p.locator(".back").click()
    p.locator("nav button").nth(1).click()
    p.locator(".searchBar input").fill("救護車")
    listen(p, ".bookEntry .sound", "p002v")
    server_unreachable.clear()
    p.context.set_offline(False)
    p.locator(".settings").click()
    p.locator(".offline summary").click()
    named(p, "移除教材").click()
    named(p, "確定移除").click()
    p.locator(".offline .ready").wait_for(state="hidden", timeout=20000)
    assert p.evaluate("caches.keys()") == ["other-app"]
    assert p.evaluate("localStorage.getItem('other-app')") == "no touch"
    assert data(p)["runs"]["o11"]["done"]
    assert not errors, errors[:3]
    p.context.close()
    ok(
        engine
        + " pause, resume cached batches, retry HTTP 503, offline tabs, Safari byte ranges, audio and removal"
    )


def complete_stop(p, id, hard):
    p.locator(".briefing .primary").wait_for()
    assert p.url.endswith("#visit/" + id), (id, p.url)
    fits(p)
    p.locator(".modes button").nth(hard).click()
    p.locator(".briefing .primary").click()
    if hard:
        p.locator(".freeSpeak .primary").click()
    p.locator(".options button").first.wait_for()
    order = game(p, id)["order"]
    fits(p)
    for k in ["reply", "listen", "build", "talk", "bonus"]:
        if k in ("reply", "listen", "bonus"):
            if k == "listen":
                listen(p, ".partner .audioPrimary", id + "2")
            choose(p, order, 0, k)
            fits(p)
            advance(p, {"reply": ".listenQuestion", "listen": ".tiles", "bonus": ".result"}[k])
        elif k == "build":
            for tileID in range(3):
                tile(p, order, tileID)
            named(p, "確認する").click()
            fits(p)
            advance(p, ".exchange")
        elif k == "talk":
            fits(p)
            p.locator(".modes button").last.click()
    state = data(p)
    assert state["stamps"][id]["stars"] == 3 and state["stamps"][id]["bonus"]


def allstations(browser, base, engine):
    # Exercise the rendered five-step flow on each route in order, with zero microphone permission.
    p, errors = init(browser, base, 340)
    p.locator(".settings").click()
    p.locator("dialog input[role=switch]").nth(2).check()
    p.locator("dialog .round").first.click()
    p.locator(".bigStart").click()
    for i, (id, scene) in enumerate(CATALOG.items()):
        complete_stop(p, id, i % 2)
        state = data(p)
        assert sum(d["xp"] for d in state["days"].values()) == (i + 1) * 50 + 10
        assert len(state["stamps"]) == i + 1
        assert len(state["reviews"]) == (i + 1) * 5
        p.locator(".result .primary").click()
        if (i + 1) % 5 == 0:
            p.reload()
            p.locator(".briefing,.passportCover").first.wait_for()
            assert len(data(p)["stamps"]) == i + 1
            ok(
                engine
                + " "
                + scene["city"]
                + " "
                + scene["level"]
                + " audio and all five tasks at all stops"
            )
    p.locator(".album").wait_for()
    for i in range(2):
        p.locator(".cities button").nth(i).click()
        assert p.locator(".stamps button .gilt").count() == 25
        assert p.locator(".albumRow strong").count() == 5
    assert not errors, errors[:3]
    p.context.close()


def upgrade(browser, base, engine):
    """Use a disposable copy of a previous published edition. This test never changes the original."""
    assert not os.environ.get("TRAVEL_URL")
    prior = Path(os.environ["TRAVEL_PREVIOUS_DIST"]).resolve()
    built = Path(os.environ.get("TRAVEL_DIST", TRAVEL / "dist")).resolve()
    with tempfile.TemporaryDirectory() as tmp, site(tmp) as test_url:
        shutil.copytree(prior, tmp, dirs_exist_ok=True)
        p, errors = init(browser, test_url)
        p.goto(test_url + "#visit/t01")
        complete_stop(p, "t01", 1)
        p.goto(test_url + "#visit/o16")
        p.locator(".modes button").first.click()
        p.locator(".briefing .primary").click()
        p.locator(".options button").first.wait_for()
        choose(p, game(p, "o16")["order"], 1)
        original = data(p)
        assert original["runs"]["o16"]["misses"] == [1]
        assert original["stamps"]["t01"]["stars"] == 3
        assert len(original["reviews"]) == 5
        assert sum(d["xp"] for d in original["days"].values()) == 60
        p.locator(".settings").click()
        p.locator(".offline summary").click()
        named(p, "下載教材同語音").click()
        p.locator(".offline .ready").wait_for(timeout=120000)
        transfers.clear()
        shutil.copytree(built, tmp, dirs_exist_ok=True)
        p.reload()
        p.locator(".tryAgain").wait_for()
        assert data(p) == original
        p.locator(".settings").click()
        p.locator(".offline summary").click()
        p.locator(".offline .ready").wait_for()
        named(p, "檢查更新").click()
        p.locator(".offline .transfer").wait_for(state="hidden", timeout=120000)
        assert p.locator(".offline p[role=status]").count() == 0
        assert "?v=" in p.evaluate("navigator.serviceWorker.controller.scriptURL")
        # v1 to v2 fetches just the new school recordings. A smaller patch
        # against an existing school pack may reuse all its audio.
        old_pack = json.loads((prior / "pack.json").read_text())
        next_pack = json.loads((built / "pack.json").read_text())
        expected = {x[0] for x in next_pack["batches"]} - {x[0] for x in old_pack["batches"]}
        assert {Path(n).stem for n in transfers if "/packs/" in n} == expected, transfers
        assert transfers and not any(n.endswith(".mp3") for n in transfers)
        named(p, "閉じる").click()
        server_unreachable.set()
        try:
            if engine == "chromium":
                p.context.set_offline(True)
            p.reload()
            p.locator(".tryAgain").wait_for()
            assert data(p) == original
            listen(p, ".audioPrimary", "o160")
            # Listening intentionally records this one field. All other state,
            # including the first mistake, must survive every new tab.
            original["runs"]["o16"]["heard"] = True
            if original["version"] == 1:
                original = json.loads(
                    subprocess.check_output(
                        [
                            "node",
                            "--input-type=module",
                            "-e",
                            "import {readProgress} from './src/game.js';import {readFileSync} from 'node:fs';console.log(JSON.stringify(readProgress(JSON.parse(readFileSync(0,'utf8')))))",
                        ],
                        cwd=TRAVEL,
                        input=json.dumps(original).encode(),
                    )
                )
            for ending in ["#map", "#game/o16", "?v=1#game/o16", "index.html#game/o16"]:
                tab = p.context.new_page()
                tab.goto(test_url + ending)
                tab.locator(".hero" if ending == "#map" else ".tryAgain").wait_for()
                assert data(tab) == original
                tab.close()
            p.goto(test_url + "#words/s501")
            listen(p, ".itemLine .sound", "s501w0")
            assert data(p) == original
        finally:
            server_unreachable.clear()
            p.context.set_offline(False)
        assert not errors, errors
        p.context.close()
    ok(
        engine
        + " prior offline release, new packs only, stamp, XP, reviews, mistake and order restored across direct links"
    )


def travelpack(browser, base, engine):
    """Download the published edition on an empty browser, then enter airplane mode."""
    assert engine == "chromium"  # WebKit is tested with a disconnected local server.
    p, errors = init(browser, base, 375)
    jobs = []
    p.on("request", lambda req: jobs.append(req.url) if "x-trip-download" in req.headers else None)
    p.locator(".settings").click()
    p.locator(".offline summary").click()
    named(p, "下載教材同語音").click()
    p.locator(".offline .ready, .offline p[role=status]").wait_for(timeout=120000)
    assert p.locator(".offline .ready").count(), (p.locator(".offline").inner_text(), errors)
    assert len({n for n in jobs if "/packs/" in n}) == 31, (len(jobs), jobs[:2])
    assert not any(n.endswith(".mp3") for n in jobs)
    assert not [e for e in errors if type(e) != tuple or e[1] not in (500, 502, 503, 504, 408)], errors
    errors.clear()
    p.locator("dialog .round").first.click()
    p.reload()
    p.wait_for_function("navigator.serviceWorker.controller!==null")
    p.context.set_offline(True)
    p.reload()
    p.locator(".hero").wait_for()
    p.goto(base + "#words/s501")
    listen(p, ".itemLine .sound", "s501w0")
    p.goto(base + "#games")
    p.locator(".arcadeHero img").evaluate("i=>i.decode()")
    p.goto(base + "#visit/o21")
    listen(p, ".destination .sound", "o21p")
    p.goto(base + "#book")
    p.locator(".searchBar input").fill("119")
    listen(p, ".bookEntry .sound", "p002v")
    p.reload()
    p.locator(".searchBar input").fill("USJ")
    listen(p, ".bookEntry .sound", "p032v")
    assert not errors, errors
    p.context.set_offline(False)
    p.context.close()
    ok(
        engine
        + " one complete offline pack, "
        + str(len(jobs))
        + " downloads including retries, cold reopen and real playback"
    )


def launch(browser, base, engine):
    """Small read-only release check. Use only the public, guest build in a fresh context."""
    p, errors = init(browser, base, 375)
    assert p.locator("nav button").count() == 4
    assert p.locator(".membership").count() == 0
    expect(p.locator(".hero h1")).to_contain_text("東京")
    assert p.evaluate('document.querySelector(".hero img").decode().then(()=>true)')
    p.locator(".cities button").last.click()
    expect(p.locator(".hero h1")).to_contain_text("大阪")
    assert p.evaluate('document.querySelector(".hero img").decode().then(()=>true)')
    for id, place in [("t01", "羽田空港"), ("o01", "関西空港")]:
        p.goto(base + "#visit/" + id)
        p.locator(".briefing").wait_for()
        expect(p.locator(".destination h1")).to_contain_text(place)
        listen(p, ".destination .sound", id + "p")
        p.locator(".briefing .primary").click()
        listen(p, ".partner .audioPrimary", id + "0")
        choose(p, game(p, id)["order"], 0)
        listen(p, ".model .sound", id + "1")
        fits(p)
    p.goto(base + "#book")
    p.locator(".searchBar input").fill("USJ")
    listen(p, ".bookEntry .sound", "p032v")
    assert not errors, errors
    assert set(p.evaluate("Object.keys(localStorage)")) == {KEY}
    p.context.close()
    ok(engine + " public guest routes, both city images, first conversations, USJ search and audio")


def main():
    engine = sys.argv[1] if len(sys.argv) > 1 else "chromium"
    suite = sys.argv[2:] or ["flow", "train", "layout"]
    with sync_playwright() as pw, site() as base:
        b = (
            pw.webkit.launch(executable_path=pw.webkit.executable_path)
            if engine == "webkit"
            else pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        )
        try:
            for which in suite:
                globals()[which](b, base, engine)
        except Exception:
            for context in b.contexts:
                for p in context.pages:
                    print("FAIL", p.url, p.locator("body").inner_text()[:600])
                    snap(p, engine + "-failure")
            raise
        finally:
            b.close()
    print(len(passes), "browser checkpoints passed")


if __name__ == "__main__":
    main()
