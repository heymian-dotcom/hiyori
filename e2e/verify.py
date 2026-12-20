"""Run after npm run build. Starts clean, loopback-only demos and captures synthetic screens."""

import argparse
import re
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from playwright.sync_api import Error, expect, sync_playwright
from roundtrip import roundtrip
from support import (
    API,
    CATALOG,
    KEY,
    LIVE,
    ROOT,
    STATIC,
    STUB,
    btn,
    fits,
    fixture_db,
    go,
    launch,
    listen,
    login,
    mock_server,
    open_panel,
    page_for,
    prepare,
    reply,
    save,
    serve,
    single_file_url,
    state,
    submit,
)

AOKI = "日本時間の午後四時までにお願いします。"
TWO = "不正が再発しました。"
BRIDGE = "本日中に概要をお送りします。"


def anchor_tests(browser, name):
    with page_for(browser) as p:
        traffic = []
        p.on(
            "request",
            lambda r: traffic.append(r) if r.url.startswith(API) and r.method != "OPTIONS" else None,
        )
        go(p, "call/aoki")
        listen(p, audio=True)
        btn(p, "答えてからお手本を見る").click()
        btn(p, "言えた").click()
        listen(p)
        assert p.locator(".coach").get_attribute("data-exercise") == "phone-aoki-1"
        save(p, name + "-390-collapsed")
        original = state(p)
        assert original["Amanda"]["callProgress"]["aoki"] == [True]
        p.locator(".coachToggle").press("Enter")
        expect(p.locator(".coachPrivacy")).to_contain_text("OpenAI")
        expect(p.locator(".coachPrivacy")).to_contain_text("社外秘")
        p.locator(".coach textarea").fill(AOKI)
        p.locator(".coachToggle").click()
        open_panel(p)
        expect(p.locator(".coach textarea")).to_have_value(AOKI)
        assert not traffic and not p.evaluate("window.micCount")
        expect(btn(p, "AIに添削を頼む")).to_be_disabled()
        login(p)
        assert [r.url for r in traffic] == [API + "v1/demo"]
        assert traffic[0].post_data_json == {}
        expect(btn(p, "AIに添削を頼む")).to_be_disabled()
        p.locator(".coach textarea").fill("　 ")
        expect(p.locator(".coachConfirm input")).to_be_disabled()
        p.locator(".coach textarea").fill("字" * 401)
        expect(p.locator(".coach textarea")).to_have_attribute("aria-invalid", "true")
        expect(p.locator(".coachConfirm input")).to_be_disabled()
        p.locator(".coach textarea").fill(AOKI)
        p.locator(".coachConfirm input").press("Space")
        p.locator(".coach textarea").press("End")
        p.locator(".coach textarea").press("Enter")
        expect(btn(p, "AIに添削を頼む")).to_be_disabled()
        p.locator(".coach textarea").fill(AOKI)
        p.set_viewport_size({"width": 390, "height": 400})
        p.locator(".coach textarea").focus()
        p.wait_for_function(
            """() => document.querySelector('.coachAction').getBoundingClientRect().bottom<=window.innerHeight"""
        )
        p.set_viewport_size({"width": 390, "height": 844})
        p.locator(".coachConfirm input").press("Space")
        save(p, name + "-390-answer")
        btn(p, "AIに添削を頼む").evaluate("el=>{el.click();el.click()}")
        p.locator(".coachNotes").wait_for()
        assert len(traffic) == 2 and traffic[-1].url == API + "v1/coach"
        sent = traffic[-1].post_data_json
        assert UUID(sent["request_id"]).version == 7
        assert sent == {
            "exercise_id": "phone-aoki-1",
            "catalog_version": CATALOG["version"],
            "level": "N4",
            "answer_ja": AOKI,
            "request_id": sent["request_id"],
        }
        expect(p.locator(".coachAnswer")).to_have_text(AOKI)
        expect(p.locator(".coachGood")).to_contain_text("丁寧")
        expect(p.locator(".coachRewrite")).to_have_text("日本時間の午後5時までにお願いします。")
        expect(p.locator(".coachAccount")).to_contain_text("あと19回")
        assert p.locator(".coachNotes [lang=zh-HK]").count() == 0
        save(p, name + "-390-aoki")
        p.locator(".coachNotes .help button").press("Enter")
        expect(p.locator(".coachNotes [lang=zh-HK]")).to_contain_text("加一個鐘")
        btn(p, "答えてからお手本を見る").click()
        expect(p.locator(".compareCall")).to_be_visible()
        btn(p, "もう一度").press("Enter")
        expect(p.locator(".compareCall")).to_have_count(0)
        expect(p.locator(".coach textarea")).to_be_focused()
        expect(p.locator(".coach textarea")).to_have_value("")
        assert len(traffic) == 2 and not p.locator(".coachNotes").count()
        reply(p, "日本時間の午後5時までにお願いします。", ["met"])
        assert traffic[2].post_data_json["request_id"] != sent["request_id"]
        assert not p.evaluate("window.micCount")
        btn(p, "録音する").click()
        expect(p.locator(".recorder small")).to_contain_text("マイクが使えません")
        assert len(traffic) == 3 and state(p) == original
        go(p, "courses/bridge/49")
        open_panel(p)
        reply(p, BRIDGE, ["met", "missing"])
        assert not p.locator(".coachGoals li").nth(1).locator(".coachQuote").count()
        expect(p.locator(".coachRetry")).to_contain_text("最終版はいつ送りますか？")
        p.locator(".coachNotes .help button").click()
        save(p, name + "-390-bridge49")
        btn(p, "お手本と比べる").click()
        expect(p.locator(".selfCheck")).to_be_visible()
        btn(p, "もう一度").click()
        expect(p.locator(".selfCheck")).to_have_count(0)
        reply(p, "今日は要点だけ共有し、数値が確定したら正式版を提出します。", ["met", "met"])
        assert len(traffic) == 5 and state(p) == original
        btn(p, "お手本と比べる").click()
        assert p.locator(".selfCheck input:checked").count() == 0
        assert not btn(p, "達成する +10 XP").is_enabled()
        p.locator(".selfCheck label").first.click()
        p.locator(".selfCheck label").last.click()
        btn(p, "達成する +10 XP").click()
        assert state(p)["Amanda"]["xp"] == 10
        btn(p, "次の場面へ").click()
        expect(p.locator(".coach")).to_have_attribute("data-exercise", "bridge-50")
        open_panel(p)
        expect(p.locator(".coach textarea")).to_have_value("")
        assert not p.locator(".coachNotes").count()
        p.go_back()
        expect(p.locator(".coach")).to_have_attribute("data-exercise", "bridge-49")
        btn(p, "お手本と比べる").click()
        expect(p.locator(".selfCheck")).to_contain_text("ボーナス獲得済み")
        assert not p.locator(".selfCheck input:checked").count()
        open_panel(p)
        btn(p, "ログアウト").click()
        expect(p.locator(".coachAccount")).to_contain_text("未ログイン")
        assert list(p.evaluate("Object.keys(localStorage)")) == [KEY]
        assert all(
            x not in p.evaluate("JSON.stringify(localStorage)") for x in (AOKI, BRIDGE, "token", "answer_ja")
        )
        assert not p.evaluate("sessionStorage.length")


