# Keyfall

A piano learning app for the browser. Notes fall onto an on-screen keyboard while the sheet music scrolls past a cursor, and Wait mode holds the music until you play the right keys.

## Features

- **Songs**: 20 public-domain pieces in four levels, in Keyfall's own arrangements with fingering. Level 1 is right hand only; level 4 has Für Elise and Bach's Prelude in C.
- **Piano sound**: recordings of a real Steinway grand at three dynamics, pp, mf and ff, so a note's tone changes with how hard it is played. Each recording is tuned to read in tune on a tuner from C1 to C6; above C6 the notes keep a smoothed version of the recorded piano's own stretch tuning, as a tuned piano has.
- **Practice modes**: Wait (the music waits for each note), Play (the music keeps time and your timing is scored) and Listen. Practise each hand alone or both together, at 25% to 150% tempo, with loops, a metronome and a count-in. Each song keeps its setup between visits.
- **Results**: an accuracy score, a chart of how early or late each note came in Play mode, and up to three stars. A song's three stars take Play mode with both hands at full tempo, read from the sheet without the falling notes; a lesson piece's take the setup the lesson gives it. Notes played on the computer keys or the screen earn one star: the rest take a piano, through MIDI or the microphone. Play mode's timing gets stricter from one stage of the course to the next, and from one song level to the next.
- **Listening back**: after a run, Listen back plays it: what the microphone heard from an acoustic piano, or the keys played on MIDI, the computer keys or the screen on Keyfall's piano. Save recording writes it to a WAV file. The one thing you note to change next time shows at the top of the piece until you change it.
- **Mirror**: the camera button on the practice screen shows you as you play, mirrored, with six things to check one at a time: how you sit, your forearms, shoulders, wrists, fingers and thumb. The picture stays on the device.
- **Touch**: dynamics, hairpins, accents, staccato and slurs are drawn on the sheet and heard in Listen mode. Played on a MIDI keyboard, the results say how many of them came through, from the key velocities and when each key came up.
- **Views**: falling notes, sheet music, or both, or the music as a page of systems one under another with a cursor moving along them. Played notes turn the hand's colour on the sheet and missed ones turn red. Note names (letters or solfège) and fingering can be shown on the keys. The keys to play light up, which can be turned off, and in the sheet-and-notes view the falling notes fade as you earn stars on a piece. A lesson piece can open with less help, down to the sheet alone, as the course goes on.
- **Course**: 50 lessons in 13 units over four stages, from finding C to the level of ABRSM Grade 1 and RCM Level 1. Each lesson teaches skills from the skills map, after the skills they build on. Lessons mix short explanations, find-the-key tasks, quizzes, ear, rhythm and sight-reading tests, making up tunes over chords, and pieces. Each piece asks for at most one new thing; help fades within a lesson, and once reading from the staff is taught, each lesson ends with a piece in Play mode from the sheet alone. Lessons on posture, hand shape and a free arm open the camera mirror. A lesson counts as done once every piece and test in it has earned a star.
- **Trainer**: drills outside the course.
  - Notes: name notes on the treble or bass staff by playing the key or picking the letter.
  - Ear: say whether notes go higher or lower, by step or skip, whether a chord or a third is major or minor, whether there are two or three beats in a bar, what changed in a phrase played twice, and how loud and how smooth it was; or play a short tune back by ear after hearing the key's chord.
  - Rhythm: read a rhythm and tap it with the clicks, or hear one and tap it back, on any key, a pad or the space bar.
  - Sight-reading: a new piece each time at four levels, from two bars by step to the Grade 1 and Level 1 tests. You get 30 seconds to look through it on a page, then it starts in Play mode without lit keys, and the results say how many bars you kept going through.
  - Scales: the exams' five-finger patterns, scales, contrary motion, triads, arpeggios and chromatic scale, written out with the usual fingering at the exams' speeds, grouped by the skills they belong to.
- **Free play**: shows the notes and chord you play, with a metronome and the sustain pedal.
- **Progress**: stars, practice minutes, a daily goal and a streak, saved in the browser. A missed day spends a streak freeze instead of ending the streak: you start with two and earn one for every seven days in a row, up to three. Options saves a copy of it all to a file and loads it back, on the same device or another.
- **Teacher**: a page to open at lessons with a teacher. It sums up the practice since the last lesson and copies it as text, keeps the week's tasks (ticked off on Home), and lets the teacher mark the skills Keyfall can't judge, such as posture, hand shape and fingering, with notes from each lesson.
- **Install and offline**: Keyfall installs as an app from the browser (on iPhone and iPad through Share > Add to Home Screen, in Safari on a Mac through File > Add to Dock) and runs offline once it has loaded. A new version downloads in the background and starts when you choose Update, or the next time you open Keyfall.

## Playing along

