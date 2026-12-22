"""Local test harness. All production-shaped traffic is intercepted on reserved .invalid names."""

import base64
import hashlib
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import subprocess
import time
import urllib.request
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "test-results" / "coach"
OFFLINE = OUT / "offline"
LIVE = OUT / "intercepted"
LOCAL = "http://127.0.0.1:5173/"
API = "http://127.0.0.1:8765/"
STATIC = "https://pages.invalid/hiyori/"
STUB = "https://study.invalid"
KEY = "hiyori-guest-v2"
CATALOG = json.loads((ROOT / "server/coach/catalog.json").read_text(encoding="utf-8"))
UPSTREAM = {
    k: v
    for k, v in os.environ.items()
    if k
    in (
        "PATH",
        "HOME",
        "USERPROFILE",
        "SystemRoot",
        "SYSTEMROOT",
        "LANG",
        "TMP",
        "TEMP",
        "TMPDIR",
    )
}


def check_portable(data):
    """Check every inline asset against source bytes before scanning the remaining text.

    A base64 MP3 may coincidentally contain a string that looks like a key.
    Only remove media that decodes to an exact file in the public source tree.
    """
    expected = {
        hashlib.sha256(f.read_bytes()).digest()
        for f in (ROOT / "public").rglob("*")
        if f.suffix in (".mp3", ".webp", ".jpg", ".woff2")
    }
    seen = set()

    def check(match):
        blob = base64.b64decode(match[1], validate=True)
        digest = hashlib.sha256(blob).digest()
        assert digest in expected
        seen.add(digest)
        return b""

    pattern = rb"data:(?:image/(?:webp|jpeg)|font/woff2|audio/mpeg);base64,([a-zA-Z0-9+/=]+)"
    text = re.sub(pattern, check, data)
    assert seen == expected
    return text


def prepare():
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["node", "scripts/catalog.js"], cwd=ROOT, check=True, env=UPSTREAM)
    canary = secrets.token_hex(24)
    # docs/ is the published application. Never run simulated logins against its real origin.
    for path, mode in ((OFFLINE, "off"), (LIVE, "live")):
        subprocess.run(
            [
                "node",
                "node_modules/vite/bin/vite.js",
                "build",
                "--outDir",
                str(path / "docs"),
                "--emptyOutDir",
            ],
            cwd=ROOT,
            check=True,
            env={
                **UPSTREAM,
                "HIYORI_COACH_MODE": mode,
                "HIYORI_COACH_ORIGIN": STUB,
                "VITE_UNRELATED_TEST_TEXT": canary,
            },
        )
        subprocess.run(
            ["node", str(ROOT / "scripts/portable.js")],
            cwd=path,
            check=True,
            env=UPSTREAM,
        )
        for item in [path / "Hiyori.html", *(path / "docs").rglob("*")]:
            if not item.is_file():
                continue
            data = item.read_bytes()
            assert canary.encode() not in data
            if item.name == "Hiyori.html":
                data = check_portable(data)
            assert not re.search(
                rb"(?:s[k]-[a-zA-Z0-9_-]{32,}|Bearer [a-zA-Z0-9_-]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----"
                rb"|OPENAI_API_KEY|AIza[A-Za-z0-9_-]{35}|(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{30,})",
                data,
            ), item
            if path == OFFLINE:
                # The static administrator guide describes the button shown after
                # deployment. It must still ship no API URLs or playable coach code.
                label = "AI添削".encode()
                if item == OFFLINE / "docs/setup/index.html":
                    assert data == (ROOT / "public/setup/index.html").read_bytes()
                    # One reference for the individual flow, one for group activation.
                    assert data.count(label) == data.count("撳「AI添削」".encode()) == 2
                    assert b'<script defer src="guide.js?' in data and data.count(b"<script") == 1
                else:
                    assert label not in data, item
                assert all(
                    needle not in data
                    for needle in (
                        b'"/v1/"',
                        b"/v1/coach",
                        b"127.0.0.1:8765",
                        b"api.openai.com",
                    )
                ), item
            else:
                assert b"api.openai.com" not in data and b"127.0.0.1:8765" not in data


