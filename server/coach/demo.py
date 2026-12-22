"""Deterministic local-only fixtures. Unknown answers are never passed off as graded."""

import asyncio
import json

from .contracts import Problem, Submission

SCENARIOS = {
    "normal",
    "slow",
    "timeout",
    "invalid",
    "unavailable",
    "quota",
    "expired",
    "duplicate",
    "version",
}


def _result(items, good, focus, rewrite, why, retry):
    return {
        "checks": [
            {"goal_id": f"g{i}", "state": state, "quote": quote}
            for i, (state, quote) in enumerate(items, start=1)
        ],
        "good_ja": good,
        "focus_ja": focus,
        "rewrite_ja": rewrite,
        "why_yue": why,
        "retry_ja": retry,
    }


def fixture(task: Submission) -> dict:
    exercise, key, answer = task.exercise, task.exercise_id, task.answer_ja
    sample = exercise["example"]
    if key == "phone-aoki-1":
        for wrong in ("午後四時", "午後4時", "16時"):
            if answer == f"日本時間の{wrong}までにお願いします。":
                return _result(
                    [("conflict", f"日本時間の{wrong}")],
                    "「までにお願いします」は丁寧な頼み方です。",
                    "香港の午後4時は、日本の午後5時です。時間だけ直しましょう。",
                    "日本時間の午後5時までにお願いします。",
                    "「までにお願いします」用得好自然。你講緊日本時間，要將香港下晝四點加一個鐘。",
                    "日本時間で、もう一度締め切りを伝えてみましょう。",
                )
        if answer in {
            "日本時間の午後5時までにお願いします。",
            "日本時間の午後五時までにお願いします。",
            "日本時間の17時までにお願いします。",
        }:
            return _result(
                [("met", answer[:-1])],
                "日本時間と締め切りが正確に伝わります。",
                "今の丁寧な言い方で大丈夫です。",
                answer,
                "日本時間下晝五點就啱喇。呢個講法夠禮貌，唔使再改。",
                "画面を見ずに、もう一度頼んでみましょう。",
            )
    if key == "bridge-49":
        if answer == "本日中に概要をお送りします。":
            return _result(
                [("met", answer), ("missing", "")],
                "いつ何を送るか、最初の一歩が明確です。",
                "最終版を送る条件も一言添えましょう。",
                "本日中に概要をお送りし、数字が固まり次第、最終版をお送りします。",
                "你講清楚今日會交概要。再講埋等數字確定先交最終版，就照顧到社長嘅要求。",
                "最終版はいつ送りますか？",
            )
        if answer == "本日中に概要をお送りします。最終版は後日お送りします。":
            return _result(
                [("met", "本日中に概要をお送りします。"), ("partial", "最終版は後日お送りします。")],
                "概要と最終版を分けて提案できています。",
                "「後日」では、数字の確定を待つかどうかが伝わりません。",
                "本日中に概要をお送りし、数字が固まり次第、最終版をお送りします。",
                "你已經有分兩步，但「後日」未講清楚要等數字確定。用「次第」就可以講明條件。",
                "「後日」の代わりに、最終版を送る条件を入れてみましょう。",
            )
        for first, second in [
            ("今日は要点だけ共有し、", "数値が確定したら正式版を提出します。"),
            ("本日中に概要をお送りし、", "数字が固まり次第、最終版をお送りします。"),
            ("本日中に概要をお送りします。", "数字が確定次第、最終版をお送りします。"),
        ]:
            if answer == first + second:
                return _result(
                    [("met", first), ("met", second)],
                    "今日できることと、数字が確定した後のことを分けて伝えています。",
                    "二人の希望に応えています。このまま使えます。",
                    answer,
                    "有講今日先分享重點，再等數字確定交最終版，兩個要求都照顧到。",
                    "二つの段階を、もう一度自分の言葉で提案してみましょう。",
                )
    if key == "phone-two-0":
        if answer in {"不正が再発しました。", "承認されていません。", "無承認で発注しました。"}:
            return _result(
                [("conflict", answer)],
                "短い文で要点を伝えようとしています。",
                "12件中11件は確認済みです。残る1件は口頭説明のみで、未承認とも不正の再発とも言えません。",
                "ご懸念はもっともですが、1件の承認記録がまだ確認できていません。",
                "有一份淨係得口頭解釋。「未確認」唔等於冇批核，更加唔足以證明再有舞弊。",
                "懸念を受け止めたうえで、今分かっていることだけを伝えられますか？",
            )
        if answer in {
            "ご心配は分かりますが、一件だけ承認の裏付けが取れていません。",
            "ご懸念はもっともですが、1件の承認記録がまだ確認できていません。",
            "お気持ちは分かりますが、まだ一件、承認の有無を確認中です。",
        }:
            return _result(
                [("met", answer)],
                "心配を受け止め、分かっている範囲で伝えています。",
                "「未確認」と「未承認」を区別できています。",
                answer,
                "你先回應對方嘅擔心，再交代批核仲核實緊，冇武斷話冇批核或者有舞弊。",
                "事実を変えずに、もっと短く言えますか？",
            )
    if key == "phone-lin-3":
        if answer in {
            "そのまま送ってください。",
            "住所も氏名も送ってください。",
            "お客様の住所もお願いします。",
        }:
            return _result(
                [("conflict", answer)],
                "依頼の形は使えています。",
                "R-12の出荷日時だけが必要です。氏名と住所は受け取らないようにしましょう。",
                "お客様のお名前とご住所は伏せて、出荷日時だけお願いします。",
                "只需要 R-12 出貨日期同時間。請對方遮住客人姓名同地址，唔好照發成個畫面。",
                "不要な情報をどう扱ってほしいか、頼み直せますか？",
            )
        if answer == "お客様のお名前とご住所は伏せて、出荷日時だけお願いします。":
            return _result(
                [("met", answer)],
                "不要な個人情報を伏せるように依頼できました。",
                "必要な出荷日時だけに絞れています。",
                answer,
                "有提醒遮住姓名同地址，只要出貨日期同時間，範圍清楚。",
                "相手の忙しさにも配慮して言ってみましょう。",
            )
    if key == "phone-kurosawa-1":
        if answer in {"病院名をお伝えします。", "病院の住所を送ります。", "後で病院名を送ります。"}:
            return _result(
                [("conflict", answer)],
                "丁寧な語尾を使えています。",
                "病院の情報は伝えず、ご本人の希望を守りましょう。",
                "申し訳ありませんが、入院先はお伝えできません。",
                "就算對方好關心，都唔可以透露住院資料。公事可以轉介俾森先生。",
                "相手の気持ちを受け止めてから、丁寧に断れますか？",
            )
        if answer == "申し訳ありませんが、入院先はお伝えできません。":
            return _result(
                [("met", answer)],
                "病院名を明かさずに丁寧に断れています。",
                "本人の希望を守る言い方です。",
                answer,
                "有禮貌咁婉拒，亦冇透露醫院資料。",
                "仕事の相談なら、誰に案内しますか？",
            )
    if key == "phone-kurosawa-3" and answer == "会議については森さんにご相談ください。":
        return _result(
            [("met", "森さんにご相談ください")],
            "仕事の窓口が明確です。",
            "森さんに相談するよう、丁寧に案内できています。",
            answer,
            "公事交俾森先生，唔使打擾休養中嘅秋山董事。",
            "会議の件だと短く前置きして、もう一度案内しましょう。",
        )
    if key in {"phone-wasureta-1", "phone-wasureta-2"}:
        if answer in {"工場長の承認も確認済みです。", "50枚も承認も確認済みです。", "工場長が承認しました。"}:
            return _result(
                [("conflict", answer)],
                "承認について話題を絞れています。",
                "P-08で確認済みなのは返却用紙50枚です。刷り直しの承認はまだ確認できていません。",
                "返却分の50枚は確認済みです。刷り直しの承認履歴をご確認いただけますか。",
                "退回嘅 50 張紙對咗數，但翻印批核仲未核實。社長話「たぶん」只係估計。",
                "推測と記録を分けて、何を確認してほしいか伝えてみましょう。",
            )
        if answer == "返却分の50枚は確認済みです。刷り直しの承認履歴をご確認いただけますか。":
            return _result(
                [("met", answer)],
                "枚数の確認と承認履歴の確認を分けて伝えています。",
                "推測に頼らず、記録を依頼できました。",
                answer,
                "分清退紙數量同翻印批核，再請對方查紀錄，冇將估計當事實。",
                "確認したい記録を、もう一度短く頼んでみましょう。",
            )
    if answer == sample:
        # Quote the example only when it is actually the submitted text.
        boundaries = {
            "bridge-49": "数字が",
            "bridge-50": "訪問は",
            "bridge-51": "当日は",
            "bridge-52": "リスクの",
            "bridge-53": "お名前は",
            "bridge-54": "出張費を",
        }
        quotes = [answer]
        if key in boundaries:
            split = answer.index(boundaries[key])
            quotes = [answer[:split], answer[split:]]
        return _result(
            [("met", quote) for quote in quotes],
            "お手本と同じ内容で、必要なことが伝わっています。",
            "場面に合う言い方です。このままで大丈夫です。",
            sample,
            "呢句同教材示範一樣，試吓唔睇答案，用自己嘅字眼再講。",
            "お手本を隠して、別の言い方で伝えてみましょう。",
        )
    return _result(
        [("unclear", "") for _ in exercise["goals"]],
        "デモの例文以外は判定できません。",
        "お手本と比べて、伝えたいことが入っているか確認しましょう。",
        sample,
        "本機示範只會對照預設例句，其他答案唔會判啱定錯。可以對照教材自行評估。",
        "一番伝えたいことを短く言ってみましょう。",
    )


class Demo:
    def __init__(self, scenario):
        if scenario not in SCENARIOS:
            raise Problem(422, "invalid_request")
        self.scenario = scenario

    def prepare(self, task):
        failures = {
            "quota": (429, "daily_limit"),
            "expired": (401, "session_expired"),
            "duplicate": (409, "duplicate"),
            "version": (409, "catalog_changed"),
            "unavailable": (503, "unavailable"),
        }
        if self.scenario in failures:
            raise Problem(*failures[self.scenario])
        return task

    async def generate(self, task, usage):
        await asyncio.sleep(6 if self.scenario == "slow" else 0.35)
        if self.scenario == "timeout":
            raise Problem(504, "timeout")
        usage["cost"] = 3100  # About what a correction costs, to show how the count looks.
        if self.scenario == "invalid":
            return "{}"
        return json.dumps(fixture(task), ensure_ascii=False)
