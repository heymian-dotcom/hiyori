"""Fixed replies for the local demo and browser tests. Never presented as real grading."""

import asyncio
import io
import json
import math
import struct
import wave

from . import studio
from .contracts import Problem
from .demo import SCENARIOS


def pair(ja, zh):
    return {"ja": ja, "zh": zh}


THANKS = pair("ありがとうございます。", "多謝。")
AGAIN = pair("もう一度(いちど)お願(ねが)いします。", "唔該再講一次。")
WHERE = pair("駅(えき)はどこですか。", "車站喺邊？")


def _turn(prompt, choices, reply, others, chunks, text, options, zh):
    return {
        "prompt": prompt,
        "choices": [pair(*c) for c in choices],
        "reply": reply,
        "others": others,
        "intent": "有禮貌咁回答。",
        "note": "呢句係示範教材。",
        "chunks": chunks,
        "blank": {"text": text, "options": options, "zh": zh, "why": "呢個係固定講法。"},
    }


LESSON = {
    "title": "薬局で",
    "title_zh": "喺藥房（示範）",
    "scene": pair("薬局(やっきょく)に来(き)ました。", "你嚟到藥房。"),
    "goal": "講到自己邊度唔舒服。",
    "role": "薬局の人",
    "voice": "f3",
    "words": [
        {"ja": "薬(くすり)", "zh": "藥", "emoji": "💊"},
        {"ja": "頭(あたま)", "zh": "頭", "emoji": "🤕"},
        {"ja": "痛(いた)い", "zh": "痛", "emoji": "💥"},
        {"ja": "水(みず)", "zh": "水", "emoji": "💧"},
        {"ja": "一日(いちにち)", "zh": "一日", "emoji": "📅"},
        {"ja": "食後(しょくご)", "zh": "食完飯之後", "emoji": "🍚"},
    ],
    "point": {
        "form": "～が 痛(いた)いです。",
        "zh": "身體部位加「が痛いです」，就係話嗰度痛。",
        "trap": "用「が」，唔係「を」。",
        "examples": [
            pair("頭(あたま)が 痛(いた)いです。", "我頭痛。"),
            pair("お腹(なか)が 痛(いた)いです。", "我肚痛。"),
            pair("足(あし)が 痛(いた)いです。", "我隻腳痛。"),
        ],
    },
    "turns": [
        _turn(
            pair("どうしましたか。", "你有咩唔舒服？"),
            [
                ("どこが悪(わる)いか、聞(き)いています。", "問你邊度唔舒服。"),
                ("どこへ行(い)ったか、聞(き)いています。", "問你去咗邊。"),
                ("名前(なまえ)を聞(き)いています。", "問你叫咩名。"),
            ],
            pair("頭(あたま)が痛(いた)いです。", "我頭痛。"),
            [
                {**pair("水(みず)が好(す)きです。", "我鍾意水。"), "why": "冇答到邊度唔舒服。"},
                {**pair("薬(くすり)がありません。", "冇藥。"), "why": "咁係店員先會講。"},
            ],
            ["頭(あたま)", "が", "痛(いた)いです。"],
            "頭(あたま)＿ 痛(いた)いです。",
            ["が", "を", "で"],
            "我頭痛。",
        ),
        _turn(
            pair("いつからですか。", "幾時開始？"),
            [
                ("始(はじ)まった時(とき)を聞(き)いています。", "問幾時開始。"),
                ("今(いま)の時間(じかん)を聞(き)いています。", "問而家幾點。"),
                ("行(い)く場所(ばしょ)を聞(き)いています。", "問去邊度。"),
            ],
            pair("今日(きょう)の朝(あさ)からです。", "由今朝開始。"),
            [
                {**pair("明日(あした)までです。", "到聽日為止。"), "why": "對方問開始，唔係問幾時完。"},
                {**pair("二(ふた)つです。", "兩個。"), "why": "答咗數量。"},
            ],
            ["今日(きょう)の", "朝(あさ)から", "です。"],
            "今日(きょう)の 朝(あさ)＿です。",
            ["から", "を", "へ"],
            "由今朝開始。",
        ),
        _turn(
            pair("食後(しょくご)に飲(の)んでください。", "請食完飯之後食。"),
            [
                ("ご飯(はん)のあとで薬(くすり)を飲(の)みます。", "食完飯先食藥。"),
                ("寝(ね)たあとで薬(くすり)を飲(の)みます。", "瞓醒先食藥。"),
                ("ご飯(はん)を食(た)べてはいけません。", "唔可以食飯。"),
            ],
            pair("はい、分(わ)かりました。", "好，明白。"),
            [
                {**pair("いいえ、食(た)べました。", "唔係，我食咗。"), "why": "冇回應對方嘅指示。"},
                {**pair("はい、朝(あさ)です。", "係，朝早。"), "why": "答非所問。"},
            ],
            ["はい、", "分(わ)かり", "ました。"],
            "食後(しょくご)＿ 飲(の)みます。",
            ["に", "を", "が"],
            "食完飯之後食。",
        ),
    ],
}

