"""Render the public sharing card and launcher icons from the game's own HTML and art."""

import os, shutil
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from pathlib import Path
from playwright.sync_api import sync_playwright

script = Path(__file__).resolve().parent
images = script.parent / "public/images"
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1200, "height": 1240})
    server = ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=script.parent)
    )
    Thread(target=server.serve_forever, daemon=True).start()
    page.goto(f"http://127.0.0.1:{server.server_port}/scripts/share-card.html")
    page.evaluate("document.fonts.ready")
    page.locator("main").screenshot(path=images / "trip.jpg", quality=88)
    for n in [512, 192, 180]:
        page.locator("#icon").evaluate("(el,n)=>el.style.width=n+'px'", n)
        page.locator("#icon").screenshot(path=images / f"tabi-{n}.png")
    browser.close()
    server.shutdown()
    server.server_close()