@contextmanager
def mock_server(browser):
    for port in (5173, 8765):
        with socket.socket() as s:
            assert s.connect_ex(("127.0.0.1", port)) != 0, f"Stop other local demos on port {port} first"
    log = OUT / (browser + "-demo.log")
    with log.open("wb") as dest:
        proc = subprocess.Popen(
            ["node", "scripts/mock.js"],
            cwd=ROOT,
            env=UPSTREAM,
            stdout=dest,
            stderr=subprocess.STDOUT,
        )
        try:
            for _ in range(300):
                if proc.poll() is not None:
                    raise RuntimeError("Demo did not start")
                try:
                    with urllib.request.urlopen(API + "healthz", timeout=1) as response:
                        assert json.load(response)["mode"] == "mock"
                    with urllib.request.urlopen(LOCAL, timeout=1) as response:
                        assert response.status == 200
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("Demo startup timeout")
            yield
        finally:
            proc.terminate()
            proc.wait(timeout=20)
    text = log.read_text(encoding="utf-8")
    assert all(
        x not in text
        for x in (
            "Bearer ",
            "日本時間の午後四時",
            "本日中に概要",
            "answer_ja",
            "OPENAI_API_KEY",
        )
    )


def fixture_db():
    # Real unfinished exercise shapes plus independent legacy profile fields.
    source = """
      import {emptyProfile,startRound} from './src/study.js'
      import {lessons} from './src/course.js'
      const profile = (n, level) => {
        const lesson = lessons[n - 1], id = lesson.turns[0].id
        const record = startRound('lesson', lesson.turns,n)
        record.at = 1;record.answers = [true]
        return {...emptyProfile(),level,record,xp:73,days:{'2026-01-01':30},done:[n],saved:[id],
          fileDays:['2026-01-01'],gold:[49],marks:{49:3},rewards:['2026-01-01'],
          memory:{[id]:{rank:2,due:'2026-01-03'}}}
      }
      const Amanda=profile(55,'N1'), Iris=profile(1,'N3')
      Amanda.callProgress = {aoki:[true]}
      Iris.callProgress = {aoki:[false]}
      delete Iris.advancedDays; delete Iris.readings; delete Iris.usage
      console.log(JSON.stringify({user:'Amanda',Amanda,Iris}))
    """
    return json.loads(
        subprocess.check_output(["node", "--input-type=module", "-e", source], cwd=ROOT, env=UPSTREAM)
    )


def serve(route, root):
    url = urlsplit(route.request.url)
    if url.hostname != "pages.invalid" or not url.path.startswith("/hiyori/"):
        return route.abort()
    name = url.path.removeprefix("/hiyori/") or "index.html"
    base = root / "docs"
    if name == "Hiyori.html":
        base = root
    f = (base / name).resolve()
    if not f.is_relative_to(base) or not f.is_file():
        return route.fulfill(status=404, body="")
    kind = mimetypes.guess_type(str(f))[0] or "application/octet-stream"
    data = f.read_bytes()
    headers = {"Accept-Ranges": "bytes", "Content-Type": kind}
    match = re.fullmatch(r"bytes=(\d+)-(\d*)", route.request.headers.get("range", ""))
    if match:
        start, end = (
            int(match[1]),
            min(int(match[2]) if match[2] else len(data) - 1, len(data) - 1),
        )
        headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
        return route.fulfill(status=206, headers=headers, body=data[start : end + 1])
    return route.fulfill(headers=headers, body=data)


def save(p, name):
    p.evaluate("document.fonts.ready")
    fits(p)
    p.screenshot(path=str(OUT / (name + ".png")), full_page=True)


def btn(p, name):
    return p.get_by_role("button", name=name, exact=True).first


