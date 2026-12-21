import { LESSONS, UNITS, nextLesson } from '../content/course';
import { STAGES } from '../content/skills';
import { lessonsDone, useProgress } from '../lib/store';
import { CheckIcon, Stars } from '../ui/Icons';

export function Courses() {
  const progress = useProgress();
  const finished = lessonsDone(progress);
  const next = nextLesson(finished);
  const done = LESSONS.filter((l) => finished[l.id]).length;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Course</h1>
        <p className="muted">
          {done} of {LESSONS.length} lessons done
        </p>
      </header>
      {next && (
        <a className="next-card" href={`#lesson-${next.id}`}>
          <span>
            <span className="muted">{done === 0 ? 'Start here' : 'Up next'}</span>
            <strong>{next.title}</strong>
            <span>{next.summary}</span>
          </span>
          <span className="btn primary">{done === 0 ? 'Start' : 'Continue'}</span>
        </a>
      )}
      {UNITS.map((u, ui) => (
        <section className="unit" key={u.id}>
          {u.stage !== UNITS[ui - 1]?.stage && (
            <p className="stage-head">
              {STAGES[u.stage].title}
              {STAGES[u.stage].exams && ` · up to ${STAGES[u.stage].exams}`}
            </p>
          )}
          <h2>
            <span className="unit-num">{ui + 1}</span>
            {u.title}
          </h2>
          <ol className="lesson-list">
            {u.lessons.map((l) => {
              const p = finished[l.id];
              return (
                <li key={l.id}>
                  <a className={`lesson-row ${p ? 'done' : ''} ${next?.id === l.id ? 'next' : ''}`} href={`#lesson-${l.id}`}>
                    <span className="lesson-mark" aria-hidden="true">
                      {p ? <CheckIcon /> : null}
                    </span>
                    <span className="lesson-text">
                      <span className="lesson-title">{l.title}</span>
                      <span className="muted">{l.summary}</span>
                    </span>
                    {p && <Stars value={p.stars} />}
                    {p && <span className="sr-only">Done</span>}
                  </a>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
