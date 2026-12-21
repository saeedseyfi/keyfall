# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Keyfall is a piano learning web app built with React 19, TypeScript and Vite. It is a static site: everything runs in the browser and progress is saved in localStorage. README.md describes the features, the song notation and deployment.

## Commands

Node 20.19 or later.

```sh
npm run dev                                       # development server
npm test                                          # all unit tests, once
npx vitest run src/lib/practice/session.test.ts   # one test file
npx vitest run -t "wait mode"                     # tests whose name matches
npm run typecheck                                 # tsc for src/, vite.config.ts and the service worker
npm run build                                     # typecheck, then build dist/
npm run preview                                   # serve dist/, where the service worker runs
npm run glyphs                                    # regenerate src/lib/notation/glyphs.ts
npm run piano                                     # regenerate the piano's recordings (needs ffmpeg)
npm run bench:fetch                               # download the microphone benchmark's recordings, once
npm run bench -- --set tune --only songs          # microphone benchmark (bench/README.md)
```

- Tests run in Node (`src/**/*.test.ts`), so a module they import must not touch browser globals when it loads.
- `noUnusedLocals` and `noUnusedParameters` are on, so unused code fails the typecheck and the build.

## Architecture

### From text to score
- A song is a `SongDef` (src/lib/music/score.ts) in Keyfall's text notation, one string per hand and voice. `scoreOf` in src/lib/music/parse.ts turns it into a `Score`; `buildScore` also returns the parse errors and warnings. Notes are sorted by start, then pitch, a note's `id` is its index, and all times are in quarter-note beats.
- `PracticeSession` (src/lib/practice/session.ts) is the practice engine: the transport in beats, the Wait, Play and Listen modes, which notes are the player's and which are accompaniment (`isUser`), judging, loops and results. It never reads the clock: callers pass the time to `update(now)` and `noteOn(midi, time)`, which is how session.test.ts drives it.
- A session can take a `Goal`, the setup a piece is meant for: `SONG_GOAL` for library songs, a lesson step's preset for lessons. `starCap` limits the stars of a run with an easier setup, and the result says which (`capped`): Wait mode, a slower tempo, one hand, more help than the goal's `guide`, or notes played on the computer keys or the screen rather than a piano. The session counts the most help (`guide`: falling notes, lit keys or the sheet alone) shown while a run is under way, and `noteOn` takes the input source.
- Play mode judges timing by `windows`, which narrow with each stage of the skills map (`windowsFor`): a lesson takes its unit's stage, a library song its level.
- src/lib/music/generate.ts makes seeded material for drills: rhythms, sight-reading pieces in five-finger positions, ear-test items and tunes to play back. src/lib/practice/rhythm.ts judges a rhythm tapped on any key, and takes the microphone's taps only when there are no others (`tapTimes`), as it also hears taps on the screen. src/content/drills.ts holds each drill's levels, and src/ui/drills/ runs the ear, rhythm and playback drills in sets that earn stars; src/lib/audio/sounds.ts plays their material.
- Notes can carry a dynamic and a target loudness (`dyn`, `loud`), staccato and accents, and `Score.marks` holds the dynamics, hairpins and slurs; a note under a hairpin or slur keeps the mark's index. On a MIDI keyboard the session records each credited note's velocity and key release, and src/lib/practice/touch.ts judges them in the result (`touch`).
- The session also keeps a take of each run (`take`): every key from MIDI, the computer keys or the screen, in run time with the pauses left out. The microphone records what it hears through `mic.tape` (src/lib/audio/tape.ts) instead, and src/ui/ListenBack.tsx plays either back and saves it as a WAV file (render.ts, wav.ts).
- `featuresOf` (src/lib/music/features.ts) reads what a piece asks of the player from its notation: metre, note values, key, accidentals, ledger notes, chords, shifts, the thumb passing under, one hand holding under the other and hands together.
- `layoutSheet` (src/lib/notation/layout.ts) places a Score on a grand staff with x proportional to time, so the sheet scrolls under a fixed cursor. For the page view, src/lib/notation/pages.ts breaks a piece into systems of whole bars and slices the score for each, and PageView lays each out on its own. glyphs.ts is generated from the Bravura font by scripts/extract-glyphs.mjs: change the script and run `npm run glyphs` instead of editing it.

