"""Offline course authoring only. Synthesize first-party examples with VOICEVOX Nemo.
Every displayed reading has to match the actual synthesized moras. Run with the
same VOICEVOX_RUNTIME / VOICEVOX_DICT environment as narration.py.
"""

import hashlib
import itertools
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TRAVEL = ROOT / "travel"
sys.path.insert(0, str(ROOT / "scripts"))
import pyopenjtalk
from voice import WORD, moras, romaji, sound
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

base = Path(os.environ["VOICEVOX_RUNTIME"])
rt = Onnxruntime.load_once(filename=str(next(base.glob("voicevox_onnxruntime*/lib/*.so.*"))))
jt = OpenJtalk(str(Path(os.environ.get("VOICEVOX_DICT", base / "lib/pyopenjtalk/dictionary"))))
synth = Synthesizer(rt, jt, acceleration_mode="CPU", cpu_num_threads=2)
with VoiceModelFile.open(str(base / "n0.vvm")) as model:
    synth.load_voice_model(model)
manifest = TRAVEL / "scripts/school.json"
out = TRAVEL / "public/audio"
lines = "import {schoolAudio as rows} from './src/school/course.js'"
if "--words" in sys.argv:
    lines = "import {wordAudio as rows} from './src/school/lexicon.js'"
items = json.loads(
    subprocess.check_output(
        ["node", "--input-type=module", "-e", lines + ";console.log(JSON.stringify(rows))"], cwd=TRAVEL
    )
)
done = json.loads(manifest.read_text()) if manifest.exists() else {}


def strict(units):
    return [u if u in ("ハ", "ヘ") else v for u, v in zip(units, sound(units), strict=True)]


def expected(raw):
    # Only particles outside annotated kanji get a non-lexical pronunciation.
    lexical = WORD.sub(lambda m: m[2].replace("は", "ハ").replace("へ", "ヘ"), raw)
    lexical = re.sub(
        "は(?!い[、。]|ず|っきり|じめ|ぐれ|がき|かり|やく|さみ)",
        "わ",
        lexical.replace("もはや", "もハや").replace("おはよう", "おハよう").replace("やはり", "やハり"),
    )
    return strict(moras(lexical.replace("へ", "え")))


# Help the dictionary choose the intended contextual reading and pitch.
manual = {}
latin_overrides = {}


def spaced(reading, spoken, units, fallback):
    # Use word boundaries only when the front end agrees with the voice.
    # Preserve kana spelling of long vowels and actual particle readings.
    sequence = pyopenjtalk.run_frontend(spoken)
    if sum(token["mora_size"] for token in sequence) != len(units):
        return fallback
    phrases = []
    offset = 0
    prefix = False
    for token in sequence:
        size = token["mora_size"]
        if not size:
            continue
        part = units[offset : offset + size]
        offset += size
        if phrases and (
            prefix
            or token["pos_group1"] == "接尾"
            or (token["pos"] == "助動詞" and token["string"] not in {"です", "だ", "でしょう"})
            or token["string"] in {"て", "で"}
            and token["pos_group1"] == "接続助詞"
            or phrases[-1][-1] == "ッ"
            or part[0] == "ー"
        ):
            phrases[-1].extend(part)
        else:
            phrases.append(part)
        prefix = token["pos"] == "接頭詞"
    return phrases


def school_romaji(printed, phrases):
    """Mark syllabic n before vowels and y without altering the older travel readings."""
    letters = moras(printed)
    result = []
    offset = 0
    for group in phrases:
        cores = letters[offset : offset + len(group)]
        offset += len(group)
        edges = (
            [0]
            + [i for i, c in enumerate(cores) if i and cores[i - 1] == "ン" and c in "アイウエオヤユヨ"]
            + [len(group)]
        )
        tokens = []
        for start, end in itertools.pairwise(edges):
            query = {"accent_phrases": [{"moras": [{"text": u} for u in group[start:end]]}]}
            tokens.append(romaji("".join(cores[start:end]), query))
        result.append("'".join(tokens))
    return " ".join(result)


