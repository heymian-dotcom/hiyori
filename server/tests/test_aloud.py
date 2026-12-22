"""The voice reads exactly the text on the page, or there is no recording at all."""

import json

import httpx
import pytest
from conftest import auth, build, configured, request_id, sign_in, web
from realtime import Realtime

from coach import aloud, voices
from coach.provider import OpenAIProvider
from coach.settings import Limits

LINE = "今日(きょう)は、どの辺(へん)がいちばんつらいですか。"
MODEL = "gpt-realtime-2.1-mini"
# 400 new and 100 cached text tokens in, 50 text and 150 sound tokens out.
BILL = int(400 * 0.6 + 100 * 0.06 + 50 * 2.4 + 150 * 20) + 1


async def say(upstream, text=LINE, **changes):
    """Ask the whole service for one recording."""

    async def no_http(request):
        raise AssertionError("Speech must not use HTTP")

    config = configured(Limits(unlimited=True))
    adapter = OpenAIProvider(config, transport=httpx.MockTransport(no_http))
    adapter.client.websocket_base_url = upstream.url
    s = build(provider=adapter, config=config)
    async with web(s.app) as c:
        token = await sign_in(c, s.code)
        body = {"text": text, "voice": "m3", "request_id": request_id(), **changes}
        reply = await c.post("/v1/speech", headers=auth(token), json=body)
    row = next(v for k, v in s.store.docs.items() if k.startswith("requests/"))
    assert text[:6] not in str(s.store.docs)
    return reply, row


async def test_one_line_is_read_word_for_word(caplog):
    caplog.set_level("DEBUG")
    async with Realtime() as upstream:
        reply, row = await say(upstream)
    assert reply.status_code == 200 and reply.headers["content-type"] == "audio/mpeg"
    assert reply.headers["cache-control"] == "no-store"
    # An MPEG-2 layer III frame. At 64 kbit/s, length says how long it plays.
    assert reply.content[:2] == b"\xff\xf3" and 3 < len(reply.content) / 8000 < 5
    assert upstream.models == [MODEL] and len(upstream.requests) == 1
    sent = upstream.requests[0]
    said = json.loads(sent["input"][0]["content"][0]["text"])
    assert said["text"] == "今日は、どの辺がいちばんつらいですか。"
    assert said["readings"] == [["今日", "きょう"], ["辺", "へん"]]
    # The text is data. Instructions never contain it.
    assert "つらい" not in sent["instructions"] and voices.VOICES["m3"][1] in sent["instructions"]
    assert sent["audio"]["output"] == {"voice": "ash", "format": {"type": "audio/pcm", "rate": 24000}}
    assert sent["conversation"] == "none" and sent["output_modalities"] == ["audio"]
    assert row["status"] == "ok" and row["cost"] == BILL
    assert "つらい" not in caplog.text and "Bearer" not in caplog.text


@pytest.mark.parametrize(
    "slip",
    [
        "頭の右のほうが痛みます。",
        "はい、読みます。今日は、どの辺がいちばんつらいですか。",
        "今日は、どの辺がいちばんつらいですか。お大事に。",
        {"status": "incomplete", "status_details": {"type": "incomplete", "reason": "max_output_tokens"}},
        {"seconds": 0.4},
    ],
)
async def test_an_answer_an_extra_word_or_a_cut_is_recorded_again(slip):
    async with Realtime(slip) as upstream:
        reply, row = await say(upstream)
    assert reply.status_code == 200 and upstream.connections == 1 and len(upstream.requests) == 2
    assert row["cost"] == 2 * BILL and row["output_tokens"] == 400
    async with Realtime(slip, slip if isinstance(slip, str) else dict(slip)) as upstream:
        reply, row = await say(upstream)
    # No recording is better than a wrong one. The work is still counted.
    assert reply.status_code == 502 and reply.json()["code"] == "misread"
    assert len(upstream.requests) == 2 and row["cost"] == 2 * BILL


@pytest.mark.parametrize("answer", [401, 403, 404, 429, 500])
async def test_a_refusal_costs_nothing_and_explains_nothing(answer):
    async with Realtime(answer) as upstream:
        reply, row = await say(upstream)
    assert reply.status_code == 502 and set(reply.json()) <= {"code", "remaining_today"}
    assert row["status"] == "provider_error" and "cost" not in row


