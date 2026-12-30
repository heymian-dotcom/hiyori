"""Play the school wing in a clean mobile browser. No accounts or real microphone required."""

import json
import os
import re
import shutil
import subprocess
import sys

from phone import KEY, TRAVEL, data, fits, init, listen, named, ok, passes, site, snap
from playwright.sync_api import expect, sync_playwright


def node(src, payload=None):
    return json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                """import {question,task} from './src/school/questions.js'
        import {words,cards,units} from './src/school/course.js'
        import {fresh,readProgress} from './src/game.js'
        import {begin,respond,advance} from './src/school/engine.js'
        import {readFileSync} from 'node:fs'
        const obj=JSON.parse(readFileSync(0,'utf8'))
        const out=v=>console.log(JSON.stringify(v))
        """
                + src,
            ],
            cwd=TRAVEL,
            input=json.dumps(payload).encode(),
        )
    )


def study(p):
    return data(p)["school"]


def load(browser, base, w=390):
    p, errors = init(browser, base, w, route="")
    p.set_default_timeout(7000)
    return p, errors


def end(p, errors):
    if data(p):
        assert node("out(readProgress(obj))", data(p)) == data(p)
    assert not errors, errors
    p.context.close()


def play(p, errors, miss=(), save=False, capture=None, subtitle=False, fail_boss=False):
    p.locator(".roundMeter").wait_for()
    s = study(p)
    w = s["work"]
    qs = node("out(obj.work.steps.map(t=>question(t,obj.notes)))", s)
    for i, t in enumerate(w["steps"]):
        if i < len(w["scores"]):
            continue
        q = qs[i]
        current = study(p)["work"]
        assert current["steps"][i] == t and len(current["scores"]) == i, current
        mode = t["mode"]
        first = current["checked"] is None
        win = i not in miss
        if first:
            p.locator(".qBody").wait_for()
            if capture and not p.locator(".qVerdict").count():
                snap(p, capture + "-" + mode)
            if q.get("choices"):
                if mode in ("listen", "hear", "clue"):
                    assert p.locator(".testChoice:disabled").count() == len(q["choices"])
                    if subtitle and not win:
                        p.locator(".qHint button").click()
                    else:
                        listen(p, ".qBody .audioPrimary", t["id"])
                correct = q["correct"]
                p.locator(".testChoice").nth(
                    correct
                    if win or (subtitle and mode in ("listen", "hear", "clue"))
                    else (correct + 1) % 4
                ).click()
            elif mode in ("talk", "recite", "mine", "card"):
                assert not p.locator(".cardAnswer").count()
                if mode == "talk":
                    listen(p, ".talkLead .sound", q["c"]["prompt"]["key"])
                    assert not p.locator(".cardAnswer").count()
                p.locator(".flipMe").click()
                if mode == "talk":
                    listen(p, ".cardAnswer .sound", t["id"])
                    if capture:
                        snap(p, capture + "-model")
                p.locator(".selfMark " + (".primary" if win else ".outline")).click()
            elif mode == "tiles":
                listen(p, ".audioPrimary", t["id"])
                order = q["order"]
                for v in range(len(order)):
                    p.locator(".tilePile button").nth(order.index(v) if win else v).click()
                p.locator(".puzzleActions .primary").click()
            elif mode == "verb":
                assert not p.locator(".qBody .sound").count()
                if win and i == 0:
                    for char in q["c"]["reading"]:
                        named(p, char).click()
                else:
                    p.locator(".spellInput").fill(q["c"]["reading"] if win else "ああ")
                p.locator('.qBody [type="submit"]').click()
                listen(p, ".qVerdict .sLine .sound", t["id"])
            elif mode == "spell":
                listen(p, ".audioPrimary", t["id"])
                if win and i % 2 == 0:
                    for char in q["c"]["reading"]:
                        named(p, char).click()
                else:
                    p.locator(".spellInput").fill(q["c"]["reading"] if win else "あああ")
                p.locator('.qBody [type="submit"]').click()
            elif mode == "order":
                expect(p.locator(".serveTray")).to_be_disabled()
                if not win and subtitle:
                    p.locator(".qHint button").click()
                else:
                    listen(p, ".audioPrimary", t["id"])
                n = q["menu"]
                p.locator(".menuGrid button").first.click()
                p.locator(".counterTray button").first.click()
                expect(p.locator(".counterTray button")).to_have_count(0)
                target = q["c"]["tray"]
                for sweet in target[::-1] if win or subtitle else [next(x for x in n if x not in target)]:
                    p.locator(".menuGrid button").nth(n.index(sweet)).click()
                if capture and not i:
                    snap(p, capture + "-filled")
                p.locator(".serveTray").click()
            else:
                raise AssertionError(mode)
        p.locator(".qVerdict").wait_for()
        assert not errors, errors
        if first:
            assert study(p)["work"]["checked"] == win, (mode, p.locator("body").inner_text())
        if capture and i == 0:
            snap(p, capture + "-verdict")
        if save and i == 0:
            before = data(p)
            p.locator(".workHeading .sReturn").click()
            p.locator(".workHeading").wait_for(state="hidden")
            p.reload()
            p.locator(".brand").click()
            p.locator(".todayStart").click()
            p.locator(".qVerdict").wait_for()
            assert data(p) == before, (data(p), before)
            fits(p)
        p.locator(".nextStudy").click()
        p.locator(".qVerdict").wait_for(state="hidden")
        if fail_boss and i == 2:
            break
    p.locator(".studyResult").wait_for()
    fits(p)
    assert not errors, errors
    if capture:
        snap(p, capture + "-result")
    return study(p)["work"]


