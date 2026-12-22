// A set of drill items: which one is showing, the score of each, and the stars for the set.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { drillStars } from '../../content/drills';
import { Stars } from '../Icons';

/** Told once a set is finished: its stars, and the share of it that was right. */
export type DrillDone = (stars: number, share: number) => void;

/** What every drill takes. Another set is a new one, with a key of its own. */
export interface DrillProps {
  count?: number;
  onDone?: DrillDone;
  /** Shown with the result in place of the stars. */
  outcome?: ReactNode;
  /** A test: each item once. */
  once?: boolean;
}

export function useDrillSet(count: number, onDone?: DrillDone) {
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [at, setAt] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const finished = at >= count;
  const total = scores.reduce((a, b) => a + b, 0);
  const share = scores.length ? total / count : 0;
  const stars = drillStars(share);
  useEffect(() => {
    if (finished) onDoneRef.current?.(stars, share);
  }, [finished, stars, share]);
  return {
    seed,
    at,
    finished,
    total,
    stars,
    /** The score of the item showing, from 0 to 1; only the first counts. */
    record: (score: number) => setScores((list) => (list.length > at ? list : [...list, score])),
    next: () => setAt((a) => a + 1),
  };
}

/** What to do, with the place in the set. */
export function Question({ at, count, children }: { at: number; count: number; children: ReactNode }) {
  return (
    <p className="drill-q">
      <span className="muted">
        {at + 1} of {count}
      </span>{' '}
      {children}
    </p>
  );
}

export function DrillSummary({ stars, line, outcome }: { stars: number; line: string } & Pick<DrillProps, 'outcome'>) {
  return (
    <div className="drill-done">
      {!outcome && <Stars value={stars} />}
      <p>{line}</p>
      {outcome}
    </div>
  );
}

/** Timers that end with the screen, and with the item once `clear` is called. */
export function useTimers() {
  const all = useRef<number[]>([]);
  const [timers] = useState(() => ({
    after: (ms: number, fn: () => void) => void all.current.push(window.setTimeout(fn, ms)),
    clear: () => {
      all.current.forEach((t) => window.clearTimeout(t));
      all.current = [];
    },
  }));
  useEffect(() => timers.clear, [timers]);
  return timers;
}
