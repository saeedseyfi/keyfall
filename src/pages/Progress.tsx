// What practice has shown: time, skills, recordings, and the part a teacher fills in.
import { useState } from 'react';
import { readPiece } from '../content/own';
import { SKILLS, STRANDS, type Skill, type Strand } from '../content/skills';
import { FILMED, GOOD_DAYS, GOOD_TIMES, askedOf, lastLook, provenOn, rightOnFilm, skillState, unitStatus, viewsTaught, type SkillState } from '../lib/journey';
import { named } from '../lib/names';
import {
  addPiece,
  dayKey,
  finishTeacherLesson,
  markSkill,
  removePiece,
  signOff,
  streakOf,
  updateTeacher,
  useProgress,
  type MarkLevel,
  type Progress as State,
  type TeacherTask,
} from '../lib/store';
import { useRecordings } from '../lib/takes/library';
import { filmText, rightText, shortDate, sinceLastLesson, summaryText } from '../lib/teacher';
import { faultOf } from '../lib/video/checks';
import { VIEW_NAME, VIEW_TITLE, type Look } from '../lib/video/views';
import { CameraIcon, CloseIcon, Dots, FreezeIcon, PlayIcon } from '../ui/Icons';
import { Segmented } from '../ui/Segmented';
import { SetPieces } from '../ui/SetPieces';
import { PracticeWeek } from '../ui/WeekChart';

export function Progress({ teacher }: { teacher?: boolean }) {
  const [part, setPart] = useState<'mine' | 'teacher'>(teacher ? 'teacher' : 'mine');
  return (
    <div className="page progress-page">
      <header className="page-head">
        <h1>Your progress</h1>
        <Segmented
          label="Show"
          value={part}
          onChange={setPart}
          options={[
            { value: 'mine', label: 'My practice' },
            { value: 'teacher', label: 'For my teacher' },
          ]}
        />
      </header>
      {part === 'mine' ? <Mine /> : <ForTeacher />}
    </div>
  );
}

function Mine() {
  const progress = useProgress();
  const streak = streakOf(progress);
  return (
    <>
      <section className="card">
        <div className="section-head">
          <h2>Minutes this week</h2>
          <span className="muted streak">
            {streak.days} {streak.days === 1 ? 'day' : 'days'} running
            {streak.freezes > 0 && (
              <span title="A freeze covers a day you miss.">
                <FreezeIcon /> {streak.freezes}
              </span>
            )}
          </span>
        </div>
        <PracticeWeek />
      </section>
      <Skills progress={progress} />
      <OnVideo progress={progress} />
      <Recordings />
    </>
  );
}

const STATE_TEXT: Record<SkillState, string> = {
  proven: 'Proven',
  learned: 'Learned',
  learning: 'Learning',
  teacher: 'For your teacher to check',
  filmed: 'Right on video',
  ahead: 'Ahead of you',
};

/** The skills map, by strand: how many are learned and proven, and each one's state on request. */
function Skills({ progress }: { progress: State }) {
  const secure = (id: string) => progress.teacher.marks[id]?.level === 'secure';
  const states = SKILLS.map((skill) => ({ skill, state: skillState(progress, skill, secure) }));
  const count = (list: typeof states, state: SkillState) => list.filter((x) => x.state === state).length;
  const proven = count(states, 'proven');
  return (
    <section>
      <div className="section-head">
        <h2>Skills</h2>
        <span className="muted">
          {proven + count(states, 'learned')} of {SKILLS.length} learned, {proven} proven
        </span>
      </div>
      <div className="strands">
        {(Object.keys(STRANDS) as Strand[]).map((strand) => {
          const own = states.filter((x) => x.skill.strand === strand);
          const kept = count(own, 'proven');
          const learned = count(own, 'learned');
          const learning = own.length - kept - learned - count(own, 'ahead');
          return (
            <details key={strand} className="strand">
              <summary>
                <span className="strand-name">{STRANDS[strand]}</span>
                <span className="strand-bar" aria-hidden="true">
                  <i className="proven" style={{ width: `${(kept / own.length) * 100}%` }} />
                  <i className="learned" style={{ width: `${(learned / own.length) * 100}%` }} />
                  <i className="learning" style={{ width: `${(learning / own.length) * 100}%` }} />
                </span>
                <span className="muted">
                  {kept + learned} of {own.length}
                </span>
              </summary>
              <ul className="skill-list">
                {own.map(({ skill, state }) => (
                  <SkillRow key={skill.id} skill={skill} state={state} />
                ))}
              </ul>
            </details>
          );
        })}
      </div>
      <p className="legend muted">
        <i className="proven" /> Proven <i className="learned" /> Learned <i className="learning" /> Learning
      </p>
    </section>
  );
}

