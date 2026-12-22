"""Real guest UI, synthetic data and locally intercepted builds. No team or API traffic."""

import json
import re
import subprocess
from contextlib import contextmanager

from playwright.sync_api import expect
from support import KEY, LIVE, OUT, ROOT, STATIC, btn, fits, go, page_for, serve, state

DAY = "2026-12-20"


def course():
    data = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {lessons} from './src/course.js';console.log(JSON.stringify(lessons.slice(54, 78)))",
        ],
        cwd=ROOT,
    )
    return {lesson["number"]: lesson for lesson in json.loads(data)}


def plain(s):
    return re.sub(r"\([ぁ-んー]+\)", "", s).replace("／", "")


@contextmanager
def guest(browser, number, width=390, expected_mics=0):
    with page_for(browser, width=width) as p:
        p.clock.set_fixed_time("2026-12-20T10:00:00Z")
        p.route("**/*", lambda r: serve(r, LIVE))
        p.add_init_script("""window.played=[];
        const originalPlay=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play=function(){
          window.played.push({src:this.src,rate:this.playbackRate});
          window.track=this;
          return originalPlay.call(this);
        }""")
        arc = "port" if number <= 61 else "visit" if number <= 63 else "press" if number <= 66 else "n1"
        go(p, f"cases/{arc}/{number}", STATIC)
        btn(p, "ログインせずに体験する").click()
        p.locator(".launchButton").wait_for()
        yield p
        assert p.evaluate("window.micCount") == (
            expected_mics if p.evaluate("typeof MediaRecorder==='function'") else 0
        )


def choose(p, index):
    r = state(p)["record"]
    step = r["steps"][r["at"]]
    p.locator(".fieldChoices button").nth(step["order"].index(index)).click()
    p.locator(".consequence").wait_for()
    assert state(p)["record"]["selected"] == index


def resume(p):
    stored = state(p)
    r = stored["record"]
    assert len(r["answers"]) == r["at"]
    btn(p, "保存して戻る").click()
    p.locator(".launchButton").wait_for()
    p.reload()
    p.locator(".launchButton").wait_for()
    assert not btn(p, "先にことばを見る").count()
    btn(p, "続きから").click()
    p.locator(".fieldPractice").wait_for()
    assert state(p) == stored
    assert not p.evaluate("window.played")


def audio(p, suffix, rate=1):
    p.wait_for_function("key=>window.played.at(-1)?.src.endsWith('/'+key+'.mp3?v=3')", arg=suffix)
    assert p.evaluate("window.played.at(-1).rate") == rate
    p.wait_for_function("window.track.readyState >= 2 && !window.track.error")


def reveal_help(p, container, text):
    area = p.locator(container)
    area.locator(".help button").first.click()
    expect(area.locator('[lang="zh-HK"]').first).to_contain_text(text)


def checkpoint_challenge(p, lesson, said):
    btn(p, "実戦").click()
    p.locator(".launchButton").click()
    p.locator(".fieldPractice").wait_for()
    assert state(p)["record"]["hard"]
    choose(p, 0)
    assert not p.locator(".modelLine,.listeningTip").count()
    btn(p, "話してみるへ").click()
    assert not p.locator(".revealModel,.modelLine,.fieldChoices").count()
    assert not p.evaluate("window.played")
    resume(p)
    t = lesson["turns"][0]
    assert not p.locator(".revealModel,.modelLine,.fieldChoices").count()
    assert plain(t["reply"]) not in p.locator("body").inner_text()
    assert t["zh"] not in p.locator("body").text_content()
    assert btn(p, "録音する").count() == 1
    btn(p, "言えた" if said else "要復習").click()
    assert not p.evaluate("window.played")
    resume(p)
    choices = p.locator(".fieldChoices button")
    r = state(p)["record"]
    assert r["answers"] == [True, said]
    items = [plain(t["reply"]), *t["alternatives"]]
    assert choices.locator('[lang="ja"]').all_text_contents() == [items[i] for i in r["steps"][2]["order"]]
    assert not p.locator(".modelLine,.correct,.incorrect,.previous").count()
    assert t["zh"] not in p.locator("body").text_content()
    for i in [1, 2]:
        choose(p, i)
        feedback = ".consequence .npcAnswer"
        expect(p.locator(feedback)).to_contain_text(t["feedback"][i - 1])
        reveal_help(p, feedback, t["feedbackZh"][i - 1])
        assert not p.locator(".modelLine").count()
        assert t["zh"] not in p.locator("body").text_content()
        assert t["note"] not in p.locator("body").text_content()
        audio(p, t["id"] + "wx"[i - 1])
        if i == 1:
            resume(p)
            expect(p.locator(feedback)).to_contain_text(t["feedback"][0])
        btn(p, "言い直す").click()
        expect(choices.nth(r["steps"][2]["order"].index(i))).to_be_disabled()
    assert all(t["id"] + "a.mp3" not in play["src"] for play in p.evaluate("window.played"))
    choose(p, 0)
    reveal_help(p, ".modelLine", t["zh"])
    p.locator(".modelLine .sound").first.click()
    audio(p, t["id"] + "a")
    p.locator(".continueField").click()
    assert state(p)["record"]["answers"] == [True, said, False]


