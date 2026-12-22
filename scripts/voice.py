"""Record the step-by-step lessons and the kana table with VOICEVOX Nemo.

Start the official engine locally, then:  python scripts/voice.py http://127.0.0.1:50121
Only lines whose text or voice changed are recorded again (see scripts/voice.json).

Every line is checked first: the engine's own reading must equal the reading
printed in the lesson. If it differs, the word is sent as kana. A line that
still differs stops the run, so a learner never hears something else than they read.
"""

import hashlib
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/voice"
MANIFEST = ROOT / "scripts/voice.json"
LEARNER = 10003
PARTNERS = {"f": [10005, 10007, 10004, 10008, 10006], "m": [10001, 10000, 10002]}
PACE = {"N5": 0.88, "N4": 0.94}
SOURCE = """
import { core } from './src/core/index.js'
import { kanaSets } from './src/kana.js'
const lines = []
for (const l of core) {
  const add = (id, text, who) => lines.push({ id: l.number + '-' + id, text, who, level: l.level, voice: l.voice, role: l.role })
  l.words.forEach((w, i) => add('w' + i, w[0], 'me'))
  l.point.examples.forEach((e, i) => add('e' + i, e[0], 'me'))
  l.turns.forEach((t, i) => {
    add(i + 'q', t.prompt, 'partner')
    add(i + 'a', t.reply, 'me')
    add(i + 'b', t.blank.text.replace('＿', t.blank.options[0]), 'me')
  })
}
for (const s of kanaSets.k) for (const l of s.letters) lines.push({ id: 'kana-' + l.sound, text: l.kana, who: 'kana', level: 'N5' })
console.log(JSON.stringify(lines))
"""
WORD = re.compile(r"([一-龥々]+)\(([ぁ-んー]+)\)")
SMALL = "ャュョァィゥェォ"
ROWS = {
    "ア": "アカサタナハマヤラワガザダバパャァ",
    "イ": "イキシチニヒミリギジヂビピィ",
    "ウ": "ウクスツヌフムユルグズヅブプュゥヴ",
    "エ": "エケセテネヘメレゲゼデベペェ",
    "オ": "オコソトノホモヨロヲゴゾドボポョォ",
}
VOWEL = {c: v for v, row in ROWS.items() for c in row}
BASE = dict(
    zip(
        "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴ",
        "a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo "
        "ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po vu".split(),
        strict=True,
    )
)
opener = build_opener(ProxyHandler({}))


def post(url, data=None):
    request = Request(url, data=data or b"", headers={"Content-Type": "application/json"}, method="POST")
    with opener.open(request, timeout=90) as response:
        return response.read()


def katakana(text):
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in text)


def moras(kana):
    return re.findall(rf"[ァ-ヴー][{SMALL}]?", katakana(kana))


def sound(units):
    """One spelling for each sound: long vowels, particles and voiced doubles."""
    out = []
    for unit in units:
        last = out[-1] if out else ""
        vowel = VOWEL.get(last[-1:], "")
        if unit == "ー":
            unit = vowel or unit
        unit = {"ヲ": "オ", "ヂ": "ジ", "ヅ": "ズ", "ハ": "ワ", "ヘ": "エ"}.get(unit, unit)
        if (unit == "ウ" and vowel == "オ") or (unit == "イ" and vowel == "エ"):
            unit = vowel
        out.append(unit)
    return out


def romaji(kana, query):
    """Spell the printed kana. The engine tells particles and phrase breaks apart."""
    units, words, i = moras(kana), [], 0
    for phrase in query["accent_phrases"]:
        word = ""
        for mora in phrase["moras"]:
            unit, spoken = units[i], mora["text"]
            i += 1
            if unit == "ッ":
                word += "*"
                continue
            if unit == "ー":
                word += word[-1:]
                continue
            if unit == "ハ" and spoken == "ワ":
                text = "wa"
            elif unit == "ヘ" and spoken == "エ":
                text = "e"
            else:
                text = BASE.get(unit[0], "")
                if len(unit) > 1:
                    tail = BASE.get(chr(ord(unit[1]) + 1), "")
                    if unit[1] in "ャュョ":
                        text = text[:-1] + (tail[1:] if text[:-1] in ("sh", "ch", "j") else tail)
                    else:
                        text = text[:-1] + tail
            if word.endswith("*"):
                word = word[:-1] + ("t" if text.startswith("ch") else text[:1])
            word += text
        words.append(word.replace("*", "") + ("," if phrase.get("pause_mora") else ""))
    return " ".join(words)


def prepare(line, engine):
    text = line["text"].replace(" ", "")
    speaker = LEARNER
    if line["who"] == "partner":
        pool = PARTNERS[line["voice"]]
        speaker = pool[sum(map(ord, line["role"])) % len(pool)]
    elif line["who"] == "kana":
        speaker = 10005
    printed = WORD.sub(r"\2", text)
    expected = sound(moras(printed))

    def ask(spoken):
        query = json.loads(post(f"{engine}/audio_query?speaker={speaker}&text={quote(spoken)}"))
        return query, sound([m["text"] for p in query["accent_phrases"] for m in p["moras"]])

    words = list(WORD.finditer(text))
    # Kanji first for natural intonation, then kana for one word, then for all.
    attempts = [set()] + [{i} for i in range(len(words))] + [set(range(len(words)))]
    heard = None
    for chosen in attempts:
        spoken, end = "", 0
        for i, match in enumerate(words):
            spoken += text[end : match.start()] + match[2 if i in chosen else 1]
            end = match.end()
        spoken += text[end:]
        query, heard = ask(spoken)
        if heard == expected:
            query["speedScale"] = PACE.get(line["level"], 1.0)
            query["prePhonemeLength"] = query["postPhonemeLength"] = 0.12
            query["outputSamplingRate"] = 24000
            return speaker, spoken, query, romaji(printed, query) if line["level"] in PACE else ""
    raise ValueError(f"{line['id']} {text}\n  printed {''.join(expected)}\n  engine  {''.join(heard)}")


def record(line, engine, done):
    try:
        speaker, spoken, query, latin = prepare(line, engine)
    except ValueError as problem:
        return line["id"], None, "", str(problem)
    key = hashlib.sha256(f"{speaker}|{query['speedScale']}|{spoken}".encode()).hexdigest()[:12]
    target = OUT / f"{line['id']}.mp3"
    if done.get(line["id"]) != key or not target.exists():
        wav = post(f"{engine}/synthesis?speaker={speaker}", json.dumps(query).encode())
        with tempfile.NamedTemporaryFile(suffix=".wav") as file:
            file.write(wav)
            file.flush()
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error", "-i", file.name]
                + ["-ac", "1", "-codec:a", "libmp3lame", "-b:a", "48k", str(target)],
                check=True,
            )
    return line["id"], key, latin, ""


def main():
    engine = sys.argv[1].rstrip("/")
    lines = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", SOURCE], cwd=ROOT))
    done = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(lambda line: record(line, engine, done), lines))
    problems = [r[3] for r in results if r[3]]
    MANIFEST.write_text(json.dumps({r[0]: r[1] for r in results if r[1]}, indent=0) + "\n")
    latin = {r[0]: r[2] for r in results if r[2] and not r[0].startswith("kana-")}
    (ROOT / "src/romaji.js").write_text(
        "// Generated by scripts/voice.py.\nexport const romaji = " + json.dumps(latin, indent=0) + "\n"
    )
    print(len(results) - len(problems), "clips ready")
    if problems:
        sys.exit("\n".join(problems))


if __name__ == "__main__":
    main()
