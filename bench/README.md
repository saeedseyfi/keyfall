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
| `--preset baseline` | The settings and rules of an earlier detector: `baseline`, before the benchmark, or `v1`, as the first benchmark tuned them |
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

- **Keyfall's songs**: the 25 library songs and the course's 54 exercises, at their written tempo, built from the Iowa piano's mf notes. Each chord is struck about 20 ms off the beat, each note between 6 dB softer and 3 dB louder, and the damper falls just before the note's written end.
- **MAESTRO performances**: concert repertoire, far denser than anything in the course.
- **Iowa single notes**: each key at each dynamic on its own.
- **Room noise alone**: the living-room noise with nothing played, at 75 dB and 45 dB below full scale, as a phone's microphone hears a quiet room and a noisy one.

The first three run clean, in a quiet room (living-room noise 30 dB below the music), in a noisy room (15 dB below) and far: the quiet room 20 dB quieter at the microphone, as with the phone a few metres away or a digital piano turned down.

Everything goes through the filter that keeps the metronome's ticks from the listeners (`src/lib/audio/ticks.ts`) before the detector hears it, as in the app.

For the songs and the performances:

- **Play mode**: a practice session in Play mode follows the recording, and every key the detector reports goes through the practice screen's rule. Keys struck within 30 ms of each other are one chord in its score. About one note in ten is changed there to a key a semitone or a tone from the one played, so that the recording plays it wrong.
- **Play mode, late**: the songs again, with every note played 150 ms after it is written, inside the widest timing window.
- **Play mode, hands apart**: the songs again, with each key struck 25 ms or so before or after its chord (the standard deviation), as a learner's hands do. In the other runs it is 5 ms.
- **Wait mode**: the same in Wait mode. The recording does not wait, so a chord it has moved past is given up, and a later detection of that chord stands for what the app, waiting, would have judged. The transport follows the recording a detection delay behind, as in the app, so a key heard before a rest is over isn't judged.
- **Free play**: the detector expecting nothing, scored as note transcription. A reported key matches a played one when their onsets are within 50 ms.

For each single note:

- **Waiting for it**: whether it was heard within a second, and how soon.
- **Expecting nothing**: the key reported first.
- **Asked for by name**: whether it would answer the drill that asks for a key by its name, and which of the 11 other names it would answer.
- **Another key expected**: one 1, 2, 4, 7 or 12 semitones above or below it. Whether that key was credited, whether it would answer a drill, which asks more of a key (`src/lib/input/answer.ts`), and whether the key played was caught as wrong.

For the room noise: the keys reported with nothing expected, and the sure ones among them, which Play mode can count as wrong notes; and middle C reported while it was expected, as Wait mode waiting for it would credit it.

The measures:

- **Right notes credited**: notes played as written that the session credited.
- **Wrong notes credited**: notes played wrong that the session credited anyway.
- **Wrong notes caught**: notes played wrong that counted as wrong notes.
- **False wrong notes**: wrong notes counted where the player played the right key, a minute.
- **Chords heard whole**: chords of three keys or more, all of them played as written, with every key credited. In Wait mode these pass at the first press.
- **Keys heard in room noise**: keys reported a minute with nothing played.

The settings were chosen on the tune set: the MAESTRO validation split (8 performances), the Iowa notes of even keys, the songs at even places in the list and the first half of the room noise. The results are on the test set: the MAESTRO test split (16 performances), the odd keys, the other songs and the second half.

## Results

