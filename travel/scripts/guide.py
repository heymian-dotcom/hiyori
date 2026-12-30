"""Build the single-page Cantonese phone guide with its own local QR code."""

from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import shutil
import os
import subprocess
import qrcode
from qrcode.image.svg import SvgPathImage
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = "https://heymian-dotcom.github.io/hiyori/travel/"
qr = qrcode.make(url, image_factory=SvgPathImage, border=4).to_string().decode()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or shutil.which("chromium"))
    p = browser.new_page(viewport={"width": 560, "height": 950})
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
    Thread(target=server.serve_forever, daemon=True).start()
    p.goto(f"http://127.0.0.1:{server.server_port}/scripts/guide.html")
    p.locator("#code").evaluate("(code,s)=>code.innerHTML=s", qr)
    p.evaluate("document.fonts.ready")
    p.emulate_media(media="print")
    top = p.locator("footer").bounding_box()["y"]
    note = p.locator(".note").bounding_box()
    space = top - note["y"] - note["height"]
    print("Remaining pixels before footer", space)
    if os.getenv("TRAVEL_GUIDE_PROOF"):
        p.screenshot(path=os.environ["TRAVEL_GUIDE_PROOF"])
    assert space > 8, "Guide overflow"
    assert p.evaluate("document.documentElement.scrollWidth") == 560
    raw = p.pdf(print_background=True, prefer_css_page_size=True, tagged=True)
    browser.close()
    server.shutdown()
    server.server_close()
out = root / "public/guide.pdf"
if shutil.which("gs"):
    # Avoid embedding a multi-megabyte decompressed background in the phone guide.
    subprocess.run(
        [
            "gs",
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-q",
            "-sDEVICE=pdfwrite",
            "-dCompatibilityLevel=1.7",
            "-sColorConversionStrategy=RGB",
            "-dOverrideICC=true",
            "-dAutoFilterColorImages=false",
            "-dColorImageFilter=/DCTEncode",
            "-dJPEGQ=91",
            "-dDownsampleColorImages=true",
            "-dColorImageResolution=190",
            "-dColorImageDownsampleThreshold=1.15",
            "-sOutputFile=" + str(out),
            "-",
        ],
        input=raw,
        check=True,
    )
else:
    out.write_bytes(raw)