def regression(browser, name):
    with page_for(browser, width=1280, mobile=False) as p:
        calls = []
        p.on("request", lambda r: calls.append(r.url) if r.url.startswith(API) else None)
        # Check every reachable dialogue in the rendered application, including replay.
        reached = set()
        for index, who in enumerate(("two", "aoki", "lin", "kurosawa", "wasureta")):
            go(p, "call/" + who)
            for path in range(8):
                choices = [bool(path & (1 << n)) for n in range(3)]
                ids = [0, 1 if choices[0] else 2, 3 if choices[1] else 4]
                for line, yes in zip(ids, choices, strict=True):
                    listen(p)
                    expected = f"phone-{who}-{line}"
                    expect(p.locator(".coach")).to_have_attribute("data-exercise", expected)
                    reached.add(expected)
                    btn(p, "答えてからお手本を見る").click()
                    btn(p, "言えた" if yes else "難しかった").click()
                expect(p.locator(".callReport h2")).to_have_text(
                    "伝わりました！" if choices[2] and any(choices[:2]) else "お疲れさま！"
                )
                expect(p.locator(".tally")).to_contain_text("+0" if path else "+10")
                assert state(p)["Amanda"]["xp"] == 10 * (index + 1)
                if path < 7:
                    btn(p, "もう一度").click()
        for n in range(49, 55):
            go(p, "courses/bridge/" + str(n))
            expected = "bridge-" + str(n)
            expect(p.locator(".coach")).to_have_attribute("data-exercise", expected)
            reached.add(expected)
            open_panel(p)
            expect(p.locator(".coach textarea")).to_have_value("")
            p.locator(".coach textarea").fill("前の場面の下書き")
            btn(p, "お手本と比べる").click()
            assert p.locator(".selfCheck input:checked").count() == 0
            for item in p.locator(".selfCheck label").all():
                item.click()
            btn(p, "達成する +10 XP").click()
            assert state(p)["Amanda"]["xp"] == 50 + 10 * (n - 48)
        assert reached == set(CATALOG["exercises"]) and calls == []
        p.clock.set_fixed_time(datetime.now(UTC) + timedelta(days=1))
        p.evaluate("window.dispatchEvent(new Event('focus'))")
        go(p, "call/lin")
        for _ in range(3):
            listen(p)
            btn(p, "答えてからお手本を見る").click()
            btn(p, "難しかった").click()
        expect(p.locator(".tally")).to_contain_text("+10")
        assert state(p)["Amanda"]["xp"] == 120


