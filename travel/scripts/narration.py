"""Travel voice pipeline. Run with the existing VOICEVOX Nemo Core libraries.
VOICEVOX_RUNTIME = directory containing Open JTalk dictionary, VOICEVOX ONNX runtime and n0.vvm.
The synthesized mora sequence must match the lesson ruby. Never upload any player data.
"""

import hashlib, sys, os, re, subprocess, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TRAVEL = ROOT / "travel"
sys.path.insert(0, str(ROOT / "scripts"))
from voice import WORD, sound, moras, romaji
from voicevox_core.blocking import Synthesizer, VoiceModelFile, Onnxruntime, OpenJtalk

base = Path(os.environ["VOICEVOX_RUNTIME"])
o = Onnxruntime.load_once(filename=str(next(base.glob("voicevox_onnxruntime*/lib/*.so.*"))))
jt = OpenJtalk(str(Path(os.environ.get("VOICEVOX_DICT", base / "lib/pyopenjtalk/dictionary"))))
s = Synthesizer(o, jt, acceleration_mode="CPU", cpu_num_threads=2)
with VoiceModelFile.open(str(base / "n0.vvm")) as m:
    s.load_voice_model(m)
out = TRAVEL / "public/audio"
out.mkdir(exist_ok=True, parents=True)
scene = sys.argv[1]
expr = "raw" if scene == "pocket" else "voiceList(parse(raw))"
items = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            f"import raw from './src/data/{scene}.js';import {{parse,voiceList}} from './src/data/parse.js'; console.log(JSON.stringify({expr}))",
        ],
        cwd=TRAVEL,
    )
)
manifest = TRAVEL / "scripts" / f"{scene}.json"
done = json.loads(manifest.read_text()) if manifest.exists() else {}
guides = {}
for row in (TRAVEL / "scripts" / "phrasing.txt").read_text().splitlines():
    if row.startswith("#") or not row:
        continue
    id, words = row.split(" ", 1)
    endings = [""] if id.startswith("p") else ["p", "0", "1", "2", "3", "q", "w0", "w1", "k"]
    for suffix, line in zip(endings, words.split("|"), strict=True):
        if id + suffix in guides:
            raise ValueError(f"Duplicate {id + suffix}")
        guides[id + suffix] = line
manual = {
    "t131": "ヒトハコずつ、袋は無しでお願いします。",
    "p042v": "一度外に出ても、またハイれますか？",
}


def strict_units(units):
    # Do not treat ハ/ワ or ヘ/エ as interchangeable inside words.
    regular = sound(units)
    return [m if m in ("ハ", "ヘ") else norm for m, norm in zip(units, regular, strict=True)]


def guided_moras(text):
    # Ruby is already phonetic. In the lesson text は and へ outside ruby are
    # particles except for the standalone はい and the listed lexical uses.
    lexical = WORD.sub(lambda m: m[2].replace("は", "ハ").replace("へ", "ヘ"), text)
    return moras(re.sub(r"は(?!い[、。]|ず|ぐれ)", "わ", lexical).replace("へ", "え"))


def prepare(item):
    raw, key = item["jp"], item["key"]
    speaker = 10003 if key[-1] in "13" and key[-2] != "w" else 10005
    if key[-1] in "02" and key[-2] != "w":
        speaker = 10000 + [5, 1, 7, 4, 2, 6, 0, 8][sum(ord(c) for c in item["host"] + key[:3]) % 8]
    pace = (
        {"N5": 0.885, "N4": 0.945, "N3": 0.978}.get(item["level"], 1.01)
        if key[-1] in "0123" and key[-2] != "w"
        else 0.925
    )
    if scene == "pocket":
        speaker, pace = 10003, 0.925
    printed = WORD.sub(r"\2", raw)
    if re.search("[一-龥々()0-9]", printed):
        raise ValueError(f"missing ruby: {raw} {printed}")
    expected = strict_units(guided_moras(raw))
    matches = list(WORD.finditer(raw))
    for chosen in [set()] + [{j} for j in range(len(matches))] + [set(range(len(matches)))]:
        spoken, idx = "", 0
        for j, m in enumerate(matches):
            spoken += raw[idx : m.start()] + m[2 if j in chosen else 1]
            idx = m.end()
        spoken += raw[idx:]
        spoken = manual.get(key, spoken)
        spoken = (
            re.sub("か。$", "か？", spoken)
            if re.search(r"(ですか|ますか|ましょうか|でしょうか|ませんか)。$", spoken)
            else spoken
        )
        q = s.create_audio_query(spoken, speaker)
        heard = [m.text for phrase in q.accent_phrases for m in phrase.moras]
        if strict_units(heard) == expected:
            # A sokuon can straddle accent phrases. Check spelling before adding word spaces.
            reading = romaji(printed, {"accent_phrases": [dict(moras=[dict(text=m) for m in heard])]})
            if key == "t18k":
                reading = "roopuwei"
            guide = guides[key]
            if re.sub(r"[^a-z]", "", guide.lower()) != reading:
                raise ValueError(f"Check romanization for {key}: {guide} versus {reading}")
            q.speed_scale = pace
            q.pre_phoneme_length = 0.1
            q.post_phoneme_length = 0.19
            q.intonation_scale = 1.025
            return spoken, speaker, q, guide, "".join(heard)
    raise ValueError(f"{raw} expected {''.join(expected)} got {''.join(strict_units(heard))}")


failed = 0
for item in items:
    key = item["key"]
    try:
        spoken, speaker, q, latin, heard = prepare(item)
    except ValueError as err:
        print("CHECK", key, err, flush=True)
        failed += 1
        continue
    path = out / f"{key}.mp3"
    digest = hashlib.sha256(
        f"{speaker}|{q.speed_scale}|{spoken}|{q.intonation_scale}".encode()
    ).hexdigest()[:16]
    if "--audit" in sys.argv:
        print(key, spoken, heard, latin, flush=True)
        continue
    if done.get(key, {}).get("source") != digest or not path.exists():
        raw = s.synthesis(q, speaker, enable_interrogative_upspeak=True)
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
            input=raw,
            check=True,
        )
        print(key, spoken, heard, flush=True)
    done[key] = dict(
        source=digest,
        jp=item["jp"],
        speaker=speaker,
        kana=heard,
        latin=latin,
        mp3=hashlib.sha256(path.read_bytes()).hexdigest(),
    )
    manifest.write_text(json.dumps(done, ensure_ascii=False, indent=1) + "\n")
print("checked", len(items), "errors", failed)
if "--audit" not in sys.argv and not failed:
    (TRAVEL / "src/data" / f"{scene}-latin.js").write_text(
        "export default "
        + json.dumps(
            {item["key"]: done[item["key"]]["latin"] for item in items}, ensure_ascii=False, indent=1
        )
        + "\n"
    )
sys.exit(int(bool(failed)))
