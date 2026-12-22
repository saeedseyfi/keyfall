# Is "proven" true?

A test that tries to show Keyfall's "proven" to be false, on one player's real playing. It works from the phone's recordings as Keyfall saves them, the piano's MIDI of the same playing, the code itself, and the marking criteria of [ABRSM](https://teacherhub.abrsm.org/pluginfile.php/495292/mod_page/content/9/Practical%20Criteria.pdf) and [RCM](https://teacherportal.rcmusic.com/getattachment/f400ad6f-ca83-427e-bbd6-29da0e298fef/practicalexaminationssyllabus_2023.pdf). Keyfall's own tests and simulated players count for nothing here.

The marks were set before the first take was played, and they don't move. The recordings and everything made from them stay in `bench/proven/takes/`, which git ignores.

## From sound to "proven"

| Step | Shown wrong by | Passes at | If it fails |
| --- | --- | --- | --- |
| 1. The phone records all of the playing, in steady time | A key of the piece struck outside the recording, or the recording and the MIDI moving more than 40 ms apart within a take | None, in ten takes | The recording moves off the screen's thread, starts earlier and ends later |
| 2. Keyfall hears which keys were struck | A key named that wasn't struck within 100 ms, or a key struck that wasn't named | 98% of the keys named were struck (limit 95%), and 95% of the keys struck were named (limit 90%) | Keys named wrongly: an expected key no longer passes on a fainter sign than any other. Keys missed: the thresholds are set again, and if that fails too, a good run needs MIDI |
| 3. It puts each key in its place in the music | A right note put more than 100 ms from the press Parangonar matched to it | 98% (limit 95%) | The part that follows the music is mended |
| 4. It tells wrong and missing notes from right ones | A wrong or a missing note read as right, or as one it can't tell | 5% of the wrong and 5% of the missing (limit 10%) | A note it can't tell counts against the run, and an expected key must show its own tone |
| 5. It calls the run good, or not yet | A requirement of a good run that is met by Keyfall's reading and not by the MIDI, or the other way round. A planned mistake that isn't in the report | None in ten takes, none in six mistakes | What was measured wrongly no longer counts towards a good run from the microphone |
| 6. Three good days make it "proven" | Playing that the rules call proven, though it isn't what the app says it asks or what ABRSM's examiners ask for a pass | None | The rules change until they match: see below |
| 7. A teacher would pass it | Keyfall agreeing with two teachers less than they agree with each other | The mean of Keyfall's kappas with the two is at least the teachers' own (limit: 0.2 below it) | A good run asks for what the teachers pass. Until that holds on new takes, three good days read "right on three days", and only a teacher's sign-off reads "proven" |
| 8. It lasts | A piece the teachers fail when it is played cold, 30 days after it was proven | 90% of the teachers' marks are passes (limit 70%) | A piece is proven only by a good run 30 days after its third good day, and a failed one takes it back |

"Proven" is true if steps 7 and 8 pass. Steps 1 to 6 say where it goes wrong.

A share passes when it reaches its mark and its whole 95% interval is on the right side of the limit. It fails when the whole interval misses the mark. Anything between is not enough evidence. Where the mark is none, one case fails it. The intervals are exact, and wider the more the notes of a take go wrong together (Korn and Graubard, 1998). Those of the kappas come from drawing the takes again 10,000 times.

A step from 1 to 5 without enough evidence gets ten more takes, counted with the first ten. A fix is tested by the same marks on takes that weren't used to find it.

## Step 6 fails already

The code shows it without a take:

- A proof of several exercises asks for each of them once, and for three good days in all. 20 of the 51 proofs are like that, up to one with 24 triads. The path says "each skill played right on three different days".
- One good run makes a good day, after any number of failed ones.
- Nothing takes "proven" back: a piece failed on 24 later days is still proven.
- All the marks count together, and there are more joined notes than changes of loudness. In both pieces that have them, Go Tell Aunt Rhody and Aura Lee, every loud and quiet mark can be ignored in a good run.
- A wrong key struck together with the right one isn't counted or shown, and a note Keyfall can't tell is left out without a word.
- ABRSM's examiners also mark tone and musical involvement, which a good run doesn't ask for.

What changes: the path says what each proof asks; only the day's first run counts; a failed review takes "proven" back; loud and quiet marks count on their own; doubled keys and notes Keyfall can't tell are shown and count; and "proven" says that it covers the notes, the rhythm and the marks.

## The ten takes

| Take | Piece | Played |
| --- | --- | --- |
| 1 | Mary Had a Little Lamb | As well as possible |
| 2 | Mary Had a Little Lamb | Wrong note: F for the first G in bar 4 |
| 3 | Mary Had a Little Lamb | Stop: about four seconds before bar 5, then on from there |
| 4 | Hot Cross Buns | As well as possible |
| 5 | Hot Cross Buns | Misread rhythm: every half note held for one beat |
| 6 | Hot Cross Buns | Too slow: about 60 beats a minute in place of 92 |
| 7 | Go Tell Aunt Rhody | As well as possible |
| 8 | Go Tell Aunt Rhody | Dynamics ignored: all of it equally loud |
| 9 | Mary Had a Little Lamb, both hands | As well as possible |
| 10 | Mary Had a Little Lamb, both hands | Missed note: no left hand in bar 5 |

Takes 9 and 10 can be Lightly Row, with the second G of bar 4 left out in take 10. Each take is played once and kept as it came, slips included. If the MIDI shows that a planned mistake didn't happen, that one is played again and both takes count.

## Scoring

```sh
python3 -m venv bench/proven/.venv
bench/proven/.venv/bin/pip install -r bench/proven/requirements.txt
node bench/proven/changed.mjs bench/proven/takes
bench/proven/.venv/bin/python bench/proven/score.py bench/proven/takes
```

`takes/` holds the ten WAV files and the MIDI file of the session. Each WAV carries Keyfall's reading, as the phone made it, in its comment.

`score.py` runs none of Keyfall's code. It reads the page from the piece's text, fits the sound to the MIDI by how each key's tones grow, compares the keys Keyfall named with the keys struck by [mir_eval](https://pypi.org/project/mir_eval/), matches the MIDI to the page with [Parangonar](https://pypi.org/project/parangonar/), and judges the key presses by the requirements of a good run. Keys count as the same within 100 ms, because Keyfall gives the notes of a chord one time. It lists every fault with its place in the music and in the sound, to find the causes from.

`changed.mjs` tests step 4 on more mistakes than the ten takes hold. It has Keyfall read each take again against pages with one note changed: a note written one white key from the one struck, a long note written as two, or a left-hand note added under a tune for the right hand alone. The sound is the player's, and the key written there wasn't struck.

## The teachers

Two teachers each mark four takes a week for 13 weeks: 47 different takes, and five of them a second time without a word. They get the sound and the page under a code, without Keyfall's verdict or each other's marks. For each take they say whether it passes, which is 20 of 30 or more by ABRSM's criteria for a piece, and the one thing to fix.

The takes are the first run for real of a piece on each of four days a week, whatever it sounds like. Keyfall's side is the verdict it gave then: the reader stays as it is for the 13 weeks.

The report gives Cohen's kappa between the teachers, between Keyfall and each of them, and between each teacher's two marks of the five repeated takes, with how often Keyfall and the teachers name the same thing to fix.

## Thirty days on

A proven piece is left alone for 30 days, then played once, first thing, without practice. The take goes to the teachers among the others, up to two of a week's four from the fifth week. Each replay has two marks, and both count.