def legacy(browser, db):
    with page_for(browser) as p:
        requests = []
        p.route("**/*", lambda r: serve(r, ROOT))
        p.on("request", lambda r: requests.append(r.url))
        go(p, "play", STATIC)
        p.locator(".playerSelect").wait_for()
        p.evaluate("db=>localStorage.setItem('hiyori-v1',JSON.stringify(db))", db)
        p.reload()
        btn(p, "Amanda").click()
        p.locator("header").wait_for()
        expect(p.locator(".profile")).to_contain_text("Amanda")
        go(p, "cases/phone", STATIC)
        expect(p.locator('.contact[href="#call/aoki"]')).to_contain_text("続きから")
        p.locator('.contact[href="#call/aoki"]').click()
        expect(p.locator(".phoneScene")).to_contain_text("2 / 3")
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("何時")
        assert not p.locator(".coach").count()
        p.reload()
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("何時")
        assert state(p) == db
        go(p, "play/Iris", STATIC)
        expect(p.locator(".profile")).to_contain_text("Iris")
        go(p, "call/aoki", STATIC)
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("どちらか")
        assert state(p) == {**db, "user": "Iris"}
        go(p, "courses/bridge/49", STATIC)
        btn(p, "お手本と比べる").click()
        assert p.locator(".selfCheck input").count() == 2 and not p.locator(".coach").count()
        go(p, "courses/bank", STATIC)
        p.locator(".holdingHero").wait_for()
        go(p, "courses/holding", STATIC)
        p.locator(".holdingHero").wait_for()
        go(p, "courses/senpai", STATIC)
        p.locator(".holdingHero").wait_for(state="detached")
        go(p, "play/Amanda/N1", STATIC)
        expect(p).to_have_url(STATIC + "#cases/n1")
        expect(p.locator(".profile")).to_contain_text("Amanda")
        go(p, "library/N1", STATIC)
        p.locator(".library").wait_for()
        go(p, "play/Iris/N1", STATIC)
        expect(p).to_have_url(STATIC + "#cases/n1")
        expect(p.locator(".profile")).to_contain_text("Iris")
        go(p, "play/Amanda", STATIC)
        expect(p).to_have_url(STATIC + "#cases")
        expect(p.locator(".profile")).to_contain_text("Amanda")
        p.wait_for_function("JSON.parse(localStorage.getItem('hiyori-v1')).user==='Amanda'")
        assert state(p) == db
        go(p, "practice", STATIC)
        expect(p.locator("main.practice")).to_be_visible()
        assert state(p)["Amanda"]["record"] == db["Amanda"]["record"]
        assert all(u.startswith(STATIC) and "/v1/" not in u and "healthz" not in u for u in requests)


