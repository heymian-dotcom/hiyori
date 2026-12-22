"""Private learning account, opt-in migration and recovery checks with synthetic records."""

import json
import secrets

from playwright.sync_api import expect
from support import API, OFFLINE, STATIC, btn, fits, go, page_for, save, serve, state


def fill(p, name, password):
    p.locator("[name=userName]").fill(name)
    p.locator("[name=secret]").fill(password)
    if p.locator("[name=again]").count():
        p.locator("[name=again]").fill(password)


def sign_in(p, name, password, *, success=True):
    btn(p, "ログイン").click()
    fill(p, name, password)
    p.locator(".memberSubmit").click()
    if success:
        p.locator(".gateForm").wait_for(state="detached")
    else:
        expect(p.locator(".formProblem")).to_contain_text("パスワード")


def exit_profile(p):
    if not p.locator(".memberId").count():
        p.locator(".profile").click()
    btn(p, "ログアウト").click()
    p.locator(".memberSelect").wait_for()


def create(p, name, password, *, invite=None):
    if not p.locator(".gateForm").count():
        btn(p, "招待コードで新規登録" if invite else "新しい記録を作る").click()
    if invite:
        p.locator("[name=invite]").fill(invite)
    fill(p, name, password)


def register(p):
    p.locator(".memberSubmit").click()
    p.locator(".profile").wait_for()
    fits(p)


def legacy(browser, db):
    with page_for(browser) as p:
        requests = []
        p.route("**/*", lambda r: serve(r, OFFLINE))
        p.on("request", lambda r: requests.append(r.url))
        go(p, "play/Amanda", STATIC)
        p.locator(".memberSelect").wait_for()
        p.evaluate("db=>localStorage.setItem('hiyori-v1',JSON.stringify(db))", db)
        p.reload()

        def legacy_data():
            return p.evaluate("JSON.parse(localStorage.getItem('hiyori-v1'))")

        a, i = secrets.token_urlsafe(16), secrets.token_urlsafe(16)
        assert legacy_data() == db
        btn(p, "以前の記録を引き継ぐ").click()
        expect(p.locator("[name=userName]")).to_have_value("Amanda")
        expect(p.locator(".gateForm select")).to_have_value("Amanda")
        fill(p, "Amanda", a)
        # Consent has to be explicit. A password mismatch must preserve BOTH source records.
        p.locator(".memberSubmit").click()
        assert legacy_data() == db
        p.locator(".gateConsent input").check()
        p.locator("[name=again]").fill(i)
        p.locator(".memberSubmit").click()
        expect(p.locator(".formProblem")).to_contain_text("一致")
        assert legacy_data() == db
        p.locator("[name=again]").fill(a)
        register(p)
        expect(p.locator(".profile")).to_contain_text("Amanda")
        expect(p.locator(".rightNav")).to_contain_text("73 XP")
        assert legacy_data()["Iris"] == db["Iris"] and not legacy_data()["Amanda"]["record"]
        go(p, "cases/phone", STATIC)
        expect(p.locator('.contact[href="#call/aoki"]')).to_contain_text("続きから")
        p.locator('.contact[href="#call/aoki"]').click()
        expect(p.locator(".phoneScene")).to_contain_text("2 / 3")
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("何時")
        assert not p.locator(".coach").count()
        p.reload()
        expect(p.locator(".memberSelect")).to_be_visible()
        assert not p.locator(".phoneScene").count()
        sign_in(p, "Amanda", a)
        go(p, "call/aoki", STATIC)
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("何時")
        go(p, "play/Iris", STATIC)
        btn(p, "以前の記録を引き継ぐ").click()
        expect(p.locator(".gateForm select")).to_have_value("Iris")
        fill(p, "Iris", i)
        p.locator(".gateConsent input").check()
        register(p)
        expect(p.locator(".profile")).to_contain_text("Iris")
        assert not legacy_data()["Iris"]["record"]
        go(p, "call/aoki", STATIC)
        btn(p, "字幕").click()
        expect(p.locator(".promptText")).to_contain_text("どちらか")
        go(p, "courses/bridge/49", STATIC)
        btn(p, "お手本と比べる").click()
        assert p.locator(".selfCheck input").count() == 2 and not p.locator(".coach").count()
        for holding in ("bank", "holding"):
            go(p, "courses/" + holding, STATIC)
            p.locator(".holdingHero").wait_for()
        go(p, "courses/senpai", STATIC)
        p.locator(".holdingHero").wait_for(state="detached")
        go(p, "play/Amanda/N1", STATIC)
        sign_in(p, "Amanda", i, success=False)
        assert not p.locator("header").count()
        p.locator("[name=secret]").fill(a)
        p.locator(".memberSubmit").click()
        expect(p).to_have_url(STATIC + "#cases/n1")
        expect(p.locator(".profile")).to_contain_text("Amanda")
        go(p, "library/N1", STATIC)
        p.locator(".library").wait_for()
        go(p, "play/Iris/N1", STATIC)
        sign_in(p, "Iris", i)
        expect(p).to_have_url(STATIC + "#cases/n1")
        expect(p.locator(".profile")).to_contain_text("Iris")
        go(p, "play/Amanda", STATIC)
        sign_in(p, "Amanda", a)
        expect(p).to_have_url(STATIC + "#home")
        expect(p.locator(".profile")).to_contain_text("Amanda")
        go(p, "practice", STATIC)
        expect(p.locator("main.practice")).to_be_visible()
        assert not state(p)
        ciphertext = p.evaluate(
            """Object.keys(localStorage).filter(k=>k.startsWith('hiyori-personal-')).map(k=>localStorage[k])"""
        )
        assert len(ciphertext) == 2
        assert not any(
            x in json.dumps(ciphertext) for x in [a, i, "callProgress", '"xp"', '"saved"', '"days"']
        )
        assert all(u.startswith(STATIC) and "/v1/" not in u and "healthz" not in u for u in requests)