FAULT = {"type": "failed", "error": {"type": "insufficient_quota", "code": "insufficient_quota"}}
NOTHING = {"total_tokens": 0, "input_tokens": 0, "output_tokens": 0}


@pytest.mark.parametrize("usage", [None, NOTHING])
async def test_a_failed_response_is_not_asked_for_again_or_counted(usage):
    # No credit or too many requests. Calling it a misreading would try every sentence twice.
    async with Realtime(
        {"status": "failed", "status_details": FAULT, "usage": usage, "seconds": 0}
    ) as upstream:
        reply, row = await say(upstream)
    assert reply.json()["code"] == "provider_error" and len(upstream.requests) == 1 and "cost" not in row


async def test_a_long_text_costs_nothing_when_every_part_is_refused():
    # The refusals do not arrive at the same moment. The first must not leave the others charged.
    text = "友(とも)だちと駅(えき)で会(あ)って、いっしょに昼(ひる)ご飯(はん)を食(た)べました。" * 8
    parts = len(aloud.pieces(text))
    refusal = {"status": "failed", "status_details": FAULT, "usage": None, "seconds": 0}
    async with Realtime(*({**refusal, "after": 0.05 * (i + 1)} for i in range(parts))) as upstream:
        reply, row = await say(upstream, text)
    assert parts > 2 and len(upstream.requests) == parts
    assert reply.json()["code"] == "provider_error" and "cost" not in row
    # One part can be turned down before it is connected.
    async with Realtime(429, *[{**refusal, "after": 0.2}] * (parts - 1)) as upstream:
        reply, row = await say(upstream, text)
    assert reply.json()["code"] == "provider_error" and "cost" not in row
    # Only one part was refused: what the others may have cost is still counted.
    late = {"after": 4}
    async with Realtime({**refusal, "after": 0.05}, *[late] * (parts - 1)) as upstream:
        reply, row = await say(upstream, text)
    assert reply.json()["code"] == "provider_error" and row["cost"] > 1000 * (parts - 1)


async def test_nothing_new_is_asked_for_once_a_part_has_failed():
    # The second part is cut off while the answers are awaited. Nobody would hear another try.
    text = "友(とも)だちと駅(えき)で会(あ)って、いっしょに昼(ひる)ご飯(はん)を食(た)べました。" * 4
    assert len(aloud.pieces(text)) == 2
    refusal = {"status": "failed", "status_details": FAULT, "usage": None, "seconds": 0, "after": 0.1}
    async with Realtime(refusal, {"after": 0.3, "seconds": 0.3}) as upstream:
        reply, row = await say(upstream, text)
    assert reply.json()["code"] == "provider_error"
    assert len(upstream.requests) == 2 and row["cost"] == BILL


async def test_a_fault_after_the_sound_began_still_counts():
    async with Realtime({"status": "failed", "status_details": FAULT}) as upstream:
        reply, row = await say(upstream)
    assert reply.json()["code"] == "provider_error" and row["cost"] > 1000
    async with Realtime("fault halfway") as upstream:
        reply, row = await say(upstream)
    assert reply.json()["code"] == "provider_error" and row["cost"] > 1000


async def test_no_second_recording_when_nobody_waits_any_more(monkeypatch):
    monkeypatch.setattr(aloud, "PATIENCE", -1)
    async with Realtime("いいえ。") as upstream:
        reply, row = await say(upstream)
    assert reply.json()["code"] == "misread" and len(upstream.requests) == 1 and row["cost"] == BILL


async def test_a_long_text_is_read_in_parallel_and_joined_in_order():
    text = "".join(
        f"{'一二三四五六'[i]}番目(ばんめ)の駅(えき)で、友(とも)だちに会(あ)いました。" * 2 for i in range(6)
    )
    parts = aloud.pieces(text)
    assert 2 < len(parts) < 7 and "".join(parts) == text
    async with Realtime() as upstream:
        reply, row = await say(upstream, text)
    assert (
        reply.status_code == 200 and upstream.connections == len(parts) and row["cost"] == len(parts) * BILL
    )
    plain = aloud.READING.sub(r"\1", text)
    assert len(reply.content) / 8000 > len(plain) / 6
    # One bad part spoils the whole recording.
    async with Realtime("いいえ。", "いいえ。", "いいえ。", "いいえ。", "いいえ。", "いいえ。") as upstream:
        reply, _ = await say(upstream, text)
    assert reply.status_code == 502


