# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2", "wfdb>=4"]
# ///
"""Cut 64-interval clips out of MIT-BIH recordings for the video."""
import json
import sys
from pathlib import Path

import numpy as np
import wfdb

RATE = 360
STEP = 3
BEATS = set("NLRBAaJSVrFejnE/fQ?")
CLIPS = [
    ("219", 1, "atrial fibrillation (AF)"),
    ("100", 5, "normal rhythm"),
    ("221", 7, "atrial fibrillation (AF)"),
    ("106", 20, "extra beats, no AF"),
]


def cut(source: Path, record: str, block: int, label: str) -> dict:
    notes = wfdb.rdann(str(source / record), "atr")
    peaks = notes.sample[[symbol in BEATS for symbol in notes.symbol]]
    peaks = peaks[block * 64 : block * 64 + 65]
    margin = RATE // 4
    start, stop = peaks[0] - margin, peaks[-1] + margin
    signal = wfdb.rdrecord(str(source / record), sampfrom=start, sampto=stop, channels=[0]).p_signal[:, 0]
    wave = signal[: len(signal) // STEP * STEP].reshape(-1, STEP)
    extreme = np.abs(wave - np.median(signal)).argmax(1)
    wave = wave[np.arange(len(wave)), extreme]
    return {
        "record": record,
        "label": label,
        "rate": RATE / STEP,
        "wave": np.round(wave - np.median(wave), 3).tolist(),
        "peaks": np.round((peaks - start) / RATE, 4).tolist(),
        "r": np.round(np.diff(peaks) / RATE, 6).tolist(),
    }


source, program, target = map(Path, sys.argv[1:])
clips = [cut(source, *clip) for clip in CLIPS]
for clip in clips:
    scope = {"r": np.array(clip["r"])}
    exec(program.read_text(), scope)
    clip["a"] = scope["a"].astype(int).tolist()
    clip["spread"] = float(scope["a"].std())
    clip["p"] = bool(scope["p"])
    print(clip["record"], clip["label"], clip["p"], min(clip["a"]), max(clip["a"]))
target.write_text(json.dumps(clips))
