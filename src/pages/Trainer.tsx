import { useCallback, useEffect, useRef, useState } from 'react';
import { input } from '../lib/input/hub';
import { isBlackKey, keyName, spellMidi } from '../lib/music/theory';
import { recordTrainer, useProgress, useSettings } from '../lib/store';
import { Keyboard } from '../ui/Keyboard';
import { MiniStaff } from '../ui/MiniStaff';
import { Segmented } from '../ui/Practice';

type Range = 'treble' | 'bass' | 'both';
type Clef = 'treble' | 'bass';

const POOL: Record<Clef, number[]> = {
  treble: naturals(60, 79),
  bass: naturals(41, 60),
};
const KEYS: Record<Range, [number, number]> = { treble: [60, 84], bass: [36, 60], both: [36, 84] };
const LETTERS = [0, 2, 4, 5, 7, 9, 11];

function naturals(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let m = lo; m <= hi; m++) if (!isBlackKey(m)) out.push(m);
  return out;
}

interface Question {
  midi: number;
  clef: Clef;
}

function ask(range: Range, previous?: Question): Question {
  for (;;) {
    const clef: Clef = range === 'both' ? (Math.random() < 0.5 ? 'treble' : 'bass') : range;
    const pool = POOL[clef];
    const midi = pool[Math.floor(Math.random() * pool.length)];
    if (!previous || previous.midi !== midi) return { midi, clef };
  }
}

export function Trainer() {
  const settings = useSettings();
  const progress = useProgress();
  const [range, setRange] = useState<Range>('treble');
  const [q, setQ] = useState<Question>(() => ask('treble'));
  const [state, setState] = useState<'ask' | 'right' | 'wrong'>('ask');
  const [stats, setStats] = useState({ answered: 0, correct: 0, streak: 0 });
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  const latest = useRef({ q, state, stats, range });
  latest.current = { q, state, stats, range };
  const timer = useRef(0);

  const labelStyle = settings.labels === 'solfege' ? 'solfege' : 'letters';

  const answer = useCallback((given: { midi?: number; pc?: number }) => {
    const { q, state, stats, range } = latest.current;
    if (state === 'right') return;
    const ok = given.midi !== undefined ? given.midi === q.midi : given.pc === q.midi % 12;
    if (given.midi !== undefined) {
      setFlash(new Map([[given.midi, ok ? 'good' : 'bad']]));
      window.setTimeout(() => setFlash(new Map()), 300);
    }
    if (state === 'wrong') {
      // After a miss the answer is shown; playing it moves on without scoring.
      if (ok) {
        setState('right');
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          setQ(ask(range, q));
          setState('ask');
        }, 500);
      }
      return;
    }
    const next = { answered: stats.answered + 1, correct: stats.correct + (ok ? 1 : 0), streak: ok ? stats.streak + 1 : 0 };
    setStats(next);
    recordTrainer(1, ok ? 1 : 0, next.streak);
    if (ok) {
      setState('right');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setQ(ask(range, q));
        setState('ask');
      }, 450);
    } else {
      setState('wrong');
    }
  }, []);

  useEffect(
    () =>
      input.subscribe((e) => {
        if (e.on) answer({ midi: e.midi });
      }),
    [answer],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const changeRange = (r: Range) => {
    setRange(r);
    setQ(ask(r));
    setState('ask');
  };

  const [lo, hi] = KEYS[range];
  const shown = state === 'wrong' || state === 'right';
  const expected = shown ? new Map([[q.midi, state === 'right' ? ('R' as const) : ('L' as const)]]) : undefined;

  return (
    <div className="page trainer">
      <header className="page-head">
        <h1>Note trainer</h1>
        <p className="muted">Name the note: play the key, or pick its letter.</p>
      </header>
      <Segmented<Range>
        label="Clef"
        value={range}
        onChange={changeRange}
        options={[
          { value: 'treble', label: 'Treble' },
          { value: 'bass', label: 'Bass' },
          { value: 'both', label: 'Both' },
        ]}
      />
      <div className={`trainer-card ${state}`}>
        <MiniStaff clef={q.clef} notes={[{ spelling: spellMidi(q.midi), cls: state }]} height={168} label="The note to name" />
        <p className="trainer-feedback" aria-live="polite">
          {state === 'right' ? 'Right!' : state === 'wrong' ? `That was ${keyName(q.midi, labelStyle)}. Play it to go on.` : '\u00a0'}
        </p>
      </div>
      <div className="letters" role="group" aria-label="Note names">
        {LETTERS.map((pc) => (
          <button key={pc} className="btn letter" onClick={() => answer({ pc })}>
            {keyName(60 + pc, labelStyle)}
          </button>
        ))}
      </div>
      <Keyboard lo={lo} hi={hi} expected={expected} flash={flash} labels="none" className="trainer-keys" />
      <dl className="trainer-stats">
        <div>
          <dt>Streak</dt>
          <dd>{stats.streak}</dd>
        </div>
        <div>
          <dt>Right</dt>
          <dd>
            {stats.correct} of {stats.answered}
          </dd>
        </div>
        <div>
          <dt>Best streak</dt>
          <dd>{Math.max(progress.trainer.best, stats.streak)}</dd>
        </div>
      </dl>
    </div>
  );
}