def test_pieces_end_where_sentences_end():
    assert aloud.pieces("はい。") == ["はい。"] and aloud.pieces("駅") == ["駅"]
    assert aloud.pieces("「行(い)きます。」と言(い)いました。") == ["「行(い)きます。」と言(い)いました。"]
    long = "長(なが)い文(ぶん)ですが、切(き)るところがありません" * 6
    assert aloud.pieces(long) == [long]


@pytest.mark.parametrize(
    "text,heard",
    [
        (LINE, "今日はどの辺が一番つらいですか？"),
        (LINE, "きょうは、どのへんがいちばんつらいですか。"),
        ("四時(よじ)に二十五人(にじゅうごにん)来(き)ます。", "4時に25人来ます。"),
        ("全部(ぜんぶ)で三万五千円(さんまんごせんえん)です。", "全部で35,000円です。"),
        ("コーヒーをください。", "コーヒーを下さい。"),
        ("二(ふた)つと、百二十(ひゃくにじゅう)円(えん)です。", "ふたつと120円です"),
        ("一番(いちばん)いいのは一(ひと)つ目(め)です。", "いちばんいいのは1つ目です。"),
        ("一番線(いちばんせん)に電車(でんしゃ)が来(き)ます。", "1番線に電車が来ます。"),
        ("1番線(ばんせん)に電車(でんしゃ)が来(き)ます。", "一番線に電車が来ます。"),
        ("十一番(じゅういちばん)のバスです。", "11番のバスです。"),
        ("21番(ばん)の方(かた)、どうぞ。", "二十一番の方、どうぞ。"),
        ("会議(かいぎ)は15:30からです。", "会議は15時30分からです。"),
        ("会議(かいぎ)は十五時三十分(じゅうごじさんじゅっぷん)からです。", "会議は15:30からです。"),
        ("3:00に来(き)てください。", "三時に来てください。"),
        ("頭(あたま)", "あたま"),
        ("売上(うりあげ)は8%です。", "売上は8パーセントです。"),
    ],
)
def test_another_spelling_of_the_same_words_is_accepted(text, heard):
    assert aloud.same_words(text, heard)


@pytest.mark.parametrize(
    "text,heard",
    [
        (LINE, ""),
        (LINE, "昨日は、どの辺がいちばんつらかったですか。はい。"),
        (LINE, "頭がいちばんつらいです。"),
        ("はい。", "はい、そうです。"),
        ("頭(あたま)", "足"),
        ("四時(よじ)です。", "七時です。"),
        ("会議(かいぎ)は15:30からです。", "会議は15時13分からです。"),
        ("明日(あした)は三時(さんじ)から会議(かいぎ)があります。", "明日は二時から会議があります。"),
        ("明日(あした)、会社(かいしゃ)へ行(い)きます。", "明日、会社へ行きません。"),
        ("コーヒーが好(す)きな人(ひと)を待(ま)っています。", "コーヒーを好きな人を待っています。"),
        ("コーヒーをください。", "はい、コーヒーですね。ホットでよろしいですか。"),
    ],
)
def test_other_words_are_refused(text, heard):
    assert not aloud.same_words(text, heard)


def test_the_bill_follows_the_published_prices():
    usage = {"input_tokens": 500, "output_tokens": 200}
    usage["input_token_details"] = {"text_tokens": 500, "cached_tokens": 100}
    usage["output_token_details"] = {"text_tokens": 50, "audio_tokens": 150}
    assert voices.realtime_cost(MODEL, usage) == BILL
    # Without the split, or for a model with no known price, never less.
    assert voices.realtime_cost(MODEL, {"input_tokens": 500, "output_tokens": 200}) > BILL
    assert voices.realtime_cost("gpt-realtime-9", usage) > 2 * BILL
    assert voices.realtime_cost(MODEL, {"input_tokens": -5, "output_tokens": "x"}) == 1
    assert 0 < voices.speech_cost(MODEL, "はい", False) < voices.speech_cost(MODEL, "はい", True)
    # A minute of speech is 1,200 tokens, about two and a half US cents.
    assert 0.02 < voices.speech_cost(MODEL, "字" * 330, False) / 1e6 < 0.03


def test_every_character_has_a_voice_the_service_offers():
    offered = {"alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse", "marin", "cedar"}
    assert {name for name, _ in voices.VOICES.values()} <= offered
