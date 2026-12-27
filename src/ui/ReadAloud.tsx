// Reading one hand's notes aloud, without playing: a line moves over the page at a calm tempo
// and each note's name shows just after its time. Keyfall can't tell which names were said, so
// the player tells whether they had each one before it showed.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { click } from '../lib/audio/scheduler';
import { scoreOf } from '../lib/music/parse';
import { clickUnit, type SongDef } from '../lib/music/score';
import { markActivity, store, useSettings } from '../lib/store';
import { Choices } from './drills/choice';
import { useGoOn } from './GoOn';
import { CloseIcon } from './Icons';
import { Listening, useListens } from './Listening';
import { countIn, HowToStart } from './Perform';
import { TakeSheet } from './TakeSheet';
import { useAwake } from './wake';

interface Props {
  def: SongDef;
  title: ReactNode;
  subtitle: ReactNode;
  task: string;
  /** Seconds until it starts by itself; left out, it waits for the player. */
  auto?: number;
  onBack: () => void;
  /** Whether every name was said before it showed. */
  onDone: (good: boolean) => void;
  ways: (good: boolean, again: () => void) => ReactNode;
}

type Phase = 'ready' | 'count' | 'reading' | 'asked' | 'done';

/** How long after its note a name shows, in beats: time to say it first, but before the next. */
const LATER = 0.6;
const TICK_MS = 50;
const ANSWERS = ['Yes, every one', 'Not yet'];

export function ReadAloud({ def, title, subtitle, task, auto, onBack, onDone, ways }: Props) {
  useAwake();
  const settings = useSettings();
  // Without its dynamics, which would stand where the names show.
  const score = useMemo(() => ({ ...scoreOf(def), marks: [] }), [def]);
  const [phase, setPhase] = useState<Phase>('ready');
  const [count, setCount] = useState(0);
  /** The names up to this beat show. */
  const [shown, setShown] = useState(-1);
  const [good, setGood] = useState(false);
  /** When the first beat falls, on the clock events use, and the beats counted in before it. */
  const zero = useRef(0);
  const lead = useRef(0);
  const asked = useRef(0);
  const ms = 60000 / def.bpm;
  const beat = useCallback(() => (performance.now() - zero.current) / ms, [ms]);

  const start = useCallback(() => {
    const first = countIn(score, def.bpm);
    zero.current = first.start;
    lead.current = first.beats;
    setShown(-1);
    setCount(0);
    setPhase('count');
  }, [score, def.bpm]);

  // Counts the beats and shows the names as their time comes.
  const running = phase === 'count' || phase === 'reading';
  useEffect(() => {
    if (!running) return;
    const unit = clickUnit(score.time);
    const perBar = Math.round(score.measureBeats / unit);
    /** The next beat to click: those before the first note have been. */
    let next = 0;
    const timer = window.setInterval(() => {
      const now = beat();
      markActivity();
      // Each a moment ahead, on the sound's own clock.
      if (next < score.length - 1e-6 && (next - now) * ms < 2 * TICK_MS + 20) {
        const { clicks, metronomeVolume } = store.settings;
        if (clicks) click(audio.ensure().currentTime + Math.max(0, (next - now) * ms) / 1000, (next + lead.current) % score.measureBeats < 1e-6, metronomeVolume);
        next += unit;
      }
      if (now < 0) return setCount(now + lead.current < 0 ? 0 : (Math.floor((now + lead.current) / unit) % perBar) + 1);
      setPhase('reading');
      setShown(score.notes.findLast((n) => n.start <= now - LATER)?.start ?? -1);
      if (now < score.length + LATER) return;
      asked.current = performance.now();
      setShown(Infinity);
      setPhase('asked');
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [running, score, ms, beat]);

  const listens = useListens();
  const { left, counting } = useGoOn(start, { on: listens && phase === 'ready', after: auto });
  const answer = (k: number) => {
    setGood(k === 0);
    setPhase('done');
    onDone(k === 0);
  };
  const line = useCallback(() => Math.max(0, beat()), [beat]);
  const top = useCallback(() => 0, []);

  return (
    <div className="perform">
      <header className="practice-top">
        <button className="icon-btn" onClick={onBack} aria-label="Close">
          <CloseIcon />
        </button>
        <div className="practice-title">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </header>
      <main className="perform-body">
        <Listening>
          <div className="perform-page">
            <TakeSheet
              score={score}
              showFingers={settings.fingers}
              letters
              upTo={shown}
              beat={phase === 'reading' ? line : undefined}
              place={phase === 'reading' ? line : top}
              label="The music to read"
            />
            {phase === 'count' && (
              <div className="count-in" aria-live="assertive">
                {count || ''}
              </div>
            )}
          </div>
          <footer className={`perform-foot ${phase}`} aria-live="polite">
            {(phase === 'ready' || running) && <p>{task}</p>}
            {phase === 'ready' && (
              <>
                <HowToStart left={counting ? left : undefined} />
                <div className="row">
                  <button className="btn primary big" onClick={start}>
                    Start
                  </button>
                </div>
              </>
            )}
            {running && (
              <>
                <p>{phase === 'count' ? 'Get ready…' : 'Keep in time with the clicks.'}</p>
                <div className="row">
                  <button className="btn" onClick={start}>
                    Start over
                  </button>
                </div>
              </>
            )}
            {phase === 'asked' && (
              <div className="drill">
                <p className="drill-q">Did you say every name before it showed?</p>
                <Choices options={ANSWERS} right={null} wrong={[]} open since={() => asked.current} onChoose={answer} />
              </div>
            )}
            {phase === 'done' && ways(good, start)}
          </footer>
        </Listening>
      </main>
    </div>
  );
}
