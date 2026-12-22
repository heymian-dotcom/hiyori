"""Run the owner guide locally, including both iPhone clipboard outcomes."""

from playwright.sync_api import expect
from support import OFFLINE, STATIC, fits, page_for, serve


def guide(browser):
    for width, enabled in [(320, False), (390, True)]:
        with page_for(browser, width=width) as p:
            requests = []
            p.route("**/*", lambda r: serve(r, OFFLINE))
            p.on("request", lambda req, requests=requests: requests.append(req.url))
            if enabled:
                p.add_init_script(
                    "Object.defineProperty(navigator,'clipboard',{value:{writeText: async s=>{window.line=s}}})"
                )
            else:
                p.add_init_script("Object.defineProperty(navigator,'clipboard',{value:undefined})")
            p.goto(STATIC + "setup/index.html#demo-hiyori")
            expect(p.locator("#copy")).to_be_enabled()
            expect(p.locator("#shell")).to_have_attribute(
                "href",
                "https://shell.cloud.google.com/?show=terminal&project=demo-hiyori",
            )
            p.locator("#copy").click()
            if enabled:
                expect(p.locator("#status")).to_contain_text("已複製")
                value = p.evaluate("window.line")
            else:
                expect(p.locator("#status")).to_contain_text("長按")
                value = p.evaluate("getSelection().toString()")
            assert value.endswith("python3 scripts/hiyori_cloud.py demo-hiyori")
            assert "https://github.com/heymian-dotcom/hiyori.git" in value
            p.locator("#region").select_option("tokyo")
            expect(p.locator("#selectedRegion")).to_contain_text("東京 asia-northeast1")
            expect(p.locator("#status")).to_be_empty()
            p.locator("#copy").click()
            if enabled:
                expect(p.locator("#status")).to_contain_text("已複製")
            else:
                expect(p.locator("#status")).to_contain_text("長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                value + " --region asia-northeast1"
            )
            p.reload()
            expect(p.locator("#region")).to_have_value("tokyo")
            expect(p.locator("#regionCode")).to_have_text("asia-northeast1")
            expect(p.locator("#runPage")).to_have_attribute(
                "href", "https://console.cloud.google.com/run?project=demo-hiyori"
            )
            expect(p.locator("#secret")).to_have_attribute(
                "href",
                "https://console.cloud.google.com/security/secret-manager/secret/hiyori-coach-openai/versions?project=demo-hiyori",
            )
            for section in ("address", "ai", "invite", "install"):
                p.locator(f'#normalSteps [data-step="{section}"]').click()
                expect(p.locator(f"#{section}")).to_be_in_viewport()
                assert p.url.endswith("#demo-hiyori/tokyo")
            expect(p.locator("section h2")).to_have_count(6)
            p.evaluate("location.hash='demo-hiyori/tokyo/retry'")
            expect(p.locator("#repair")).to_be_visible()
            expect(p.locator("#repairRegion")).to_contain_text("東京 asia-northeast1")
            expect(p.locator("#choose")).not_to_be_visible()
            expect(p.locator("#command")).to_have_text(value + " --region asia-northeast1")
            expect(p.locator("#buildPage")).to_have_attribute(
                "href",
                "https://console.cloud.google.com/cloud-build/builds?project=demo-hiyori",
            )
            expect(p.locator("[data-option]")).to_have_text(["11", "11", "11"])
            fits(p)
            p.evaluate("location.hash='demo-hiyori/tokyo/check'")
            expect(p.locator("#checkResult")).to_be_visible()
            expect(p.locator("#normalSteps")).not_to_be_visible()
            expect(p.locator("#install")).not_to_be_visible()
            expect(p.locator("#repairAction")).not_to_be_visible()
            expect(p.locator("#copy")).to_have_text("複製檢查指令")
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                value + " --region asia-northeast1 --check-build"
            )
            fits(p)
            p.locator("#backLink").click()
            expect(p.locator("#install")).to_be_visible()
            expect(p.locator("#command")).to_have_text(value + " --region asia-northeast1")
            p.evaluate("location.hash='demo-hiyori/tokyo'")
            p.locator("#manageLink").click()
            expect(p.locator("#teamStart")).to_be_visible()
            expect(p.locator("#teamRegion")).to_contain_text("東京 asia-northeast1")
            expect(p.locator("#normalSteps")).not_to_be_visible()
            expect(p.locator("#install")).not_to_be_visible()
            expect(p.locator("#address")).not_to_be_visible()
            expect(p.locator("#copy")).to_have_text("複製管理指令")
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                value + " --region asia-northeast1 --manage"
            )
            for section in ("invite", "ai"):
                p.locator(f'#teamSteps [data-step="{section}"]').click()
                expect(p.locator(f"#{section}")).to_be_in_viewport()
            fits(p)
            group = "u1,u2,u3,u4,u5,u6"
            p.evaluate("group=>location.hash='demo-hiyori/tokyo/team/'+group", group)
            expect(p.locator("#roster li")).to_have_text(group.split(","))
            expect(p.locator("#copy")).to_have_text("複製啟用指令")
            expect(p.locator("#teamSteps")).not_to_be_visible()
            expect(p.locator("#teamHelp")).not_to_be_visible()
            expect(p.locator("#ai")).not_to_be_visible()
            expect(p.locator("#batchHelp")).to_be_visible()
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                value + " --region asia-northeast1 --team " + group
            )
            fits(p)
            p.locator("#manageAfter").click()
            expect(p.locator("#teamHelp")).to_be_visible()
            expect(p.locator("#roster li")).to_have_count(0)
            expect(p.locator("#command")).not_to_contain_text(group)
            for bad in [
                "aa,aa",
                "aa,Aa",
                "aa,bb;echo",
                "aa,$bb",
                "aa,bb/cc",
                "aa,%0Add",
                "aa,--other",
                "aa,,bb",
            ]:
                p.evaluate("part=>location.hash='demo-hiyori/tokyo/team/'+part", bad)
                expect(p.locator("#copy")).to_be_disabled()
                expect(p.locator("#command")).not_to_contain_text("--team")
            p.evaluate("location.hash='demo-hiyori/tokyo'")
            expect(p.locator("#choose")).to_be_visible()
            p.locator("#region").select_option("hk")
            expect(p.locator("#command")).to_have_text(value)
            p.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
            fits(p)
            p.evaluate("location.hash='demo-unsafe;extension'")
            expect(p.locator("#copy")).to_be_disabled()
            expect(p.locator("#command")).not_to_contain_text("unsafe")
            expect(p.locator("#runPage")).to_have_attribute("href", "https://console.cloud.google.com/run")
            p.evaluate("location.hash='demo-hiyori/tokyo;extension'")
            expect(p.locator("#region")).to_be_disabled()
            expect(p.locator("#command")).not_to_contain_text("extension")
            p.evaluate("location.hash='demo-hiyori/tokyo/check;extension'")
            expect(p.locator("#copy")).to_be_disabled()
            expect(p.locator("#command")).not_to_contain_text("extension")
            p.evaluate("location.hash='demo-hiyori/tokyo/team;extension'")
            expect(p.locator("#copy")).to_be_disabled()
            expect(p.locator("#command")).not_to_contain_text("--manage")
            assert all(url.startswith(STATIC) and "demo-hiyori" not in url.split("#")[0] for url in requests)
            assert not p.evaluate("localStorage.length+sessionStorage.length")

            p.goto(STATIC + "setup/upgrade.html#demo-hiyori/tokyo")
            expect(p.locator("#project")).to_have_text("demo-hiyori")
            expect(p.locator("#region")).to_contain_text("asia-northeast1")
            expect(p.locator("#shell")).to_have_attribute(
                "href", "https://shell.cloud.google.com/?show=terminal&project=demo-hiyori"
            )
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                "cd ~ && d=$(mktemp -d) && git clone --depth 1 --filter=blob:none --sparse "
                'https://github.com/heymian-dotcom/hiyori.git "$d" && '
                'git -C "$d" sparse-checkout set server scripts && '
                'python3 "$d/scripts/hiyori_cloud.py" demo-hiyori --region asia-northeast1 --upgrade-progress'
            )
            expect(p.locator("#viewerRow")).not_to_be_visible()
            expect(p.locator("#done")).to_have_text("新版學習服務已上線")
            expect(p.locator("#viewerHelp")).not_to_be_visible()
            fits(p)
            # The same command can also say which account sees what everyone spends. The page
            # then names the line that comes last, because the update is online before it.
            for typed in ("美怡", "%E7%BE%8E%E6%80%A1", "さくら"):
                p.evaluate("name=>location.hash='demo-hiyori/tokyo/'+name", typed)
                name = "さくら" if typed == "さくら" else "美怡"
                expect(p.locator("#done")).to_have_text(f"已設定「{name}」可以睇全隊 AI 使費")
                assert p.locator("#command").text_content().endswith(f" --upgrade-progress --viewer {name}")
            p.evaluate("location.hash='demo-hiyori/hk/Jun.L'")
            expect(p.locator("#viewerRow")).to_contain_text("Jun.L")
            expect(p.locator("#viewerHelp")).to_be_visible()
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()").endswith(
                " demo-hiyori --region asia-east2 --upgrade-progress --viewer Jun.L"
            )
            fits(p)
            for bad in [
                "tokyo;unsafe",
                "tokyo/-x",
                "tokyo/a",
                "tokyo/a b",
                "tokyo/a;b",
                "tokyo/$a",
                "tokyo/Alex/x",
                "tokyo/美怡;ls",
                "tokyo/美怡$(ls)",
                "tokyo/%E7%BE",
                "tokyo/Al%0Aex",
                "tokyo/Al%60ls%60",
            ]:
                p.evaluate("part=>location.hash='demo-hiyori/'+part", bad)
                expect(p.locator("#copy")).to_be_disabled()
                expect(p.locator("#command")).to_be_empty()
                expect(p.locator("#viewerRow")).not_to_be_visible()

            # Once and for all: GitHub upgrades the service from now on.
            p.goto(STATIC + "setup/link.html#demo-hiyori/tokyo")
            expect(p.locator("#shell")).to_have_attribute(
                "href", "https://shell.cloud.google.com/?show=terminal&project=demo-hiyori"
            )
            expect(p.locator("section h2")).to_have_count(4)
            p.locator("#copy").click()
            expect(p.locator("#status")).to_contain_text("已複製" if enabled else "長按")
            assert p.evaluate("window.line" if enabled else "getSelection().toString()") == (
                "cd ~ && d=$(mktemp -d) && git clone --depth 1 --filter=blob:none --sparse "
                'https://github.com/heymian-dotcom/hiyori.git "$d" && '
                'git -C "$d" sparse-checkout set server scripts .github && '
                'python3 "$d/scripts/hiyori_cloud.py" demo-hiyori --region asia-northeast1 --link-github'
            )
            p.evaluate("document.querySelectorAll('details').forEach(d=>d.open=true)")
            fits(p)
            for bad in ["tokyo/Alex", "tokyo;x", "osaka", ""]:
                p.evaluate("part=>location.hash='demo-hiyori/'+part", bad)
                expect(p.locator("#copy")).to_be_disabled()
                expect(p.locator("#command")).to_be_empty()
                assert not p.locator("#shell").get_attribute("href")
            assert all(url.startswith(STATIC) and "demo-hiyori" not in url.split("#")[0] for url in requests)
            assert not p.evaluate("localStorage.length+sessionStorage.length")
