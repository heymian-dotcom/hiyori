"""Operator only: try every AI feature of a deployed service once, with made-up content.

Tests cannot show whether the project's key may use a model, or whether its
answers are any good. This runs before a new version receives any traffic. It
signs in with a code that exists only while it runs and costs a few US cents.
"""

import asyncio
import base64
import struct
import time
import zlib
from datetime import UTC, datetime
from difflib import SequenceMatcher
from uuid import UUID, uuid4

import httpx

ORIGIN = "https://heymian-dotcom.github.io"
LINE = "はい、コーヒーですね。ホットとアイス、どちらがいいですか。"
TURNS = [
    {"who": "you", "text": "いらっしゃいませ。ご注文(ちゅうもん)をどうぞ。"},
    {"who": "me", "text": "コーヒーをください。"},
]
WEAK = [{"ja": "駅(えき)まで歩(ある)いて行(い)きます。", "zh": "我行路去車站。"}]
KINDS = {
    "talk": ("即興会話", "N5", {"scene": "cafe-order", "turns": TURNS}),
    "review": ("會話短評", "N5", {"scene": "cafe-order", "turns": TURNS}),
    "scene": ("自訂場景", "N4", {"idea": "喺花店買花送畀朋友"}),
    "ask": ("問 AI", "N4", {"question": "「は」同「が」有咩分別？"}),
    "explain": ("拆解句子", "N4", {"sentence": "雨が降りそうなので、傘を持って行きます。"}),
    "lesson": ("マイレッスン", "N1", {"topic": "喺診症室講唔舒服"}),
    "story": ("お話メーカー", "N4", {"topic": "一隻搭電車嘅貓"}),
    "write": (
        "作文添削",
        "N4",
        {"task": "週末做咗咩", "text": "週末に友達と山に行きました。とても楽しいでした。"},
    ),
    "guess": ("ことば当て", "N5", {"seed": 3, "turns": [{"who": "me", "text": "食べ物ですか。"}]}),
    "shiritori": ("しりとり", "N5", {"words": ["さくら"]}),
    "photo": ("相片學日文", "N5", {}),
    "drill": ("苦手ドリル", "N4", {"items": WEAK}),
}
QUESTIONS = {"lesson": 9, "story": 3, "drill": 5}


def request_id() -> str:
    milliseconds = int(datetime.now(UTC).timestamp() * 1000)
    return str(UUID(f"{milliseconds:012x}7" + uuid4().hex[13:]))


def picture(width=240, height=160) -> str:
    """A red disc on white: enough to show that photos arrive."""
    rows = b""
    for y in range(height):
        rows += b"\0"
        for x in range(width):
            inside = (x - width / 2) ** 2 + (y - height / 2) ** 2 < (height * 0.3) ** 2
            rows += b"\xbc\x00\x2d" if inside else b"\xff\xff\xff"

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", head)
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )
    return "data:image/png;base64," + base64.b64encode(png).decode()


def kept(kind: str, made: dict) -> int:
    """How many questions the second look left in place."""
    if kind != "lesson":
        return len(made.get("quiz") or made.get("questions") or [])
    return sum(
        bool(t.get("choices")) + bool(t.get("blank")) + ("reply" not in (t.get("skip") or []))
        for t in made["turns"]
    )


class Trial:
    def __init__(self, url: str, token: str, transport=None):
        self.client = httpx.AsyncClient(
            base_url=url,
            transport=transport,
            timeout=50,
            follow_redirects=False,
            headers={"Origin": ORIGIN, "Authorization": "Bearer " + token},
        )
        # One small instance answers the trial. Do not queue everything at once.
        self.free = asyncio.Semaphore(4)
        self.cost = 0

    async def send(self, path: str, body: dict) -> httpx.Response:
        async with self.free:
            reply = await self.client.post(path, json={**body, "request_id": request_id()})
        # Millionths of a US dollar. Versions before this one do not say.
        paid = reply.headers.get("X-Hiyori-Spend", "").split(",")[0]
        self.cost += int(paid) if paid.isdecimal() else 0
        if reply.status_code != 200:
            code = "http_" + str(reply.status_code)
            try:
                code = str(reply.json().get("code", code))[:40]
            except (ValueError, AttributeError):
                pass
            raise RuntimeError(code)
        return reply

    async def make(self, kind: str) -> str:
        _, level, data = KINDS[kind]
        data = {"image": picture()} if kind == "photo" else data
        made = (await self.send("/v1/ai", {"kind": kind, "level": level, "data": data})).json()["result"]
        if kind not in QUESTIONS:
            return ""
        count = kept(kind, made)
        if not count:
            raise RuntimeError("no_questions")
        return f"覆核後保留 {count} / {QUESTIONS[kind]} 題"

    async def hear(self) -> str:
        """Speech, then dictation of that same speech. Both ends have to agree."""
        sound = await self.send("/v1/speech", {"text": LINE, "voice": "f1"})
        if not sound.headers.get("content-type", "").startswith("audio/") or len(sound.content) < 2000:
            raise RuntimeError("no_sound")
        clip = {"audio": base64.b64encode(sound.content).decode(), "type": "mp3"}
        heard = (await self.send("/v1/transcribe", clip)).json()["text"]
        if SequenceMatcher(None, LINE, heard).ratio() < 0.6:
            raise RuntimeError("heard_something_else")
        return "讀出嚟同聽返一致"

    async def one(self, name: str, work) -> tuple[str, bool]:
        start, problem = time.monotonic(), ""
        for _ in range(2):  # One unlucky timeout is not a fault.
            try:
                note = await work()
                seconds = time.monotonic() - start
                print(f"  ✓ {name}　{seconds:.0f} 秒　{note}".rstrip("　"), flush=True)
                return name, True
            except (httpx.HTTPError, RuntimeError, ValueError, KeyError, TypeError) as exc:
                problem = str(exc) if isinstance(exc, RuntimeError) else type(exc).__name__
        print(f"  ✕ {name}　{problem}", flush=True)
        return name, False

    async def run(self, only=None) -> list[str]:
        """Returns the features that failed."""
        steps = {name: (lambda k=kind: self.make(k)) for kind, (name, _, _) in KINDS.items()}
        steps["朗讀同聽寫"] = self.hear
        chosen = {k: v for k, v in steps.items() if only is None or k in only}
        async with self.client:
            done = await asyncio.gather(*(self.one(name, work) for name, work in chosen.items()))
        if self.cost:
            print(f"  今次試用使費 US${self.cost / 1e6:.3f}", flush=True)
        return [name for name, ok in done if not ok]


def try_ai(ledger, url: str, previous: str | None = None, transport=None) -> tuple[list[str], list[str]]:
    """Failed features of the new version, and those among them that still work in the previous one."""
    from .ledger import new_secret

    code = new_secret()
    ledger.register(code)
    try:
        token = ledger.login(code)["token"]
        failed = asyncio.run(Trial(url, token, transport).run())
        lost = []
        if failed and previous:
            print("原有版本對比：", flush=True)
            still = asyncio.run(Trial(previous, token, transport).run(failed))
            lost = [name for name in failed if name not in still]
        return failed, lost
    finally:
        # Withdrawing the code also ends its session.
        ledger.revoke(code)