def device(browser, label):
    # A transfer to another browser must require both the file and the original password.
    password = secrets.token_urlsafe(16)
    with page_for(browser, width=320) as p:
        p.route("**/*", lambda r: serve(r, OFFLINE))
        go(p, "play", STATIC)
        p.locator(".memberSelect").wait_for()
        save(p, label + "-320-start")
        btn(p, "自分の記録を作る").click()
        save(p, label + "-320-create")
        fill(p, "Aya", password)
        p.locator(".levelSelector button").last.click()
        btn(p, "経理・財務").click()
        btn(p, "50 XP").click()
        register(p)
        p.locator(".profile").click()
        btn(p, "1.15×").click()
        assert json.loads(p.evaluate("localStorage['hiyori-prefs-1']"))["speed"] == 1.15
        btn(p, "暗号化した記録を保存").click()
        with p.expect_download() as file:
            btn(p, "ファイルをダウンロード").click()
        raw = file.value.path().read_bytes()
        assert password.encode() not in raw and b"Aya" not in raw and b"speed" not in raw
        exit_profile(p)
        p.go_back()
        expect(p.locator(".profile")).to_have_count(0)
    with page_for(browser) as p:
        p.route("**/*", lambda r: serve(r, OFFLINE))
        go(p, "play", STATIC)
        btn(p, "自分の記録を作る").click()
        fill(p, "AyaRestored", secrets.token_urlsafe(16))
        p.locator(".gateForm select").select_option("file")
        p.locator("[name=backup]").set_input_files(
            {"name": "record.hiyori", "mimeType": "application/json", "buffer": raw}
        )
        p.locator("[name=unlock]").fill(secrets.token_urlsafe(16))
        p.locator(".memberSubmit").click()
        expect(p.locator(".formProblem")).to_contain_text("ファイル")
        p.locator("[name=unlock]").fill(password)
        register(p)
        p.locator(".profile").click()
        # Speed belongs to the device it was chosen on, not to the learning record.
        expect(btn(p, "1×")).to_have_attribute("aria-pressed", "true")
        expect(btn(p, "50 XP")).to_have_attribute("aria-pressed", "true")
        expect(btn(p, "経理・財務")).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".levelSelector .chosen")).to_contain_text("N1")
        exit_profile(p)


