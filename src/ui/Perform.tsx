// Playing something for real: the music as a page, a bar counted in once the player presses a
// key, then silence while they play and Keyfall records. The take is read against the score
// and reported on.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { piano, RENDER_RATE } from '../lib/audio/piano';
import { renderTake } from '../lib/audio/render';
import { click } from '../lib/audio/scheduler';
import { wavOf } from '../lib/audio/wav';
import { input } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import type { Run } from '../lib/journey';
import { scoreOf } from '../lib/music/parse';
import { clickUnit, type Score, type SongDef } from '../lib/music/score';
import { named } from '../lib/names';
import type { TakeNote } from '../lib/practice/session';
import { lessonsDone, markActivity, store, useSettings } from '../lib/store';
import { chordsOf } from '../lib/takes/follow';
import { Ear } from '../lib/takes/hear';
import { Paced } from '../lib/takes/paced';
import { Place } from '../lib/takes/place';
import { read, spokenOver } from '../lib/takes/judge';
import { keysSource } from '../lib/takes/keys';
import { keepRecording, type Take } from '../lib/takes/library';
import { adviceFor, counted, runOf, type Advice, type Sort } from '../lib/takes/report';
import { useGoOn } from './GoOn';
import { CloseIcon } from './Icons';
import { Listening, useListens } from './Listening';
import { Mind } from './Mind';
import { TakeReport } from './TakeReport';
import { TakeSheet } from './TakeSheet';
import { useAwake } from './wake';

interface Props {
  /** The activity, which the take is kept under. */
  id: string;
  def: SongDef;
  title: string;
  subtitle?: ReactNode;
  sort: Sort;
  /** Seconds to look through the music before it starts, as in a sight-reading test; with a task, only where it starts by itself. */
  preview?: number;
  /** Begins with that look by itself. */
  auto?: boolean;
  /** What to do besides playing it, said until it's over: one of the rounds of a teacher's piece. No names stand by the notes then. */
  task?: string;
  /** Which part of the piece it is, for its recordings. */
  part?: string;
  /** The player says the names or counts over their playing, so a voice is in the recording. */
  aloud?: boolean;
  onBack: () => void;
  /** Called with each run as soon as it is read. */
  onRun: (run: Run) => void;
  onPractise?: (bars?: [number, number]) => void;
  /** What a run counts for, under the verdict. */
  outcome?: (run: Run) => ReactNode;
  /** What leads on from the report: playing again, the bars it says to work on, or something else. */
  ways: (run: Run, again: () => void, advice: Advice | null) => ReactNode;
  /** One go only, so no starting over. */
  once?: boolean;
  /** As in an exam: any part may be tried out during the look, so no key ends it, and nothing is brought to mind. */
  test?: boolean;
}

type Phase = 'ready' | 'look' | 'count' | 'playing' | 'reading' | 'silent' | 'done';

/** Clicks a bar, and up to an upbeat, before the first note. Returns when that falls on the clock events use. */
export function countIn(score: Score, bpm: number): { start: number; beats: number; unit: number; msPerBeat: number } {
  const ctx = audio.ensure();
  const unit = clickUnit(score.time);
  const beats = score.measureBeats + (score.pickup > 0 ? score.measureBeats - score.pickup : 0);
  const spb = 60 / bpm;
  const t0 = ctx.currentTime + 0.15 + beats * spb;
  for (let b = 0; b < beats - 1e-6; b += unit) click(t0 - (beats - b) * spb, Math.abs(b % score.measureBeats) < 1e-6, 0.8);
  return { start: performance.now() + (t0 - ctx.currentTime) * 1000, beats, unit, msPerBeat: spb * 1000 };
}

/** Silence after which a take that broke off ends by itself, at least; one never begun takes twice as long. */
const GIVEN_UP_MS = 7000;