def adventure(browser, base, engine):
    p, e = load(browser, base)
    assert p.locator("nav button").count() == 5
    assert data(p) is None
    p.evaluate("localStorage.setItem('hiyori-guest-v2','separate-company-data')")
    p.locator(".todayStart").click()
    w = play(p, e, miss=(0, 2), save=True, capture=engine + "-daily", subtitle=True)
    assert len(w["scores"]) == 8 and w["result"]["stars"] == 2, w
    known = w["steps"][0]["id"] + "." + w["steps"][0]["mode"]
    assert study(p)["memory"][known]["rank"] == 0
    p.locator(".resultBtns .primary").first.click()
    assert len(play(p, e)["steps"]) == 2
    assert study(p)["memory"][known]["rank"] == 1
    p.locator(".brand").click()
    expect(p.locator(".missionTotal")).to_have_text("2 / 3")
    p.locator(".townNext").click()
    p.locator(".tracks .studyLink").first.click()
    assert play(p, e, save=True)["result"]["stars"] == 3
    for i in range(7):
        p.locator(".resultBtns .primary").first.click()
        if i == 3:
            p.locator(".tracks .studyLink").first.click()
        assert play(p, e)["result"]["stars"] == 3
    assert len(study(p)["stars"]) == 8
    p.locator(".resultBtns .primary").first.click()
    assert study(p)["work"]["kind"] == "boss"
    p.locator(".battleHeader").wait_for()
    snap(p, engine + "-boss")
    assert play(p, e, miss=(0, 1, 2), fail_boss=True)["result"]["stars"] == 0
    p.locator(".resultBtns .sPlain").click()
    assert play(p, e)["result"]["stars"] == 3
    assert study(p)["stars"]["s502.boss"] == 3
    p.locator(".brand").click()
    expect(p.locator(".missionTotal")).to_have_text("3 / 3")
    before = study(p)["coins"]
    p.locator(".chest").click()
    assert study(p)["coins"] == before + 15
    p.reload()
    expect(p.locator(".chest")).to_be_disabled()
    p.locator(".homePlayer").click()
    p.locator(".wardrobe").nth(1).click()
    p.locator(".tryOn .primary").click()
    assert study(p)["wear"] == 1 and study(p)["coins"] == before + 5
    p.reload()
    expect(p.locator(".brand .equipped")).to_be_visible()
    assert p.evaluate("localStorage.getItem('hiyori-guest-v2')") == "separate-company-data"
    end(p, e)
    ok(engine + " daily, first error, reload, retry, 2 lessons, lose and win guardian, chest and outfit")


