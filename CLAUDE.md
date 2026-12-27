# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Keyfall is a piano course for the browser built with React 19, TypeScript and Vite. The player plays their own piano, heard through the microphone or MIDI: nothing is played on the screen or the computer's keys. It is a static site: everything runs in the browser, progress is saved in localStorage and recordings in IndexedDB. README.md describes the features, the song notation and deployment.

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
npm run bench:takes                               # benchmark of reading finished recordings
```

- Tests run in Node (`src/**/*.test.ts`), so a module they import must not touch browser globals when it loads.
- `noUnusedLocals` and `noUnusedParameters` are on, so unused code fails the typecheck and the build.

## Architecture

### The path and the day
- src/lib/journey.ts holds the rules of the path and is pure: dates come in as YYYY-MM-DD. It says what a good run is (`runOfTake`, `runOfDrill`), when something is learned (`GOOD_TIMES` good runs, each item right at least once) and when it is proven (right on `GOOD_DAYS` different days, or a teacher's sign-off), when it comes back for review, when lessons and units open (`lessonStatus`, `unitStatus`), how a unit's test is drawn, marked and opened again once what it showed has been right (`testOf`, `sitTest`, `toMend`), and what to practise (`planDay`, and `keepPlan`, which keeps the day's plan and adds a set while the day's goal isn't reached).
- What comes next opens by practice, never by waiting: learned is enough, and proven holds nothing back. Good runs count once a visit, which lasts until the player does something else (`withVisit`). Nothing already open is locked again.
- src/content/path.ts says what each unit asks for: its proofs, each with the skills it stands for, the activities that show them and the lesson it opens with, and its pieces. src/content/activities.ts gives everything a player can be asked to do one id (`activityById`), which progress is kept by.
- The pieces a teacher sets are pasted in as text. `readPiece` (src/content/own.ts) reads one, out of a whole message too, the store keeps it in `teacher.pieces` and hands the list to own.ts, and `activityById` finds it like the library's. They belong to no unit: `askedOf` lists them with the proofs, `setStatus` says how far one has come, `planDay` puts one after the warm-up of each set, in turns, and `withPiece` and `withoutPiece` change a plan already made.
- They are played in rounds, as at a lesson (src/lib/practice/rounds.ts, pure): the notes read aloud, then played saying them, played counting, and played with both hands, at `CALM` of the tempo. Every day has one of each. `progress.rounds` keeps a mark for each: `first` where the day's first go was right with nothing of the round practised before it, as the lesson gives one go, `later` where it came right after practice, `tried` where it hasn't yet. src/ui/Rounds.tsx runs the day's rounds one after another: the coach's steps (`helpFor`) come before one that has never been right, and the bars to mend after a go with slips. Once all are right, NowPage goes on with the coach from `stageAfter`, up to the piece's own tempo.
- The piece set last leads Today while its rounds are due (`roundsDue` in src/ui/WeekCard.tsx). Its card and the teacher's part show the week up to the next lesson (`weekOf`, src/ui/RoundGrid.tsx).
- A skill whose `judge` is the teacher is proven only by the teacher's mark or their sign-off of its proof, whatever its runs show (`skillState`).
- Practice with help counts as minutes only. Proof comes from runs recorded with `recordRun`: src/ui/Do.tsx runs any activity for real, playing through src/ui/Perform.tsx and drills through src/ui/drills/, and lessons record their drills and the pieces marked `real`.
- Today shows the teacher's piece and the plan, src/pages/NowPage.tsx works through its blocks, one straight after another, Path shows the units, and Progress holds the skills, films and recordings and, at `#teacher`, the teacher's part.