function SkillRow({ skill, state }: { skill: Skill; state: SkillState }) {
  return (
    <li className={state}>
      <div>
        <b>{named(skill.title)}</b>
        <p className="muted">{named(skill.test)}</p>
      </div>
      <span className="muted">{STATE_TEXT[state]}</span>
    </li>
  );
}

/** What the last film of each view showed, and the way to a new one. */
function OnVideo({ progress }: { progress: State }) {
  const views = viewsTaught(progress);
  if (!views.length) return null;
  return (
    <section>
      <div className="section-head">
        <h2>On video</h2>
      </div>
      <ul className="plain-list on-video">
        {views.map((view) => {
          const look = lastLook(progress.looks, view);
          return (
            <li key={view}>
              <div>
                <b>{VIEW_TITLE[view]}</b>
                <p className="muted">
                  {look ? `${shortDate(look.on)}: ${look.fix.length ? look.fix.map((f) => faultOf(f)?.title).join('. ') : 'all right'}.` : 'Not filmed yet.'}
                </p>
              </div>
              <Dots n={rightOnFilm(progress.looks, view)} of={GOOD_DAYS} label={`All right on ${Math.min(GOOD_DAYS, rightOnFilm(progress.looks, view))} of ${GOOD_DAYS} days`} />
              <a className="btn small" href={`#film-${view}`}>
                <CameraIcon /> Film
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SHOWN = 8;

function Recordings() {
  const list = useRecordings();
  const [all, setAll] = useState(false);
  if (!list) return null;
  return (
    <section>
      <div className="section-head">
        <h2>Recordings</h2>
        {list.length > SHOWN && (
          <button className="link-btn" onClick={() => setAll(!all)}>
            {all ? 'Show the latest' : `Show all ${list.length}`}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="muted">What you play for real, and the films of your hands and posture, are kept on this device to look back at and to show your teacher.</p>
      ) : (
        <ul className="path-list">
          {(all ? list : list.slice(0, SHOWN)).map((r) => {
            const good = r.kind === 'film' ? !r.verdicts.some((v) => v.off) : r.run.good;
            return (
              <li key={r.id}>
                <a className="lesson-row" href={`#take-${r.id}`}>
                  <span className="lesson-mark" aria-hidden="true">
                    {r.kind === 'film' ? <CameraIcon /> : r.audio ? <PlayIcon /> : null}
                  </span>
                  <span className="lesson-text">
                    <span className="lesson-title">{r.kind === 'film' ? VIEW_TITLE[r.view] : named(r.title)}</span>
                    <span className="muted">{shortDate(dayKey(new Date(r.id)))}</span>
                  </span>
                  <span className={good ? 'verdict good' : 'verdict muted'}>{r.kind === 'film' ? (good ? 'All right' : 'To change') : good ? 'Good run' : 'Not yet'}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// For the teacher -------------------------------------------------------------------------

const TEACHER_SKILLS = SKILLS.filter((s) => s.judge === 'teacher');
const NOTATION = 'https://github.com/saeedseyfi/keyfall#writing-songs';

function ForTeacher() {
  const progress = useProgress();
  const t = progress.teacher;
  const [filed, setFiled] = useState(false);
  // What the units opened so far taught; the rest can wait.
  const now = TEACHER_SKILLS.filter((s) => t.marks[s.id] || skillState(progress, s, () => false) !== 'ahead');
  const later = TEACHER_SKILLS.filter((s) => !now.includes(s));

  return (
    <>
      <p className="muted lead">Open this at your lesson. Your teacher sees what you practised, sets this week’s tasks and pieces, and signs off what they have heard you do.</p>
      <Since progress={progress} />

      <section className="panel">
        <h2>Tasks</h2>
        <p className="muted">What to practise until the next lesson. They show on Today.</p>
        <Tasks tasks={t.tasks} />
      </section>

      <section className="panel">
        <h2>Pieces</h2>
        <p className="muted">Music your teacher sets. It is part of each day’s practice until it is learned.</p>
        <Pieces progress={progress} />
      </section>

      <SignOffs progress={progress} />

      <section className="panel">
        <h2>For your teacher to check</h2>
        <p className="muted">Skills an app can’t judge, or not alone.</p>
        {now.length ? <Marks skills={now} marks={t.marks} looks={progress.looks} /> : <p>These come up as your lessons teach them.</p>}
        {later.length > 0 && (
          <details className="later">
            <summary>Later on</summary>
            <Marks skills={later} marks={t.marks} looks={progress.looks} />
          </details>
        )}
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
    </>
  );
}

function Since({ progress }: { progress: State }) {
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
          <span className="stat-label">Learned</span>
          <span className="stat-value">
            {since.learned.length} {since.proven.length > 0 && <small>and {since.proven.length} proven</small>}
          </span>
        </div>
      </div>
      {since.played.length > 0 && (
        <>
          <h3 className="list-head">Played for real</h3>
          <ul className="plain-list">
            {since.played.map((x) => (
              <li key={x.id}>
                {named(x.title)} <span className="muted">{rightText(x)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {since.lessons.length > 0 && (
        <>
          <h3 className="list-head">Lessons finished</h3>
          <ul className="plain-list">
            {since.lessons.map((l) => (
              <li key={l.id}>{named(l.title)}</li>
            ))}
          </ul>
        </>
      )}
      {since.tests.map((x) => (
        <p key={x.unit}>
          Test on {named(x.title)}: {x.marks} of 150, {x.passed ? 'passed' : 'not passed yet'}.
        </p>
      ))}
      <div className="row summary-actions">
        <button className="btn" onClick={copy}>
          {copied === 'yes' ? 'Copied' : 'Copy as text'}
        </button>
      </div>
      {copied === 'failed' && <textarea className="text-input summary-text" readOnly value={text} rows={8} onFocus={(e) => e.currentTarget.select()} />}
    </section>
  );
}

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
        <input id="task-text" className="text-input" value={text} placeholder={named('Minuet in G, bars 1 to 8, hands separately')} onChange={(e) => setText(e.target.value)} />
        <button className="btn" type="submit" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </>
  );
}

const EXAMPLE = `Hot Cross Buns
4/4, 80
R: E4h@3 D4h@2 | C4w@1 | …
L: C3w@5 | C3w | …`;

/** The music the teacher set, and where more is pasted in as text. */
function Pieces({ progress }: { progress: State }) {
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The piece about to be taken out. */
  const [sure, setSure] = useState<string | null>(null);
  const add = () => {
    const read = readPiece(text);
    setProblem('problem' in read ? read.problem : null);
    if ('problem' in read) return;
    addPiece(read.piece);
    setAdded(read.piece.title);
    setText('');
  };
  return (
    <>
      {progress.teacher.pieces.length > 0 && (
        <SetPieces
          progress={progress}
          beside={(id, title) =>
            sure === id ? (
              <button className="btn danger small" onClick={() => removePiece(id)} onBlur={() => setSure(null)} autoFocus>
                Remove
              </button>
            ) : (
              <button className="icon-btn" aria-label={`Remove ${title}`} onClick={() => setSure(id)}>
                <CloseIcon />
              </button>
            )
          }
        />
      )}
      <form
        className="piece-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label htmlFor="piece-text">Paste a piece’s notes, written as text</label>
        <textarea
          id="piece-text"
          className="text-input"
          rows={4}
          value={text}
          placeholder={EXAMPLE}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            setAdded(null);
            setProblem(null);
          }}
        />
        <div className="row">
          <button className="btn" type="submit" disabled={!text.trim()}>
            Add
          </button>
          <a href={NOTATION} target="_blank" rel="noreferrer">
            How to write them
          </a>
        </div>
        <p aria-live="polite" className={problem ? 'problem' : undefined}>
          {problem ?? (added && `${added} is in, and comes next in today’s practice.`)}
        </p>
      </form>
    </>
  );
}

/** What the open units ask for and a teacher can vouch for instead of the app. */
function SignOffs({ progress }: { progress: State }) {
  const open = askedOf(progress).filter(({ unit, id, items }) => {
    const opened = !unit || ['open', 'ready'].includes(unitStatus(progress, unit).state);
    return progress.signed[id] || (opened && !provenOn(progress, id, items));
  });
  if (!open.length) return null;
  return (
    <section className="panel">
      <h2>To sign off</h2>
      <p className="muted">Keyfall counts these as learned after {GOOD_TIMES} good runs, and as proven after good runs on {GOOD_DAYS} days. A teacher who has heard them played well can sign them off.</p>
      <ul className="marks">
        {open.map(({ id, title }) => (
          <li key={id}>
            <b>{named(title)}</b>
            <label className="check">
              <input type="checkbox" checked={!!progress.signed[id]} onChange={(e) => signOff(id, e.target.checked)} />
              {progress.signed[id] ? `Signed off ${shortDate(progress.signed[id])}` : 'Sign off'}
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Marks({ skills, marks, looks }: { skills: Skill[]; marks: Record<string, { level: MarkLevel; on: string }>; looks: Look[] }) {
  return (
    <ul className="marks">
      {skills.map((s) => {
        const mark = marks[s.id];
        return (
          <li key={s.id}>
            <div>
              <b>{named(s.title)}</b>
              <p className="muted">{named(s.test)}</p>
              {(FILMED[s.id] ?? []).map((view) => {
                const look = lastLook(looks, view);
                return (
                  look && (
                    <p key={view} className="muted">
                      Filmed {shortDate(look.on)}, {VIEW_NAME[view]}: {filmText(look)}.
                    </p>
                  )
                );
              })}
            </div>
            <Segmented<MarkLevel | 'none'>
              label={named(s.title)}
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
