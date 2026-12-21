import { useState } from 'react';
import { SKILLS, STAGES, type Skill } from '../content/skills';
import { finishTeacherLesson, markSkill, updateTeacher, useProgress, type MarkLevel, type TeacherTask } from '../lib/store';
import { shortDate, sinceLastLesson, summaryText } from '../lib/teacher';
import { CloseIcon, Stars } from '../ui/Icons';
import { Segmented } from '../ui/Practice';

const TEACHER_SKILLS = SKILLS.filter((s) => s.judge === 'teacher');

function newId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function Tasks({ tasks }: { tasks: TeacherTask[] }) {
  const [text, setText] = useState('');
  const set = (next: TeacherTask[]) => updateTeacher((t) => ({ ...t, tasks: next }));
  const add = () => {
    const clean = text.trim();
    if (!clean) return;
    set([...tasks, { id: newId(), text: clean, done: false }]);
    setText('');
  };
  return (
    <>
      {tasks.length > 0 && (
        <ul className="tasks">
          {tasks.map((task) => (
            <li key={task.id}>
              <label className="check">
                <input type="checkbox" checked={task.done} onChange={(e) => set(tasks.map((x) => (x.id === task.id ? { ...x, done: e.target.checked } : x)))} />
                <span>{task.text}</span>
              </label>
              <button className="icon-btn" aria-label={`Remove ${task.text}`} onClick={() => set(tasks.filter((x) => x.id !== task.id))}>
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="task-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="sr-only" htmlFor="task-text">
          New task
        </label>
        <input id="task-text" className="text-input" value={text} placeholder="Minuet in G, bars 1 to 8, hands separately" onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </>
  );
}

function Marks({ skills, marks }: { skills: Skill[]; marks: Record<string, { level: MarkLevel; on: string }> }) {
  return (
    <ul className="marks">
      {skills.map((s) => {
        const mark = marks[s.id];
        return (
          <li key={s.id}>
            <div>
              <b>{s.title}</b>
              <p className="muted">{s.test}</p>
            </div>
            <Segmented<MarkLevel | 'none'>
              label={s.title}
              value={mark?.level ?? 'none'}
              onChange={(v) => markSkill(s.id, v === 'none' ? null : v)}
              options={[
                { value: 'none', label: 'Not yet' },
                { value: 'working', label: 'Working on it' },
                { value: 'secure', label: 'Secure' },
              ]}
            />
            {mark && <small className="muted">Marked {shortDate(mark.on)}</small>}
          </li>
        );
      })}
    </ul>
  );
}

function Summary() {
  const progress = useProgress();
  const since = sinceLastLesson(progress);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');
  const text = summaryText(progress);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <section className="card">
      <div className="section-head">
        <h2>Since {progress.teacher.lessons.length ? 'your last lesson' : 'a week ago'}</h2>
        <span className="muted">{shortDate(since.from)}</span>
      </div>
      <div className="stats teacher-stats">
        <div className="stat">
          <span className="stat-label">Days practised</span>
          <span className="stat-value">
            {since.practised} <small>of {since.days.length}</small>
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Minutes</span>
          <span className="stat-value">{since.minutes}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Course lessons</span>
          <span className="stat-value">{since.lessons.length}</span>
        </div>
        <div className="stat">
          <span className="stat-label">Pieces played</span>
          <span className="stat-value">{since.songs.length}</span>
        </div>
      </div>
      {since.lessons.length > 0 && (
        <>
          <h3 className="list-head">Course lessons finished</h3>
          <ul className="plain-list">
            {since.lessons.map((l) => (
              <li key={l.id}>
                <a href={`#lesson-${l.id}`}>{l.title}</a>
                <Stars value={l.stars} />
              </li>
            ))}
          </ul>
        </>
      )}
      {since.songs.length > 0 && (
        <>
          <h3 className="list-head">Pieces played</h3>
          <ul className="plain-list">
            {since.songs.map((s) => (
              <li key={s.id}>
                <a href={`#play-${s.id}`}>{s.title}</a>
                <Stars value={s.stars} />
                <span className="muted">{s.plays === 1 ? '1 play' : `${s.plays} plays`}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="row summary-actions">
        <button className="btn" onClick={copy}>
          {copied === 'yes' ? 'Copied' : 'Copy as text'}
        </button>
      </div>
      {copied === 'failed' && <textarea className="text-input summary-text" readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} />}
    </section>
  );
}

export function Teacher() {
  const progress = useProgress();
  const t = progress.teacher;
  const [filed, setFiled] = useState(false);
  const early = TEACHER_SKILLS.filter((s) => s.stage <= 2);
  const later = TEACHER_SKILLS.filter((s) => s.stage > 2);

  return (
    <div className="page teacher">
      <header className="page-head">
        <h1>Your teacher</h1>
        <p className="muted">Open this page at your lesson. Your teacher sees your practice, sets this week’s tasks and marks what only a teacher can check.</p>
      </header>

      <Summary />

      <section className="panel">
        <h2>Tasks</h2>
        <p className="muted">What to practise until the next lesson. Tick each one once you’ve practised it.</p>
        <Tasks tasks={t.tasks} />
      </section>

      <section className="panel">
        <h2>For your teacher to check</h2>
        <p className="muted">Keyfall hears the notes but can’t see your hands or your posture.</p>
        <Marks skills={early} marks={t.marks} />
        <details className="later">
          <summary>Later on: {STAGES[3].exams} and {STAGES[4].exams}</summary>
          <Marks skills={later} marks={t.marks} />
        </details>
      </section>

      <section className="panel">
        <h2>This lesson</h2>
        <label className="field wide" htmlFor="lesson-notes">
          <span>Notes</span>
          <textarea
            id="lesson-notes"
            className="text-input"
            rows={4}
            value={t.notes}
            placeholder="Keep the wrist level with the keys."
            onChange={(e) => {
              setFiled(false);
              updateTeacher((x) => ({ ...x, notes: e.target.value }));
            }}
          />
        </label>
        <label className="field" htmlFor="next-lesson">
          <span>Next lesson</span>
          <input id="next-lesson" className="text-input" type="date" value={t.next} onChange={(e) => updateTeacher((x) => ({ ...x, next: e.target.value }))} />
        </label>
        <button
          className="btn primary"
          onClick={() => {
            finishTeacherLesson();
            setFiled(true);
          }}
        >
          Finish the lesson
        </button>
        <small className="muted">{filed ? 'Filed. The summary now starts from today.' : 'Files the notes and tasks, and starts the summary afresh.'}</small>
      </section>

      {t.lessons.length > 0 && (
        <section className="panel">
          <h2>Earlier lessons</h2>
          <ul className="history">
            {[...t.lessons].reverse().map((l, i) => (
              <li key={`${l.on}-${i}`}>
                <details>
                  <summary>{shortDate(l.on)}</summary>
                  {l.notes && <p className="history-notes">{l.notes}</p>}
                  {l.tasks.length > 0 && (
                    <ul className="plain-list">
                      {l.tasks.map((x) => (
                        <li key={x.id}>{x.text}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