### Hands on the piano
- The player's hands are on the keys, so once practice has begun nothing needs the screen. What ends leads on through `GoOn` or `Ways` (src/ui/GoOn.tsx): by itself after `STAY` seconds, unless the `goOn` setting is off, with any key pressed on its own, or with a tap. Touching the screen anywhere else stops the count. A new screen that ends needs one too.
- `wayOn` (src/lib/practice/coach.ts) says what follows a run: what comes next, the bars to mend, or another try, and after `MOST_TRIES` something else.
- `Remote` (src/lib/input/remote.ts) tells a key pressed on its own from playing, and src/lib/input/choice.ts gives each answer of a quiz or an ear question a key. Both act only on `input.onPress`: keys that are the piano's for certain. From MIDI that is every key, at once. Through the microphone it is a `clear` key, far above what the noise of a room makes, once it has held its pitch for 0.2 s (src/lib/input/steady.ts), as a voice seldom does. Any other clear sound only breaks the quiet that a key pressed on its own needs.
- Runs in time, rhythms and recordings start with a key, or by themselves where one follows another, and stand by when nobody is heard.
- Browsers hold sound back until a tap: `useSoundOn` (src/ui/sound.ts) says whether a screen may play by itself, and the tap that opens practice lets it (`useSoundFromTaps`).
- Safari gives the screen lock only within a moment of a tap, so `useAwake` (src/ui/wake.ts) keeps one from the first screen of practice to the last. mic.ts listens again after a call or the lock screen took the microphone.
- What a screen asks for, its answers and what it says of them fit on a phone either way up without scrolling: on its side a lesson's picture stands beside the words (`.pictured`), the title of a step that asks something is hidden (`Asked`), and in practice the falling notes take the sheet's place while they help (`alone` in Practice.tsx).

### From text to score
- A song is a `SongDef` (src/lib/music/score.ts) in Keyfall's text notation, one string per hand and voice. `scoreOf` in src/lib/music/parse.ts turns it into a `Score` and caches it; `buildScore` also returns the parse errors and warnings. Notes are sorted by start, then pitch, a note's `id` is its index, and all times are in quarter-note beats.
- Notes can carry a dynamic and a target loudness (`dyn`, `loud`), staccato and accents, and `Score.marks` holds the dynamics, hairpins and slurs; a note under a hairpin or slur keeps the mark's index.
- src/lib/music/generate.ts makes seeded material for drills: rhythms, sight-reading pieces in five-finger positions, ear-test items and tunes to play back.
- `featuresOf` (src/lib/music/features.ts) reads what a piece asks of the player from its notation: metre, note values, key, accidentals, ledger notes, chords, shifts, the thumb passing under, one hand holding under the other and hands together.
- `layoutSheet` (src/lib/notation/layout.ts) places a Score on a grand staff. The scrolling sheet (SheetView) has x proportional to time, so it moves under a fixed cursor; with `page` set, the notes are spaced as in print. src/lib/notation/pages.ts breaks a piece into systems of whole bars and slices the score for each, and src/ui/systems.ts picks the largest size at which a page of them fits. PageView, TakeSheet and StaticSheet draw such pages. Where a page would show one system but not the next (`oneLine`), practice and recorded rounds slide one line past instead, so the player can read ahead; Perform moves it with `Paced`. glyphs.ts is generated from the Bravura font by scripts/extract-glyphs.mjs: change the script and run `npm run glyphs` instead of editing it.

### Practising with the coach
- `PracticeSession` (src/lib/practice/session.ts) is the practice engine: the transport in beats, the Wait, Play and Listen modes, which notes are the player's and which are accompaniment (`isUser`), judging, loops and results. It never reads the clock: callers pass the time to `update(now)` and `noteOn(midi, time)`, which is how session.test.ts drives it. Wait mode waits for notes, not in rests: a silence before the next step passes at the tempo first, and until then `currentStep` is null, so nothing is lit, expected or judged. What the screen marks as the one to play is `litStep`, which after a note longer than a beat also waits for its time, though a key played before counts. In a loop, its first step can follow its last at once. Play mode judges timing by `windows`, which narrow with each stage of the skills map (`windowsFor`).
- src/lib/practice/coach.ts holds how a piece is learned: its stages (`stagesFor`), the bars to take out after a run that went wrong (`weakSpot`), and repeating them until right three times running (`afterPass`), `MOST_PASSES` times at most. For a teacher's piece `stagesFor` gets `aloud`: its first steps are said aloud, the names of the notes and then the beats. A voice makes keys the detector is sure of, so in the stages marked `aloud` no key counts as a wrong note, live or in the recording. src/ui/Coach.tsx takes the player through them on the practice screen. It compares the setup it hands to `Practice` by value, as a new object starts the screen again, and `useProgress` renders every few seconds while the practice clock runs.
- src/ui/Practice.tsx creates one session, one audio `Scheduler` and one `FrameBus` (src/ui/frame.ts). Each animation frame runs `session.update(now)`, then `scheduler.tick()`, then every view registered with `useFrame`: FallingNotes draws on a canvas and SheetView scrolls an SVG. React state changes only when a value derived in the loop changes.
- A lesson step gives the session a `Goal`, the setup its stars are meant for: `starCap` limits the stars of a run with an easier one, and the result says which (`capped`).
- Through the microphone, each run and each loop pass in Play mode is also recorded. When it ends, src/lib/practice/review.ts reads the recording against the score, and the result counts the notes heard either way.

