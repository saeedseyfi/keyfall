# Microphone benchmark

Runs Keyfall's pitch detector (`src/lib/input/pitch.ts`) and the rule that decides which heard keys the practice screen judges (`src/lib/practice/listening.ts`) on real piano recordings, and scores what a player would be told.

## Running it

```sh
npm run bench:fetch   # once: downloads the recordings to bench/data/ (about 200 MB)
npm run bench         # the test set: every recording, in every condition
```

Options, after `npm run bench --`:

| Option | Effect |
| --- | --- |
| `--set tune` | The recordings the settings were chosen on, in place of the test set |
| `--only songs,iowa` | Only these sources: `maestro`, `songs`, `iowa` |
| `--conditions clean` | Only these conditions: `clean`, `quiet room`, `noisy room` |
| `--preset baseline` | The detector and the rule as they were before the benchmark |
| `--tuning '{"sureShare":0.5}'` | Detector settings over the defaults (`DetectorTuning` in pitch.ts), and `sensitivity` |
| `--label name` | Names the result file |

A run uses every core, prints a report and writes `bench/results/<label>.json`. Behind a proxy, set `NODE_USE_ENV_PROXY=1` for the download.

## Recordings

| Source | Used | Licence |
| --- | --- | --- |
| [MAESTRO v3.0.0](https://magenta.tensorflow.org/datasets/maestro) | The first minute of 24 performances from the International Piano-e-Competition on Yamaha Disklaviers, with the MIDI the instruments recorded | CC BY-NC-SA 4.0 |
| [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html) | Every key of a Steinway model B from C2 to C7, at pp, mf and ff | Free for any project, without restrictions |
| [DEMAND](https://zenodo.org/records/1227121) | Five minutes of noise recorded in a living room | CC BY 4.0 on the Zenodo record, CC BY-SA 3.0 in its description |

`npm run bench:fetch` downloads them into `bench/data/`, which git ignores.

## Method

Three sources:

- **Keyfall's songs**: the 20 library songs and the course's 15 exercises, at their written tempo, built from the Iowa piano's mf notes. Each chord is struck about 20 ms off the beat, each note between 6 dB softer and 3 dB louder, and the damper falls just before the note's written end.
- **MAESTRO performances**: concert repertoire, far denser than anything in the course.
- **Iowa single notes**: each key at each dynamic on its own.

Each runs clean, in a quiet room (living-room noise 30 dB below the music) and in a noisy room (15 dB below).

For the songs and the performances:

- **Play mode**: a practice session in Play mode follows the recording, and every key the detector reports goes through the practice screen's rule. About one note in ten is changed in the score to a key a semitone or a tone from the one played, so that the recording plays it wrong.
- **Wait mode**: the same in Wait mode. The recording does not wait, so a chord it has moved past is given up, and a later detection of that chord stands for what the app, waiting, would have judged.
- **Free play**: the detector expecting nothing, scored as note transcription. A reported key matches a played one when their onsets are within 50 ms.

For each single note: waiting for it (heard within a second, and how soon), expecting nothing (the key reported first), and expecting a key a semitone or an octave away (whether that key was credited, and whether the key played was caught as wrong).

The measures:

- **Right notes credited**: notes played as written that the session credited.
- **Wrong notes credited**: notes played wrong that the session credited anyway.
- **Wrong notes caught**: notes played wrong that counted as wrong notes.
- **False wrong notes**: wrong notes counted where the player played the right key, a minute.

The settings were chosen on the tune set: the MAESTRO validation split (8 performances), the Iowa notes of even keys and the songs at even places in the list. The results are on the test set: the MAESTRO test split (16 performances), the odd keys and the other songs.

## Results

Before is `--preset baseline`, after is the defaults. Each cell gives clean, quiet room and noisy room. The single-note rows are clean only; where they give three figures, those are pp, mf and ff.

| Test set | Before | After |
| --- | --- | --- |
| Songs, Play mode: right notes credited | 85.9%, 86.3%, 85.2% | 89.1%, 89.7%, 85.5% |
| Songs, Wait mode: right notes credited | 86.6%, 87.2%, 87.0% | 90.1%, 90.5%, 86.9% |
| Songs, Play mode: wrong notes credited | 17.6%, 18.7%, 19.8% | 11.0%, 9.9%, 11.0% |
| Songs, Wait mode: wrong notes credited | 20.9%, 23.1%, 22.0% | 12.1%, 11.0%, 12.1% |
| Songs, Play mode: wrong notes caught | 1.1%, 1.1%, 2.2% | 51.6%, 48.4%, 45.1% |
| Songs, Wait mode: wrong notes caught | 0.0%, 0.0%, 0.0% | 54.9%, 50.5%, 48.4% |
| Songs, Play mode: false wrong notes a minute | 2.01, 2.29, 2.44 | 0.86, 0.86, 0.43 |
| Songs, Wait mode: false wrong notes a minute | 0.00, 0.00, 0.00 | 0.72, 0.86, 1.00 |
| Songs, free play: transcription F1 | 80.5, 81.1, 78.6 | 82.3, 82.8, 78.1 |
| MAESTRO, Play mode: right notes credited | 45.3%, 44.1%, 39.5% | 44.6%, 44.0%, 39.2% |
| MAESTRO, Play mode: false wrong notes a minute | 24.06, 21.50, 16.06 | 6.19, 5.44, 5.06 |
| MAESTRO, free play: transcription F1 | 37.7, 37.3, 31.9 | 38.4, 38.2, 33.0 |
| Single notes heard, pp, mf, ff (clean) | 14 of 30, 27 of 30, 29 of 30 | 14 of 30, 26 of 30, 29 of 30 |
| Single notes: median ms to report one, pp, mf, ff (clean) | 98, 92, 89 | 105, 99, 89 |
| Single notes a semitone from the key expected: credited (clean) | 27.2% | 23.9% |
| Single notes a semitone from the key expected: caught (clean) | 0.0% | 44.4% |

The test set's songs hold 786 right notes and 91 wrong ones over 7 minutes, and its MAESTRO performances 16 minutes. `bench/results/` holds these two runs, `test-baseline` and `test-tuned`, and the same pair on the tune set.