### The practice screen
src/ui/Practice.tsx creates one session, one audio `Scheduler` and one `FrameBus` (src/ui/frame.ts) for a song or lesson exercise. Each animation frame runs `session.update(now)`, then `scheduler.tick()`, then every view registered with `useFrame`: FallingNotes draws on a canvas and SheetView scrolls an SVG. React state changes only when a value derived in the loop changes.

### Inputs
- MIDI, computer keys, on-screen keys and the microphone all report to the `input` hub (src/lib/input/hub.ts) as `NoteEvent`s timed with `performance.now()`.
- src/lib/sound.ts plays the piano for the player's own presses: never for the microphone, and for MIDI only when the `midiSound` setting is on. The practice screen, lessons, trainer, free play and the on-screen keyboard subscribe to the hub for their own logic.
- The pitch detector (src/lib/input/pitch.ts) is pure and is tested with synthetic tones. mic.ts feeds it live audio, tells it which notes are expected next and drops keys the app itself just played, which the audio engine remembers (`sounds`, `soundedWithin`).
- How loud the microphone hears the piano varies with the phone, the distance and the instrument, so the detector has no loudness floor above near silence: an attack must rise over the room's background, which it learns while no key sounds.
- The detector marks the keys it is sure of. src/lib/practice/listening.ts holds the microphone rules the practice screen and the benchmark share: which keys to expect, which heard keys are judged (a key that would be credited, or a sure one within an octave of the player's notes, which then counts as a wrong note), and `MIC_DELAY_MS`, the session's `inputDelayMs` while the microphone listens, so a note stays open until the detector's late report of it can arrive.
- bench/ runs the detector and those rules on real piano recordings, and on the library songs and course exercises played from piano samples, so content changes shift its songs set. `DEFAULT_TUNING` in pitch.ts was chosen on its tune set: change it only with a benchmark run that shows why, and report the test set.
- mic.ts and midi.ts have a state for each reason a device can't be used (not https, no browser support, blocked by the embedding page's permissions policy, refused), and src/ui/InputPanel.tsx turns each into a message.
- camera.ts has the same states for the camera, which src/ui/Mirror.tsx shows as a mirror with posture checks. Nothing is recorded.

### Audio
- src/lib/audio/engine.ts owns the shared AudioContext, created on first use from a user gesture through `audio.ensure()`. scheduler.ts schedules accompaniment and metronome clicks 120 ms ahead on the AudioContext clock.
- piano.ts plays recordings of a Steinway from the University of Iowa Musical Instrument Samples: every third key from C1 to C8 at pp, mf and ff, as MP3s in public/piano/. A note plays the nearest recorded key at the dynamic nearest its velocity (`keyOf`, `layerOf`), and `dbOf` keeps loudness continuous with velocity. Recordings load on demand, the piece's keys first (`prepare`), and decode at their own 44.1 kHz. Until one loads a soft tone stands in, and where they can't load the synthesised piano (`renderPianoTone`, harmonic so it measures in tune) does.
- scripts/piano-samples.mjs makes the recordings and src/lib/audio/samples.ts, their tuning corrections and gains: run `npm run piano` instead of editing either. It measures each recording's pitch as a tuner reads it and tunes it to equal temperament up to C6, with the recorded piano's stretch, smoothed, above. render.ts mixes a take with the loaded recordings, else the synth.

### Installing and offline
- public/manifest.webmanifest makes Keyfall installable; its paths are relative, like the build's. The PNGs in public/icons are renders of the logo in public/favicon.svg, full-bleed for the maskable and Apple icons.
- src/sw.js is the service worker. The `serviceWorker` plugin in vite.config.ts writes it to dist/sw.js with the build's files and a hash of them, so every build is a new version; public/screenshots stay out, as they only serve the install dialog. It answers from its cache, so the app runs offline, and a new version waits until the player chooses Update or the app next starts, so the code never changes under a practice run. tsconfig.sw.json typechecks it.
- src/lib/pwa.ts registers the worker in the build only, keeps Chromium's install prompt and knows the menu steps that install from Safari. src/ui/Install.tsx offers them on Home (until Not now clears the `installCard` setting) and in Options, and shows the update notice on the list pages.