### Playing for real
- src/ui/Perform.tsx shows the music as a page, clicks one bar once a key is played, then records in silence. src/lib/takes/place.ts follows the keys heard to turn the page and to tell when the player has come to the end, so that a rest or a long note doesn't end a take. In a round spoken over (`aloud`) paced.ts does that from the beat the player was counted in with, as a voice makes keys of its own and covers some of the piano's, and `spokenOver` (judge.ts) leaves out of the reading the keys that belong nowhere and the touch.
- `Ear` (src/lib/takes/hear.ts) finds the attacks in the finished recording and what each added to the sound; for MIDI, `keysSource` (keys.ts) takes the presses. follow.ts aligns the attacks with the score's chords by dynamic programming, allowing for stops, steps back, wrong and missing notes, and judge.ts turns that into a verdict for each note, the tempo, the breaks and the touch. rhythm.ts judges how long each step from one chord to the next took, beside the player's own beat around it, and names a length misread all through (`misread`), which no good run may have except at sight. report.ts says what a good run still needs and the one thing to work on, with the bars to mend even after a good run (`mend`).
- src/lib/takes/library.ts keeps takes and films in IndexedDB: what each showed for good, and the sound or video of the latest ones only. file.ts makes a take into a file to save or send: its WAV, sample for sample, with the reading as its comment.

### Inputs
- MIDI and the microphone report to the `input` hub (src/lib/input/hub.ts) as `NoteEvent`s timed with `performance.now()`. `Listening` (src/ui/Listening.tsx) shows its children once one of them hears the piano, and until then how to get there, with the sound check once.
- src/lib/sound.ts plays the piano for keys pressed on MIDI when the `midiSound` setting is on.
- The pitch detector (src/lib/input/pitch.ts) is pure and is tested with synthetic tones. mic.ts feeds it live audio, tells it which notes are expected next, the app's own among them, and drops keys the app itself just played, which the audio engine remembers (`sounds`, `soundedWithin`).
- The metronome ticks above every partial the listeners use, and everything up there is cut from what they hear, live and in recordings (src/lib/audio/ticks.ts). Keep other sounds out of the times the microphone listens.
- The sound check (src/ui/SoundCheck.tsx, src/lib/input/roundtrip.ts) measures how late the app's own sound comes back through the microphone and keeps it as `latencyMs`.
- src/ui/NoteTuning.tsx (Options) lowers single keys' thresholds for this piano: `settings.keyEase`, in steps, applied by `PitchDetector.setEase`. Empty by default, so the benchmark isn't affected.
- How loud the microphone hears the piano varies with the phone, the distance and the instrument, so the detector has no loudness floor above near silence: an attack must rise over the room's background, which it learns while no key sounds and measures without the room's rumble.
- A key's partials make other keys: G holds B as its fifth. Expected keys pass on less, but only until a key that isn't expected is struck beside them (`strangerShare`), so expect no more keys than are asked for.
- The keys of a chord stay expected until the last of them is heard, and go to the detector as its `chord` too (`micExpected`): it takes any other key for a wrong one. They wait for more sound than a single key (`chordLength`), and may go down up to `lateMs` after the attack, dated back to it (`Detection.at`). In a chord of three keys or more, one that lies on another's first partials, such as the octave above it, can't be told from them, so it is taken as struck with the rest (`doubledShare`).
- An attack counts once: a key asked for only after another was answered needs a later one, or a chord that rings on would tick off the note after it.
- Drills and lesson steps that ask for one key at a time take their answers through `onAnswer` (src/lib/input/answer.ts): a right key heard by the microphone must be `strong`, at least half as strong as the strongest struck with it. Where a key counts in any octave, they expect none.
- The detector marks the keys it is sure of. src/lib/practice/listening.ts holds the microphone rules the practice screen and the benchmark share: which keys to expect, which heard keys are judged (a key that would be credited, or a sure one within an octave of the player's notes, which then counts as a wrong note), and `MIC_DELAY_MS`, the session's `inputDelayMs` while the microphone listens, so a note stays open until the detector's late report of it can arrive.
- bench/ runs the detector and those rules on real piano recordings, and on the library songs and course exercises played from piano samples, so content changes shift its songs set; `npm run bench:takes` reads the same songs as finished recordings. `DEFAULT_TUNING` in pitch.ts was chosen on the tune set: change it only with a benchmark run that shows why, and report the test set.
- bench/proven tests whether "proven" is true, on takes recorded on a phone with the piano's MIDI beside them. Its README.md fixes the steps, the pass marks and what changes if each fails, from before the first take: don't move them. The recordings in bench/proven/takes are private and never go into git.
- mic.ts and midi.ts have a state for each reason a device can't be used (not https, no browser support, blocked by the embedding page's permissions policy, refused), and src/ui/InputPanel.tsx and Listening.tsx turn each into a message. camera.ts has the same states for the camera.
- src/lib/practice/rhythm.ts judges a rhythm played on one key, and improvise.ts a tune made up over chords.