| Input | How |
| --- | --- |
| MIDI keyboard | Connect by USB or Bluetooth and press Connect MIDI. Needs a browser with Web MIDI, such as Chrome or Edge. |
| Acoustic piano | Keyfall listens through the microphone. Use headphones so the app's own sound is not heard as your playing. A key it hears clearly that the music does not ask for counts as a wrong note when it is within an octave of your part. `bench/README.md` has its accuracy on real recordings. |
| Computer keys | Z to / play the white keys from C3, with the row above for the black keys. Q to ] carry on an octave higher. |
| Touch or mouse | Press the keys on screen. |

Keyboard shortcuts while practising: Space plays and pauses, the left and right arrows move a bar, Home goes back to the start.

The Options page has a timing offset for setups where Play mode marks notes late while they sound on time.

## Running it

Requires Node 20.19 or later.

```sh
npm install
npm run dev      # development server
npm test         # unit tests
npm run build    # static site in dist/
npm run preview  # serves dist/, where the service worker runs
npm run bench:fetch && npm run bench   # microphone benchmark, see bench/README.md
```

The build uses relative paths, so `dist/` can be served from any folder of any static host. It includes a service worker, `sw.js`, that keeps the app's files for offline use; `npm run dev` doesn't register it. MIDI, the microphone and the service worker need the page to be served over HTTPS or from localhost. MIDI and the microphone also need it opened at its own address: a site that embeds Keyfall in a frame has to allow both.

## Deploying

Every push to `main` runs the tests, builds the app and deploys `dist/` to GitHub Pages through `.github/workflows/deploy.yml`. It can also be started by hand from the Actions tab. Before the first run, set Settings > Pages > Build and deployment > Source to GitHub Actions. A Pages site is public; on the free plan, Pages needs a public repository.

Every pull request runs the same tests and build through `.github/workflows/checks.yml`.

## Code layout

| Path | Contents |
| --- | --- |
| `src/lib/music` | Pitch spelling, the text notation parser and the score model |
| `src/lib/notation` | Sheet music layout and the Bravura glyph outlines |
| `src/lib/practice` | The practice session: wait and play modes, judging, loops, results |
| `src/lib/audio` | Audio engine, the piano and the playback scheduler |
| `src/lib/input` | MIDI, computer keys and microphone pitch detection, merged into one note stream |
| `src/content` | The song library, the course and the skills map it follows |
| `src/ui` | Keyboard, falling notes, sheet view and the practice screen |
| `src/pages` | One component per page |
| `src/sw.js` | The service worker that keeps the app offline |
| `public` | The web app manifest, the icons, the install dialog's screenshots and the piano's recordings |
| `bench` | The microphone benchmark: real piano recordings run through the detector and the practice rules |

## Writing songs

Songs are `SongDef` objects in `src/content/songs.ts`. Each hand is a string of space-separated tokens, or an array of strings for two voices:

- Note `C4`, `F#4`, `Bb3`; chord `C4+E4+G4`.
- Duration letter after the pitch: `w h q e s t` (whole to 32nd), `.` for dotted, as in `G4h.`. Without a letter the previous duration repeats.
- Fingering after `@`, one digit per chord note: `C4+E4+G4q@135`.
- A trailing `~` ties into the next note of the same pitch: `C4h~ C4q`.
- After the fingering, `'` marks staccato and `>` an accent: `C4q'`, `G4h@5>`.
- `(` before a note opens a slur and `)` after one closes it: `(C4q D4 E4)`.
- A dynamic is a token of its own before the notes it marks: `!pp !p !mp !mf !f !ff`. `!<` and `!>` start a crescendo or diminuendo that runs to the next dynamic, or to `!/`.
- Rest: `r` plus a duration, as in `rq`.
- `|` marks a bar line. Bar lengths are checked against the time signature; `pickup` sets the length of an opening partial bar.
- Sharps and flats are written on every note. The key signature (`key`, in fifths) only hides the accidentals it implies on the sheet.

`npm test` checks that every song and lesson exercise parses without errors or warnings, and that every song lays out on the sheet. It also checks the course against the skills map: every skill is taught once, after the skills it needs and in a unit of its stage; a piece uses only what has been taught and brings in at most one new thing; help never grows within a lesson; and each ear, sight-reading and creative skill has a test in the lesson that teaches it.

## Licences

Keyfall is under the MIT License (`LICENSE`), except the notation glyphs in `src/lib/notation/glyphs.ts`, which come from the Bravura font and stay under the SIL Open Font License (`licenses/Bravura-OFL.txt`). The music is in the public domain; the arrangements were written for Keyfall. The piano's recordings come from the [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html), which are free for any project without restrictions. The Fraunces and Figtree typefaces are under the SIL Open Font License. `npm run build` writes the Bravura licence and the licences of the bundled packages (React, React DOM, Scheduler and the two typefaces) to `dist/licenses/`.
