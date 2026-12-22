import { activityById } from '../content/activities';
import type { Lesson } from '../content/course';
import { BEYOND, PATH, type Proof, type UnitPath } from '../content/path';
import { STAGES } from '../content/skills';
import { GOOD_DAYS, GOOD_TIMES, MARKS, currentUnit, gradeOf, isLearned, lessonStatus, pieceStatus, proofStatus, toMend, unitStatus, type ProofStatus } from '../lib/journey';
import { dayKey, useProgress, type Progress } from '../lib/store';
import { shortDate } from '../lib/teacher';
import { CheckIcon, LockIcon } from '../ui/Icons';
import { Times } from '../ui/Outcome';

export function Path() {
  const progress = useProgress();
  const now = currentUnit(progress);
  return (
    <div className="page path">
      <header className="page-head">
        <h1>Your path</h1>
        <p className="muted">
          Thirteen units, from the first key to Grade 1. A unit opens once you have learned the one before, each skill right {GOOD_TIMES} times with something else in between,
          and passed its test. What was right on {GOOD_DAYS} different days is proven.
        </p>
      </header>
      {PATH.map((u, i) => (
        <section key={u.unit.id}>
          {u.unit.stage !== PATH[i - 1]?.unit.stage && (
            <p className="stage-head">
              {STAGES[u.unit.stage].title}
              {STAGES[u.unit.stage].exams && ` · up to ${STAGES[u.unit.stage].exams}`}
            </p>
          )}
          <UnitCard u={u} n={i + 1} progress={progress} now={u === now} />
        </section>
      ))}
      <section>
        <p className="stage-head">Beyond Grade 1</p>
        <ul className="path-list">
          {BEYOND.map((id) => (
            <li key={id}>
              <Row href={now ? undefined : `#play-${id}`} title={activityById(id)!.title} note={now ? 'Opens at the end of the path' : 'A piece to grow into'} mark={now ? 'locked' : 'open'} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function UnitCard({ u, n, progress, now }: { u: UnitPath; n: number; progress: Progress; now: boolean }) {
  const s = unitStatus(progress, u);
  const check = progress.checks[u.unit.id];
  const mend = toMend(progress, u);
  const line =
    s.state === 'passed'
      ? `Passed ${shortDate(check.passed!)} · ${check.best} of ${MARKS.total}${gradeOf(check.best) === 'Pass' ? '' : `, ${gradeOf(check.best)?.toLowerCase()}`}`
      : s.state === 'locked'
        ? 'Opens when you pass the unit before'
        : `${s.lessons} of ${u.unit.lessons.length} lessons · ${s.learned} of ${s.asked} learned`;
  return (
    <details className={`unit-card ${s.state}`} open={now}>
      <summary>
        <span className="unit-num">{s.state === 'passed' ? <CheckIcon /> : s.state === 'locked' ? <LockIcon /> : n}</span>
        <span className="lesson-text">
          <span className="unit-title">{u.unit.title}</span>
          <span className="muted">{line}</span>
        </span>
      </summary>
      <h3>Lessons</h3>
      <ul className="path-list">
        {u.unit.lessons.map((l) => (
          <LessonRow key={l.id} lesson={l} progress={progress} />
        ))}
      </ul>
      <h3>To learn</h3>
      <ul className="path-list">
        {u.proofs.map((p) => (
          <ProofRow key={p.id} proof={p} progress={progress} status={proofStatus(progress, p)} shut={s.state === 'locked'} u={u} />
        ))}
      </ul>
      {u.pieces.length > 0 && (
        <>
          <h3>{u.learn < u.pieces.length ? `Pieces: learn ${u.learn} of these ${u.pieces.length}` : u.learn === 1 ? 'Piece' : 'Pieces'}</h3>
          <ul className="path-list">
            {u.pieces.map((id) => {
              const st = pieceStatus(progress, id, u);
              const song = activityById(id)!;
              const shut = s.state === 'locked' || st.state === 'waiting';
              return (
                <li key={id}>
                  <Row
                    href={shut ? undefined : `#play-${id}`}
                    title={song.title}
                    note={shut ? `Opens with ${title(u, u.piecesAfter)}` : stateText(st)}
                    mark={shut ? 'locked' : isLearned(st) ? 'done' : 'open'}
                    aside={shut ? undefined : <Times status={st} />}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
      {s.state !== 'locked' && s.state !== 'passed' && (
        <div className="unit-test">
          <p>
            {mend.length
              ? `Your last test: ${check.marks} of ${MARKS.total}. Get ${mend.map((id) => `“${activityById(id)?.title ?? id}”`).join(', ')} right, then sit it again.`
              : s.state === 'ready'
                ? 'Everything here is learned. The test decides.'
                : 'Know all this already? Sit the test now. With a distinction the next unit opens at once.'}
          </p>
          <a className={`btn ${s.state === 'ready' ? 'primary' : ''}`} href={`#test-${u.unit.id}`}>
            {mend.length ? 'Practise what it showed' : s.state === 'ready' ? 'Take the test' : 'Test out'}
          </a>
        </div>
      )}
    </details>
  );
}

const title = (u: UnitPath, lesson: string) => `“${u.unit.lessons.find((l) => l.id === lesson)!.title}”`;

function stateText(s: ProofStatus): string {
  if (s.signed) return `Signed off by your teacher ${shortDate(s.signed)}`;
  if (isLearned(s)) return `${s.state === 'proven' ? 'Proven' : 'Learned'} · ${s.due! > dayKey() ? `comes back ${shortDate(s.due!)}` : 'due for review'}`;
  if (s.times >= GOOD_TIMES) return `${s.left.length} still to get right`;
  return s.times ? `Right ${s.times} of ${GOOD_TIMES} times` : 'Not played right yet';
}

function LessonRow({ lesson, progress }: { lesson: Lesson; progress: Progress }) {
  const s = lessonStatus(progress, lesson);
  const needs = s.needs;
  const why = !needs
    ? lesson.summary
    : 'lesson' in needs
      ? `After “${needs.lesson.title}”`
      : 'proof' in needs
        ? `First get “${needs.proof.title}” right once`
        : lesson.summary;
  return (
    <li>
      <Row href={s.state === 'locked' ? undefined : `#lesson-${lesson.id}`} title={lesson.title} note={why} mark={s.state === 'done' ? 'done' : s.state === 'open' ? 'next' : 'locked'} />
    </li>
  );
}

function ProofRow({ proof, progress, status, shut, u }: { proof: Proof; progress: Progress; status: ProofStatus; shut: boolean; u: UnitPath }) {
  const waiting = shut || status.state === 'waiting';
  const good = (id: string) => (progress.runs[id]?.good.length ?? 0) > 0;
  // What to play next: what isn't right yet, then what was right longest ago.
  const next = status.left[0] ?? [...proof.items].sort((a, b) => (progress.runs[a]?.good.at(-1) ?? '').localeCompare(progress.runs[b]?.good.at(-1) ?? ''))[0];
  return (
    <li>
      <Row
        href={waiting ? undefined : `#do-${next}`}
        title={proof.title}
        note={waiting ? `Opens with ${title(u, proof.after)}` : stateText(status)}
        mark={waiting ? 'locked' : isLearned(status) ? 'done' : 'open'}
        aside={waiting ? undefined : <Times status={status} />}
      />
      {!waiting && proof.items.length > 1 && (
        <ul className="path-items">
          {proof.items.map((id) => (
            <li key={id}>
              <a className={`chip ${good(id) ? 'good' : ''}`} href={`#do-${id}`}>
                {good(id) && <CheckIcon />}
                {activityById(id)!.title}
                {good(id) && <span className="sr-only"> (played right)</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

type Mark = 'done' | 'next' | 'open' | 'locked';

function Row({ href, title, note, mark, aside }: { href?: string; title: string; note?: string; mark: Mark; aside?: React.ReactNode }) {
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