def fits(p):
    widths = p.evaluate("""() => [document.documentElement.scrollWidth,window.innerWidth]""")
    assert widths[0] <= widths[1] + 1, widths
    assert p.evaluate("""() => [...document.querySelectorAll('.coach button,.coach textarea,.coach select,.coach input,.coach p')].every(el => {
       const r=el.getBoundingClientRect()
       return !r.width || r.left>=-1 && r.right<=window.innerWidth+1
    })""")


def state(p):
    return p.evaluate("JSON.parse(sessionStorage.getItem('hiyori-guest-v2'))")


def go(p, path, root=LOCAL):
    url = root + "#" + path
    if p.url != url:
        p.goto(url, wait_until="domcontentloaded")


def listen(p, audio=False):
    expect(p.locator(".coach")).to_have_count(0)
    if audio:
        btn(p, "相手の声を聞く").click()
        p.locator(".coach").wait_for()
        assert not p.locator(".promptText").count()
        if btn(p, "再生を停止").count():
            btn(p, "再生を停止").click()
    else:
        btn(p, "字幕").click()
    expect(p.locator(".coachToggle")).to_have_attribute("aria-expanded", "false")


def open_panel(p):
    p.locator(".coachToggle").click()
    expect(p.locator(".coachBody")).to_be_visible()


def login(p):
    btn(p, "デモにログイン").click()
    expect(p.locator(".coachAccount")).to_contain_text("ログイン中")


def submit(p, text, action="normal"):
    if p.locator(".coachScenario").count():
        p.locator(".coachScenario select").select_option(action)
    p.locator(".coach textarea").fill(text)
    p.locator(".coachConfirm input").check()
    btn(p, "AIに添削を頼む").click()


def reply(p, text, states):
    submit(p, text)
    p.locator(".coachNotes").wait_for()
    expect(p.locator(".coachAnswer")).to_have_text(text)
    assert p.locator(".coachState").evaluate_all("es => es.map(e=>e.className.split(' ').at(-1))") == states
    assert not p.locator(".coachNotes [lang=zh-HK],.coachNotes audio,.coachNotes .sound").count()
    fits(p)


@contextmanager
def page_for(browser, width=390, mobile=True, support="tap"):
    # The earlier suites check that a translation stays closed until tapped.
    # steps.py covers the default, where beginners see it at once.
    context = browser.new_context(
        viewport={"width": width, "height": 844},
        is_mobile=mobile,
        has_touch=mobile,
        locale="ja-JP",
    )
    p = context.new_page()
    p.set_default_timeout(8000)
    errors = []
    p.on("pageerror", lambda e: errors.append(e.name))
    p.add_init_script("""window.micCount=0;
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => {
        window.micCount++; throw new DOMException("denied","NotAllowedError")
      };
    """)
    # Answer for a missing setting without writing one: several checks require
    # that the browser holds no stored data at all.
    p.add_init_script(
        """(() => { const read = Storage.prototype.getItem
          Storage.prototype.getItem = function (key) {
            const value = read.call(this, key)
            return value === null && key === 'hiyori-prefs-1' ? '{"support":"%s"}' : value
          } })()"""
        % support
    )
    try:
        yield p
        assert not errors, errors
    finally:
        context.close()


def launch(pw, name):
    if name == "chromium":
        return pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH")
            or shutil.which("chromium")
            or pw.chromium.executable_path
        )
    return pw.webkit.launch(executable_path=pw.webkit.executable_path)


@contextmanager
def single_file_url(root, kind):
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from threading import Thread

    path = root / "Hiyori.html"
    if kind == "file":
        yield path.as_uri()
        return

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path != "/Hiyori.html":
                return self.send_error(404)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(path.stat().st_size))
            self.end_headers()
            with path.open("rb") as source:
                shutil.copyfileobj(source, self.wfile)

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/Hiyori.html"
        finally:
            server.shutdown()
            thread.join()