`baseline` is `--preset baseline`, from before the benchmark; `v1` is `--preset v1`, as the first benchmark tuned the detector; `now` is the defaults. A preset sets the detector's tuning and the rules; the rest of its code, such as the filter for the ticks and the handling of silence, is today's in all three. The first two were measured before each partial needed a peak of its own ([wrong keys](#wrong-keys)), before Wait mode counted the rests, before Play mode took a chord as one, and before a key struck just as the sound starts was heard, so those presets give other figures now. Each cell gives clean, quiet room, noisy room and far. In the single-note rows, three figures are pp, mf and ff. The room-noise rows give the quiet room and the noisy one.

| Test set | `baseline` | `v1` | `now` |
| --- | --- | --- | --- |
| Songs, Play mode: right notes credited | 92.6%, 92.7%, 91.5%, 12.8% | 92.7%, 93.1%, 91.5%, 25.1% | 97.2%, 97.4%, 97.0%, 97.4% |
| Songs, Play mode, hands apart: right notes credited | 89.5%, 89.5%, 88.9%, 11.6% | 88.3%, 88.3%, 86.9%, 22.1% | 96.0%, 96.2%, 95.3%, 96.3% |
| Songs, Play mode, 150 ms late: right notes credited | 4.1%, 4.1%, 4.1%, 0.3% | 3.2%, 3.2%, 2.5%, 0.4% | 96.3%, 96.4%, 96.1%, 96.4% |
| Songs, Wait mode: right notes credited | 94.1%, 93.9%, 93.5%, 13.5% | 93.4%, 93.4%, 92.9%, 25.7% | 96.2%, 96.3%, 96.0%, 96.3% |
| Songs, Play mode: wrong notes credited | 17.9%, 17.9%, 17.9%, 2.7% | 10.7%, 9.8%, 10.7%, 4.5% | 0.0%, 0.0%, 0.0%, 0.0% |
| Songs, Wait mode: wrong notes credited | 17.9%, 19.6%, 22.3%, 3.6% | 11.6%, 11.6%, 10.7%, 4.5% | 0.0%, 0.0%, 0.0%, 0.0% |
| Songs, Play mode: wrong notes caught | 0.9%, 0.9%, 0.9%, 0.0% | 55.4%, 56.2%, 53.6%, 12.5% | 54.5%, 52.7%, 52.7%, 52.7% |
| Songs, Wait mode: wrong notes caught | 0.0%, 0.0%, 0.0%, 0.0% | 58.9%, 59.8%, 57.1%, 9.8% | 60.7%, 58.9%, 58.9%, 58.9% |
| Songs, Play mode: false wrong notes a minute | 1.86, 1.52, 1.60, 0.25 | 0.42, 0.93, 1.18, 0.00 | 0.59, 0.76, 0.84, 0.59 |
| Songs, Play mode, hands apart: false wrong notes a minute | 1.10, 1.18, 1.01, 0.08 | 0.25, 0.42, 1.10, 0.17 | 0.42, 0.51, 0.59, 0.42 |
| Songs, Play mode, 150 ms late: false wrong notes a minute | 6.84, 6.67, 6.50, 0.93 | 47.64, 46.80, 47.39, 10.98 | 0.68, 0.84, 0.84, 0.68 |
| Songs, Wait mode: false wrong notes a minute | 0.00, 0.00, 0.00, 0.00 | 0.68, 1.18, 1.44, 0.00 | 0.34, 0.51, 0.59, 0.42 |
| Songs, free play: transcription F1 | 86.0, 86.3, 85.6, 19.8 | 87.3, 87.9, 86.2, 36.2 | 91.3, 91.4, 89.9, 91.5 |
| MAESTRO, Play mode: right notes credited | 45.5%, 44.4%, 39.7%, 26.5% | 44.4%, 43.8%, 40.3%, 37.4% | 48.1%, 47.0%, 40.2%, 47.0% |
| MAESTRO, Play mode: false wrong notes a minute | 24.00, 21.50, 16.19, 13.75 | 5.81, 5.44, 4.62, 4.69 | 4.06, 3.25, 2.38, 3.25 |
| MAESTRO, free play: transcription F1 | 37.6, 37.1, 31.7, 24.6 | 38.3, 38.0, 33.5, 33.6 | 47.3, 46.6, 39.0, 46.6 |
| Single notes heard, pp, mf, ff (clean) | 14 of 30, 27 of 30, 29 of 30 | 14 of 30, 24 of 30, 28 of 30 | 25 of 30, 27 of 30, 30 of 30 |
| Single notes heard, pp, mf, ff (far) | 0 of 30, 2 of 30, 30 of 30 | 0 of 30, 4 of 30, 30 of 30 | 25 of 30, 28 of 30, 30 of 30 |
| Single notes: median ms to report one, pp, mf, ff (clean) | 98, 92, 89 | 105, 97, 89 | 105, 96, 89 |
| Single notes a semitone from the key expected: credited (clean) | 27.8% | 21.7% | 3.9% |
| Single notes a semitone from the key expected: caught (clean) | 0.0% | 43.3% | 61.1% |
| Room noise alone: keys heard a minute | 0.00, 16.00 | 0.00, 16.40 | 3.60, 3.60 |
| Room noise alone: keys heard a minute that could count as wrong notes | 0.00, 0.00 | 0.00, 14.40 | 3.60, 3.60 |
| Room noise alone, waiting for middle C: middle C heard a minute | 0.00, 5.20 | 0.00, 3.20 | 1.20, 1.20 |

The test set's songs hold 945 right notes and 112 wrong ones over 12 minutes, its MAESTRO performances 16 minutes and its room noise 2.5 minutes. `bench/results/` holds these three runs, `test-baseline`, `test-v1` and `test-tuned`, and the same three on the tune set.

## Wrong keys

Until December 2026 the app often took a wrong key for the one it asked for, most of all in drills. `before` is that detector (commit 777c0e3) on the same recordings, with the measures of today; its single notes are in `bench/results/before-test.json`. The single notes are all three dynamics together, and the wrong names are 11 for each note.

| Test set: clean, quiet room, noisy room, far | before | `now` |
| --- | --- | --- |
| Songs, Play mode: wrong notes credited | 11.6%, 10.7%, 10.7%, 10.7% | 0.0%, 0.0%, 0.0%, 0.0% |
| Songs, Play mode: right notes credited | 94.3%, 94.4%, 93.2%, 94.4% | 97.2%, 97.4%, 97.0%, 97.4% |
| Songs, Wait mode: wrong notes credited | 12.5%, 12.5%, 11.6%, 12.5% | 0.0%, 0.0%, 0.0%, 0.0% |
| Songs, Wait mode: right notes credited | 94.7%, 94.6%, 94.5%, 94.6% | 96.2%, 96.3%, 96.0%, 96.3% |
| Single notes, another key expected: credited | 10.6%, 10.7%, 12.2%, 10.6% | 3.3%, 3.4%, 3.4%, 3.3% |
| Single notes, another key expected: would answer a drill | 10.6%, 10.7%, 12.2%, 10.6% | 1.6%, 1.6%, 1.7%, 1.4% |
| Single notes, asked for by name: the right name taken | 85.6%, 85.6%, 86.7%, 87.8% | 91.1%, 91.1%, 88.9%, 92.2% |
| Single notes, asked for by name: another name taken | 39.8%, 39.7%, 35.2%, 41.0% | 2.0%, 1.7%, 1.6%, 2.0% |

Four things let wrong keys pass. The partials of one key make up much of another's: G holds B as its fifth partial. Keys the app asked for passed on a small share of a louder key's score, whatever else was struck. The slopes of a neighbouring key's peaks counted as partials. And the drill that asks for a key by its name listened for it in every octave, so nearly any key held some of it. Now a partial needs a peak of its own; once a key nobody asked for is struck, the ones asked for face the tests any key does (`strangerShare`); and a drill takes a key only when it is at least half as strong as the strongest struck with it.

A key an octave from the one asked for is what still passes most: on the test set, clean, 19 of the 27 single notes credited to another key are octaves.

## Chords

Until the end of December 2026 a chord of the left hand under a melody was often heard only in part, and Wait mode asked for it again. `before` is that detector (commit 242e85f) on the same songs, with the measures of today; its results are in `bench/results/before-chords.json`.

| Test set: clean, quiet room, noisy room, far | before | `now` |
| --- | --- | --- |
| Songs, Play mode: chords heard whole, of 18 | 55.6%, 55.6%, 50.0%, 55.6% | 94.4%, 94.4%, 94.4%, 94.4% |
| Songs, Play mode, 150 ms late: chords heard whole, of 18 | 27.8%, 27.8%, 27.8%, 27.8% | 94.4%, 94.4%, 94.4%, 94.4% |
| Songs, Play mode, hands apart: chords heard whole, of 9 | 77.8%, 77.8%, 66.7%, 77.8% | 100.0%, 100.0%, 100.0%, 100.0% |
| Songs, Wait mode: chords heard whole, of 18 | 55.6%, 55.6%, 50.0%, 55.6% | 94.4%, 94.4%, 94.4%, 94.4% |
| Songs, Play mode: right notes credited | 95.6%, 95.8%, 95.0%, 95.8% | 97.2%, 97.4%, 97.0%, 97.4% |
| Songs, Play mode, 150 ms late: right notes credited | 92.1%, 92.9%, 91.5%, 92.9% | 96.3%, 96.4%, 96.1%, 96.4% |
| Songs, Wait mode: right notes credited | 94.8%, 95.1%, 94.6%, 95.1% | 96.2%, 96.3%, 96.0%, 96.3% |
| Songs, Play mode: false wrong notes a minute | 0.68, 0.84, 1.01, 0.68 | 0.59, 0.76, 0.84, 0.59 |

Now the keys of a chord asked for wait for 0.14 s of sound (`chordLength`), as low keys close together take that long to tell apart, and may go down up to `lateMs` after the attack, dated back to it. In a chord of three keys or more, one that lies on the first partials of another, such as a melody note an octave above a key of the left hand, goes down with the rest (`doubledShare`). Whether that one was left out can't be heard.

## Takes

`npm run bench:takes` measures the other listener, `src/lib/takes`, which reads a finished recording against the score. It plays the 79 songs and exercises from the Iowa notes, as a phone would record them (half the rate, 16 bits), in the four conditions, and takes about a minute and a half on four cores:

- **Faultless**: every note right, close to the written tempo.
- **Learner**: 4% of the notes left out and 6% on a neighbouring key, at 80% of the tempo and wandering, each chord landing unevenly by 30 ms (one standard deviation), with one stop of one to three seconds and one going back of up to seven chords.
- **Flat**: the pieces with dynamics or articulation marks, played at one level, with slurs broken and staccato held.
- **Uneven**: every key right, at 90% of the tempo and wandering less, each chord landing unevenly by 30 ms. In the quiet and the noisy room.
- **Misread**: the same, with one rhythm wrong from beginning to end, in each piece that has it twice or more: eighths played as quarters, dotted rhythms played even, half notes held for one beat, longer notes a beat short, or rests skipped.

| | clean, quiet room, noisy room, far |
| --- | --- |
| Faultless: right notes read as right | 97.2%, 97.7%, 97.3%, 97.7% |
| Faultless: read as missed or wrong | 0.8%, 0.5%, 0.9%, 0.6% |
| Faultless: accuracy of the worst-read piece | 95.2%, 96.2%, 90.0%, 96.0% |
| Learner: right notes read as missed or wrong | 0.5%, 0.5%, 0.7%, 0.5% |
| Learner: notes left out, read as right | 5.2%, 4.1%, 3.1%, 4.1% |
| Learner: wrong keys, read as right | 7.1%, 7.8%, 4.3%, 5.7% |
| Learner: wrong keys named | 44.7%, 46.1%, 47.5%, 46.8% |
| Learner: goings back found, of 71 | 50, 51, 53, 52 |
| Learner: stops found, of 79 | 69, 67, 68, 68 |
| Marks played as written, read so: dynamics, accents, staccato, legato (all conditions) | 94.3%, 100%, 97.9%, 100% |
| Marks ignored, read as played: dynamics, accents, staccato, legato (all conditions) | 33.3%, 50.0%, 0.0%, 2.8% |
| Steps from one chord to the next read as in time: faultless, learner, uneven | 100%, 99.0%, 99.3% |
| Good runs of a piece: faultless, uneven | 316 of 316, 154 of 158 |
| Eighths as quarters: still a good run, the length named | 0 of 50, 21 |
| Dotted rhythms even: still a good run, the length named | 1 of 14, 13 |
| Half notes for one beat: still a good run, the length named | 0 of 60, 59 |
| Long notes a beat short: still a good run, the length named | 2 of 10, 6 |
| Rests skipped: still a good run, the length named | 2 of 8, 6 |

The rest of the right notes are unsure: the recording can't tell them from another note struck with them, such as an octave, and they count neither way. The dynamic mark read wrong is a crescendo in Aura Lee: the Iowa recording of B4 is 12 dB louder than that of A4 at the same marking, which hides it. Eighths played as quarters go unnamed where a scale has nothing else: that is the right rhythm at half the tempo, and too slow to be a good run. Rests skipped still pass in the triads, where every chord has one after it, and so do long notes cut short in When the Saints, which has one of each length. Loudness was checked on the MAESTRO performances: over passages of ten attacks, a change of 8 or more in key velocity shows as a change in level the right way in 97% or more, at about 3 dB for every 10.