QUESTION = {
    "text": "頭(あたま)＿ 痛(いた)いです。",
    "options": ["が", "を", "で"],
    "zh": "我頭痛。",
    "why": "身體部位後面用「が」。",
}

REPLIES = {
    "review": {
        "stars": 2,
        "praise": "示範評語。你肯開口已經好叻。",
        "points": [],
        "phrases": [THANKS, AGAIN, WHERE],
        "next": "下次試吓問多一條問題。",
    },
    "scene": {
        "title": "同日本客食飯（示範）",
        "name": "山本さん",
        "brief": "你同客人山本先生喺居酒屋食飯。",
        "persona": "明るい取引先の社員。魚が好きで、納豆が苦手。",
        "voice": "m2",
        "goals": [
            pair("飲(の)み物(もの)を聞(き)く", "問佢飲咩"),
            pair("好(す)きな食(た)べ物(もの)を聞(き)く", "問佢鍾意食咩"),
            pair("乾杯(かんぱい)する", "同佢乾杯"),
        ],
        "opening": pair("こんばんは。いいお店(みせ)ですね。", "晚上好，間舖頭幾好喎。"),
        "starters": [
            pair("何(なに)を飲(の)みますか。", "你飲咩？"),
            pair("魚(さかな)は好(す)きですか。", "你鍾唔鍾意食魚？"),
            pair("乾杯(かんぱい)しましょう。", "一齊乾杯啦。"),
        ],
    },
    "ask": {
        "answer": "呢個係示範答案，唔係真 AI。「は」帶出話題，「が」指出係邊個或者邊樣。",
        "examples": [pair("私(わたし)が行(い)きます。", "由我去。")],
        "tip": "問「邊個」嗰陣，答案通常用「が」。",
    },
    "explain": {
        "zh": "示範翻譯。",
        "parts": [
            {"ja": "駅(えき)は", "zh": "車站", "role": "主題"},
            {"ja": "どこですか", "zh": "喺邊度", "role": "問地點"},
        ],
        "grammar": [{"ja": "～はどこですか", "zh": "問某樣嘢喺邊度。"}],
        "similar": [WHERE, pair("トイレはどこですか。", "洗手間喺邊？")],
    },
    "lesson": LESSON,
    "story": {
        "title": pair("犬(いぬ)と電車(でんしゃ)", "狗仔同電車（示範）"),
        "emoji": "🐕",
        "paragraphs": [
            pair("朝(あさ)、犬(いぬ)が駅(えき)にいました。", "朝早，有隻狗喺車站。"),
            pair("犬(いぬ)は電車(でんしゃ)に乗(の)りました。", "隻狗上咗電車。"),
            pair("みんなは驚(おどろ)きました。", "大家都嚇咗一跳。"),
            pair("犬(いぬ)は会社(かいしゃ)で待(ま)っていました。", "原來隻狗喺公司等緊。"),
        ],
        "words": [
            pair("犬(いぬ)", "狗"),
            pair("駅(えき)", "車站"),
            pair("電車(でんしゃ)", "電車"),
            pair("朝(あさ)", "朝早"),
            pair("会社(かいしゃ)", "公司"),
        ],
        "quiz": [
            {
                "question": pair("犬(いぬ)はどこにいましたか。", "狗喺邊度？"),
                "options": [
                    pair("駅(えき)です。", "車站。"),
                    pair("家(いえ)です。", "屋企。"),
                    pair("店(みせ)です。", "舖頭。"),
                ],
                "why": "第一段講咗喺車站。",
            }
        ]
        * 3,
    },
    "write": {
        "task": 4,
        "grammar": 3,
        "natural": 4,
        "praise": "示範評語，唔係真 AI 批改。",
        "fixed": "今日(きょう)は会議(かいぎ)がありました。",
        "changes": [],
        "better": "今日(きょう)は朝(あさ)から会議(かいぎ)がありました。",
        "next": "下次加多一句感受。",
    },
    "guess": {
        "answer": "yes",
        "reply": pair("はい、そうです。", "係呀。"),
        "hint": pair("毎日(まいにち)使(つか)います。", "每日都會用。"),
    },
    "shiritori": {
        "ok": True,
        "kana": "さくら",
        "zh": "櫻花",
        "reason": "",
        "word": "ラーメン屋(や)",
        "word_kana": "らーめんや",
        "word_zh": "拉麵舖",
    },
    "photo": {
        "summary": pair("これは写真(しゃしん)です。", "呢張係相（示範，冇分析內容）。"),
        "items": [pair("机(つくえ)", "枱"), pair("本(ほん)", "書")],
        "lines": [],
        "talk": [WHERE, THANKS],
    },
    "drill": {"questions": [QUESTION] * 5},
}