export function Perform({ id, def, title, subtitle, sort, preview = 0, auto = false, task, part, aloud = false, onBack, onRun, onPractise, outcome, ways, once = false, test = false }: Props) {
  useAwake();
  const settings = useSettings();
  const score = useMemo(() => scoreOf(def), [def]);
  const chords = useMemo(() => chordsOf(score), [score]);
  const bpm = def.bpm;
  const [phase, setPhaseState] = useState<Phase>(auto && preview ? 'look' : 'ready');
  const phaseNow = useRef<Phase>(phase);
  const setPhase = useCallback((p: Phase) => {
    phaseNow.current = p;
    setPhaseState(p);
  }, []);
  const [count, setCount] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const timers = useRef<number[]>([]);
  const heard = useRef({ any: false, last: 0, from: 0, presses: [] as TakeNote[], down: new Map<number, TakeNote>() });
  const place = useRef<Place | Paced>(new Place(chords));
  /** Follows in time with the count-in, which moves a sliding line more evenly than key by key. */
  const pace = useRef<Paced | null>(null);
  const placed = useCallback(() => (phaseNow.current === 'playing' ? (pace.current ?? place.current).beat : phaseNow.current === 'ready' ? 0 : null), []);
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  // Names are written by the staff until reading it is taught.
  const letters = !task && !lessonsDone(store.progress).treble && sort === 'exercise';

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
  useEffect(
    () => () => {
      clear();
      mic.tape.discard();
      mic.setExpected([]);
    },
    [],
  );

  // What the player plays tells when the take is over; from a MIDI keyboard it is the take.
  useEffect(
    () =>
      input.subscribe((e) => {
        const h = heard.current;
        if (phaseNow.current !== 'playing') return;
        if (e.source === 'midi') {
          const at = e.time - h.from;
          const open = h.down.get(e.midi);
          if (open) open.end = at;
          h.down.delete(e.midi);
          if (e.on) {
            const n: TakeNote = { midi: e.midi, velocity: e.velocity, at, end: Infinity };
            h.presses.push(n);
            h.down.set(e.midi, n);
          }
        }
        if (e.on) {
          h.any = true;
          place.current.hear(e.midi, e.time);
          pace.current?.hear(e.midi, e.time);
          h.last = performance.now();
        }
      }),
    [],
  );

  const finish = useCallback(() => {
    if (phaseNow.current !== 'playing') return;
    const h = heard.current;
    const recording = mic.tape.stop();
    mic.setExpected([]);
    const ended = performance.now() - h.from;
    for (const n of h.presses) if (n.end === Infinity) n.end = ended;
    setPhase('reading');
    // Lets the screen show that it is being read first.
    later(60, () => {
      const byKeys = h.presses.length > 0;
      const source = byKeys ? keysSource(h.presses) : recording ? new Ear(recording.samples, recording.rate) : null;
      if (!source?.attacks.length) return setPhase('silent');
      const heard = read(source, score, bpm);
      const reading = aloud ? spokenOver(heard) : heard;
      const run = runOf(reading, bpm, sort);
      const wav = recording ? wavOf(recording.samples, recording.rate) : wavOf(renderTake(h.presses, (m, v) => piano.tone(m, v)), RENDER_RATE);
      const made: Take = {
        id: new Date().toISOString(),
        kind: 'take',
        activity: id,
        title,
        ...(part && { part }),
        sort,
        def,
        bpm,
        reading,
        run,
        audio: new Blob([wav], { type: 'audio/wav' }),
      };
      void keepRecording(made);
      markActivity();
      onRunRef.current(run);
      setTake(made);
      setPhase('done');
    });
  }, [score, bpm, sort, id, title, part, aloud, def, setPhase]);

  // Ends by itself soon after the last note, or once the player has given up.
  useEffect(() => {
    if (phase !== 'playing') return;
    const ms = 60000 / bpm;
    const ring = 1.4 * (score.length - (chords.at(-1)?.beat ?? 0)) * ms + 1200;
    let gap = 0;
    for (let i = 1; i < chords.length; i++) gap = Math.max(gap, chords[i].beat - chords[i - 1].beat);
    const given = Math.max(GIVEN_UP_MS, 3 * gap * ms);
    const timer = window.setInterval(() => {
      const h = heard.current;
      const now = performance.now();
      const quiet = now - h.last;
      const p = place.current;
      markActivity();
      if (p instanceof Paced) p.pass(now);
      pace.current?.pass(now);
      // Somebody counting aloud counts on after the last note.
      const over = p instanceof Paced ? p.ended(now) > ring : p.ended && quiet > ring;
      if (over || (h.any && quiet > given) || quiet > 2 * given) finish();
    }, 200);
    return () => window.clearInterval(timer);
  }, [phase, bpm, chords, score, finish]);

  const start = useCallback(() => {
    clear();
    setTake(null);
    const { start: at, beats, unit, msPerBeat } = countIn(score, bpm);
    setPhase('count');
    const now = performance.now();
    const clicks = Math.ceil(beats / unit - 1e-6);
    const perBar = Math.round(score.measureBeats / unit);
    for (let i = 0; i < clicks; i++) later(at - (beats - i * unit) * msPerBeat - now, () => setCount((i % perBar) + 1));
    // The recording starts between the last click and the first note, so the clicks stay out of it.
    const gap = (beats - (clicks - 1) * unit) * msPerBeat;
    later(at - now - Math.min(400, gap / 2), () => {
      mic.setExpected(score.notes.map((n) => n.midi));
      mic.tape.start(true);
      const t = performance.now();
      heard.current = { any: false, last: t, from: t, presses: [], down: new Map() };
      place.current = aloud ? new Paced(chords, score.length, msPerBeat, at) : new Place(chords);
      pace.current = aloud ? null : new Paced(chords, score.length, msPerBeat, at);
      setPhase('playing');
    });
  }, [score, chords, bpm, aloud, setPhase]);

  const begin = () => {
    if (!preview || task) return start();
    audio.ensure();
    setPhase('look');
  };
  const listens = useListens();
  useGoOn(begin, { on: listens && (phase === 'ready' || phase === 'silent') });
  // The look through a piece to sight-read counts down to its count-in.
  const { left, counting } = useGoOn(start, { on: listens && phase === 'look', after: preview, strict: !task, keys: !test });
  const stop = () => {
    clear();
    mic.tape.discard();
    setPhase('ready');
  };

  const beats = counted(score, bpm);
  const counts = preview
    ? `you get ${preview} seconds to look through the piece. Then Keyfall counts you in and records while you play. Keep going, whatever happens.`
    : 'Keyfall counts you in, then stays silent and records while you play it through once.';
  return (
    <div className="perform">
      <header className="practice-top">
        <button className="icon-btn" onClick={onBack} aria-label="Close">
          <CloseIcon />
        </button>
        <div className="practice-title">
          <h1>{named(title)}</h1>
          <p>{subtitle ?? `For real, at ${beats} beats a minute`}</p>
        </div>
      </header>
      <main className="perform-body">
        <Listening>
          {phase === 'done' && take ? (
            <>
              {/* A page of its own: the music's may be scrolled to its end. */}
              <div className="perform-page" key="report">
                <TakeReport take={take} outcome={outcome?.(take.run)} once={once} />
              </div>
              <footer className="perform-foot done">{ways(take.run, begin, once ? null : adviceFor(score, take.reading, bpm, sort))}</footer>
            </>
          ) : (
            <>
              <div className="perform-page">
                <TakeSheet score={score} showFingers={settings.fingers} letters={letters} place={placed} label="The music to play" />
                {phase === 'count' && (
                  <div className="count-in" aria-live="assertive">
                    {count || ''}
                  </div>
                )}
              </div>
              <footer className={`perform-foot ${phase}`} aria-live="polite">
                {task && phase !== 'silent' && phase !== 'reading' && <p>{task}</p>}
                {phase === 'ready' && (
                  <>
                    {!test && !preview && <Mind />}
                    {task ? (
                      <HowToStart />
                    ) : (
                      <p>
                        <b>Play any key:</b> {counts}
                      </p>
                    )}
                    <div className="row">
                      <button className="btn primary big" onClick={begin}>
                        Start
                      </button>
                      {onPractise && (
                        <button className="btn" onClick={() => onPractise()}>
                          Practise it first
                        </button>
                      )}
                    </div>
                  </>
                )}
                {phase === 'look' && task && (
                  <>
                    <HowToStart left={counting ? left : undefined} />
                    <div className="row">
                      <button className="btn primary big" onClick={start}>
                        Start
                      </button>
                    </div>
                  </>
                )}
                {phase === 'look' && !task && (
                  <>
                    <p>
                      Look through the piece: <b>{Math.ceil(left)}</b> s. {test ? 'Try out any part of it.' : 'Any key starts it sooner.'}
                    </p>
                    <button className="btn primary" onClick={start}>
                      I’m ready
                    </button>
                  </>
                )}
                {/* The same height for both, or the music would move as the first note is due. */}
                {(phase === 'count' || phase === 'playing') && (
                  <>
                    {phase === 'count' ? <p className="recording">Get ready…</p> : <Recording />}
                    <div className="row">
                      <button className="btn primary" onClick={finish} disabled={phase === 'count'}>
                        Done
                      </button>
                      {!once && (
                        <button className="btn" onClick={stop}>
                          Start over
                        </button>
                      )}
                    </div>
                  </>
                )}
                {phase === 'reading' && <p>Reading your take…</p>}
                {phase === 'silent' && (
                  <>
                    <p>Keyfall heard nothing. Move the device closer to the piano, then play any key to try again.</p>
                    <button className="btn primary" onClick={begin}>
                      Try again
                    </button>
                  </>
                )}
              </footer>
            </>
          )}
        </Listening>
      </main>
    </div>
  );
}

/** How a round starts, and in how many seconds by itself. On one line, as what stands there while it runs, or the music would move. */
export function HowToStart({ left }: { left?: number }) {
  return (
    <p>
      <b>Play any key</b>
      {left === undefined ? ' to start. A bar of clicks comes first.' : `, or wait ${Math.ceil(left)} s. Then a bar of clicks.`}
    </p>
  );
}

/** Shows that the take is being recorded, with how loud it comes in. */
function Recording() {
  const dot = useRef<HTMLSpanElement>(null);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => mic.subscribe(() => dot.current?.style.setProperty('--level', mic.level.toFixed(2))), []);
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p className="recording">
      <span ref={dot} className="rec-dot" aria-hidden="true" /> Recording{' '}
      <span className="muted" aria-hidden="true">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
    </p>
  );
}