def prepare(item):
    raw, key, level = item["jp"].replace("／", ""), item["key"], item["level"]
    who = key[4]
    speaker = {"w": 10005, "e": 10003, "g": 10003}.get(who, 10000 + sum(map(ord, key)) % 9)
    if who == "q" and speaker == 10003:
        speaker = 10001
    if key.startswith("h") and "prop" in item:
        speaker = [10002, 10004, 10003][item["prop"]]
    if key.startswith("b") and who != "g":
        speaker = {"N5": 10002, "N4": 10001, "N3": 10004, "N2": 10006, "N1": 10007}[level]
    pace = 0.91 if who == "w" else {"N5": 0.88, "N4": 0.94, "N3": 0.975, "N2": 1, "N1": 1.015}[level]
    printed = WORD.sub(r"\2", raw)
    if re.search("[一-龥々()0-9]", printed):
        raise ValueError("missing ruby: " + raw)
    wanted = expected(raw)
    matches = list(WORD.finditer(raw))
    for use in [set()] + [{n} for n in range(len(matches))] + [set(range(len(matches)))]:
        pos = 0
        spoken = ""
        for n, match in enumerate(matches):
            spoken += raw[pos : match.start()] + match[2 if n in use else 1]
            pos = match.end()
        spoken = manual.get(key, spoken + raw[pos:])
        spoken = re.sub("(です|ます|しょう|ません|でしょう)か。$", r"\1か？", spoken)
        q = synth.create_audio_query(spoken, speaker)
        chunks = [[m.text for m in phrase.moras] for phrase in q.accent_phrases]
        units = [u for part in chunks for u in part]
        if strict(units) != wanted:
            continue
        phrases = []
        for part in chunks:
            if phrases and (phrases[-1][-1] == "ッ" or part[0] == "ー"):
                phrases[-1].extend(part)
            else:
                phrases.append(part)
        if who != "w":
            phrases = spaced(printed, spoken, units, phrases)
        latin = school_romaji(printed, [units] if who == "w" else phrases)
        latin = latin_overrides.get(key, latin)
        if who == "w":
            latin = latin.replace(" ", "")
        q.speed_scale = pace
        q.intonation_scale = 1.025
        q.pre_phoneme_length = 0.10
        q.post_phoneme_length = 0.19
        return spoken, speaker, q, "".join(units), latin
    raise ValueError(f"{raw} expected {''.join(wanted)} got {''.join(strict(units))}")


failed = 0
for i, item in enumerate(items):
    key = item["key"]
    path = out / (key + ".mp3")
    try:
        text, speaker, q, heard, latin = prepare(item)
    except ValueError as e:
        failed += 1
        print("CHECK", key, e, flush=True)
        continue
    digest = hashlib.sha256(
        f"{speaker}|{q.speed_scale}|{text}|{q.intonation_scale}|{heard}".encode()
    ).hexdigest()[:16]
    if "--audit" in sys.argv:
        print(key, text, heard, latin, flush=True)
        continue
    prev = done.get(key, {})
    if (
        prev.get("source") != digest
        or not path.exists()
        or prev.get("mp3") != hashlib.sha256(path.read_bytes()).hexdigest()
    ):
        stream = synth.synthesis(q, speaker, enable_interrogative_upspeak=True)
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-i",
                "pipe:0",
                "-af",
                "highpass=f=65,acompressor=threshold=0.18:ratio=2:attack=10:release=120,loudnorm=I=-17:TP=-1.7:LRA=9",
                "-ar",
                "24000",
                "-b:a",
                "64k",
                "-y",
                str(path),
            ],
            input=stream,
            check=True,
        )
        print(i, key, text, heard, latin, flush=True)
    done[key] = {
        "source": digest,
        "jp": item["jp"],
        "speaker": speaker,
        "kana": heard,
        "latin": latin,
        "mp3": hashlib.sha256(path.read_bytes()).hexdigest(),
    }
    if i % 10 == 9:
        manifest.write_text(json.dumps(done, ensure_ascii=False, indent=1) + "\n")

print("checked", len(items), "errors", failed)
if "--audit" not in sys.argv:
    manifest.write_text(json.dumps(done, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    if not failed and "--words" not in sys.argv:
        (TRAVEL / "src/school/latin.js").write_text(
            "export default "
            + json.dumps(
                {row["key"]: done[row["key"]]["latin"] for row in items}, ensure_ascii=False, indent=1
            )
            + "\n"
        )
sys.exit(int(bool(failed)))
