<p align="center">
  <a href="docs/tiny-afib.mp4"><img src="docs/tiny-afib.webp" width="560" alt="Heartbeat recordings are drawn one after another. Under each one the program prints True for atrial fibrillation and False for a normal rhythm or extra beats. The video then explains the two lines of code."></a>
</p>

# An atrial fibrillation detector in 62 bytes

```python
a=(1/r[1:]-1/r[:-1])//.094
p=len({*zip(a,a[1:])})-3*a.std()>27
```

`r` is a NumPy array of 64 consecutive heartbeat intervals in seconds, about one minute of heartbeats. `p` is `True` when the rhythm looks like atrial fibrillation (AF). The 62 bytes include every constant, and the program imports nothing.

AF is a common irregular heart rhythm that raises the risk of stroke. It often comes and goes, so a short check at the doctor can miss it. A watch or a chest strap already measures the intervals that this program needs.

This is an experiment, not a medical device. Do not use it to diagnose anyone.

## How it works

1. **Measure the jumps.** `1/r` is the heart rate. The first line takes the change from each beat to the next and rounds it down to steps of 0.094 beats per second, which is 5.6 beats per minute.
2. **Count the different pairs.** `{*zip(a,a[1:])}` pairs each jump with the next one and keeps each pair once. A steady heart repeats a few pairs. In AF the next jump is hard to predict, so most pairs are new.
3. **Subtract the size of the jumps.** Extra beats also break the rhythm, but they make large jumps that repeat. Three times the standard deviation is a large penalty for them and a small one for AF.

The three examples in the video show why step 3 matters:

| Rhythm | Different pairs | After the penalty | Above 27 |
| --- | ---: | ---: | --- |
| Normal | 8 | 4 | No |
| AF | 57 | 38 | Yes |
| Extra beats | 30 | -5 | No |

## Results

Each window is 64 intervals. A window counts as AF when the annotators of the database marked more than half of its beats as AF. No window was removed for noise.

The code was frozen before it saw these two databases:

| Database | Recordings | Windows | AF found (sensitivity) | Non-AF cleared (specificity) |
| --- | ---: | ---: | ---: | ---: |
| [SHDB-AF](https://physionet.org/content/shdb-af/1.0.1/), patients in Japan | 98 | 161,668 | 88.8% | 95.3% |
| [NSR2DB](https://physionet.org/content/nsr2db/1.0.0/), people in normal rhythm | 54 | 90,450 | no AF | 99.7% |

The balanced accuracy on SHDB-AF is 92.0%. If you resample the recordings, the 95% interval is 88.0% to 95.7%.

These four databases were used to choose the formula and its constants, so their numbers are optimistic:

| Database | Recordings | Windows | Sensitivity | Specificity |
| --- | ---: | ---: | ---: | ---: |
| [LTAFDB](https://physionet.org/content/ltafdb/1.0.0/) | 84 | 140,525 | 97.4% | 95.5% |
| [AFDB](https://physionet.org/content/afdb/1.0.0/) | 25 | 19,074 | 97.4% | 98.4% |
| [NSRDB](https://physionet.org/content/nsrdb/1.0.0/) | 18 | 27,016 | no AF | 99.7% |
| [MITDB](https://physionet.org/content/mitdb/1.0.0/) | 48 | 1,687 | 100% | 92.7% |

For scale, the authors of SHDB-AF report an F1 score of 0.92 for ArNet2, a deep network that reads the same kind of input. This program gets 0.87. My windows differ from theirs, so the two numbers are not an exact comparison.

## Where it fails

- **Atrial flutter.** The program flags 49% of the flutter windows in SHDB-AF as AF. Flutter counts as non-AF here.
- **AF with a steadier pulse.** Three of the 98 SHDB-AF recordings hold 61% of the missed windows. Among the 66 recordings with at least 10 AF windows, the median sensitivity is 99.1%.
- **Extra beats without a pattern.** Frequent extra beats at irregular places still cause false alarms. In MITDB, 77 of the 110 false alarms have at least 10 premature ventricular beats in the window.

## Run the evaluation

You need [uv](https://docs.astral.sh/uv/). The script downloads about 120 MB of annotations on the first run.

```sh
uv run evaluate.py ltafdb afdb nsrdb mitdb shdb-af nsr2db
```

To try the detector on your own intervals, run this next to `afib.py`:

```python
import numpy as np

scope = {"r": np.array(intervals_in_seconds)}  # 64 values
exec(open("afib.py").read(), scope)
print(scope["p"])
```

## How it was found

Miles Cranmer's [154-byte MNIST classifier](https://x.com/MilesCranmer/status/2137236204248764563) gave me the idea. GPT-6.3 Astra searched for the formula on the four development databases. The rule was fixed in advance: take the shortest program within half a point of the best one under 154 bytes. The best one had 149 bytes and scored 97.9% on the development data. This one scores 97.4%. Claude Opus 5.6 designed the test, ran the two unseen databases, and made the video.

The video is drawn from real recordings by the code in [`video/`](video/). To render it again, install Chromium and FFmpeg, then run `npm install` and `npm run render` in that folder.

## Data and license

The code is under the [MIT license](LICENSE). The recordings come from [PhysioNet](https://physionet.org/) and keep their own licenses. `video/clips.json` and the video contain excerpts of the MIT-BIH Arrhythmia Database (Moody and Mark, 2001) under the [Open Data Commons Attribution License](https://physionet.org/content/mitdb/view-license/1.0.0/).