def portable(browser):
    # Both the normal single file and a deliberately live-compiled test file are inert.
    for root, kind in ((ROOT, "file"), (LIVE, "file"), (ROOT, "hosted"), (LIVE, "hosted")):
        with single_file_url(root, kind) as url, page_for(browser) as p:
            net = []
            p.on(
                "request",
                lambda r, net=net: net.append(r.url) if r.url.startswith(("http:", "https:")) else None,
            )
            try:
                p.goto(url + "#call/lin", wait_until="domcontentloaded", timeout=45000)
            except Error as e:
                if kind == "file" and "ERR_BLOCKED_BY_ADMINISTRATOR" in str(e):
                    print(
                        "  file: navigation blocked by managed browser. Hosted single file tested separately."
                    )
                    continue
                raise
            btn(p, "字幕").click()
            assert p.evaluate("!!window.HIYORI")
            assert not p.locator(".coach").count()
            btn(p, "答えてからお手本を見る").click()
            btn(p, "言えた").click()
            expect(p.locator(".phoneScene")).to_contain_text("2 / 3")
            p.evaluate("location.hash='courses/bridge/49'")
            btn(p, "お手本と比べる").click()
            assert not p.locator(".coach").count()
            assert net == ([] if kind == "file" else [url])
            print("  portable", kind, "off" if root == ROOT else "live bundle", "OK", flush=True)


def errors(browser, name):
    with page_for(browser, width=320) as p:
        go(p, "courses/bridge/49")
        open_panel(p)
        login(p)
        original = state(p)
        for mode, phrase in [
            ("version", "教材が更新"),
            ("duplicate", "すでに"),
            ("unavailable", "利用できません"),
            ("invalid", "表示しません"),
            ("timeout", "時間内"),
            ("quota", "上限"),
        ]:
            submit(p, BRIDGE, mode)
            expect(p.locator(".coachBody")).to_contain_text(phrase)
            expect(p.locator(".coach textarea")).to_have_value(BRIDGE)
            expect(btn(p, "AIに添削を頼む")).to_be_disabled()
            assert not p.locator(".coachNotes").count()
            fits(p)
        save(p, name + "-320-limit")
        btn(p, "残り回数を確認").click()
        expect(p.locator(".coachAccount")).to_contain_text("あと18回")
        p.context.set_offline(True)
        submit(p, BRIDGE)
        expect(p.locator(".coachWarning")).to_contain_text(re.compile("オフライン|通信"))
        p.context.set_offline(False)
        p.route("**/v1/coach", lambda route: route.abort())
        submit(p, BRIDGE)
        expect(p.locator(".coachWarning")).to_contain_text("通信")
        p.unroute("**/v1/coach")
        submit(p, BRIDGE, "slow")
        expect(p.locator(".coachWaiting")).to_contain_text("添削中")
        btn(p, "キャンセル").click()
        expect(p.locator(".coachWarning")).to_contain_text("取り消し")
        expect(p.locator(".coach textarea")).to_have_value(BRIDGE)
        submit(p, BRIDGE, "expired")
        expect(p.locator(".coachAccount")).to_contain_text("未ログイン")
        expect(p.locator(".coachWarning")).to_contain_text("期限")
        assert state(p) == original
        btn(p, "お手本と比べる").click()
        assert not p.locator(".selfCheck input:checked").count()
        btn(p, "次の場面へ").click()
        expect(p.locator(".coach")).to_have_attribute("data-exercise", "bridge-50")
        open_panel(p)
        expect(p.locator(".coach textarea")).to_have_value("")