### State and routing
- Shared state lives in module singletons: `store`, `input`, `midi`, `mic`, `computerKeys`, `audio`, `piano` and `pwa`. Components read the ones they display through `useSyncExternalStore` hooks such as `useSettings`, `useProgress` and `useKeysBase`.
- src/lib/store.ts saves settings and progress under one localStorage key and merges saved settings over `DEFAULT_SETTINGS`, so a new setting needs a default there. Storage errors are swallowed, so the app also runs where storage is blocked.
- Progress keeps each library song's practice setup (`setups`) and, by piece, the one thing to change noted after listening back (`focus`). `streakOf` works out the streak and its freezes from the practised days, and `lessonsDone` keeps the lessons finished with a star.
- Progress also keeps what happens with a teacher (`teacher`): the week's tasks, notes, filed lessons and the teacher's marks on skills. src/lib/teacher.ts sums up the practice since the last lesson for the Teacher page. `exportState` and `importState` write everything to a file and read it back over the defaults.
- Routes are plain hashes: `#songs`, `#teacher`, `#play-<song id>`, `#lesson-<lesson id>`, `#sight-<level>`. A new page needs a `Route` case and a `parseHash` entry in src/lib/router.ts, and an entry in `pageFor`, `TITLES` and, for list pages, `NAV` in src/App.tsx.

### Content
- src/content/songs.ts is the song library. Songs are public-domain melodies in Keyfall's own arrangements, without lyrics.
- src/content/skills.ts is the skills map: what a player learns on the way to ABRSM Grade 1 and RCM Level 1, in nine strands and four stages, each skill with a test, who can judge it (the app, a MIDI keyboard or a teacher), the skills it needs and its sources.
- src/content/technique.ts writes out the exams' technique (five-finger patterns, scales, contrary motion, triads, arpeggios and the chromatic scale) with the usual fingering. `TECHNIQUE_GROUPS` sorts the exercises by the skills they belong to, and the practice screen opens them by id (`#play-tech-...`) through `techniqueById`.
- src/content/course.ts is the course: units, each of one stage, of lessons made of `read`, `find`, `quiz`, `play`, `ear`, `tap`, `playback`, `sight` and `improvise` steps. Each lesson lists the skills it `teaches` and can list skills it `reviews`. A `play` step opens the practice screen with an exercise or a library song, a `sight` step a new sight-reading piece, an `improvise` step a tune made up over chords (judged by src/lib/practice/improvise.ts), and a `read` step with `mirror` offers the camera mirror. A lesson's stars are the fewest earned on any step in `SCORED`.
- The content tests require every song and exercise to parse without errors or warnings and every song to lay out on the sheet.
- course.test.ts checks the course against the skills map: every skill is taught once, after the skills it `needs`, in a unit of its stage; each play step's features map to skills already taught (`FEATURE_SKILL`), with at most one new feature per piece; help never grows within a lesson; each lesson ends in Play mode, from the sheet alone once `read.from-staff` is taught; and each ear, sight-reading and creative skill the app judges has a matching step (`EXERCISED_BY`). A new feature needs an entry in `FEATURE_SKILL`, and a new skill a lesson that teaches it.

## Conventions
- Colours are CSS custom properties defined with `light-dark()` in the `:root` of src/styles.css: the right hand is `--coral`, the left hand `--peri` and mistakes `--bad`. FallingNotes reads its canvas colours from hidden swatch elements, so they follow the theme.
- UI copy uses British spelling (colour, practise as the verb, licence) and typographic apostrophes (’).

## Build and deploy
- vite.config.ts sets `base: './'`, so dist/ works from any folder, and the build writes the Bravura licence and the bundled packages' licences to dist/licenses/.
- Every push to `main` runs .github/workflows/deploy.yml: `npm ci`, `npm test`, `npm run build`, then a deploy of dist/ to GitHub Pages.
- Every pull request runs .github/workflows/checks.yml: `npm ci`, `npm test` and `npm run build`.
