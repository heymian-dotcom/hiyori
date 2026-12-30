"""Decode each playable phrase; verify non-empty, non-silent speech without sending sound anywhere."""

from array import array
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import math
import subprocess
import sys

audio = Path(__file__).resolve().parents[1] / "public/audio"


def check(path):
    proc = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-xerror",
            "-threads",
            "1",
            "-i",
            str(path),
            "-ac",
            "1",
            "-ar",
            "24000",
            "-f",
            "s16le",
            "-",
        ],
        stdout=subprocess.PIPE,
        check=True,
    )
    series = array("h", proc.stdout)
    if sys.byteorder == "big":
        series.byteswap()
    duration = len(series) / 24000
    if duration < 0.18 or duration > 28:
        raise ValueError((path.name, "duration", duration))
    peak = max(map(abs, series))
    if peak < 1000:
        raise ValueError((path.name, "peak", peak))
    rms = 20 * math.log10(math.sqrt(sum(v * v for v in series) / len(series)) / 32768)
    if rms < -47:
        raise ValueError((path.name, "signal", rms))
    return duration, peak, rms


if __name__ == "__main__":
    files = sorted(audio.glob("*.mp3"))
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(check, files))
    times, peaks, rms = zip(*results)
    print(
        f"{len(files)} files decoded. Total {sum(times):.1f}s. Duration {min(times):.2f}–{max(times):.2f}s. RMS {min(rms):.1f}–{max(rms):.1f} dBFS. Peak {max(peaks)}/32768."
    )
