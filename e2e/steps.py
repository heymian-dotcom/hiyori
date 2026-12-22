"""Beginner courses, live speed control and the AI studio, as a first-time learner sees them."""

import json
import re

from playwright.sync_api import expect
from support import LIVE, OFFLINE, OUT, STATIC, btn, fits, go, page_for, serve, state

RECORD_AUDIO = """window.played=[];
const originalPlay=HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play=function(){
  window.played.push({src:this.src,rate:this.playbackRate}); window.track=this;
  return originalPlay.call(this);
}"""
WIDTHS = (390, 320)


def last_audio(p):
    return p.evaluate(
        "({src:decodeURIComponent(track.src),rate:track.playbackRate,pitch:track.preservesPitch})"
    )


def answer(p, wrong=False):
    """Do the exercise on screen through its real controls."""
    record = state(p)["record"]
    step = record["steps"][record["at"]]
    mode, order = step["mode"], step["order"]
    assert p.locator(".coreExercise").get_attribute("data-mode") == mode
    if mode == "match":
        words = p.locator(".matchGrid > div").first.locator("button")
        meanings = p.locator(".matchGrid > div").last.locator("button")
        if wrong:
            words.nth(0).click()
            meanings.nth(order.index(1)).click()
        for i in range(6):
            words.nth(i).click()
            meanings.nth(order.index(i)).click()
    elif mode == "order":
        for i in range(len(order)):
            p.locator(".tiles button").nth(order.index(i)).click()
        btn(p, "確認する").click()
    elif mode == "speak":
        btn(p, "言えた").click()
        return mode
    else:
        choices = p.locator(".blankOptions button" if mode == "blank" else ".coreOptions button")
        if wrong:
            choices.nth(order.index(2)).click()
            p.locator(".coreVerdict .secondary").click()
        choices.nth(order.index(0)).click()
    p.locator(".coreVerdict > .primary").click()
    return mode


def steps(browser, name):
    for width in WIDTHS:
        with page_for(browser, width=width, support="auto") as p:
            p.route("**/*", lambda r: serve(r, LIVE))
            p.add_init_script(RECORD_AUDIO)
            go(p, "play", STATIC)
            btn(p, "ログインせずに体験する").click()
            expect(p).to_have_url(STATIC + "#home")
            assert state(p)["level"] == "N5"
            fits(p)
            p.locator(".heroBtn").click()
            expect(p).to_have_url(STATIC + "#learn/79")
            expect(p.locator(".wordCard")).to_have_count(6)
            expect(p.locator(".pointCard [lang=zh-HK]").first).to_be_visible()
            fits(p)
            # The speed changes while a sentence is playing and applies to the next one.
            p.locator(".pointCard .sound").first.click()
            assert last_audio(p)["src"].endswith("79-e0.mp3?v=3") and last_audio(p)["rate"] == 1
            p.evaluate("window.first = track")
            p.locator(".speedChip").first.click()
            btn(p, "0.6×").click()
            assert p.evaluate("first.playbackRate") == 0.6
            btn(p, "速くする").click()
            assert json.loads(p.evaluate("localStorage['hiyori-prefs-1']"))["speed"] == 0.65
            btn(p, "0.6×").click()
            fits(p)
            btn(p, "閉じる").click()
            p.locator(".wordCard .sound").first.click()
            assert last_audio(p) == {"src": STATIC + "voice/79-w0.mp3?v=3", "rate": 0.6, "pitch": True}
            assert "speed" not in state(p)
            p.locator(".introStart .primary").click()
            modes = []
            p.locator(".coreExercise").wait_for()
            for i in range(13):
                if i == 1:
                    # A listening line stays hidden until it is asked for or answered.
                    assert not p.locator(".promptText").count()
                    btn(p, "会話を聞く").click()
                    assert last_audio(p)["rate"] == 0.6
                    p.reload()
                    p.locator(".coreExercise").wait_for()
                modes.append(answer(p, wrong=i in (0, 1)))
                fits(p)
            assert set(modes) == {"match", "listen", "reply", "blank", "order", "speak"}
            p.locator(".results").wait_for()
            done = state(p)
            assert done["done"] == [79] and done["xp"] == 30 and done["record"] is None
            # One slip in matching still counts. A wrong listening answer returns today.
            assert done["skillMemory"]["79-0"]["match"]["rank"] == 1
            assert done["skillMemory"]["79-0"]["listen"]["rank"] == 0
            p.locator(".results > .primary").last.click()
            expect(p).to_have_url(STATIC + "#learn/80")

            go(p, "courses/kana", STATIC)
            expect(p.locator(".kanaRow")).to_have_count(17)
            btn(p, "カタカナ 片假名").click()
            expect(p.locator(".kanaLetters b").first).to_have_text("ア")
            fits(p)
            p.locator(".kanaRow .secondary").first.click()
            for _ in range(10):
                p.locator(".kanaOptions button").first.wait_for()
                before = p.locator(".practiceTop b").inner_text()
                p.locator(".kanaOptions button").first.click()
                again = p.locator(".coreVerdict .primary")
                if p.locator(".kanaOptions .incorrect").count():
                    again.click()
                p.wait_for_function(
                    "t => !document.querySelector('.practiceTop b') || "
                    "document.querySelector('.practiceTop b').innerText !== t",
                    arg=before,
                )
            p.locator(".kanaResult").wait_for()
            assert 1 <= state(p)["kana"]["k-a"] <= 3

            go(p, "courses/check", STATIC)
            btn(p, "始める 開始").click()
            for n in range(1, 4):
                expect(p.locator(".levelCheck .exercise small").first).to_contain_text(f"{n} / 3")
                # A second tap within a moment never answers the next question.
                p.wait_for_timeout(350)
                p.locator(".blankOptions button").last.dblclick()
            expect(p.locator(".checkResult")).to_contain_text("N5")
            # Guests see what the studio offers, never a request.
            go(p, "ai", STATIC)
            expect(p.locator(".studioClosed li")).to_have_count(9)
            assert not p.locator(".askAi").count()
            fits(p)
            go(p, "home", STATIC)
            p.locator(".profile").click()
            btn(p, "タップで表示 撳先出中文").click()
            assert json.loads(p.evaluate("localStorage['hiyori-prefs-1']"))["support"] == "tap"
            btn(p, "閉じる").click()
            assert not p.locator(".zhSub").count()
            assert not p.evaluate("window.micCount")
    with page_for(browser, support="auto") as p:
        p.route("**/*", lambda r: serve(r, OFFLINE))
        go(p, "play", STATIC)
        btn(p, "ログインせずに体験する").click()
        go(p, "ai", STATIC)
        expect(p.locator(".studioClosed")).to_contain_text("離線版本")
    print(name, "step lesson, live speed, kana, level check and Chinese support OK", flush=True)


