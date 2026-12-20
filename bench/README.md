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
| `--only songs,iowa` | Only these sources: `maestro`, `songs`, `iowa`, `silence` |
| `--conditions clean` | Only these conditions: `clean`, `quiet room`, `noisy room`, `far` |
| `--preset baseline` | An earlier detector and rules: `baseline`, before the benchmark, or `v1`, as the first benchmark tuned them |
| `--tuning '{"sureShare":0.5}'` | Detector settings over the defaults (`DetectorTuning` in pitch.ts), `sensitivity`, the session's `inputDelayMs` and the rules' `micReach` |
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

Four sources:

- **Keyfall's songs**: the 20 library songs and the course's 15 exercises, at their written tempo, built from the Iowa piano's mf notes. Each chord is struck about 20 ms off the beat, each note between 6 dB softer and 3 dB louder, and the damper falls just before the note's written end.
- **MAESTRO performances**: concert repertoire, far denser than anything in the course.
- **Iowa single notes**: each key at each dynamic on its own.
- **Room noise alone**: the living-room noise with nothing played, at 75 dB and 45 dB below full scale, as a phone's microphone hears a quiet room and a noisy one.

The first three run clean, in a quiet room (living-room noise 30 dB below the music), in a noisy room (15 dB below) and far: the quiet room 20 dB quieter at the microphone, as with the phone a few metres away or a digital piano turned down.

For the songs and the performances:

- **Play mode**: a practice session in Play mode follows the recording, and every key the detector reports goes through the practice screen's rule. About one note in ten is changed in the score to a key a semitone or a tone from the one played, so that the recording plays it wrong.
- **Play mode, late**: the songs again, with every note played 150 ms after it is written, inside the widest timing window.
- **Wait mode**: the same in Wait mode. The recording does not wait, so a chord it has moved past is given up, and a later detection of that chord stands for what the app, waiting, would have judged.
- **Free play**: the detector expecting nothing, scored as note transcription. A reported key matches a played one when their onsets are within 50 ms.

For each single note: waiting for it (heard within a second, and how soon), expecting nothing (the key reported first), and expecting a key a semitone or an octave away (whether that key was credited, and whether the key played was caught as wrong).

For the room noise: the keys reported with nothing expected, and the sure ones among them, which Play mode can count as wrong notes; and middle C reported while it was expected, as Wait mode waiting for it would credit it.

The measures:

- **Right notes credited**: notes played as written that the session credited.
- **Wrong notes credited**: notes played wrong that the session credited anyway.
- **Wrong notes caught**: notes played wrong that counted as wrong notes.
- **False wrong notes**: wrong notes counted where the player played the right key, a minute.
- **Keys heard in room noise**: keys reported a minute with nothing played.

The settings were chosen on the tune set: the MAESTRO validation split (8 performances), the Iowa notes of even keys, the songs at even places in the list and the first half of the room noise. The results are on the test set: the MAESTRO test split (16 performances), the odd keys, the other songs and the second half.

## Results

`baseline` is `--preset baseline`, from before the benchmark; `v1` is `--preset v1`, as the first benchmark tuned the detector; `now` is the defaults. Each cell gives clean, quiet room, noisy room and far. In the single-note rows, three figures are pp, mf and ff. The room-noise rows give the quiet room and the noisy one.

