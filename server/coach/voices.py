"""Speech settings and running-cost estimates. No learner data here."""

VOICES = {
    "f1": ("coral", "明るくて親しみやすい若い女性店員のように。"),
    "f2": ("sage", "落ち着いた、しっかり者の女性。"),
    "f3": ("shimmer", "やさしくて穏やかな女性。"),
    "f4": ("marin", "自然で聞き取りやすい女性。"),
    "m1": ("echo", "さわやかな若い男性。"),
    "m2": ("verse", "気さくな三十代の男性。"),
    "m3": ("ash", "落ち着いた四十代の男性。"),
    "m4": ("onyx", "低くてゆったりした声の年配の男性。"),
    "president": ("onyx", "六十代の社長。慎重で、ゆっくり、温かく。"),
    "one": ("verse", "場を和ませるのが上手な、気さくな五十代の男性。"),
    "two": ("ash", "決断の早い役員。てきぱきと、でも丁寧に。"),
    "kurosawa": ("cedar", "物腰のやわらかい部長。電話慣れした話し方。"),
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
SPEECH_PER_MINUTE = 0.015
LISTEN_PER_MINUTE = 0.003


def text_cost(model: str, usage: dict, price: tuple | None = None) -> int:
    """Millionths of a US dollar, rounded up."""
    rates = price or next(
        (v for k, v in PRICES.items() if model == k or model.startswith(k + "-20")), UNKNOWN
    )
    cached = min(usage.get("cached_tokens", 0), usage.get("input_tokens", 0))
    total = (
        (usage.get("input_tokens", 0) - cached) * rates[0]
        + cached * rates[1]
        + usage.get("output_tokens", 0) * rates[2]
    )
    return int(total) + 1


def speech_cost(text: str, slow: bool) -> int:
    seconds = len(text) / (4 if slow else 5.5) + 0.5
    return int(seconds / 60 * SPEECH_PER_MINUTE * 1_000_000) + 1


def listen_cost(seconds: float) -> int:
    return int(max(1.0, seconds) / 60 * LISTEN_PER_MINUTE * 1_000_000) + 1
