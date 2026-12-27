// What a run counts for: the proof or piece it belongs to, and how many times it has been
// right.
import { activityById } from '../content/activities';
import { PATH } from '../content/path';
import { GOOD_DAYS, GOOD_TIMES, currentUnit, pieceStatus, proofStatus, setStatus, type ProofStatus, type Run } from '../lib/journey';
import { named } from '../lib/names';
import { useProgress, type Progress } from '../lib/store';
import { shortDate } from '../lib/teacher';
import { Dots } from './Icons';

export interface Purpose {
  title: string;
  items: string[];
  status: ProofStatus;
}

/** The proof or piece an activity shows, from the current unit where it has one there. */
export function purposeOf(p: Progress, activity: string): Purpose | null {
  const set = p.teacher.pieces.find((x) => x.id === activity);
  if (set) return { title: set.title, items: [activity], status: setStatus(p, activity) };
  const now = currentUnit(p);
  const units = now ? [now, ...PATH.filter((u) => u !== now)] : PATH;
  for (const u of units) {
    const proof = u.proofs.find((x) => x.items.includes(activity));
    if (proof) return { title: proof.title, items: proof.items, status: proofStatus(p, proof) };
    if (u.pieces.includes(activity)) return { title: activityById(activity)!.title, items: [activity], status: pieceStatus(p, activity, u) };
  }
  return null;
}

/** A mark for each time something was right, up to those that make it learned. */
export function Times({ status }: { status?: ProofStatus }) {
  const n = status?.signed || status?.state === 'proven' ? GOOD_TIMES : Math.min(status?.times ?? 0, GOOD_TIMES);
  return <Dots n={n} of={GOOD_TIMES} label={`Right ${n} of ${GOOD_TIMES} times`} />;
}

/** `repeat` is whether an earlier run of the same visit was good, as only the first of them counts. */
export function Outcome({ activity, run, repeat }: { activity: string; run: Run; repeat?: boolean }) {
  const purpose = purposeOf(useProgress(), activity);
  if (!purpose) return null;
  const { status } = purpose;
  const title = named(purpose.title);
  const more = status.left.filter((i) => i !== activity).map((i) => named(activityById(i)?.title ?? i));
  let text: string;
  if (status.state === 'proven') text = run.good ? `${title}: proven. It comes back on ${shortDate(status.due!)}.` : `${title} was proven. Bring it back before it slips.`;
  else if (status.state === 'learned')
    text = run.good ? `${title}: learned. Right on ${status.days} of the ${GOOD_DAYS} days that prove it.` : `${title} was learned. Bring it back before it slips.`;
  else if (!run.good) text = status.times ? `This run doesn’t count. Right ${Math.min(status.times, GOOD_TIMES)} of ${GOOD_TIMES} times so far.` : 'It counts once a run is good.';
  else if (status.times >= GOOD_TIMES && more.length) text = `Still to get right: ${more.slice(0, 3).join(', ')}${more.length > 3 ? ` and ${more.length - 3} more` : ''}.`;
  else if (repeat) text = 'Right again. The next one counts after something else.';
  else text = `Right ${status.times} of ${GOOD_TIMES} times. Something else now, then again.`;
  return (
    <p className="outcome">
      <Times status={status} /> {text}
    </p>
  );
}