| Test set | `baseline` | `v1` | `now` |
| --- | --- | --- | --- |
| Songs, Play mode: right notes credited | 85.9%, 86.3%, 85.2%, 12.7% | 89.1%, 89.7%, 85.5%, 23.7% | 85.9%, 89.7%, 85.1%, 89.7% |
| Songs, Play mode, 150 ms late: right notes credited | 4.6%, 5.1%, 4.6%, 0.1% | 3.4%, 3.8%, 3.9%, 0.1% | 81.2%, 85.1%, 79.1%, 85.1% |
| Songs, Wait mode: right notes credited | 86.6%, 87.2%, 87.0%, 13.7% | 90.1%, 90.5%, 86.9%, 24.8% | 87.7%, 90.5%, 86.5%, 90.5% |
| Songs, Play mode: wrong notes credited | 17.6%, 18.7%, 19.8%, 1.1% | 11.0%, 9.9%, 11.0%, 4.4% | 11.0%, 9.9%, 11.0%, 9.9% |
| Songs, Wait mode: wrong notes credited | 20.9%, 23.1%, 22.0%, 1.1% | 12.1%, 11.0%, 12.1%, 4.4% | 12.1%, 11.0%, 12.1%, 11.0% |
| Songs, Play mode: wrong notes caught | 1.1%, 1.1%, 2.2%, 0.0% | 51.6%, 48.4%, 45.1%, 12.1% | 49.5%, 48.4%, 45.1%, 48.4% |
| Songs, Wait mode: wrong notes caught | 0.0%, 0.0%, 0.0%, 0.0% | 54.9%, 50.5%, 48.4%, 13.2% | 52.7%, 50.5%, 48.4%, 50.5% |
| Songs, Play mode: false wrong notes a minute | 2.01, 2.29, 2.44, 0.00 | 0.86, 0.86, 0.43, 0.29 | 0.86, 0.86, 0.43, 0.86 |
| Songs, Play mode, 150 ms late: false wrong notes a minute | 6.73, 7.16, 6.59, 0.57 | 53.58, 54.30, 50.15, 13.04 | 1.86, 2.01, 1.86, 2.01 |
| Songs, Wait mode: false wrong notes a minute | 0.00, 0.00, 0.00, 0.00 | 0.72, 0.86, 1.00, 0.14 | 0.72, 0.86, 1.00, 0.86 |
| Songs, free play: transcription F1 | 80.5, 81.1, 78.6, 17.8 | 82.3, 82.8, 78.1, 31.6 | 81.0, 82.8, 77.7, 82.8 |
| MAESTRO, Play mode: right notes credited | 45.3%, 44.1%, 39.5%, 26.6% | 44.6%, 44.0%, 39.2%, 37.5% | 45.1%, 44.4%, 37.9%, 44.4% |
| MAESTRO, Play mode: false wrong notes a minute | 24.06, 21.50, 16.06, 13.62 | 6.19, 5.44, 5.06, 4.69 | 6.00, 5.25, 4.88, 5.25 |
| MAESTRO, free play: transcription F1 | 37.7, 37.3, 31.9, 24.6 | 38.4, 38.2, 33.0, 33.9 | 38.4, 38.0, 31.8, 38.0 |
| Single notes heard, pp, mf, ff (clean) | 14 of 30, 27 of 30, 29 of 30 | 14 of 30, 26 of 30, 29 of 30 | 20 of 30, 27 of 30, 30 of 30 |
| Single notes heard, pp, mf, ff (far) | 0 of 30, 2 of 30, 30 of 30 | 0 of 30, 4 of 30, 29 of 30 | 19 of 30, 26 of 30, 28 of 30 |
| Single notes: median ms to report one, pp, mf, ff (clean) | 98, 92, 89 | 105, 99, 89 | 115, 99, 89 |
| Single notes a semitone from the key expected: credited (clean) | 27.2% | 23.9% | 27.8% |
| Single notes a semitone from the key expected: caught (clean) | 0.0% | 44.4% | 52.2% |
| Room noise alone: keys heard a minute | 0.00, 16.00 | 0.00, 3.60 | 1.60, 1.60 |
| Room noise alone: keys heard a minute that could count as wrong notes | 0.00, 0.00 | 0.00, 3.60 | 1.60, 1.60 |
| Room noise alone, waiting for middle C: middle C heard a minute | 0.00, 5.20 | 0.00, 1.20 | 0.40, 0.40 |

The test set's songs hold 786 right notes and 91 wrong ones over 7 minutes, its MAESTRO performances 16 minutes and its room noise 2.5 minutes. `bench/results/` holds these three runs, `test-baseline`, `test-v1` and `test-tuned`, and the same three on the tune set.
