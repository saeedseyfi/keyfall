import { useState } from 'react';
import { activityById } from '../content/activities';
import { ownById } from '../content/own';
import { named } from '../lib/names';
import { back, go } from '../lib/router';
import { finishPiece, useProgress } from '../lib/store';
import { PieceCoach } from '../ui/Coach';
import { Do } from '../ui/Do';
import type { Onward } from '../ui/GoOn';
import { purposeOf } from '../ui/Outcome';
import { Rounds } from '../ui/Rounds';
import { NotThere } from './TestPage';

const leave = () => back('path');

/** One activity for real, opened from the path: it leads to the rest of what it belongs to that isn't right yet, then to the day's practice. */
export function DoPage({ id }: { id: string }) {
  const [at, setAt] = useState(id);
  const progress = useProgress();
  const activity = activityById(at);
  if (!activity) return <NotThere what="This piece or exercise doesn’t exist." onBack={leave} />;
  const left = purposeOf(progress, at)?.status.left.find((x) => x !== at);
  const next: Onward = left ? { label: `Next: ${named(activityById(left)!.title)}`, go: () => setAt(left) } : { label: 'On to today’s practice', go: () => go('now') };
  return <Do key={at} activity={activity} onBack={leave} next={next} stay more={[{ label: 'Done', go: leave }]} />;
}

/** A piece or exercise with the coach, opened from the path, or the rounds of one the teacher set. */
export function PlayPage({ id }: { id: string }) {
  const activity = activityById(id);
  const own = ownById(id);
  const [real, setReal] = useState(false);
  if (own) {
    const on = () => {
      finishPiece(id);
      go('now');
    };
    return <Rounds piece={own} onBack={leave} then={{ label: 'On to today’s practice', go: on }} />;
  }
  if (activity?.kind !== 'play') return <NotThere what="This piece doesn’t exist." onBack={leave} />;
  if (real) return <DoPage id={id} />;
  return <PieceCoach id={id} def={activity.song} onBack={leave} onReady={() => setReal(true)} />;
}