def finish_remaining(p):
    for _ in range(11):
        r = state(p)["record"]
        if not r:
            p.locator(".gradeCard").wait_for()
            return
        assert len(r["answers"]) == r["at"]
        step = r["steps"][r["at"]]
        mode = step["mode"]
        if mode == "speak":
            if r["hard"]:
                assert not p.locator(".revealModel,.modelLine").count()
            else:
                btn(p, "お手本と比べる").click()
                expect(p.locator(".modelLine")).to_be_visible()
            btn(p, "言えた").click()
            continue
        if mode == "order":
            for i in range(len(step["order"])):
                p.locator(".tiles button").nth(step["order"].index(i)).click()
            btn(p, "確認する").click()
        else:
            choose(p, 0)
            if mode == "reply":
                expect(p.locator(".modelLine")).to_be_visible()
        p.locator(".continueField").click()
    raise AssertionError("Story did not finish")


def challenges(browser, name):
    bank = course()
    for number in (55, 67):
        for said in (True, False):
            with guest(browser, number) as p:
                checkpoint_challenge(p, bank[number], said)
                finish_remaining(p)
                assert state(p)["done"] == [number]
                assert state(p)["files"][str(number)]["stars"] == 2
                expect(p.locator(".tally b").nth(1)).to_have_text("3 / 3" if said else "2 / 3")
                fits(p)
    print(name, "55+67 challenge: both self-ratings, all three resume points, w/x, no mic OK", flush=True)


def guided_review(browser, name):
    with guest(browser, 55) as p:
        p.locator(".launchButton").click()
        p.locator(".fieldPractice").wait_for()
        for _ in range(2):
            choose(p, 1)
            p.locator(".retryChoice").click()
            choose(p, 0)
            p.locator(".continueField").click()
        btn(p, "お手本と比べる").click()
        expect(p.locator(".modelLine")).to_be_visible()
        btn(p, "要復習").click()
        finish_remaining(p)
        expect(p.locator(".tally b").first).to_have_text("5 / 7")
        expect(p.locator(".tally b").nth(1)).to_have_text("2 / 3")
        assert state(p)["files"]["55"]["stars"] == 2
        p.get_by_role("button", name=re.compile("苦手な会話を復習")).click()
        btn(p, "カードをめくる").click()
        btn(p, "覚えた").click()
        p.locator(".results").wait_for()
        current = state(p)
        assert current["memory"]["55-0"] == {"rank": 0, "due": DAY}
        assert current["skillMemory"]["55-0"]["flash"]["due"] == "2026-12-21"
        assert current["skillMemory"]["55-0"]["speak"]["due"] == DAY
        previous_xp = current["xp"]
        scores = current["files"]
        for mode in ("listen", "speak", "reply"):
            go(p, "library", STATIC)
            p.locator(".tabs button").last.click()
            item = p.locator('[data-turn="55-0"]')
            item.locator(f'[data-skill="{mode}"]').click()
            p.locator(".practice").wait_for()
            assert state(p)["record"]["steps"][0]["mode"] == mode
            if mode == "listen":
                btn(p, "会話を聞く").click()
                audio(p, "55-0q")
                step = state(p)["record"]["steps"][0]
                p.locator(".choices button").nth(step["order"].index(0)).click()
                p.locator(".feedback .primary").click()
            elif mode == "speak":
                btn(p, "言えた").click()
            else:
                choose(p, 0)
                p.locator(".continueField").click()
            p.locator(".results").wait_for()
            new = state(p)
            skills = current["skillMemory"]["55-0"].copy()
            skills[mode] = {"rank": 1, "due": "2026-12-21"}
            assert new["skillMemory"]["55-0"] == skills
            current = new
        assert current["files"] == scores and current["xp"] == previous_xp + 30
        assert current["memory"]["55-0"]["due"] == "2026-12-21"
        go(p, "library", STATIC)
        p.locator(".tabs button").last.click()
        expect(p.locator('[data-turn="55-0"] [data-skill]')).to_have_count(0)
    print(name, "guided 5/7, 2/3, two stars + independent flash/listen/speak/reply OK", flush=True)


