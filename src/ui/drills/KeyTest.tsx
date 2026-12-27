// Finding keys on the piano: a key by its name, in any octave, or a note on the staff, in its
// own. The first key played answers; a wrong one is named, and the player goes on looking.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { onAnswer } from '../../lib/input/answer';
import { mic } from '../../lib/input/mic';
import { rng } from '../../lib/music/generate';
import { spellMidi } from '../../lib/music/theory';
import { named, noteName } from '../../lib/names';
import type { Clef } from '../../lib/notation/layout';
import { markActivity } from '../../lib/store';
import { MiniStaff } from '../MiniStaff';
import { DrillSummary, useDrillSet, type DrillProps } from './set';

export type KeyPool = { keys: { midi: number; name: string }[] } | { treble: number[]; bass: number[] };

interface Question {
  midi: number;
  /** Named keys count in any octave. */
  name?: string;
  clef?: Clef;
}

/** `count` questions from the pool, none twice running, those for the keys in `first` before the others. */
function questions(pool: KeyPool, count: number, seed: number, first: number[]): Question[] {
  const all: Question[] =
    'keys' in pool
      ? pool.keys
      : [...pool.treble.map((midi) => ({ midi, clef: 'treble' as const })), ...pool.bass.map((midi) => ({ midi, clef: 'bass' as const }))];
  const rand = rng(seed);
  const out: Question[] = [];
  let left: Question[] = all.filter((q) => first.includes(q.midi));
  while (out.length < count) {
    if (!left.length) left = [...all];
    const last = out[out.length - 1];
    const fits = left.filter((q) => q.midi % 12 !== (last?.midi ?? -1) % 12);
    const from = fits.length ? fits : left;
    const q = from[Math.floor(rand() * from.length)];
    left.splice(left.indexOf(q), 1);
    out.push(q);
  }
  return out;
}

const answers = (q: Question, midi: number) => (q.name ? midi % 12 === q.midi % 12 : midi === q.midi);

interface Props extends DrillProps {
  pool: KeyPool;
  /** The keys missed in the last set, for this one to begin with, and then those missed in it. */
  missed?: RefObject<number[]>;
}

export function KeyTest({ pool, count = 12, missed, onDone, outcome }: Props) {
  const set = useDrillSet(count, onDone);
  const [first] = useState(() => [...(missed?.current ?? [])]);
  const list = useMemo(() => questions(pool, count, set.seed, first), [pool, count, set.seed, first]);
  const q = list[Math.min(set.at, count - 1)];
  const [wrong, setWrong] = useState<number | null>(null);
  const [right, setRight] = useState(false);
  const since = useRef(performance.now());
  const times = useRef<number[]>([]);
  const live = useRef({ q, right, wrong, set });
  live.current = { q, right, wrong, set };

  useEffect(() => {
    since.current = performance.now();
    // A key asked for by name counts in any octave, and listening for it in all of them would find it in many others.
    mic.setExpected(q.name ? [] : [q.midi]);
    return () => mic.setExpected([]);
  }, [q, set.at]);

  useEffect(() => {
    if (missed) missed.current = [];
    let timer = 0;
    const asked = (midi: number) => answers(live.current.q, midi);
    const off = onAnswer(asked, (e, isRight) => {
      const s = live.current;
      if (s.right || s.set.finished) return;
      if (!isRight) {
        if (s.wrong === null) missed?.current.push(s.q.midi);
        s.set.record(0);
        setWrong(e.midi);
        return;
      }
      markActivity();
      s.set.record(1);
      if (s.wrong === null) times.current.push(performance.now() - since.current);
      setRight(true);
      live.current.right = true;
      timer = window.setTimeout(() => {
        setRight(false);
        setWrong(null);
        s.set.next();
      }, 650);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [missed]);

  if (set.finished) {
    const each = times.current.length ? times.current.reduce((a, b) => a + b, 0) / times.current.length / 1000 : null;
    return (
      <DrillSummary
        stars={set.stars}
        line={`${set.total} of ${count} right first time${each ? `, in ${each.toFixed(1)} seconds on average` : ''}.`}
        outcome={outcome}
      />
    );
  }
  return (
    <div className="drill key-test">
      <p className="drill-q">{q.name ? 'Play this key on your piano, in any octave.' : 'Play this note on your piano.'}</p>
      {q.name ? (
        <p className={`key-asked ${right ? 'good' : ''}`}>{named(q.name)}</p>
      ) : (
        <div className="figure">
          <MiniStaff clef={q.clef!} notes={[{ spelling: spellMidi(q.midi), cls: right ? 'good' : undefined }]} height={170} label={`A note on the ${q.clef} staff`} />
        </div>
      )}
      <p className={`feedback ${right ? 'good' : ''}`} aria-live="polite">
        {right
          ? 'Right.'
          : wrong === null
            ? '\u00a0'
            : !q.name && wrong % 12 === q.midi % 12
              ? 'The right name, in another octave. Look again.'
              : `That was ${noteName(wrong)}. Look again.`}
      </p>
      <p className="muted">
        {set.at + 1} of {count}
      </p>
    </div>
  );
}