def mock_accounts(browser, label):
    # Two real browser contexts, a shared browser, the same course URL, and a stale simultaneous edit.
    a, b = secrets.token_urlsafe(16), secrets.token_urlsafe(16)
    with page_for(browser) as p, page_for(browser, width=360) as other:
        go(p, "play")
        p.locator(".memberSelect").wait_for()
        save(p, label + "-team")
        btn(p, "招待コードで新規登録").click()
        save(p, label + "-team-register")
        p.locator(".demoIssue").click()
        p.wait_for_function("document.querySelector('[name=invite]').value.length===24")
        invite = p.locator("[name=invite]").input_value()
        create(p, "Test001", a, invite=invite)
        btn(p, "内部監査").click()
        btn(p, "50 XP").click()
        register(p)
        go(p, "call/aoki")
        btn(p, "字幕").click()
        p.locator(".coachToggle").click()
        expect(p.locator(".coachAccount")).to_contain_text("ログイン中")
        assert p.locator(".coachLogin").count() == 0
        btn(p, "答えてからお手本を見る").click()
        btn(p, "言えた").click()
        go(p, "home")
        exit_profile(p)
        assert not p.evaluate("localStorage.length+sessionStorage.length")
        create(p, "Test002", b, invite=invite)
        p.locator(".memberSubmit").click()
        expect(p.locator(".formProblem")).to_contain_text("使用済み")
        p.locator(".demoIssue").click()
        p.wait_for_function("value => document.querySelector('[name=invite]').value!==value", arg=invite)
        register(p)
        go(p, "cases/phone")
        expect(p.locator('.contact[href="#call/aoki"]')).not_to_contain_text("続きから")
        p.locator(".profile").click()
        expect(btn(p, "30 XP")).to_have_attribute("aria-pressed", "true")
        expect(btn(p, "おまかせ")).to_have_attribute("aria-pressed", "true")
        exit_profile(p)
        sign_in(p, "Test001", a)
        go(other, "play")
        sign_in(other, "Test001", a)
        go(other, "cases/phone")
        expect(other.locator('.contact[href="#call/aoki"]')).to_contain_text("続きから")
        other.locator(".profile").click()
        expect(btn(other, "50 XP")).to_have_attribute("aria-pressed", "true")
        expect(btn(other, "内部監査")).to_have_attribute("aria-pressed", "true")
        p.locator(".profile").click()
        with p.expect_response(
            lambda r: r.url == API + "v1/progress" and r.request.method == "PUT"
        ) as result:
            btn(p, "10 XP").click()
        assert result.value.status == 200
        with other.expect_response(
            lambda r: r.url == API + "v1/progress" and r.request.method == "PUT"
        ) as result:
            btn(other, "30 XP").click()
        assert result.value.status == 409
        expect(other.locator(".syncNotice")).to_contain_text("別の端末")
        other.locator(".syncNotice button").click()
        btn(other, "未保存の変更を破棄して終了").click()
        sign_in(other, "Test001", a)
        other.locator(".profile").click()
        expect(btn(other, "10 XP")).to_have_attribute("aria-pressed", "true")
        # Offline writes remain in this account's queue until retried.
        other.context.set_offline(True)
        btn(other, "50 XP").click()
        expect(other.locator(".syncNotice")).to_contain_text("接続できません")
        other.context.set_offline(False)
        other.locator(".syncNotice button").click()
        btn(other, "保存を再試行").click()
        expect(other.locator(".syncNotice")).to_have_count(0)
        exit_profile(other)
        exit_profile(p)
        sign_in(p, "Test001", a)
        p.locator(".profile").click()
        expect(btn(p, "50 XP")).to_have_attribute("aria-pressed", "true")
        exit_profile(p)
        assert not p.evaluate("localStorage.length+sessionStorage.length")