### Video checks
- src/lib/video/views.ts names what is filmed: a hand from the end of the keyboard, or the whole player from the side. src/ui/VideoCheck.tsx films it for 15 seconds, once the view is good, and FilmReport.tsx shows what it found.
- src/lib/video/models.ts loads MediaPipe's hand or pose model, from src/lib/video/models/, when a check first needs it. Everything runs on the device. `@mediapipe/tasks-vision` stays at exactly 0.10.35: every release after it reports its use to Google.
- src/lib/video/checks.ts is pure: from the joints of each picture it measures the angles to check, says what is wrong with the view (`readPicture`), and judges a film (`judge`): a check fails when it is out of its range in `OFTEN` of the pictures or more. The ranges are Keyfall's own and wide. They have not been tested against pictures labelled right and wrong.
- `toFilm` in journey.ts says when a view is due. A film never locks anything, and the teacher still marks posture and hand shape; what the last one asked to change shows on Today and between blocks (src/ui/Mind.tsx).

### Audio
- src/lib/audio/engine.ts owns the shared AudioContext, created on first use from a user gesture through `audio.ensure()`. scheduler.ts schedules accompaniment and metronome ticks 120 ms ahead on the AudioContext clock, and plays a little late what the last frame has just passed (the first note, or the other hand's with a note that was waited for), and sounds.ts plays the drills' material.
- piano.ts plays recordings of a Steinway from the University of Iowa Musical Instrument Samples: every third key from C1 to C8 at pp, mf and ff, as MP3s in public/piano/. A note plays the nearest recorded key at the dynamic nearest its velocity (`keyOf`, `layerOf`), and `dbOf` keeps loudness continuous with velocity. Recordings load on demand, the piece's keys first (`prepare`), and decode at their own 44.1 kHz. Until one loads a soft tone stands in, which the detector doesn't take for a piano, so anything that listens to the app itself waits for `piano.load`. Where they can't load the synthesised piano (`renderPianoTone`, harmonic so it measures in tune) plays.
- scripts/piano-samples.mjs makes the recordings and src/lib/audio/samples.ts, their tuning corrections and gains: run `npm run piano` instead of editing either. It measures each recording's pitch as a tuner reads it and tunes it to equal temperament up to C6, with the recorded piano's stretch, smoothed, above.
- tape.ts records what the microphone hears. render.ts mixes a MIDI take with the loaded recordings, else the synth, and wav.ts writes either as a WAV file.

### Installing and offline
- public/manifest.webmanifest makes Keyfall installable; its paths are relative, like the build's. The PNGs in public/icons are renders of the logo in public/favicon.svg, full-bleed for the maskable and Apple icons, and the shortcuts' are the icons of their pages.
- src/sw.js is the service worker. The `serviceWorker` plugin in vite.config.ts writes it to dist/sw.js with the build's files and a hash of them, so every build is a new version; public/screenshots stay out, as they only serve the install dialog. It answers from its cache, so the app runs offline, and a new version waits until the player chooses Update or the app next starts, so the code never changes under a practice run. The video checks' files (`VIDEO_FILES`, about 29 MB) are kept from their first use, in a cache of their own that outlives versions. tsconfig.sw.json typechecks it.
- src/lib/pwa.ts registers the worker in the build only, keeps Chromium's install prompt and knows the menu steps that install from Safari. src/ui/Install.tsx offers them on Today (until Not now clears the `installCard` setting) and in Options, and shows the update notice on the list pages. An app installed from Safari doesn't share Safari's storage, so there the card also saves a copy of the progress to load in the app.

### State and routing
- Shared state lives in module singletons: `store`, `input`, `midi`, `mic`, `camera`, `audio`, `piano` and `pwa`. Components read the ones they display through `useSyncExternalStore` hooks such as `useSettings` and `useProgress`.
- src/lib/store.ts saves settings and progress under one localStorage key and merges saved settings over `DEFAULT_SETTINGS`, so a new setting needs a default there. Storage errors are swallowed, so the app also runs where storage is blocked.
- Progress keeps the evidence of each activity (`runs`), what is being played now (`visit`), the day each thing was learned (`learned`), the teacher's sign-offs (`signed`), the unit tests (`checks`), the lessons, the day's plan, the stage each piece has come to (`stages`), the films' results (`looks`), the seconds practised each day, and what happens with a teacher, with the pieces they set (`teacher`). src/lib/teacher.ts sums up the practice since the last lesson. `exportState` and `importState` write everything but the recordings to a file and read it back over the defaults.
- Routes are plain hashes: `#path`, `#lesson-<lesson id>`, `#play-<activity id>` for the coach, `#do-<activity id>` to play it for real, `#test-<unit id>`, `#film-<view>`. A new page needs a `Route` case and a `parseHash` entry in src/lib/router.ts, and an entry in `pageFor` and, for list pages, `NAV` in src/App.tsx.

### Content
- src/content/songs.ts is the song library. Songs are public-domain melodies in Keyfall's own arrangements, without lyrics.
- src/content/skills.ts is the skills map: what a player learns on the way to ABRSM Grade 1 and RCM Level 1, in nine strands and four stages, each skill with a test, who can judge it (the app, a MIDI keyboard or a teacher), the skills it needs and its sources.
- src/content/technique.ts writes out the exams' technique (five-finger patterns, scales, contrary motion, triads, arpeggios and the chromatic scale) with the usual fingering. `TECHNIQUE_GROUPS` sorts the exercises by the skills they belong to.
- src/content/drills.ts holds the levels of the generated drills.
- src/content/course.ts is the course: units, each of one stage, of lessons made of `read`, `find`, `quiz`, `play`, `ear`, `tap`, `playback`, `sight` and `improvise` steps. Each lesson lists the skills it `teaches` and can list skills it `reviews`. A `read` step with `look` offers a video check. A lesson's stars are the fewest earned on any step in `SCORED`, and it is done with one.
- The content tests require every song and exercise to parse without errors or warnings and every song to lay out on the sheet.
- course.test.ts checks the course against the skills map: every skill is taught once, after the skills it `needs`, in a unit of its stage; each play step's features map to skills already taught (`FEATURE_SKILL`), with at most one new feature per piece; help never grows within a lesson; each lesson ends in Play mode, from the sheet alone once `read.from-staff` is taught; and each ear, sight-reading and creative skill the app judges has a matching step (`EXERCISED_BY`). A new feature needs an entry in `FEATURE_SKILL`, and a new skill a lesson that teaches it.
- path.test.ts checks the path: a proof asks only for skills taught by the lesson it opens with, a piece opens once everything in it is taught, and every library song has a place. A new song needs one in path.ts.

## Conventions
- Code and content name notes by letter. Where a text is shown it goes through `named`, and a key's name through `noteName` (src/lib/names.ts), so that all of them follow the `names` setting (C D E or Do Re Mi); `labels` says whether names show on the keys. Give `named` one text at a time, not several joined: a title the player pasted in stays as it is. `solfege.test.ts` lists the texts that begin with the note A.
- Colours are CSS custom properties defined with `light-dark()` in the `:root` of src/styles.css: the right hand is `--coral`, the left hand `--peri` and mistakes `--bad`. FallingNotes reads its canvas colours from hidden swatch elements, so they follow the theme.
- UI copy uses British spelling (colour, practise as the verb, licence) and typographic apostrophes (’).

## Build and deploy
- vite.config.ts sets `base: './'`, so dist/ works from any folder, and the build writes the files in licenses/ (Bravura, MediaPipe) and the bundled packages' licences to dist/licenses/.
- Every push to `main` runs .github/workflows/deploy.yml: `npm ci`, `npm test`, `npm run build`, then a deploy of dist/ to GitHub Pages.
- Every pull request runs .github/workflows/checks.yml: `npm ci`, `npm test` and `npm run build`.