def studio(browser, name):
    """Local demo service. Every activity from consent to reward."""
    sent = []
    with page_for(browser, support="auto") as p:
        p.on("request", lambda r: sent.append(r) if "/v1/" in r.url and r.method == "POST" else None)
        go(p, "play")
        btn(p, "ログインせずに体験する").click()
        go(p, "ai/ask")
        btn(p, "デモにログイン").click()
        # Nothing may be sent before the learner has read what is shared.
        p.locator(".studioConsent").wait_for()
        assert [r.url.rsplit("/", 1)[1] for r in sent] == ["demo"]
        p.locator(".studioConsent .primary").click()
        p.locator(".askSamples button").first.click()
        p.locator(".answered").wait_for()
        body = sent[-1].post_data_json
        assert set(body) == {"kind", "level", "request_id", "data"} and body["level"] == "N5"
        assert "(" not in body["data"]["question"]

        go(p, "ai/talk")
        expect(p.locator(".sceneCard").first).to_be_visible()
        p.locator(".sceneCard").first.click()
        for i in range(3):
            p.locator(".talkInput textarea").fill("コーヒーをください。")
            p.locator(".talkInput .primary").click()
            expect(p.locator(".bubble.mine")).to_have_count(i + 1)
            fits(p)
        expect(p.locator(".talkBrief li.done")).to_have_count(3)
        # Leaving to look something up keeps the conversation.
        go(p, "home")
        go(p, "ai/talk")
        expect(p.locator(".bubble.mine")).to_have_count(3)
        p.locator(".talkInput .hint").last.click()
        p.locator(".talkReview").wait_for()
        fits(p)
        p.screenshot(path=str(OUT / (name + "-studio-talk.png")), full_page=True)

        go(p, "ai/lesson")
        p.locator(".askSamples button").first.click()
        p.locator(".studioAsk .primary").click()
        p.locator(".pointCard").wait_for()
        before = state(p)
        p.locator(".saveMade").click()
        p.locator(".introStart .primary").click()
        p.locator(".coreExercise").wait_for()
        # A lesson written by AI never enters the saved course record.
        assert state(p)["record"] is None and state(p)["done"] == before["done"]
        fits(p)
        # A Chinese option among Japanese ones once gave the answer away.
        words = p.locator(".matchGrid > div").first.locator("button")
        meanings = p.locator(".matchGrid > div").last.locator("button")
        for i in range(6):
            words.nth(i).click()
            for j in range(6):
                if not meanings.nth(j).is_disabled():
                    meanings.nth(j).click()
                    if words.nth(i).is_disabled():
                        break
                    words.nth(i).click()
        p.locator(".coreVerdict > .primary").click()
        assert p.locator(".coreExercise").get_attribute("data-mode") == "listen"
        for line in p.locator(".coreOptions button span > span[lang=ja]").all_inner_texts():
            assert any("ぁ" <= c <= "ヺ" for c in line), line
        expect(p.locator(".coreOptions button span > span[lang=ja]")).to_have_count(3)
        p.locator(".practiceTop .iconBtn").click()
        btn(p, "← 一覧に戻る 返回").click()
        expect(p.locator(".madeList > div")).to_have_count(1)

        go(p, "ai/story")
        p.locator(".themeGrid button").first.click()
        p.locator(".storyText").wait_for()
        for i in range(3):
            p.locator(".storyQuiz").nth(i).locator("button").first.click()
        fits(p)
        go(p, "ai/write")
        p.locator(".writingList button").first.click()
        p.locator(".writeBox textarea").fill("今日は会議がありました。")
        p.locator(".writeBox .primary").click()
        p.locator(".writeResult").wait_for()
        fits(p)
        go(p, "ai/game")
        p.locator(".gameList button").first.click()
        p.locator(".askSamples button").first.click()
        expect(p.locator(".guessLog > div")).to_have_count(1)
        p.get_by_text("答えを見る").click()
        p.locator(".gameOver").wait_for()
        fits(p)
        go(p, "ai/photo")
        p.set_input_files(".photoPick input", str(OUT / (name + "-studio-talk.png")))
        p.locator(".photoView").wait_for()
        assert "photo" not in [r.post_data_json.get("kind") for r in sent if r.url.endswith("/v1/ai")]
        p.locator(".studioRoom > .primary").click()
        p.locator(".studioRoom .pairLine").first.wait_for()
        assert sent[-1].post_data_json["data"]["image"].startswith("data:image/jpeg;base64,")
        fits(p)
        for room in ("speak", "drill"):
            go(p, "ai/" + room)
            p.locator(".studioRoom .panel").first.wait_for()
            fits(p)
        saved = state(p)
        assert {"ask", "talk", "story", "write", "photo"} <= saved["ai"].keys()
        assert "コーヒー" not in json.dumps(saved, ensure_ascii=False)
        go(p, "learn/80")
        p.locator(".askAi").first.click()
        p.locator(".sentenceHelp .secondary").click()
        p.locator(".explainedParts").wait_for()
        fits(p)
        phone_voice(p)
    print(name, "AI studio consent, nine rooms, privacy and rewards OK", flush=True)