def previews(browser, name):
    bank = course()
    for number in (55, 62, 64):
        with guest(browser, number, width=320) as p:
            start = state(p)
            expect(p.locator(".arcIntro")).to_contain_text("グループの会社")
            btn(p, "先にことばを見る").click()
            modal = p.get_by_role("dialog")
            words = modal.locator(".caseWord")
            expect(words).to_have_count(3)
            for i, turn in enumerate(bank[number]["turns"]):
                word = words.nth(i)
                assert word.locator("ruby rt").count()
                assert turn["word"][1] in word.inner_text()
                assert turn["word"][2] not in word.inner_text()
                assert plain(turn["reply"]) not in modal.inner_text()
                word.locator(".help button").click()
                assert turn["word"][2] in word.inner_text()
                for idx, rate in enumerate([1, 0.75]):
                    word.locator(".sound").nth(idx).click()
                    audio(p, turn["id"] + "v", rate)
            assert state(p) == start
            fits(p)
            assert modal.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
            start_now = modal.get_by_role("button", name="すぐ始める")
            expect(start_now).to_be_in_viewport(ratio=1)
            assert start_now.evaluate("""button => {
                const {x, y, width, height} = button.getBoundingClientRect()
                return button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
            }""")
            if number == 55:
                p.screenshot(path=OUT / f"{name}-n4-preview-320.png")
            start_now.click()
            p.locator(".fieldPractice").wait_for()
            assert p.evaluate("window.track.paused")
            current = state(p)
            assert current["record"]["at"] == 0 and len(current["record"]["steps"]) == 10
            assert {**current, "record": None} == start
            btn(p, "資料").click()
            p.locator(".modal .glossary summary").click()
            expect(p.locator(".modal .caseWord")).to_have_count(3)
            expect(p.locator(".modal")).to_contain_text(bank[number]["scene"])
            btn(p, "会話に戻る").click()
            resume(p)
    for number in (55, 56, 61, 67):
        with guest(browser, number, width=360) as p:
            assert bool(btn(p, "先にことばを見る").count()) == (number != 67)
            if number == 55:
                btn(p, "先にことばを見る").click()
                p.locator(".wordPreview .sound").first.click()
                audio(p, "55-0v")
                btn(p, "閉じる").click()
                assert p.evaluate("window.track.paused")
                btn(p, "すぐ始める").click()
            else:
                p.locator(".launchButton").click()
            p.locator(".fieldPractice").wait_for()
            assert state(p)["record"]["at"] == 0
            if number == 55:
                btn(p, "資料").click()
                p.locator(".modal .glossary summary").click()
                expect(p.locator(".modal .caseWord")).to_have_count(3)
    print(name, "all story previews, 9 words at two speeds, skip, documents and resume OK", flush=True)


def stories(browser, name):
    challenges(browser, name)
    guided_review(browser, name)
    previews(browser, name)
    recording(browser, name)
    targeted_review(browser, name)
    home_entry(browser, name)


def seed(p, profile, path):
    p.evaluate("([key, value]) => sessionStorage.setItem(key,JSON.stringify(value))", [KEY, profile])
    p.reload()
    p.locator(".launchButton").wait_for()
    go(p, path, STATIC)


