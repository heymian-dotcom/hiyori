"""Verify the travel deployment against a local production build.

Run with no flags to check the local build. --live compares the public entry
points with the build. --all additionally fetches every public pack asset.
Only transient errors are retried, with a maximum of two additional attempts.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

SITE = "https://heymian-dotcom.github.io/hiyori/travel/"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--live", action="store_true")
parser.add_argument("--all", action="store_true")
parser.add_argument("--members", action="store_true")
parser.add_argument("--dist", type=Path, default=Path(__file__).resolve().parents[1] / "dist")
options = parser.parse_args()
root = options.dist
pack = json.loads((root / "pack.json").read_text())
entries = pack["files"]
manifest = json.dumps(entries, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
assert sha256(manifest).hexdigest() == pack["version"], "bad pack hash"
paths = {entry[0] for entry in entries}
assert len(paths) == len(entries)
assert len([f for f in paths if f.endswith(".mp3")]) == 611
disk = {str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()}
audio = {f for f in paths if f.endswith(".mp3")}
bundles = set()
for digest, names in pack["batches"]:
    assert re.fullmatch("[0-9a-f]{64}", digest)
    filename = f"packs/{digest}.bin"
    bundles.add(filename)
    assert 0 < len(names) <= 128
    for name in names:
        audio.remove(name)
    data = (root / filename).read_bytes()
    assert data == b"".join((root / n).read_bytes() for n in names)
    assert sha256(data).hexdigest() == digest
assert not audio and len(bundles) == 12
assert disk == paths | bundles | {"travel-worker.js", "pack.json", "guide.pdf"}, disk ^ paths
for f, n, expected in entries:
    raw = (root / f).read_bytes()
    assert len(raw) == n and sha256(raw).hexdigest() == expected, f
    if f.endswith((".html", ".css", ".js", ".webmanifest")):
        content = raw.decode("utf-8")
        assert not re.search(
            r"fixture-|demo-travel-local|TRAVEL_PASS_SECRET|TRAVEL_OPENAI_KEY|hiyori-coach|sk-[a-zA-Z0-9_-]{20}",
            content,
        ), f
        if not options.members:
            assert not re.search(
                r"firebase|cloudfunctions\.net|TB1-|openai|監査|Amanda|Iris", content, re.I
            ), f
page = (root / "index.html").read_text()
assert SITE + "images/trip.jpg" in page
assert 'src="./assets/' in page and 'href="./assets/' in page
print(
    "Verified local release",
    len(disk),
    "files,",
    len(entries),
    "offline assets,",
    sum(e[1] for e in entries),
    "bytes",
    flush=True,
)


def remote(f):
    url = SITE + ("" if f == "index.html" else f)
    request = Request(url, headers={"User-Agent": "Tabibiyori/1.0 release integrity check"})
    with urlopen(request, timeout=35) as response:
        assert response.status == 200 and response.url == url, f
        data = response.read()
        if f.endswith(".mp3"):
            assert response.headers.get_content_type() in ("audio/mpeg", "audio/mp3"), f
        if f.endswith(".pdf"):
            assert response.headers.get_content_type() == "application/pdf", f
        assert data == (root / f).read_bytes(), f + " differs from this build"


def compare(f):
    try:
        remote(f)
    except HTTPError as error:
        if error.code not in (408, 500, 502, 503, 504) or error.headers.get("Retry-After"):
            raise
        print("Temporary HTTP error", error.code, f, flush=True)
        return f
    except (TimeoutError, URLError):
        print("Network interrupted", f, flush=True)
        return f
    return None


if options.live or options.all:
    sample = {
        "index.html",
        "travel-worker.js",
        "pack.json",
        "guide.pdf",
        "audio/t010.mp3",
        "audio/o17k.mp3",
        "audio/p002v.mp3",
        "images/trip.jpg",
        "images/tokyo.webp",
        "images/osaka.webp",
        "app.webmanifest",
        "rounded.woff2",
        "zen.woff2",
    }
    sample.update(f for f in paths if f.startswith("assets/"))
    sample.update(bundles)
    check = sorted(disk if options.all else sample)
    pending = check
    for attempt in range(3):
        if not pending:
            break
        with ThreadPoolExecutor(3 if attempt == 0 else 1) as pool:
            tried = pending
            pending = []
            for count, result in enumerate(pool.map(compare, tried), start=1):
                if result:
                    pending.append(result)
                if count % 100 == 0:
                    print("Compared", count, "files", flush=True)
    assert not pending, pending
    print("Verified", len(check), "public files at", SITE, flush=True)