def exam(browser, base, engine):
    p, e = load(browser, base, 375)
    named(p, "JLPT").click()
    snap(p, engine + "-exam")
    p.locator(".examMode button").last.click()
    p.locator(".startPaper.quick").click()
    p.locator(".examPage").wait_for()
    t = study(p)["test"]
    assert t["end"] == 0
    qs = node("out(obj.steps.map(t=>question(t)))", t)
    assert {s["mode"] for s in t["steps"]} == {"yomi", "context", "star", "gap", "read", "listen"}
    p.locator(".flagQ").click()
    for i, (step, q) in enumerate(zip(t["steps"], qs)):
        mode = step["mode"]
        assert study(p)["test"]["at"] == i
        assert not p.locator(
            ".testChoice.winner,.testChoice.missed,.latin,.jp rt,.translation,.qVerdict"
        ).count()
        if mode == "listen":
            listen(p, ".qBody .audioPrimary", step["id"])
        if i in (0, 2, 5, 7, 8):
            fits(p)
            snap(p, engine + "-exam-" + mode)
        pick = p.locator(".testChoice").nth((q["correct"] + int(i in (0, 2))) % 4)
        if i != 3:
            pick.click()
            expect(pick).to_have_attribute("aria-pressed", "true")
        if i == 0:
            t = study(p)["test"]
            p.locator(".sReturn").click()
            p.reload()
            p.locator(".activeExam .primary").click()
            expect(p.locator(".flagQ")).to_have_attribute("aria-pressed", "true")
            assert study(p)["test"] == t
            p.locator(".testChoice").nth(q["correct"]).click()
        p.locator(".pageNext").click()
        assert not e, e
    p.locator(".sheetMap").wait_for()
    assert p.locator(".sheetMap button.filled").count() == 9
    assert len(study(p)["memory"]) == 0
    p.locator(".sheetMap button").nth(3).click()
    p.locator(".testChoice").nth(qs[3]["correct"]).click()
    p.locator(".answerPaper").click()
    p.locator(".turnIn").click()
    expect(p.locator(".reportNumbers")).to_contain_text("9 / 10")
    assert len(study(p)["memory"]) == 10 and len(study(p)["history"]) == 1
    assert study(p)["test"] is None
    fits(p)
    snap(p, engine + "-report")
    assert p.locator(".paperReview .testChoice.winner").count() == 1
    p.reload()
    p.locator(".paperReview .studyTabs button").last.click()
    expect(p.locator(".reviewSelect")).to_contain_text("正解")
    p.locator(".paperReview .studyTabs button").first.click()
    p.locator(".reviewSelect select").select_option("8")
    listen(p, ".qVerdict .sound", t["steps"][8]["id"])
    p.locator(".retryPaper").click()
    assert play(p, e)["steps"][0]["id"] == t["steps"][2]["id"]
    named(p, "JLPT").click()
    p.locator(".schoolLevels button").last.click()
    p.locator(".startPaper.mock").click()
    p.locator(".examPage").wait_for()
    current = study(p)["test"]
    assert len(current["steps"]) == 25 and current["grade"] == "N1"
    assert current["end"] - current["start"] == 1500000
    p.locator(".testChoice").first.click()
    p.locator(".answerPaper").click()
    p.locator(".sheetMap button").nth(17).click()
    p.locator(".passage").wait_for()
    fits(p)
    snap(p, engine + "-N1")
    p.locator(".answerPaper").click()
    assert not p.locator(".reportNumbers").count()
    # Simulate the phone clock advancing while the answer sheet is visible.
    p.evaluate("t=>{Date.now=()=>t}", current["end"] + 1100)
    p.locator(".reportNumbers").wait_for()
    expect(p.locator(".reportNumbers")).to_contain_text("未回答 24")
    assert study(p)["history"][0]["finish"] == current["end"]
    p.reload()
    assert len(study(p)["history"]) == 2
    named(p, "JLPT").click()
    p.locator(".subject.bun").click()
    expired = data(p)
    assert len(expired["school"]["test"]["steps"]) == 8
    expired["school"]["test"]["start"] -= 400000
    expired["school"]["test"]["end"] -= 400000
    p.evaluate("([k,v])=>localStorage.setItem(k,JSON.stringify(v))", [KEY, expired])
    p.reload()
    expect(p.locator(".reportNumbers")).to_contain_text("未回答 8")
    assert len(study(p)["history"]) == 3
    end(p, e)
    ok(
        engine
        + " JLPT, all question modes, resume, change, review flags and errors, two deadline scenarios"
    )


def dictionary():
    return node("out(Object.fromEntries(words.map(w=>[w.text,w])))")


