// What a run counts for: the proof or piece it belongs to, and how many days it has been
// right on.
import { activityById } from '../content/activities';
import { PATH } from '../content/path';
import { GOOD_DAYS, currentUnit, pieceStatus, proofStatus, type ProofStatus, type Run } from '../lib/journey';
import { useProgress, type Progress } from '../lib/store';
import { shortDate } from '../lib/teacher';

/** The proof or piece an activity shows, from the current unit where it has one there. */
export function purposeOf(p: Progress, activity: string): { title: string; status: ProofStatus } | null {
  const now = currentUnit(p);
  const units = now ? [now, ...PATH.filter((u) => u !== now)] : PATH;
  for (const u of units) {
    const proof = u.proofs.find((x) => x.items.includes(activity));
    if (proof) return { title: proof.title, status: proofStatus(p, proof) };
    if (u.pieces.includes(activity)) return { title: activityById(activity)!.title, status: pieceStatus(p, activity, u) };
  }
  return null;
}

export function Days({ days }: { days: number }) {
  const n = Math.min(days, GOOD_DAYS);
  return (
    <span className="days" role="img" aria-label={`Right on ${n} of ${GOOD_DAYS} days`}>
      {Array.from({ length: GOOD_DAYS }, (_, i) => (
        <i key={i} className={i < n ? 'on' : ''} />
      ))}
    </span>
  );
}

export function Outcome({ activity, run }: { activity: string; run: Run }) {
  const purpose = purposeOf(useProgress(), activity);
  if (!purpose) return null;
  const { title, status } = purpose;
  const more = status.left.filter((i) => i !== activity).map((i) => activityById(i)?.title ?? i);
  let text: string;
  if (status.state === 'proven') text = run.good ? `${title}: proven. It comes back on ${shortDate(status.due!)}.` : `${title} was proven. Bring it back before it slips.`;
  else if (!run.good) text = status.days ? `This run doesn’t count. Right on ${status.days} of ${GOOD_DAYS} days so far.` : `It counts once a run is good, on ${GOOD_DAYS} different days.`;
  else if (status.days >= GOOD_DAYS && more.length) text = `Still to get right: ${more.slice(0, 3).join(', ')}${more.length > 3 ? ` and ${more.length - 3} more` : ''}.`;
  else text = `Right on ${status.days} of ${GOOD_DAYS} days. Play it again on another day.`;
  return (
    <p className="outcome">
      <Days days={status.days} /> {text}
    </p>
  );
}