def home_entry(browser, name):
    with guest(browser, 55, width=320) as p:
        profile = state(p)
        profile.update(
            speed=1.15,
            xp=210,
            level="N2",
            done=[n for n in range(1, 143) if n not in (55, 56) and not 67 <= n <= 78],
            memory={"1-0": {"rank": 3, "due": DAY}},
        )
        seed(p, profile, "home")
        p.locator(".heroBtn").click()
        btn(p, "先にことばを見る").click()
        p.locator(".wordPreview .sound").first.click()
        audio(p, "55-0v", 1.15)
        assert state(p) == profile
        p.locator(".wordPreview .primary").click()
        btn(p, "会話を聞く").click()
        audio(p, "55-0q", 1.15)
        btn(p, "字幕").click()
        assert not p.evaluate("window.track.paused")
        assert state(p)["record"]["assist"]
        resume(p)
        choose(p, 0)
        p.locator(".continueField").click()
        assert state(p)["record"]["answers"] == [False]
        finish_remaining(p)
        expect(p.locator(".tally b").first).to_have_text("6 / 7")
        assert state(p)["skillMemory"]["55-0"]["listen"] == {"rank": 0, "due": DAY}
        assert state(p)["memory"]["1-0"] == profile["memory"]["1-0"]
        go(p, "cases/port/55", STATIC)
        p.locator(".launchButton").wait_for()
        assert not btn(p, "先にことばを見る").count()
        fits(p)
    print(
        name,
        "home launch, saved speed, voluntary transcript, restored assist and completed story OK",
        flush=True,
    )


def targeted_review(browser, name):
    with guest(browser, 55, width=320) as p:
        profile = state(p)
        due = {"rank": 0, "due": DAY}
        future = {"rank": 1, "due": "2026-12-21"}
        profile.update(
            xp=101,
            memory={"55-0": due, "32-0": due, "1-0": due},
            skillMemory={
                "55-0": {"order": due, "listen": due, "speak": due, "flash": future},
                "32-0": {"ending": due},
                "1-0": {"reply": due},
            },
        )
        seed(p, profile, "library/due")
        for i, mode in enumerate(("order", "order", "listen", "speak", "ending", "reply")):
            turn = {"ending": "32-0", "reply": "1-0"}.get(mode, "55-0")
            p.locator(f'[data-turn="{turn}"] [data-skill="{mode}"]').click()
            p.locator(".practice").wait_for()
            step = state(p)["record"]["steps"][0]
            assert (step["mode"], step["id"]) == (mode, turn)
            if mode == "order":
                if i == 0:
                    p.locator(".assistLink").click()
                    expect(p.locator(".modelLine")).to_be_visible()
                for n in range(len(step["order"])):
                    p.locator(".tiles button").nth(step["order"].index(n)).click()
                    if i == 0 and n == 0:
                        btn(p, "保存して戻る").click()
                        p.reload()
                        p.get_by_role("button", name=re.compile("続きから.*言葉を並べる")).click()
                        expect(p.locator(".assembled button")).to_have_count(1)
                        assert state(p)["record"]["assist"]
                btn(p, "確認する").click()
                p.locator(".continueField").click()
            elif mode == "speak":
                btn(p, "お手本を見る").click()
                btn(p, "言えた").click()
            else:
                if mode == "listen":
                    btn(p, "原文を見る").click()
                p.locator(".choices button").nth(step["order"].index(0)).click()
                p.locator(".feedback .primary").click()
            p.locator(".results").wait_for()
            new = state(p)
            profile["skillMemory"][turn][mode] = due if i in (0, 2, 3) else future
            assert profile["skillMemory"] == new["skillMemory"]
            assert new["xp"] == 101 + 10 * (i + 1)
            assert new["files"] == {} and new["done"] == []
            fits(p)
            go(p, "library/due", STATIC)
        expect(p.locator("[data-skill]")).to_have_count(2)
        expect(p.locator('[data-turn="55-0"] [data-skill]')).to_have_count(2)
        assert not p.locator(".pair .speech").first.is_visible()
        p.locator(".pair > details > summary").click()
        expect(p.locator(".pair .speech").first).to_be_visible()
        fits(p)
    print(name, "focused skill retries, hints, saved puzzle, ending, XP and 320px review OK", flush=True)