def interrupted_story(browser, label):
    """A failed write remains recoverable under its own login, without touching newer cloud work."""
    from story_regression import course, plain

    secret = secrets.token_urlsafe(16)
    t = course()[55]["turns"][0]
    endpoint = API + "v1/progress"
    with page_for(browser, width=360) as p, page_for(browser) as another:
        go(p, "play")
        btn(p, "招待コードで新規登録").click()
        p.locator(".demoIssue").click()
        p.wait_for_function("document.querySelector('[name=invite]').value.length===24")
        create(p, "Recovery01", secret, invite=p.locator("[name=invite]").input_value())
        register(p)
        go(p, "cases/port/55")
        btn(p, "実戦").click()
        p.locator(".launchButton").click()
        p.locator(".fieldChoices button").filter(has_text=t["choices"][0]).click()
        btn(p, "話してみるへ").click()
        p.locator(".sayIt").wait_for()
        # Flush the successful speaking checkpoint before simulating an outage.
        btn(p, "保存して戻る").click()
        exit_profile(p)
        sign_in(p, "Recovery01", secret)
        go(p, "cases/port/55")
        btn(p, "続きから").click()
        p.locator(".sayIt").wait_for()
        p.wait_for_function("localStorage.length===0")
        p.route(endpoint, lambda route: route.abort() if route.request.method == "PUT" else route.continue_())
        btn(p, "要復習").click()
        expect(p.locator(".syncNotice")).to_contain_text("接続できません")
        p.evaluate("window.firstCopy=JSON.stringify(localStorage)")
        p.locator(".fieldChoices button").filter(has_text=t["alternatives"][0]).click()
        p.wait_for_function("JSON.stringify(localStorage)!==window.firstCopy")
        choices = p.locator(".fieldChoices [lang=ja]").all_text_contents()
        stored = p.evaluate("JSON.stringify([localStorage,sessionStorage])")
        assert all(s not in stored for s in [secret, "Recovery01", "55-0", "answers", "Bearer ", "token"])
        p.unroute(endpoint)
        p.on("dialog", lambda d: d.accept())
        p.reload()
        # The loopback demo opens guest mode on a deep link. Use the normal login entry.
        go(p, "play")
        sign_in(p, "Recovery01", secret)
        expect(p.locator(".cloudRecovery")).to_contain_text("3 / 10")
        fits(p)
        with p.expect_response(lambda r: r.url == endpoint and r.request.method == "PUT") as resp:
            btn(p, "この端末の続きから").click()
        assert resp.value.status == 200
        saved = resp.value.request.post_data_json["progress"]["record"]
        assert saved["at"] == 2 and saved["answers"] == [True, False]
        assert saved["misses"] == [1] and saved["selected"] == 1
        p.locator(".profile").wait_for()
        go(p, "practice")
        expect(p.locator(".npcAnswer")).to_contain_text(plain(t["feedback"][0]))
        assert choices == p.locator(".fieldChoices [lang=ja]").all_text_contents()
        assert not p.evaluate("localStorage.length+sessionStorage.length")
        # A second offline action followed by a newer remote edit cannot be blindly replayed.
        p.route(endpoint, lambda route: route.abort() if route.request.method == "PUT" else route.continue_())
        btn(p, "言い直す").click()
        expect(p.locator(".syncNotice")).to_contain_text("接続できません")
        p.unroute(endpoint)
        go(another, "play")
        sign_in(another, "Recovery01", secret)
        another.locator(".profile").click()
        btn(another, "50 XP").click()
        exit_profile(another)
        p.reload()
        go(p, "play")
        sign_in(p, "Recovery01", secret)
        expect(p.locator(".cloudRecovery")).to_contain_text("クラウドの記録が更新されています")
        assert not btn(p, "この端末の続きから").count()
        with p.expect_download() as download:
            btn(p, "暗号化した控えを保存").click()
        raw = download.value.path().read_bytes()
        assert b"55-0" not in raw and secret.encode() not in raw
        btn(p, "クラウドの記録で続ける").click()
        p.locator(".profile").wait_for()
        go(p, "practice")
        expect(p.locator(".npcAnswer")).to_contain_text(plain(t["feedback"][0]))
        btn(p, "保存して戻る").click()
        p.locator(".profile").click()
        expect(btn(p, "50 XP")).to_have_attribute("aria-pressed", "true")
        exit_profile(p)
        assert p.evaluate("localStorage.length") == 1
    print(label, "offline save, login, restore, conflict and encrypted download OK", flush=True)
