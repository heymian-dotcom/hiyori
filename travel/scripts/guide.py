"""Build and check a phone-sized Cantonese guide from the local guest build."""

import base64
import os
import shutil
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import qrcode
from playwright.sync_api import sync_playwright
from qrcode.image.svg import SvgPathImage

root = Path(__file__).resolve().parents[1]
url = "https://heymian-dotcom.github.io/hiyori/travel/"
qr = qrcode.make(url, image_factory=SvgPathImage, border=4).to_string().decode()
assert (root / "dist/index.html").exists(), "Build the public game first."
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_port}"
    p = browser.new_page(viewport={"width": 560, "height": 1012})
    p.goto(origin + "/scripts/guide.html")
    # Encode the two wide WebP headers as JPEGs before printing. Passing a
    # tagged Chromium PDF through Ghostscript discards CJK character mappings.
    p.evaluate("""async () => {
      for(const im of document.querySelectorAll('header img,.gamehero img')) {
        await im.decode()
        const canvas=document.createElement('canvas')
        canvas.width=Math.min(1280,im.naturalWidth)
        canvas.height=Math.round(canvas.width*im.naturalHeight/im.naturalWidth)
        const ctx=canvas.getContext('2d')
        ctx.drawImage(im,0,0,canvas.width,canvas.height)
        im.src=canvas.toDataURL('image/jpeg',0.93)
        await im.decode()
      }
    }""")
    p.locator("#code").evaluate("(code,s)=>code.innerHTML=s", qr)
    p.evaluate(
        """url=>{
      document.querySelectorAll('[data-path]').forEach(a=>a.href=url+'#'+a.dataset.path)
      document.querySelectorAll('article').forEach((el,i)=>{
        const f=document.createElement('footer')
        f.innerHTML='<a href="'+url+'">旅びより ・ 開始遊戲 ↗</a><span>0'+(i+1)+' / 06</span>'
        el.appendChild(f)
      })
    }""",
        url,
    )
    for route in ["words", "theater", "detective", "jlpt", "map"]:
        game = browser.new_page(
            viewport={"width": 375, "height": 812},
            device_scale_factor=1.7,
            is_mobile=True,
            has_touch=True,
            locale="zh-HK",
        )
        game.goto(origin + "/dist/#" + route)
        game.locator("main").wait_for()
        if route == "theater":
            game.locator(".schoolLevels button").nth(1).click()
            game.locator(".paths button").first.click()
            game.locator(".acting .caption").click()
        if route == "detective":
            # Fix only the shuffle for reproducible documentation.
            game.evaluate("Math.random = () => 0.43")
            game.locator(".detectiveIntro button.primary").click()
            game.locator(".hotelMap").wait_for()
        game.evaluate("document.fonts.ready")
        game.evaluate("Promise.all(Array.from(document.images,im=>im.decode()))")
        screenshot = game.screenshot(type="jpeg", quality=94, animations="disabled")
        p.locator(f"[data-shot={route}]").evaluate(
            "(img,url)=>img.src=url", "data:image/jpeg;base64," + base64.b64encode(screenshot).decode()
        )
        game.context.close()
    p.emulate_media(media="print")
    p.evaluate("document.fonts.ready")
    p.evaluate("Promise.all(Array.from(document.images,im=>im.decode()))")
    spacing = p.evaluate(
        """()=>[...document.querySelectorAll("article")].map(el=>Math.floor(el.querySelector('footer').getBoundingClientRect().top-el.querySelector('main').getBoundingClientRect().bottom))"""
    )
    print("Space above each footer in pixels", spacing, flush=True)
    proof = os.getenv("TRAVEL_GUIDE_PROOF")
    if proof:
        for i, page in enumerate(p.locator("article").all()):
            page.screenshot(path=proof + f"-{i + 1}.png")
    assert len(spacing) == 6 and min(spacing) > 9, "guide overflow"
    assert (
        p.evaluate("Math.max(...Array.from(document.querySelectorAll('article'),n=>n.scrollWidth))") == 560
    )
    raw = p.pdf(print_background=True, prefer_css_page_size=True, tagged=True)
    browser.close()
    server.shutdown()
    server.server_close()
out = root / "public/guide.pdf"
out.write_bytes(raw)