def talk(data):
    mine = sum(t.who == "me" for t in data.turns)
    lines = [
        pair("いいですね。大(おお)きいのにしますか。", "好呀，要大杯嘅嗎？"),
        pair("分(わ)かりました。ここで飲(の)みますか。", "明白，喺度飲嗎？"),
        pair("ありがとうございました。", "多謝晒。"),
    ]
    return {
        "reply": lines[min(mine, 3) - 1],
        "fix": {"state": "good", "ja": "", "zh": "示範回應，唔係真 AI 評語。"},
        "hints": [
            pair("はい、お願(ねが)いします。", "係，唔該。"),
            pair("いいえ、小(ちい)さいのをください。", "唔係，要細嘅。"),
        ],
        "goals": [mine > i for i in range(3)],
        "ending": mine >= 3,
    }


def tone(seconds=0.6):
    """A soft two-note chime stands in for speech in the demo."""
    rate = 16000
    out = io.BytesIO()
    with wave.open(out, "wb") as clip:
        clip.setnchannels(1)
        clip.setsampwidth(2)
        clip.setframerate(rate)
        total = int(rate * seconds)
        clip.writeframes(
            b"".join(
                struct.pack(
                    "<h",
                    int(
                        2600
                        * math.sin(math.tau * (523 if i < total / 2 else 659) * i / rate)
                        * (1 - i / total)
                    ),
                )
                for i in range(total)
            )
        )
    return out.getvalue()


class StudioDemo:
    audio_type = "audio/wav"

    def __init__(self, scenario):
        if scenario not in SCENARIOS:
            raise Problem(422, "invalid_request")
        self.scenario = scenario

    def prepare_studio(self, task: studio.StudioRequest, data):
        return task.kind, data

    async def generate(self, prepared, usage):
        kind, data = prepared
        await asyncio.sleep(0.25)
        if self.scenario == "invalid":
            return "{}"
        if self.scenario != "normal":
            raise Problem(503, "unavailable")
        usage["cost"] = 2400  # About what a short reply costs, to show how the count looks.
        return json.dumps(talk(data) if kind == "talk" else REPLIES[kind], ensure_ascii=False)

    async def speak(self, task, usage):
        usage["cost"] = 1900
        return tone()

    async def listen(self, audio, kind, usage):
        await asyncio.sleep(0.2)
        usage["cost"] = 300
        return "コーヒーをください。"
