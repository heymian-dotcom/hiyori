"""Speech settings and running-cost estimates. No learner data here."""

VOICES = {
    "f1": ("coral", "明るくて親しみやすい若い女性店員のように。"),
    "f2": ("sage", "落ち着いた、しっかり者の女性。"),
    "f3": ("shimmer", "やさしくて穏やかな女性。"),
    "f4": ("marin", "自然で聞き取りやすい女性。"),
    "m1": ("echo", "さわやかな若い男性。"),
    "m2": ("verse", "気さくな三十代の男性。"),
    "m3": ("ash", "落ち着いた四十代の男性。"),
    "m4": ("cedar", "低くてゆったりした声の年配の男性。"),
    "president": ("cedar", "六十代の社長。慎重で、ゆっくり、温かく。"),
    "one": ("verse", "場を和ませるのが上手な、気さくな五十代の男性。"),
    "two": ("ash", "決断の早い役員。てきぱきと、でも丁寧に。"),
    "kurosawa": ("verse", "物腰のやわらかい部長。電話慣れした話し方。"),
    "aoki": ("echo", "返事の早い若手社員。元気で少し早合点。"),
    "lin": ("sage", "忙しい倉庫主任の女性。きびきびと、根は親切。"),
    "wasureta": ("ballad", "のんびりした五十代の工場社長。とぼけた味わい。"),
}
STYLE = "標準的な日本語の発音とアクセントで、自然な会話として話してください。日本語学習者が聞き取れるよう、語尾まではっきり。"
SLOW = "普段の七割くらいの速さで、文節ごとに短い間を置いてください。"

# US dollars for one million tokens: input, cached input, output.
PRICES = {"gpt-5.4-mini": (0.75, 0.075, 4.5)}
# An unlisted model is counted high so the budget stops early, not late.
UNKNOWN = (5.0, 5.0, 30.0)
# The same for models that speak: text in, cached text in, text out, sound out.
SPOKEN = {"gpt-realtime-2.1-mini": (0.6, 0.06, 2.4, 20.0)}
UNKNOWN_SPOKEN = (4.0, 0.4, 24.0, 64.0)
# One second of speech is twenty tokens.
SOUND_TOKENS = 20
LISTEN_PER_MINUTE = {"gpt-transcribe": 0.0045}
UNKNOWN_LISTEN = 0.02


def _rates(table: dict, model: str, unknown):
    return next((v for k, v in table.items() if model == k or model.startswith(k + "-20")), unknown)


def _count(row, name: str) -> int:
    value = row.get(name) if isinstance(row, dict) else None
    return value if type(value) is int and 0 <= value < 10**9 else 0


def text_cost(model: str, usage: dict, price: tuple | None = None) -> int:
    """Millionths of a US dollar, rounded up."""
    rates = price or _rates(PRICES, model, UNKNOWN)
    cached = min(usage.get("cached_tokens", 0), usage.get("input_tokens", 0))
    total = (
        (usage.get("input_tokens", 0) - cached) * rates[0]
        + cached * rates[1]
        + usage.get("output_tokens", 0) * rates[2]
    )
    return int(total) + 1


def realtime_cost(model: str, usage: dict) -> int:
    """The bill for one recording, from the token counts the service reports."""
    text_in, cached_in, text_out, sound_out = _rates(SPOKEN, model, UNKNOWN_SPOKEN)
    read, made = usage.get("input_token_details"), usage.get("output_token_details")
    given = _count(usage, "input_tokens")
    cached = min(_count(read, "cached_tokens"), given)
    sound = _count(made, "audio_tokens")
    written = _count(made, "text_tokens")
    if not made:
        # No split: count everything as sound, which costs more.
        sound = _count(usage, "output_tokens")
    return int((given - cached) * text_in + cached * cached_in + written * text_out + sound * sound_out) + 1


def speech_cost(model: str, text: str, slow: bool) -> int:
    """An estimate before the recording is made."""
    text_in, _, text_out, sound_out = _rates(SPOKEN, model, UNKNOWN_SPOKEN)
    seconds = len(text) / (4 if slow else 5.5) + 0.5
    return int(seconds * SOUND_TOKENS * sound_out + (450 + len(text)) * text_in + len(text) * text_out) + 1


def listen_cost(model: str, seconds: float) -> int:
    return int(max(1.0, seconds) / 60 * _rates(LISTEN_PER_MINUTE, model, UNKNOWN_LISTEN) * 1_000_000) + 1