def late_and_switch(browser, name):
    with page_for(browser, width=1320, mobile=False) as p:
        # Deliver the response *after* the UI was left, ignoring AbortController on purpose.
        p.add_init_script("""
            const send = window.fetch.bind(window)
            window.fetch = async (url, options) => {
              if (!String(url).endsWith('/v1/coach') || !window.hold) return send(url, options)
              const response = await send(url, {...options, signal:undefined})
              return new Promise(resolve=>{ window.release=()=>resolve(response) })
            }
        """)
        go(p, "call/two")
        listen(p)
        open_panel(p)
        login(p)
        reply(p, TWO, ["conflict"])
        expect(p.locator(".coachFocus")).to_contain_text("未承認")
        save(p, name + "-desktop-director")
        btn(p, "もう一度").click()
        p.evaluate("window.hold=true")
        submit(p, TWO)
        p.wait_for_function("typeof window.release==='function'")
        btn(p, "答えてからお手本を見る").click()
        btn(p, "難しかった").click()
        listen(p)
        expect(p.locator(".coach")).to_have_attribute("data-exercise", "phone-two-2")
        open_panel(p)
        p.evaluate("window.release();window.release=undefined")
        p.locator(".coach textarea").fill("次の回答")
        expect(p.locator(".coach textarea")).to_have_value("次の回答")
        assert not p.locator(".coachNotes").count()
        assert state(p)["Amanda"]["xp"] == 0
        assert state(p)["Amanda"]["callProgress"]["two"] == [False]
        go(p, "courses/bridge/49")
        open_panel(p)
        expect(p.locator(".coach textarea")).to_have_value("")
        submit(p, BRIDGE)
        p.wait_for_function("typeof window.release==='function'")
        p.locator(".profile").click()
        with p.expect_response(lambda r: r.url == API + "v1/logout" and r.request.method == "POST") as logout:
            p.locator(".profileOptions").get_by_role("button", name="Iris").click()
        assert logout.value.status == 204
        old = logout.value.request.header_value("authorization")
        denied = p.request.get(
            API + "v1/session", headers={"Authorization": old, "Origin": "http://127.0.0.1:5173"}
        )
        assert denied.status == 401
        p.evaluate("window.release();window.hold=false")
        expect(p.locator(".profile")).to_contain_text("Iris")
        open_panel(p)
        expect(p.locator(".coachAccount")).to_contain_text("未ログイン")
        expect(p.locator(".coach textarea")).to_have_value("")
        assert not p.locator(".coachNotes").count()
        db = state(p)
        assert db["Iris"]["xp"] == 0 and not db["Iris"]["callProgress"]
        login(p)
        p.locator(".coach textarea").fill("消える下書き")
        with p.expect_response(lambda r: r.url == API + "v1/logout" and r.request.method == "POST") as logout:
            go(p, "play/Amanda")
        assert logout.value.status == 204
        go(p, "call/two")
        listen(p)
        open_panel(p)
        expect(p.locator(".coachAccount")).to_contain_text("未ログイン")
        expect(p.locator(".coach textarea")).to_have_value("")
        assert state(p)["Amanda"] == db["Amanda"] and state(p)["Iris"] == db["Iris"]
        assert not p.evaluate("sessionStorage.length")


