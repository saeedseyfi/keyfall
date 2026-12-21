// The trainer: drills outside the course. Notes to name, ear tests and playing back by ear,
// rhythms to tap, sight-reading at four levels, and the exams' technique.
import { useCallback, useEffect, useRef, useState } from 'react';
import { EAR_DRILLS, PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS } from '../content/drills';
import { skillById } from '../content/skills';
import { TECHNIQUE_GROUPS, technique, techniqueTitle } from '../content/technique';
import { input } from '../lib/input/hub';
import type { EarDrill } from '../lib/music/generate';
import { isBlackKey, keyName, spellMidi } from '../lib/music/theory';
import { recordTrainer, useProgress, useSettings } from '../lib/store';
import { EarTest } from '../ui/drills/EarTest';
import { PlaybackTest } from '../ui/drills/PlaybackTest';
import { TapTest } from '../ui/drills/TapTest';
import { Stars } from '../ui/Icons';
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

type Tab = 'notes' | 'ear' | 'rhythm' | 'sight' | 'scales';

const INTRO: Record<Tab, string> = {
  notes: 'Name the note: play the key, or pick its letter.',
  ear: 'Listen, then say what you heard, or play a tune back.',
  rhythm: 'Tap rhythms on any key, the pad or the space bar.',
  sight: 'A new piece each time. Look through it, then keep going whatever happens.',
  scales: 'The exams’ technique with the usual fingering, at the speeds the exams ask for.',
};

/** The tab last shown, kept while the app is open. */
let lastTab: Tab = 'notes';

export function Trainer() {
  const [tab, setTab] = useState<Tab>(lastTab);
  lastTab = tab;
  return (
    <div className="page trainer">
      <header className="page-head">
        <h1>Trainer</h1>
        <p className="muted">{INTRO[tab]}</p>
      </header>
      <Segmented<Tab>
        label="Drill"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'notes', label: 'Notes' },
          { value: 'ear', label: 'Ear' },
          { value: 'rhythm', label: 'Rhythm' },
          { value: 'sight', label: 'Sight-reading' },
          { value: 'scales', label: 'Scales' },
        ]}
      />
      {tab === 'notes' && <NoteTrainer />}
      {tab === 'ear' && <EarTab />}
      {tab === 'rhythm' && <RhythmTab />}
      {tab === 'sight' && <SightTab />}
      {tab === 'scales' && <ScalesTab />}
    </div>
  );
}

function EarTab() {
  const [drill, setDrill] = useState<EarDrill | 'playback'>('high-low');
  const [level, setLevel] = useState(0);
  return (
    <>
      <Segmented<EarDrill | 'playback'>
        label="Ear test"
        value={drill}
        onChange={setDrill}
        options={[...EAR_DRILLS.map((d) => ({ value: d.drill, label: d.label })), { value: 'playback' as const, label: 'Play it back' }]}
      />
      {drill === 'playback' && (
        <Segmented<number> label="Tune length" value={level} onChange={setLevel} options={PLAYBACK_LEVELS.map((l, i) => ({ value: i, label: l.label }))} />
      )}
      <div className="trainer-card drill-card">
        {drill === 'playback' ? <PlaybackTest key={level} spec={PLAYBACK_LEVELS[level].spec} count={5} /> : <EarTest key={drill} drill={drill} count={10} />}
      </div>
    </>
  );
}

function RhythmTab() {
  const [echo, setEcho] = useState(false);
  const [level, setLevel] = useState(0);
  return (
    <>
      <Segmented<'read' | 'echo'>
        label="How"
        value={echo ? 'echo' : 'read'}
        onChange={(v) => setEcho(v === 'echo')}
        options={[
          { value: 'read', label: 'Read and tap' },
          { value: 'echo', label: 'Hear and tap back' },
        ]}
      />
      <Segmented<number> label="Rhythms" value={level} onChange={setLevel} options={RHYTHM_LEVELS.map((l, i) => ({ value: i, label: l.label }))} />
      <div className="trainer-card drill-card">
        <TapTest key={`${echo}-${level}`} level={RHYTHM_LEVELS[level]} echo={echo} count={4} />
      </div>
    </>
  );
}

function SightTab() {
  return (
    <ul className="drill-list">
      {SIGHT_LEVELS.map((l, i) => (
        <li key={l.label} className="card">
          <h2>{l.label}</h2>
          <p className="muted">{l.body}</p>
          <a className="btn primary" href={`#sight-${i + 1}`}>
            Start
          </a>
        </li>
      ))}
    </ul>
  );
}

const HAND_NAMES = { R: 'Right hand', L: 'Left hand', both: 'Together' } as const;

function ScalesTab() {
  const songs = useProgress().songs;
  return (
    <ul className="drill-list">
      {TECHNIQUE_GROUPS.map((g) => (
        <li key={g.skill} className="card">
          <h2>{skillById(g.skill)?.title}</h2>
          <ul className="tech-list">
            {g.items.map((item, i) => (
              <li key={i}>
                <span>
                  {techniqueTitle({ ...item.spec, hands: 'R' })} <span className="muted">· {item.spec.bpm} beats a minute</span>
                </span>
                <span className="row">
                  {item.hands.map((hands) => {
                    const id = technique({ ...item.spec, hands }).id;
                    return (
                      <a key={hands} className="btn small" href={`#play-${id}`}>
                        {HAND_NAMES[hands]}
                        {(songs[id]?.stars ?? 0) > 0 && <Stars value={songs[id].stars} />}
                      </a>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function NoteTrainer() {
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
    <>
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
    </>
  );
}