def recording(browser, name):
    # Use the browser's own recorder and player with a generated signal. No physical microphone.
    with guest(browser, 55, expected_mics=2) as p:
        btn(p, "実戦").click()
        btn(p, "すぐ始める").click()
        choose(p, 0)
        btn(p, "話してみるへ").click()
        original = state(p)
        btn(p, "録音する").click()
        expect(p.locator(".recorder")).to_contain_text("マイクが使えません")
        expect(btn(p, "言えた")).to_be_enabled()
        if not p.evaluate("typeof MediaRecorder === 'function'"):
            btn(p, "言えた").click()
            p.locator(".fieldChoices").wait_for()
            assert state(p)["record"]["answers"] == [True, True]
            print(
                name, "no-recorder fallback OK, native recording SKIP (MediaRecorder unavailable)", flush=True
            )
            return
        p.evaluate("""() => {
          const revoke = URL.revokeObjectURL
          URL.revokeObjectURL = url => { window.released=url; revoke.call(URL, url) }
          navigator.mediaDevices.getUserMedia = async () => {
            window.micCount++
            const audio = window.generatedAudio = new AudioContext()
            const oscillator = audio.createOscillator()
            const output = audio.createMediaStreamDestination()
            oscillator.connect(output)
            oscillator.start()
            window.signal=output.stream
            await audio.resume()
            return output.stream
          }
        }""")
        btn(p, "録音する").click()
        expect(p.locator(".mic.recording")).to_contain_text("1s")
        p.locator(".mic.recording").click()
        btn(p, "録音を聞く").click()
        p.wait_for_function("window.track.currentTime > 0 && window.track.src.startsWith('blob:')")
        assert p.evaluate("window.signal.getTracks().every(t=>t.readyState==='ended')")
        assert state(p) == original and not p.locator(".modelLine").count()
        btn(p, "言えた").click()
        p.wait_for_function("window.track.paused && window.released===window.track.src")
        assert "blob:" not in p.evaluate("JSON.stringify([localStorage,sessionStorage])")
        p.evaluate("window.generatedAudio.close()")
    print(name, "denied microphone, synthetic MediaRecorder, replay and release OK", flush=True)


def reply_bank(browser, name):
    """Exercise both mistake paths on all 72 shuffled reply questions without changing any real save."""
    checks = 0
    orders = set()
    for number, lesson in course().items():
        with guest(browser, number, width=360) as p:
            btn(p, "実戦").click()
            p.locator(".launchButton").click()
            p.locator(".fieldPractice").wait_for()
            for index, t in enumerate(lesson["turns"]):
                choose(p, 0)
                assert not p.locator(".modelLine,.listeningTip").count()
                btn(p, "話してみるへ").click()
                assert not p.locator(".modelLine,.revealModel,.fieldChoices").count()
                assert t["zh"] not in p.locator("body").text_content()
                btn(p, "言えた").click()
                choices = p.locator(".fieldChoices [lang=ja]")
                r = state(p)["record"]
                order = r["steps"][r["at"]]["order"]
                orders.add(tuple(order))
                expected = [plain(t["reply"]), *t["alternatives"]]
                expect(choices).to_have_text([expected[i] for i in order])
                assert not p.locator(".modelLine,.correct,.incorrect,.previous").count()
                for i in (1, 2) if index % 2 == 0 else (2, 1):
                    choose(p, i)
                    feedback = ".consequence .npcAnswer"
                    expect(p.locator(feedback)).to_contain_text(t["feedback"][i - 1])
                    reveal_help(p, feedback, t["feedbackZh"][i - 1])
                    assert not p.locator(".modelLine").count()
                    assert t["zh"] not in p.locator("body").text_content()
                    audio(p, t["id"] + "wx"[i - 1])
                    btn(p, "言い直す").click()
                    assert p.evaluate("window.track.paused")
                    checks += 1
                assert not any(t["id"] + "a.mp3" in x["src"] for x in p.evaluate("window.played"))
                choose(p, 0)
                reveal_help(p, ".modelLine", t["zh"])
                expect(p.locator(".modelLine")).to_contain_text(t["tip"])
                p.locator(".modelLine .sound").first.click()
                audio(p, t["id"] + "a")
                p.locator(".continueField").click()
                assert state(p)["record"]["answers"] == [True, True, False] * (index + 1)
                fits(p)
            print(name, number, "shuffled Japanese, Cantonese, w/x and model audio OK", flush=True)
    assert checks == 144
    print(name, "reaction checks", checks, "observed permutations", len(orders), flush=True)


if __name__ == "__main__":
    import argparse

    from playwright.sync_api import sync_playwright
    from support import launch, prepare

    parser = argparse.ArgumentParser(description="Optional full story reply and audio audit")
    parser.add_argument("--browsers", nargs="+", choices=["chromium", "webkit"], default=["chromium"])
    args = parser.parse_args()
    prepare()
    with sync_playwright() as pw:
        for engine in args.browsers:
            runner = launch(pw, engine)
            try:
                reply_bank(runner, engine)
            finally:
                runner.close()
