// A line of a list to play from, with how far it has come: units' lessons and pieces on the
// path, and the teacher's pieces.
import type { ReactNode } from 'react';
import { GOOD_TIMES, isLearned, type ProofStatus } from '../lib/journey';
import { dayKey } from '../lib/store';
import { shortDate } from '../lib/teacher';
import { CheckIcon, LockIcon } from './Icons';

export type Mark = 'done' | 'next' | 'open' | 'locked';

export function Row({ href, title, note, mark, aside }: { href?: string; title: string; note?: string; mark: Mark; aside?: ReactNode }) {
  const body = (
    <>
      <span className="lesson-mark" aria-hidden="true">
        {mark === 'done' ? <CheckIcon /> : mark === 'locked' ? <LockIcon /> : null}
      </span>
      <span className="lesson-text">
        <span className="lesson-title">{title}</span>
        {note && <span className="muted">{note}</span>}
      </span>
      {aside}
    </>
  );
  return href ? (
    <a className={`lesson-row ${mark}`} href={href}>
      {body}
    </a>
  ) : (
    <span className={`lesson-row ${mark}`}>{body}</span>
  );
}

export function stateText(s: ProofStatus): string {
  if (s.signed) return `Signed off by your teacher ${shortDate(s.signed)}`;
  if (isLearned(s)) return `${s.state === 'proven' ? 'Proven' : 'Learned'} · ${s.due! > dayKey() ? `comes back ${shortDate(s.due!)}` : 'due for review'}`;
  if (s.times >= GOOD_TIMES) return `${s.left.length} still to get right`;
  return s.times ? `Right ${s.times} of ${GOOD_TIMES} times` : 'Not played right yet';
}
