"""Private share, claim and account hand-off. No production enrollment or paid model calls."""

import json
import secrets
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from accounts import exit_profile, register
from anyio.from_thread import start_blocking_portal
from playwright.sync_api import expect
from support import LIVE, ROOT, STATIC, STUB, btn, fits, page_for, save, serve

sys.path.insert(0, str(ROOT / "server"))
from coach.admin import issue_team  # noqa: E402
from coach.api import create_app  # noqa: E402
from coach.ledger import Ledger, MemoryStore, digest  # noqa: E402
from coach.settings import Limits, Settings  # noqa: E402

TOKYO = "https://hiyori-coach-280226917634.asia-northeast1.run.app"
NAMES = ["aki", "seiko", "kei", "ren", "midori", "nao"]
GAME = "https://heymian-dotcom.github.io/hiyori/?v=8#play/join/"


def composer(browser, engine):
    for width, enabled in [(320, False), (390, True)]:
        token = secrets.token_urlsafe(18)
        stem = ".".join(NAMES) + "/" + token
        traffic = []
        with page_for(browser, width=width) as p:
            if enabled:
                p.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})
                Object.defineProperty(navigator,'share',{value:async payload=>window.shared=payload.text})""")
            else:
                p.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:undefined})
                Object.defineProperty(navigator,'share',{value:undefined})""")

            def route(r, *, token=token, traffic=traffic):
                req = r.request
                if req.url.startswith(STATIC):
                    return serve(r, LIVE)
                assert req.url.startswith(TOKYO)
                headers = {
                    "Access-Control-Allow-Origin": "https://pages.invalid",
                    "Access-Control-Allow-Methods": "POST,GET",
                    "Access-Control-Allow-Headers": "Content-Type",
                }
                if req.method == "OPTIONS":
                    return r.fulfill(status=200, headers=headers)
                if req.url.endswith("/v1/groups/status"):
                    assert req.post_data_json == {"group_id": digest(token)}
                    traffic.append("status")
                    if len(traffic) == 1:
                        return r.fulfill(status=404, json={"code": "bad_route"}, headers=headers)
                    return r.fulfill(status=200, json={"state": "ready"}, headers=headers)
                assert req.url.endswith("/v1/capabilities")
                traffic.append("policy")
                return r.fulfill(status=200, json={"corrections": "unlimited"}, headers=headers)

            p.route("**/*", route)
            base = STATIC + "group/index.html?v=8"
            p.goto(base + "#" + stem)
            expect(p.locator("#owner")).to_be_visible()
            expect(p.locator("#state")).to_contain_text("未開通群組")
            assert token not in p.url
            expect(p.locator("#roster li")).to_have_text(NAMES)
            if enabled:
                p.locator("#share").click()
                assert p.evaluate("window.shared").endswith(GAME + stem)
            save(p, engine + "-owner-" + str(width))
            p.locator("#copyMessage").click()
            message = p.evaluate("window.copied" if enabled else "getSelection().toString()")
            assert message.endswith(GAME + stem) and message.count(token) == 1
            assert all(name in message for name in NAMES)
            assert "group-id" not in message and "Cloud Shell" not in message
            p.locator("#copyCommand").click()
            command = p.evaluate("window.copied" if enabled else "getSelection().toString()")
            assert token not in command and command.endswith(
                "--team " + ",".join(NAMES) + " --group-id " + digest(token)
            )
            assert "hiyori-learning --region asia-northeast1" in command
            assert p.locator("#shell").get_attribute("href").endswith("project=hiyori-learning")
            fits(p)
            p.locator("#check").click()
            expect(p.locator("#state")).to_contain_text("不限次數")
            expect(p.locator("#instructions")).not_to_be_visible()
            assert traffic == ["status", "status", "policy"]
            assert p.evaluate("localStorage.length+sessionStorage.length") == 0
            p.goto(base + "&invalid#one.two;command/" + token)
            expect(p.locator("#owner")).not_to_be_visible()
            assert traffic == ["status", "status", "policy"]