def find_path(tiles, answer):
    def walk(route):
        if len(route) == len(answer):
            return route
        for i, ch in enumerate(tiles):
            if ch != answer[len(route)] or i in route:
                continue
            if route:
                j = route[-1]
                if abs(i // 5 - j // 5) + abs(i % 5 - j % 5) != 1:
                    continue
            rest = walk(route + [i])
            if rest:
                return rest

    return walk([])


def boards(browser, base, engine):
    p, e = load(browser, base)
    named(p, "ゲーム").click()
    p.locator(".arcadeCard").first.wait_for()
    snap(p, engine + "-games")
    p.locator(".boardboss").click()
    expect(p.locator("dialog .gatePlay")).to_be_disabled()
    named(p, "閉じる").click()
    p.locator(".boardmatch").click()
    p.locator(".boardActions .outline").click()
    p.locator(".matchTile").first.wait_for()
    fits(p)
    snap(p, engine + "-match")
    books = dictionary()
    first_key = None
    for n in range(12):
        left = p.locator(".jpCol .matchTile:enabled").first
        left.wait_for()
        text = left.evaluate(
            "b=>{const c=b.cloneNode(true);c.querySelectorAll('rt').forEach(n=>n.remove());return c.innerText||c.textContent}"
        )
        options = p.locator(".meaningCol .matchTile")
        expected = books[text]["zh"]
        i = options.all_text_contents().index(expected)
        if n == 0:
            first_key = books[text]["key"] + ".word"
            left.click()
            options.nth((i + 1) % 4).click()
            p.locator(".pairFeedback.oops").wait_for()
            p.locator(".pairFeedback.oops").wait_for(state="hidden")
        left.click()
        options.nth(i).click()
        if n != 11:
            p.locator(".pairFeedback.nice").wait_for(state="hidden")
        assert not e, e
    p.locator(".boardResult").wait_for()
    assert study(p)["scores"]["N5.easy"] > 1000
    assert study(p)["memory"][first_key]["rank"] == 0
    p.locator(".resultBtns .sPlain").click()
    p.locator(".boardmatch").click()
    p.locator(".boardActions .primary").click()
    named(p, "一時停止").click()
    expect(p.locator(".pairBoard")).to_have_attribute("aria-hidden", "true")
    p.locator("dialog .primary").click()
    p.evaluate("()=>{const t=Date.now()+61000;Date.now=()=>t}")
    expect(p.locator(".boardResult h1")).to_contain_text("タイムアップ")
    p.goto(base + "#hunt")
    p.reload()
    p.locator(".schoolLevels button").last.click()
    p.locator(".boardActions .primary").click()
    p.locator(".letterBoard").wait_for()
    assert p.locator(".letterCell").count() == 25
    fits(p)
    snap(p, engine + "-hunt")
    first_key = None
    for n in range(4):
        target = books[p.locator(".huntWord b").inner_text()]
        tiles = p.locator(".letterCell").all_text_contents()
        path = find_path(tiles, target["reading"])
        assert path, (target, tiles)
        if n == 0:
            first_key = target["key"] + ".yomi"
            p.locator(".huntActions button").last.click()
            expect(p.locator(".letterCell.hintOrigin")).to_have_count(1)
            p.locator(".huntActions button").nth(1).click()
        if n == 2:
            # Drag with a pointer; one continuous gesture rather than clicks.
            p.locator(".letterBoard").scroll_into_view_if_needed()
            for i, k in enumerate(path):
                cell = p.locator(".letterCell").nth(k).bounding_box()
                p.mouse.move(cell["x"] + cell["width"] / 2, cell["y"] + cell["height"] / 2, steps=3)
                if i == 0:
                    p.mouse.down()
            p.mouse.up()
        else:
            for k in path:
                p.locator(".letterCell").nth(k).tap()
        if n != 3:
            expect(p.locator(".huntWord b")).not_to_have_text(target["text"])
        assert not e, e
    p.locator(".boardResult").wait_for()
    assert study(p)["scores"]["N1.hunt"] >= 620
    assert study(p)["memory"][first_key]["rank"] == 0
    assert len(study(p)["memory"]) == 16
    end(p, e)
    ok(
        engine
        + " arcade, locked boss, first miss survives all 12 pairs, 60s timeout, solve four kana paths with touch and drag"
    )


def arcade(browser, base, engine):
    p, e = load(browser, base, 360)
    named(p, "ゲーム").click()
    for i, name in enumerate(("dictation", "puzzle", "karuta")):
        p.locator(".schoolLevels button").nth(2 * i).click()
        p.locator(".board" + name).click()
        result = play(p, e, miss=(1,), save=True, capture=engine + "-" + name)
        assert result["result"]["stars"] == 2
        assert study(p)["scores"]["N" + str(5 - i * 2) + "." + name] > 100
        p.goto(base + "#games")
    end(p, e)
    ok(engine + " type, tap Japanese sounds, sentence puzzle, audio cards, re-open and high scores")


def festival(browser, base, engine):
    p, e = load(browser, base, 375)
    named(p, "ゲーム").click()
    p.locator(".cafeLink").click()
    p.locator(".schoolLevels button").last.click()
    p.locator(".cafeIntro .sPlain").click()
    listen(p, ".cafePreview .sound", "cf00w")
    p.locator(".openCafe").click()
    w = play(p, e, miss=(2,), save=True, capture=engine + "-cafe", subtitle=True)
    assert w["result"]["sweet"] == 0 and len(study(p)["treats"]) == 1
    listen(p, ".newTreat .sound", "cf00w")
    p.locator(".newTreat .sPlain").click()
    p.locator(".albumItem").first.click()
    listen(p, "dialog .sLine .sound", "cf00w")
    listen(p, "dialog .sLine.compact .sound", "cf00e")
    snap(p, engine + "-sweet-detail")
    named(p, "閉じる").click()
    p.locator(".albumItem").nth(1).click()
    assert p.locator("dialog .sound").count() == 0
    named(p, "閉じる").click()
    p.goto(base + "#games")
    p.locator(".friendsLink").click()
    p.locator(".schoolLevels button").nth(2).click()
    p.evaluate("""()=>{Object.defineProperty(navigator,"share",{value:async v=>window.dispatched=v})}""")
    p.locator(".shareDuel .outline").click()
    link = p.evaluate("dispatched.url")
    assert re.fullmatch(re.escape(base) + r"#duel/N3/\d{4}-\d\d-\d\d", link), link
    p.locator(".duelStart").click()
    steps = study(p)["work"]["steps"]
    second, e2 = load(browser, base)
    second.goto(link)
    assert data(second) is None
    second.locator(".duelStart").click()
    assert study(second)["work"]["steps"] == steps
    assert not study(second)["treats"] and not study(second)["memory"]
    w = play(p, e, save=True, miss=(2, 6))
    assert w["result"]["points"] == 875 and "sweet" not in w["result"], w
    assert len(study(p)["treats"]) == 1
    assert study(second)["work"]["scores"] == []
    p.evaluate("""()=>{Object.defineProperty(navigator,"share",{value:async v=>window.dispatched=v})}""")
    p.locator(".shareDuel .outline").click()
    assert p.evaluate("dispatched.url") == link
    assert "875" in p.evaluate("dispatched.text")
    p.locator(".resultBtns .sPlain").click()
    assert study(p)["work"]["steps"] == steps and len(study(p)["work"]["scores"]) == 0
    w = play(p, e)
    assert next(iter(study(p)["challenges"].values())) == {"first": 875, "best": 1250}
    assert len(study(p)["treats"]) == 1
    end(second, e2)
    end(p, e)
    ok(
        engine
        + " café orders, hints, quantities, album and daily link, fresh guest isolation, first vs best"
    )


def classroom(browser, base, engine):
    p, e = load(browser, base, 360)
    p.goto(base + "#words")
    search = p.get_by_label("検索", exact=True)
    for query in ("せんせい", "sensei", "センセイ", "先生"):
        search.fill(query)
        expect(p.locator(".libraryItem").first).to_contain_text("先")
    p.locator(".itemMain").first.click()
    listen(p, ".itemLine .sound", "s501w0")
    listen(p, ".itemExample .sLine .sound", "s501e0")
    p.locator(".libraryItem .townSave").first.click()
    search.fill("")
    p.locator(".bankFilters .townSave").click()
    expect(p.locator(".libraryItem")).to_have_count(1)
    p.locator(".listStart .primary").click()
    assert play(p, e)["steps"][0]["mode"] == "card"
    p.goto(base + "#notes")
    named(p, "まとめて追加").click()
    p.locator("#noteGroups").wait_for(state="attached")
    p.locator(".noteForm input").first.fill("火曜日")
    area = p.locator(".noteForm textarea")
    area.fill("厚い|あつい|厚\n厚い|厚\n無効")
    expect(p.locator(".noteForm .primary")).to_be_disabled()
    expect(p.locator(".noteForm [role=alert]")).to_contain_text("第 2 行")
    assert not study(p)["notes"]
    area.fill("厚い|あつい|厚\n桜\tサクラ\t櫻花\nかばん｜袋\n週末、何をしましたか。｜週末做咗咩？")
    expect(p.locator(".pastePreview")).to_contain_text("書き取り 3 枚")
    fits(p)
    snap(p, engine + "-paste")
    p.locator(".noteForm .primary").click()
    expect(p.locator(".myNote")).to_have_count(4)
    named(p, "1 枚ずつ").click()
    for i, field in enumerate(["冬", "雪", "ゆき", "雪"]):
        p.locator(".noteForm input").nth(i).fill(field)
    p.locator(".noteForm .primary").click()
    expect(p.locator(".myNote")).to_have_count(1)
    p.locator(".noteFilter select").select_option("火曜日")
    p.locator(".noteFilter input").fill("厚")
    expect(p.locator(".myNote")).to_have_count(1)
    p.locator(".myNote button").first.click()
    fits(p)
    p.locator(".noteButtons .outline").last.click()
    expect(p.locator(".noteClue")).to_contain_text("厚い")
    named(p, "読み方を見る").click()
    p.reload()
    p.locator(".spellInput").fill("アツイ")
    assert study(p)["work"]["hint"]
    p.locator(".qBody [type=submit]").click()
    p.locator(".wasWrong .nextStudy").click()
    expect(p.locator(".missedList")).to_contain_text("厚い")
    first = study(p)["work"]["steps"][0]["id"]
    p.goto(base + "#notes")
    p.locator(".myNote").filter(has_text="厚い").get_by_role("button", name="このカードを練習").click()
    assert play(p, e)["scores"] == [True]
    memory = study(p)["memory"]
    assert memory[first + ".mine"]["rank"] == 1
    assert memory[first + ".mineWrite"]["rank"] == 0
    p.goto(base + "#memory")
    p.locator(".dueTask").filter(has_text="厚い").click()
    p.locator(".spellInput").fill("ｱﾂｲ")
    p.locator(".qBody [type=submit]").click()
    p.locator(".wasRight .nextStudy").click()
    assert study(p)["memory"][first + ".mineWrite"]["rank"] == 1
    p.goto(base + "#notes")
    snap(p, engine + "-class")
    p.locator(".myNote").filter(has_text="厚い").get_by_role("button", name="カードを編集").click()
    p.locator(".noteForm input").nth(3).fill("厚身")
    p.locator(".noteForm .primary").click()
    assert first + ".mineWrite" not in study(p)["memory"]
    p.locator(".settings").click()
    p.locator("dialog details").filter(has_text="備份與還原").locator("summary").click()
    saved = data(p)
    with p.expect_download() as dl:
        named(p, "下載備份").click()
    blob = dl.value.path().read_bytes()
    assert json.loads(blob) == saved
    p.locator("dialog .round").first.click()
    p.locator(".myNote").first.get_by_role("button", name="カードを削除").click()
    named(p, "削除する").click()
    assert len(study(p)["notes"]) == 4
    p.locator(".settings").click()
    p.locator("dialog details").filter(has_text="備份與還原").locator("summary").click()
    p.locator("dialog input[type=file]").set_input_files(
        {"name": "test.json", "mimeType": "application/json", "buffer": blob}
    )
    named(p, "確定還原").click()
    p.locator(".townHero").wait_for()
    p.reload()
    assert data(p) == saved
    end(p, e)
    ok(
        engine
        + " word search, voiced models, bookmarks, classroom import, editing, hints, independent kana review, restore"
    )


def drills(browser, base, engine):
    p, e = load(browser, base)
    for i in [6, 7]:
        p.goto(base + "#learn/drills")
        p.locator(".fieldGrid .studyLink").nth(i).click()
        result = play(p, e, save=True, miss=(1,))
        p.locator(".resultBtns .sPlain").click()
        again = play(p, e)
        assert again["kind"] == result["kind"] and again["kind"] in ["usage", "syntax"]
    p.goto(base + "#games")
    p.locator(".boardkaruta").click()
    p.locator(".qHint button").click()
    p.reload()
    expect(p.locator(".qHint")).to_contain_text("字幕")
    step = study(p)["work"]["steps"][0]
    choice = node("out(question(obj).correct)", step)
    p.locator(".testChoice").nth(choice).click()
    p.reload()
    p.locator(".wasWrong").wait_for()
    expect(p.locator(".testChoice").nth(choice)).to_have_attribute("aria-pressed", "true")
    assert study(p)["memory"][step["id"] + ".hear"]["rank"] == 0
    assert play(p, e)["scores"][0] == False
    end(p, e)
    ok(engine + " replay both grammar drills, audio hints through reload, correction and review")


def dojo(browser, base, engine):
    p, e = load(browser, base, 375)
    p.goto(base + "#games")
    p.locator(".dojoLink").click()
    p.locator(".schoolLevels button").nth(2).click()
    p.locator(".dojoGroup").last.locator(".sPlain").click()
    listen(p, ".verbModels .sLine .sound", "v311a")
    p.locator(".verbModels .townSave").first.click()
    fits(p)
    snap(p, engine + "-dojo")
    p.locator(".dojoGroup").last.locator("button.primary").click()
    result = play(p, e, miss=(2,), save=True, capture=engine + "-dojo")
    assert result["result"]["stars"] == 2
    expect(p.locator(".myBelt")).to_contain_text("黒帯")
    assert "N3.dojo2" in study(p)["scores"]
    p.locator(".resultBtns .sPlain").click()
    repeat = play(p, e)
    assert repeat["earned"] <= 3
    p.goto(base + "#memory/saved")
    p.locator(".schoolStack .studyLink").click()
    assert play(p, e)["steps"][0]["id"] == "v311a"
    p.goto(base + "#dojo")
    p.locator(".schoolLevels button").last.click()
    p.locator(".dojoGroup").nth(1).locator("button.primary").click()
    assert play(p, e, miss=(0, 1), capture=engine + "-n1verb")["result"]["stars"] == 0
    end(p, e)
    ok(engine + " dojo models, kana tap + input, 4/5 belt, no double payout, N1 and saved verb")


def detective(browser, base, engine):
    p, e = load(browser, base, 375)
    p.goto(base + "#games")
    p.locator(".detectiveLink").click()
    p.locator(".schoolLevels button").nth(1).click()
    p.locator(".detectiveIntro .primary").click()

    def solve(wrong=False, helped=False):
        p.locator(".hotelMap").wait_for()
        expect(p.locator(".clueFilters button:disabled")).to_have_count(6)
        w = study(p)["work"]
        bits = node("out(obj.steps.map(t=>cards[t.id].bit))", w)
        expect(p.locator(".deliver")).to_be_disabled()
        if wrong:
            snap(p, engine + "-mystery")
        for i, t in enumerate(w["steps"]):
            selector = f".witness:nth-child({i + 1})"
            q = p.locator(selector)
            if helped and i == 1:
                q.locator(".seeClue").click()
                q.locator(".spokenClue").wait_for()
            elif i == 1:
                listen(p, selector + " .sound:nth-of-type(2)", t["id"], 0.75)
            else:
                listen(p, selector + " .sound", t["id"])
            pick = q.locator(".clueFilters button").nth(1 - bits[i] if wrong and i == 2 else bits[i])
            pick.click()
            if i == 0:
                pick.click()
                expect(p.locator(".notDoor")).to_have_count(0)
                pick.click()
            expect(p.locator(".hotelDoor:not(.notDoor)")).to_have_count(4 >> i)
            if i == 1:
                before = data(p)
                p.locator(".workHeading .sReturn").click()
                p.locator(".detectiveBanner").wait_for()
                p.reload()
                p.locator(".resumePlay").click()
                expect(p.locator(".hotelDoor:not(.notDoor)")).to_have_count(2)
                assert data(p) == before
                fits(p)
        snap(p, engine + "-mystery-ready")
        p.locator(".deliver").click()
        p.locator(".detectiveResult").wait_for()
        assert study(p)["work"]["scores"] == [True, not helped, not wrong]
        expect(p.locator(".clueReview")).to_have_count(3)
        assert not e, e
        fits(p)

    solve(wrong=True)
    assert study(p)["thanks"] == 0
    p.locator(".resultBtns .primary").click()
    assert play(p, e)["steps"][0]["mode"] == "clue"
    p.goto(base + "#detective")
    named(p, "N1").click()
    p.locator(".detectiveIntro .primary").click()
    solve(helped=True)
    assert study(p)["thanks"] == 1
    listen(p, ".thanksLetter .sound", "hl00a")
    snap(p, engine + "-letter")
    p.locator(".resultBtns .sPlain").click()
    p.locator(".letterList .envelope").click()
    listen(p, "dialog .thanksLetter .sound", "hl00a")
    p.locator("dialog .dialogTop .round").click()
    p.locator(".detectiveIntro .primary").click()
    solve()
    assert study(p)["thanks"] == 2
    assert study(p)["work"]["result"]["stars"] == 3
    end(p, e)
    ok(engine + " mystery case, 8 rooms, audio versus hint, working notes, clues and letters")


def planner(browser, base, engine):
    p, e = load(browser, base, 390)
    p.goto(base + "#jlpt")
    p.locator(".schoolLevels button").nth(3).click()
    p.locator(".goalDate").click()
    date = p.locator(".dateField input")
    date.fill("2097-09-30")
    fits(p)
    p.locator(".saveDate").click()
    assert study(p)["target"]["grade"] == "N2"
    p.locator(".schoolLevels button").first.click()
    p.locator(".brand").click()
    p.reload()
    expect(p.locator(".planLink")).to_contain_text("N2")
    p.locator(".planLink").click()
    result = play(p, e, save=True, miss=(0, 1))
    assert result["kind"] == "focus" and result["id"] == "N2" and len(result["steps"]) == 6
    p.goto(base + "#jlpt")
    p.locator(".goalDate").click()
    named(p, "目標日を解除").click()
    p.locator(".brand").click()
    assert study(p)["target"] is None
    assert not p.locator(".planLink").count()
    end(p, e)
    ok(engine + " exam countdown, grade-specific personal plan, pause and clear date")


def responsive(browser, base, engine):
    pages = [
        "home",
        "jlpt",
        "learn",
        "learn/drills",
        "words",
        "patterns",
        "lesson/s101",
        "notes",
        "memory",
        "collection",
        "games",
        "hunt",
        "match",
        "duel",
        "cafe",
        "sweets",
        "dojo",
        "detective",
    ]
    for width in (320, 375, 430, 768, 791, 880, 1060, 1440):
        p, e = load(browser, base, width)
        for path in pages:
            p.goto(base + "#" + path)
            p.locator(".school").first.wait_for()
            p.wait_for_function(
                "()=>document.images.length===0||Array.from(document.images).every(im=>im.complete)"
            )
            p.evaluate("document.fonts.ready")
            fits(p)
            assert not e, e
            if p.locator(".townHero").count() and path != "home":
                raise AssertionError(path)
        if width in (320, 375, 791):
            p.locator(".detectiveIntro .primary").click()
            p.locator(".witness").first.wait_for()
            for i, t in enumerate(study(p)["work"]["steps"]):
                q = p.locator(".witness").nth(i)
                listen(p, f".witness:nth-child({i + 1}) .sound", t["id"])
                fits(p)
                q.locator(".clueFilters button").first.click()
            p.wait_for_timeout(300)
            button = p.locator(".deliver").bounding_box()
            bottom = p.locator("nav").bounding_box()["y"] if width <= 790 else 844
            assert button["y"] + button["height"] <= bottom + 1, (width, button, bottom)
            snap(p, engine + "-clues-" + str(width))
        end(p, e)
    ok(engine + " 18 school pages at 8 widths, 320–1440, clue toggles and delivery action")


def playlist(browser, base, engine):
    p, e = load(browser, base, 360)
    p.goto(base + "#words/s501")
    p.locator(".playBank").click()
    p.locator(".bankPlayer").wait_for()
    assert p.locator(".playRow").count() == 2
    fits(p)
    listen(p, ".playAudio", "s501w0")
    p.wait_for_function("voiceEvents.length>=3", timeout=16000)
    assert p.evaluate("voiceEvents.slice(0,3).map(x=>x.key)") == ["s501w0.mp3", "s501e0.mp3", "s501w1.mp3"]
    p.locator(".playAudio").click()
    p.locator(".playOptions button").nth(1).click()
    expect(p.locator(".playRow")).to_have_count(1)
    p.locator(".playOptions button").last.click()
    expect(p.locator(".playRow .jp")).to_have_count(0)
    p.locator(".playOptions button").last.click()
    p.locator(".playOptions button").first.click()
    p.locator("dialog .speed select").select_option("0.75")
    listen(p, ".playAudio", "s501e1", 0.75)
    snap(p, engine + "-listenalong")
    p.locator(".dialogTop .round").click()
    assert not study(p)["memory"]
    p.goto(base + "#patterns")
    p.locator(".playBank").click()
    listen(p, ".playAudio", "s501q0", 0.75)
    p.wait_for_function("voiceEvents.at(-1).key==='s501g0.mp3'", timeout=14000)
    p.locator(".ownTurn").click()
    assert p.locator(".cardAnswer").count() == 0
    assert study(p)["work"]["steps"][0]["mode"] == "talk"
    assert not study(p)["memory"]
    p.locator(".flipMe").click()
    p.locator(".selfMark .primary").click()
    p.locator(".nextStudy").click()
    assert study(p)["work"]["scores"] == [True]
    end(p, e)
    ok(
        engine
        + " continuous words, examples and dialogue, shadow pause, speed and switching to oral exercise"
    )


def theater(browser, base, engine):
    p, e = load(browser, base, 340)
    p.locator(".miniPoster").click()
    expect(p.locator(".paths button")).to_have_count(2)
    expect(p.locator(".ticketStub:disabled")).to_have_count(10)
    for group in range(5):
        level = "N" + str(5 - group)
        p.locator(".schoolLevels button").nth(group).click()
        assert study(p)["grade"] == level
        fits(p)
        for branch in range(2):
            p.locator(".paths button").nth(branch).click()
            p.locator(".acting .toLines").wait_for()
            w = study(p)["work"]
            assert w["arc"] == "b" + level[1] + ("b" if branch else "a")
            qs = node("out(obj.steps.map(t=>question(t)))", w)
            for i, q in enumerate(qs):
                case = level == "N4" and branch == 0 and i == 1
                t = w["steps"][i]
                p.locator(".acting .toLines").wait_for()
                fits(p)
                assert p.locator(".acting .toLines").is_disabled()
                assert p.locator(".testChoice,.cueVerdict").count() == 0
                if case:
                    p.locator(".acting .caption").click()
                else:
                    listen(p, ".acting .audioPrimary", q["c"]["prompt"]["key"])
                if level in ("N1", "N4") and i == 1 and branch == 0:
                    snap(p, engine + "-acting" + level)
                p.locator(".acting .toLines").click()
                if case:
                    p.reload()
                    p.locator(".acting .toLines").wait_for()
                    assert p.locator(".testChoice").count() == 0
                    p.locator(".acting .caption").click()
                    p.locator(".acting .toLines").click()
                expect(p.locator(".testChoice")).to_have_count(4)
                fits(p)
                correct = q["correct"]
                p.locator(".testChoice").nth((correct + 1) % 4 if i == 1 else correct).click()
                p.locator(".cueVerdict").wait_for()
                assert study(p)["work"]["checked"] == (i != 1)
                assert study(p)["memory"][t["id"] + ".line"]["rank"] == int(i != 1)
                assert t["id"] + ".talk" not in study(p)["memory"]
                if case:
                    p.reload()
                    p.locator(".cueVerdict .scriptPicked").wait_for()
                    assert study(p)["work"]["checked"] is False
                listen(p, ".cueVerdict .sLine .sound", t["id"])
                fits(p)
                p.locator(".cueVerdict .selfMark " + (".outline" if i == 0 else ".primary")).click()
                assert study(p)["memory"][t["id"] + ".talk"]["rank"] == int(i != 0)
            p.locator(".stageEnding").wait_for()
            listen(p, ".endingNote .sound", w["arc"] + "3f")
            assert study(p)["work"]["spoken"] == [False, True, True]
            assert len(study(p)["endings"]) == group * 2 + branch + 1
            if group == 0 and branch == 0:
                snap(p, engine + "-actingResult")
                p.locator(".resultBtns .primary").first.click()
                p.locator(".selfMark,.flipMe").first.wait_for()
                assert [t["mode"] for t in study(p)["work"]["steps"]] == ["talk", "line"]
                assert all(play(p, e)["scores"])
            p.goto(base + "#theater")
            p.locator(".paths button").first.wait_for()
    p.reload()
    expect(p.locator(".ticketStub:enabled")).to_have_count(10)
    p.locator(".ticketStub").last.click()
    expect(p.locator("dialog .sLine")).to_have_count(7)
    p.locator("dialog .townSave").first.click()
    p.locator("dialog .dialogTop .round").click()
    p.goto(base + "#memory/saved")
    p.locator(".itemMain").first.click()
    named(p, "1 問テスト").click()
    assert play(p, e)["scores"] == [True]
    end(p, e)
    ok(
        engine
        + " festival: ten paths, all 65 voices, no mic, saved decision, independent recall and ending scripts"
    )


def published(browser, base, engine):
    p, e = load(browser, base)
    p.set_default_timeout(20000)
    assert len(p.locator("nav button").all()) == 5
    snap(p, engine + "-public-home")
    p.goto(base + "#words/s501")
    listen(p, ".itemLine .sound", "s501w0")
    p.goto(base + "#theater")
    p.locator(".paths button").first.click()
    listen(p, ".acting .audioPrimary", "b500q")
    p.locator(".acting .toLines").click()
    p.locator(".scriptChoices button").first.click()
    listen(p, ".cueVerdict .sound", "b5a0g")
    p.reload()
    p.locator(".cueVerdict").wait_for()
    assert study(p)["work"]["arc"] == "b5a"
    for dest, selector in [
        ("detective", ".detectiveIntro"),
        ("notes", "main"),
        ("jlpt", ".startPaper.quick"),
        ("map", ".hero"),
        ("games", ".arcadeHero"),
    ]:
        p.goto(base + "#" + dest)
        p.locator(selector).first.wait_for()
        fits(p)
        assert not p.locator(".townHero").count()
    end(p, e)
    ok(
        engine
        + " public study, school and story MP3 playback, checkpoint, classroom, games, JLPT and trips"
    )


def main():
    engine = sys.argv[1] if len(sys.argv) > 1 else "chromium"
    with sync_playwright() as pw, site() as base:
        b = (
            pw.webkit.launch(executable_path=pw.webkit.executable_path)
            if engine == "webkit"
            else pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
        )
        try:
            for which in sys.argv[2:] or ["adventure"]:
                globals()[which](b, base, engine)
        except Exception:
            for ctx in b.contexts:
                for p in ctx.pages:
                    print("FAIL", p.url, p.locator("body").inner_text()[:800])
                    snap(p, engine + "-study-fail")
            raise
        finally:
            b.close()
    print(len(passes), "school checkpoints passed")


if __name__ == "__main__":
    main()