def intercepted_live(browser, name):
    # This context has no real backend. .invalid requests are fulfilled in-process.
    with page_for(browser) as p:
        credential = secrets.token_urlsafe(32)
        token = secrets.token_urlsafe(32)
        expiry = (datetime.now(UTC) + timedelta(minutes=15)).isoformat()
        actions = []
        errors = []

        def route(request):
            req = request.request
            if req.url.startswith(STATIC):
                return serve(request, LIVE)
            if not req.url.startswith(STUB + "/v1/"):
                errors.append("unknown destination")
                return request.abort()
            headers = {
                "Access-Control-Allow-Origin": "https://pages.invalid",
                "Access-Control-Allow-Headers": "content-type,authorization",
                "Access-Control-Allow-Methods": "POST,GET",
            }
            if req.method == "OPTIONS":
                return request.fulfill(status=204, headers=headers)
            operation = req.url.split("/")[-1]
            actions.append(operation)
            if "referer" in req.headers or "x-hiyori-demo" in req.headers or "?" in req.url:
                errors.append("unexpected client metadata")
            if operation == "login":
                if req.post_data_json != {"code": credential}:
                    return request.fulfill(status=401, headers=headers, json={"code": "invalid_code"})
                return request.fulfill(
                    headers=headers, json={"token": token, "expires_at": expiry, "remaining_today": 12}
                )
            if req.header_value("authorization") != "Bearer " + token:
                errors.append("missing authorization")
            if operation == "logout":
                return request.fulfill(status=204, headers=headers)
            if operation != "coach":
                errors.append("unexpected route")
                return request.abort()
            data = req.post_data_json
            if (
                set(data) != {"exercise_id", "answer_ja", "level", "catalog_version", "request_id"}
                or data["level"] != "N1"
            ):
                errors.append("incorrect submission")
            attempt = actions.count("coach")
            if attempt == 1:
                return request.fulfill(
                    status=504, headers=headers, json={"code": "timeout", "remaining_today": 11}
                )
            if attempt == 2:
                return request.fulfill(status=200, headers=headers, body="bad JSON")
            if attempt == 3:
                return request.fulfill(
                    status=200,
                    headers=headers,
                    json={"request_id": "unrelated", "remaining_today": 10, "feedback": {}},
                )
            return request.fulfill(
                headers=headers,
                json={
                    "request_id": data["request_id"],
                    "remaining_today": 8,
                    "feedback": {
                        "checks": [{"goal_id": "g1", "state": "unclear", "quote": ""}],
                        "good_ja": "文を確認しました。",
                        "focus_ja": "確認してください。",
                        "rewrite_ja": "<img src=x onerror=alert(1)>",
                        "why_yue": "核對 {name}。",
                        "retry_ja": "もう一度言えますか？",
                    },
                },
            )

        p.route("**/*", route)
        p.on(
            "console",
            lambda m: (
                errors.append("credential logged") if any(x in m.text for x in [credential, token]) else None
            ),
        )
        go(p, "play", STATIC)
        p.locator(".playerSelect").wait_for()
        db = fixture_db()
        p.evaluate("db=>localStorage.setItem('hiyori-v1',JSON.stringify(db))", db)
        p.reload()
        btn(p, "Amanda").click()
        p.locator("header").wait_for()
        go(p, "call/aoki", STATIC)
        listen(p)
        open_panel(p)
        assert p.locator(".coachScenario").count() == 0
        assert not actions
        p.locator(".toast").wait_for(state="detached")
        save(p, name + "-390-login")
        p.locator(".coach textarea").fill(AOKI)
        login_field = p.locator(".coachLogin input")
        login_field.fill("Amanda")
        btn(p, "学習用ログイン").click()
        expect(p.locator(".coachWarning")).to_contain_text("学習コード")
        assert not actions
        login_field.fill(secrets.token_urlsafe(32))
        btn(p, "学習用ログイン").click()
        p.wait_for_function("!document.querySelector('.coachLogin input').disabled")
        expect(p.locator(".coachWarning")).to_contain_text("学習コード")
        login_field.fill(credential)
        btn(p, "学習用ログイン").click()
        expect(p.locator(".coachAccount")).to_contain_text("あと12回")
        assert actions == ["login", "login"]
        expect(btn(p, "AIに添削を頼む")).to_be_disabled()
        for expected in ("時間内", "表示しません", "表示しません"):
            submit(p, AOKI)
            p.locator(".coachWaiting").wait_for(state="hidden")
            expect(p.locator(".coachWarning")).to_contain_text(expected)
            expect(p.locator(".coachWarning")).to_contain_text("別の1回")
            expect(p.locator(".coach textarea")).to_have_value(AOKI)
            assert not p.locator(".coachNotes").count()
        reply(p, "<script>模擬入力</script>", ["unclear"])
        assert not p.locator(".coachNotes img,.coachNotes script").count()
        expect(p.locator(".coachRewrite")).to_have_text("<img src=x onerror=alert(1)>")
        p.locator(".coachNotes .help button").click()
        expect(p.locator(".coachNotes [lang=zh-HK]")).to_have_text("核對 {name}。")
        assert not any(
            x in p.evaluate("JSON.stringify([localStorage,sessionStorage])")
            for x in (credential, token, AOKI)
        )
        assert state(p) == db
        btn(p, "ログアウト").click()
        p.wait_for_function("!document.querySelector('.coachNotes')")
        expect(p.locator(".coachAccount")).to_contain_text("未ログイン")
        assert actions == ["login", "login"] + ["coach"] * 4 + ["logout"]
        assert not errors, errors
    # A portable marker also disables the coach under an otherwise eligible HTTPS URL.
    with page_for(browser) as p:
        calls = []
        p.add_init_script("window.HIYORI={}")
        p.route("**/*", lambda route: serve(route, LIVE))
        p.on("request", lambda r: calls.append(1) if not r.url.startswith(STATIC) else None)
        go(p, "call/lin", STATIC)
        btn(p, "字幕").click()
        assert not p.locator(".coach").count() and not calls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--browsers", choices=["chromium", "webkit"], nargs="+", default=["chromium", "webkit"]
    )
    options = parser.parse_args()
    prepare()
    db = fixture_db()
    with sync_playwright() as pw:
        for name in options.browsers:
            browser = launch(pw, name)
            try:
                with mock_server(name):
                    for test in (anchor_tests, errors, late_and_switch, regression):
                        test(browser, name)
                        print(name, test.__name__, "OK", flush=True)
                legacy(browser, db)
                print(name, "existing progress and links OK", flush=True)
                portable(browser)
                intercepted_live(browser, name)
                print(name, "intercepted HTTPS build OK", flush=True)
                roundtrip(browser)
                print(name, "React to FastAPI to intercepted Responses SDK OK", flush=True)
            finally:
                browser.close()


if __name__ == "__main__":
    main()
