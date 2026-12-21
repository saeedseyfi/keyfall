// A set of drill items: which one is showing, the score of each, and the stars for the set.
import { useEffect, useRef, useState } from 'react';
import { drillStars } from '../../content/drills';
import { Stars } from '../Icons';

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export function useDrillSet(count: number, onDone?: (stars: number) => void) {
  const [seed, setSeed] = useState(newSeed);
  const [at, setAt] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const finished = at >= count;
  const total = scores.reduce((a, b) => a + b, 0);
  const stars = drillStars(scores.length ? total / count : 0);
  useEffect(() => {
    if (finished) onDoneRef.current?.(stars);
  }, [finished, stars]);
  return {
    seed,
    at,
    finished,
    total,
    stars,
    /** The score of the item showing, from 0 to 1; only the first counts. */
    record: (score: number) => setScores((list) => (list.length > at ? list : [...list, score])),
    next: () => setAt((a) => a + 1),
    again: () => {
      setSeed(newSeed());
      setAt(0);
      setScores([]);
    },
  };
}

export function DrillSummary({ stars, line, onAgain }: { stars: number; line: string; onAgain: () => void }) {
  return (
    <div className="drill-done">
      <Stars value={stars} />
      <p>{line}</p>
      <button className="btn" onClick={onAgain}>
        Another set
      </button>
    </div>
  );
}