def invited(browser, engine):
    token = secrets.token_urlsafe(18)
    password = secrets.token_urlsafe(18)
    group_id = digest(token)
    path = "play/join/" + ".".join(NAMES) + "/" + token
    url = STATIC + "?v=8#" + path
    limits = Limits(unlimited=True)
    store = MemoryStore()
    ledger = Ledger(store, limits)
    config = Settings(
        mode="live",
        origin="https://pages.invalid",
        limits=limits,
        model="test",
        api_key=secrets.token_urlsafe(24),
    )
    app = create_app(config, ledger=ledger, provider=object())
    operations = []
    with start_blocking_portal() as loop, TemporaryDirectory() as folder:
        client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app))

        def route(r):
            req = r.request
            if req.url.startswith(STATIC):
                return serve(r, LIVE)
            assert req.url.startswith(STUB + "/v1/")
            assert token not in req.url and password not in req.url
            assert "referer" not in req.headers
            if req.method != "OPTIONS":
                operations.append(req.url.removeprefix(STUB))
                if req.url.endswith("/groups/status"):
                    assert req.post_data_json == {"group_id": group_id}
                elif req.url.endswith("/groups/register"):
                    assert req.post_data_json["invite"] == token
                else:
                    assert token not in (req.post_data or "")
            incoming = client.build_request(
                req.method, req.url, headers=req.all_headers(), content=req.post_data_buffer
            )
            response = loop.call(client.send, incoming)
            return r.fulfill(
                status=response.status_code, body=response.content, headers=dict(response.headers)
            )

        def open_group(p):
            p.goto(url, wait_until="domcontentloaded")
            expect(p.locator(".groupNames span")).to_have_text(NAMES)
            assert p.url.endswith("#play")
            assert token not in p.content()
            fits(p)

        def fill(p):
            p.locator("[name=secret]").fill(password)
            if p.locator("[name=again]").count():
                p.locator("[name=again]").fill(password)

        def no_leak(p):
            state = p.evaluate("JSON.stringify([localStorage,sessionStorage])")
            assert all(x not in state for x in [password, token, group_id])
            assert token not in p.url

        try:
            with page_for(browser, width=390) as p:
                p.route("**/*", route)
                open_group(p)
                assert not operations
                save(p, engine + "-group-select")
                btn(p, NAMES[0]).click()
                expect(p.locator(".gateForm")).to_contain_text("チームの準備中")
                expect(p.locator("[name=invite]")).to_have_count(0)
                save(p, engine + "-group-pending")
                fill(p)
                p.locator(".groupOptions summary").click()
                p.locator(".levelSelector button").last.click()
                register(p)
                assert operations == ["/v1/groups/status"]
                no_leak(p)
                exit_profile(p)
                open_group(p)
                btn(p, NAMES[0]).click()
                expect(p.locator(".memberSubmit")).to_contain_text("ログイン")
                fill(p)
                register(p)
                exit_profile(p)
                batchfile = Path(folder) / ("team-" + digest(",".join(sorted(NAMES)))[:16] + ".secret")
                assert issue_team(ledger, batchfile, NAMES, group_id=group_id) == 6
                open_group(p)
                btn(p, NAMES[0]).click()
                expect(p.locator("[name=transfer]")).to_be_visible()
                save(p, engine + "-group-transfer")
                fill(p)
                p.locator(".memberSubmit").click()
                assert "/v1/groups/register" not in operations
                p.locator("[name=transfer]").check()
                p.locator("[name=secret]").fill(secrets.token_urlsafe(18))
                p.locator(".memberSubmit").click()
                expect(p.locator(".formProblem")).to_be_visible()
                assert "/v1/groups/register" not in operations
                fill(p)
                register(p)
                assert operations[-2:] == ["/v1/groups/register", "/v1/progress"]
                saved = [json.loads(v["data"]) for k, v in store.docs.items() if k.startswith("progress/")]
                assert len(saved) == 1 and saved[0]["level"] == "N1"
                no_leak(p)
                exit_profile(p)
            with page_for(browser, width=320) as p:
                p.route("**/*", route)
                open_group(p)
                save(p, engine + "-group-select-320")
                btn(p, NAMES[1]).click()
                expect(p.locator(".groupHeading b")).to_have_text(NAMES[1])
                expect(p.locator("[name=invite]")).to_have_count(0)
                save(p, engine + "-group-create")
                fill(p)
                register(p)
                no_leak(p)
                exit_profile(p)
                open_group(p)
                btn(p, NAMES[0]).click()
                fill(p)
                p.locator(".memberSubmit").click()
                expect(p.locator(".formProblem")).to_contain_text("ログイン")
                p.locator(".groupModes button").last.click()
                fill(p)
                register(p)
                assert operations[-1] == "/v1/members/login"
                expect(p.locator(".profile")).to_contain_text(NAMES[0])
                no_leak(p)
                assert issue_team(ledger, batchfile, NAMES, group_id=group_id) == 4
                assert not any("/coach" in s for s in operations)
        finally:
            loop.call(client.aclose)
