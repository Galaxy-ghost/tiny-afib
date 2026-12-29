# /// script
# requires-python = "==3.12.*"
# dependencies = ["numpy>=2,<3", "wfdb>=7.1,<8"]
# ///

import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import numpy as np
import wfdb

ROOT = Path(__file__).parent
DATABASES = {
    # Name: (version, Hz, beats, rhythms, records with the required annotations)
    "ltafdb": ("1.0.0", 128, "atr", "atr", """
        00 01 03 05 06 07 08 10 100 101 102 103 104 105 11 110 111 112 113 114
        115 116 117 118 119 12 120 121 122 13 15 16 17 18 19 20 200 201 202 203
        204 205 206 207 208 21 22 23 24 25 26 28 30 32 33 34 35 37 38 39 42 43
        44 45 47 48 49 51 53 54 55 56 58 60 62 64 65 68 69 70 71 72 74 75"""),
    "afdb": ("1.0.0", 250, "qrs", "atr", """
        00735 03665 04015 04043 04048 04126 04746 04908 04936 05091 05121 05261
        06426 06453 06995 07162 07859 07879 07910 08215 08219 08378 08405 08434 08455"""),
    "nsrdb": ("1.0.0", 128, "atr", None, """
        16265 16272 16273 16420 16483 16539 16773 16786 16795
        17052 17453 18177 18184 19088 19090 19093 19140 19830"""),
    "mitdb": ("1.0.0", 360, "atr", "atr", """
        100 101 102 103 104 105 106 107 108 109 111 112 113 114 115 116
        117 118 119 121 122 123 124 200 201 202 203 205 207 208 209 210
        212 213 214 215 217 219 220 221 222 223 228 230 231 232 233 234"""),
    "shdb-af": ("1.0.1", 200, "qrs", "atr", """
        001 002 003 004 005 006 007 008 009 010 011 012 013 014 015 017 018 019
        020 021 022 023 024 025 026 027 028 029 031 032 033 034 035 036 037 038
        039 040 041 042 043 045 046 047 048 049 050 051 052 054 055 056 062 064
        065 070 071 073 077 084 086 102 103 105 106 107 108 109 110 111 112 113
        114 115 116 117 118 122 124 125 126 127 128 129 130 131 132 133 134 135
        136 137 138 139 140 141 142 143"""),
    "nsr2db": ("1.0.0", 128, "ecg", None, """
        nsr001 nsr002 nsr003 nsr004 nsr005 nsr006 nsr007 nsr008 nsr009 nsr010
        nsr011 nsr012 nsr013 nsr014 nsr015 nsr016 nsr017 nsr018 nsr019 nsr020
        nsr021 nsr022 nsr023 nsr024 nsr025 nsr026 nsr027 nsr028 nsr029 nsr030
        nsr031 nsr032 nsr033 nsr034 nsr035 nsr036 nsr037 nsr038 nsr039 nsr040
        nsr041 nsr042 nsr043 nsr044 nsr045 nsr046 nsr047 nsr048 nsr049 nsr050
        nsr051 nsr052 nsr053 nsr054"""),
}
DEVELOPMENT = ("ltafdb", "afdb", "nsrdb", "mitdb")
BEAT_CODES = [*range(1, 14), 25, 34, 35, 38, 41]


def download(name, version, filename):
    path = ROOT / "data" / name / filename
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(f"https://physionet.org/files/{name}/{version}/{filename}", timeout=60) as response:
        data = response.read()
    if not data.endswith(b"\0\0"):
        raise ValueError(f"Incomplete WFDB annotation file: {filename}")
    with TemporaryDirectory(dir=path.parent) as folder:
        temp = Path(folder) / path.name
        temp.write_bytes(data)
        temp.replace(path)


def windows(path, hz, beats, rhythm):
    ann = wfdb.read_annotations(path, annotator=beats, label_fields="label_store")
    samples = ann.sample[np.isin(ann.label_store, BEAT_CODES)]
    size = (len(samples) - 1) // 64 * 64
    rr = np.diff(samples[:size + 1]).reshape(-1, 64) / hz
    if not rhythm:
        return rr, np.zeros(len(rr), dtype=bool)
    if rhythm != beats:
        ann = wfdb.read_annotations(path, annotator=rhythm)
    times, states = [], [False]
    for t, note in zip(ann.sample, ann.aux_note):
        if note.startswith("("):
            times.append(t)
            states.append(note.rstrip("\0") == "(AFIB")
    # Each RR interval takes the rhythm at its ending beat, including changes on that beat.
    index = np.searchsorted(times, samples[1:size + 1], side="right")
    af = np.asarray(states)[index].reshape(-1, 64).sum(axis=1) > 32
    return rr, af


def evaluate(name, code):
    version, hz, beats, rhythm, listing = DATABASES[name]
    records = listing.split()
    files = [f"{rec}.{ext}" for rec in records for ext in {beats, rhythm} if ext]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda f: download(name, version, f), files))

    counts = np.zeros((2, 2), dtype=int)
    for rec in records:
        rr, af = windows(ROOT / "data" / name / rec, hz, beats, rhythm)
        for r, label in zip(rr, af):
            scope = {"r": r}
            # Duplicate detections in shdb-af give a few intervals of zero.
            with np.errstate(divide="ignore", invalid="ignore"):
                exec(code, scope)
            counts[int(label), int(bool(scope["p"]))] += 1
    (tn, fp), (fn, tp) = counts
    sensitivity = tp / (tp + fn) if tp + fn else np.nan
    specificity = tn / (tn + fp) if tn + fp else np.nan
    balanced = (sensitivity + specificity) / 2
    print(
        f"{name:8} {len(records):7} {counts.sum():8} {tp + fn:8}"
        f" {sensitivity:11.6f} {specificity:11.6f} {balanced:12.6f}"
    )
    return sensitivity, specificity


if __name__ == "__main__":
    source = (ROOT / "afib.py").read_bytes()
    print(f"afib.py: {len(source.removesuffix(b'\n'))} bytes")
    code = compile(source, "afib.py", "exec")
    print("Database Records  Windows       AF Sensitivity Specificity Balanced acc")
    results = {name: evaluate(name, code) for name in sys.argv[1:] or DEVELOPMENT}
    if all(name in results for name in DEVELOPMENT):
        score = np.nanmean([results[name] for name in DEVELOPMENT], axis=0).mean()
        print(f"Development score: {score:.8f}")