VOICE = """() => {
  window.spoken = []
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text } }
  const synth = {
    getVoices: () => [{ lang: 'en-US' }, { lang: 'ja-JP', name: 'test' }],
    // Like Safari, which reports the end of a sentence while it is being cancelled.
    cancel() { window.stopped = (window.stopped || 0) + 1; const last = window.line; window.line = null; last?.onerror() },
    speak(line) { window.line = line; spoken.push([line.text, line.lang, line.voice.name, line.rate]); if (!window.blocked) line.onstart() },
  }
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth })
}"""


def phone_voice(p):
    """When the service has no recording, the phone reads the same words at the same speed."""
    asked = []

    def refuse(route):
        asked.append(route.request.post_data_json["text"])
        headers = {"Access-Control-Allow-Origin": "*"}
        route.fulfill(status=502, headers=headers, json={"code": "misread"})

    p.evaluate(VOICE)
    p.route("**/v1/speech", refuse)
    go(p, "ai/ask")
    sounds = p.locator(".answered .pairLine .sound")
    sounds.first.wait_for()
    sounds.nth(0).click()
    p.wait_for_function("spoken.length === 1")
    text, lang, voice, rate = p.evaluate("spoken[0]")
    assert asked and "(" not in text and (lang, voice) == ("ja-JP", "test")
    assert rate == p.evaluate("JSON.parse(localStorage['hiyori-prefs-1'] || '{}').speed ?? 1")
    expect(p.locator(".toast, [role=status]").filter(has_text="手機把聲").first).to_be_visible()
    expect(sounds.nth(0)).to_have_class(re.compile("playing"))
    p.evaluate("line.onend()")
    expect(sounds.nth(0)).not_to_have_class(re.compile("playing"))
    # The next tap speaks inside the tap itself, without asking again.
    sounds.nth(0).click()
    assert p.evaluate("spoken.length") == 2 and len(asked) == 1
    before = p.evaluate("stopped")
    sounds.nth(0).click()
    assert p.evaluate("stopped") > before
    expect(sounds.nth(0)).not_to_have_class(re.compile("playing"))
    # An iPhone may refuse speech that starts too long after a tap. Then a second tap works.
    go(p, "ai/story")
    line = p.locator(".storyText .sound").first
    line.wait_for()
    p.evaluate("window.blocked = true")
    line.click()
    expect(p.get_by_text("もう一度タップすると").first).to_be_visible()
    p.evaluate("window.blocked = false")
    line.click()
    assert p.evaluate("spoken.length") == 4 and len(asked) == 2
    # Leaving the screen while the phone speaks.
    go(p, "ai/ask")
    sounds.first.wait_for()
    assert p.evaluate("line") is None
    # An automatic reply falls back too, and the next message can still be sent.
    go(p, "ai/talk")
    p.locator(".returnBar .link").click()
    p.locator(".sceneCard").nth(1).click()
    for i in range(2):
        p.locator(".talkInput textarea").fill("コーヒーをください。")
        p.locator(".talkInput .primary").click()
        expect(p.locator(".bubble.mine")).to_have_count(i + 1)
        p.wait_for_function("line !== null")
    p.evaluate("line.onend()")
    p.unroute("**/v1/speech")
