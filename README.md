# Keyfall

A piano learning app for the browser. Notes fall onto an on-screen keyboard while the sheet music scrolls past a cursor, and Wait mode holds the music until you play the right keys.

## Features

- **Songs**: 20 public-domain pieces in four levels, in Keyfall's own arrangements with fingering. Level 1 is right hand only; level 4 has Für Elise and Bach's Prelude in C.
- **Practice modes**: Wait (the music waits for each note), Play (the music keeps time and your timing is scored) and Listen. Practise each hand alone or both together, at 25% to 150% tempo, with loops, a metronome and a count-in. Results give an accuracy score and up to three stars.
- **Views**: falling notes, sheet music, or both. Played notes turn the hand's colour on the sheet and missed ones turn red. Note names (letters or solfège) and fingering can be shown on the keys.
- **Course**: 8 units of 3 lessons, from finding C to playing with both hands, sharps and flats, chords and a final piece. Lessons mix short explanations, find-the-key tasks, quizzes and guided exercises.
- **Note trainer**: name notes on the treble or bass staff by playing the key or picking the letter.
- **Free play**: shows the notes and chord you play, with a metronome and the sustain pedal.
- **Progress**: stars, practice minutes, a daily goal and a streak, saved in the browser.

## Playing along

| Input | How |
| --- | --- |
| MIDI keyboard | Connect by USB or Bluetooth and press Connect MIDI. Needs a browser with Web MIDI, such as Chrome or Edge. |
| Acoustic piano | Keyfall listens through the microphone. Use headphones so the app's own sound is not heard as your playing. |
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
```

The build uses relative paths, so `dist/` can be served from any folder of any static host. MIDI and the microphone need the page to be served over HTTPS or from localhost, and opened at its own address: a site that embeds Keyfall in a frame has to allow both.

## Deploying

Every push to `main` runs the tests, builds the app and deploys `dist/` to GitHub Pages through `.github/workflows/deploy.yml`. It can also be started by hand from the Actions tab. Before the first run, set Settings > Pages > Build and deployment > Source to GitHub Actions. A Pages site is public; on the free plan, Pages needs a public repository.

## Code layout

| Folder | Contents |
| --- | --- |
| `src/lib/music` | Pitch spelling, the text notation parser and the score model |
| `src/lib/notation` | Sheet music layout and the Bravura glyph outlines |
| `src/lib/practice` | The practice session: wait and play modes, judging, loops, results |
| `src/lib/audio` | Audio engine, the synthesised piano and the playback scheduler |
| `src/lib/input` | MIDI, computer keys and microphone pitch detection, merged into one note stream |
| `src/content` | The song library and the course |
| `src/ui` | Keyboard, falling notes, sheet view and the practice screen |
| `src/pages` | One component per page |

## Writing songs

Songs are `SongDef` objects in `src/content/songs.ts`. Each hand is a string of space-separated tokens, or an array of strings for two voices:

- Note `C4`, `F#4`, `Bb3`; chord `C4+E4+G4`.
- Duration letter after the pitch: `w h q e s t` (whole to 32nd), `.` for dotted, as in `G4h.`. Without a letter the previous duration repeats.
- Fingering after `@`, one digit per chord note: `C4+E4+G4q@135`.
- A trailing `~` ties into the next note of the same pitch: `C4h~ C4q`.
- Rest: `r` plus a duration, as in `rq`.
- `|` marks a bar line. Bar lengths are checked against the time signature; `pickup` sets the length of an opening partial bar.
- Sharps and flats are written on every note. The key signature (`key`, in fifths) only hides the accidentals it implies on the sheet.

`npm test` checks that every song and lesson exercise parses without errors or warnings, and that every song lays out on the sheet.

## Licences

Keyfall is under the MIT License (`LICENSE`), except the notation glyphs in `src/lib/notation/glyphs.ts`, which come from the Bravura font and stay under the SIL Open Font License (`licenses/Bravura-OFL.txt`). The music is in the public domain; the arrangements were written for Keyfall. The Fraunces and Figtree typefaces are under the SIL Open Font License. `npm run build` writes the Bravura licence and the licences of the bundled packages (React, React DOM, Scheduler and the two typefaces) to `dist/licenses/`.
