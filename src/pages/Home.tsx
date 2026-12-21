import { useEffect, useMemo, useState } from 'react';
import { LESSONS, nextLesson } from '../content/course';
import { SONGS, songById } from '../content/songs';
import { scoreOf } from '../lib/music/parse';
import type { Hand, SongDef } from '../lib/music/score';
import { PracticeSession } from '../lib/practice/session';
import { FREEZES, dayKey, lastDays, lessonsDone, streakOf, updateTeacher, useProgress, useSettings, type Teacher } from '../lib/store';
import { shortDate } from '../lib/teacher';
import { FallingNotes } from '../ui/FallingNotes';
import { FrameBus, FrameContext } from '../ui/frame';
import { rangeFor } from '../ui/geometry';
import { FreezeIcon, PlayIcon } from '../ui/Icons';
import { InstallCard } from '../ui/Install';
import { Keyboard } from '../ui/Keyboard';
import { SongCard } from './Songs';

/** The song playing itself, silently, above the start button. */
function Preview({ def }: { def: SongDef }) {
  const score = scoreOf(def);
  const session = useMemo(() => new PracticeSession(score, { mode: 'listen' }), [score]);
  const bus = useMemo(() => new FrameBus(), []);
  const [lo, hi] = rangeFor(score.range[0], score.range[1]);
  const [down, setDown] = useState<Map<number, Hand>>(new Map());

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let sig = '';
    session.seek(score.pickup);
    const tick = () => {
      const now = performance.now();
      if (!still) {
        if (!session.playing) session.play(now);
        session.update(now);
        if (session.finished) {
          session.restart();
          session.play(now);
        }
      }
      bus.run(now);
      const keys = new Map<number, Hand>();
      for (const n of session.notesAt(session.pos + 0.02)) keys.set(n.midi, n.hand);
      const next = [...keys].join();
      if (next !== sig) {
        sig = next;
        setDown(keys);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [session, bus, score]);

  return (
    <FrameContext.Provider value={bus}>
      <div className="preview" aria-hidden="true">
        <FallingNotes session={session} lo={lo} hi={hi} labels="none" />
        <Keyboard lo={lo} hi={hi} expected={down} labels="none" className="preview-keys" />
      </div>
    </FrameContext.Provider>
  );
}

function GoalMeter({ minutes, goal }: { minutes: number; goal: number }) {
  const share = Math.min(1, minutes / goal);
  return (
    <div className="meter-goal">
      <div className="meter-track" role="meter" aria-label="Today’s goal" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, minutes)}>
        <i style={{ width: `${share * 100}%` }} />
      </div>
      <span className="muted">{minutes >= goal ? 'Goal reached' : `${goal - minutes} min to your goal`}</span>
    </div>
  );
}

/** This week's tasks from the teacher, to tick off between lessons. */
function TeacherCard({ teacher }: { teacher: Teacher }) {
  const { tasks, next } = teacher;
  if (tasks.length === 0 && !next) return null;
  return (
    <section className="card teacher-card">
      <div className="section-head">
        <h2>From your teacher</h2>
        <a href="#teacher">Open</a>
      </div>
      {next && <p className="muted">Next lesson {next >= dayKey() ? shortDate(next) : `was ${shortDate(next)}`}</p>}
      {tasks.length > 0 && (
        <ul className="tasks">
          {tasks.map((task) => (
            <li key={task.id}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={task.done}
                  onChange={(e) => updateTeacher((t) => ({ ...t, tasks: t.tasks.map((x) => (x.id === task.id ? { ...x, done: e.target.checked } : x)) }))}
                />
                <span>{task.text}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface Day {
  key: string;
  label: string;
  minutes: number;
  /** A streak freeze covered the day. */
  frozen: boolean;
}

function WeekChart({ days, goal }: { days: Day[]; goal: number }) {
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const top = Math.max(goal * 1.25, ...days.map((d) => d.minutes * 1.1), 1);
  const today = days.length - 1;

  if (table) {
    return (
      <div className="week">
        <table className="week-table">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Minutes</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.key}>
                <td>{d.label}</td>
                <td>{d.frozen ? 'Streak freeze' : Math.round(d.minutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="link-btn" onClick={() => setTable(false)}>
          Show as chart
        </button>
      </div>
    );
  }

  return (
    <div className="week">
      <div className="week-plot">
        <div className="week-goal" style={{ bottom: `${(goal / top) * 100}%` }}>
          <span>Goal {goal} min</span>
        </div>
        {days.map((d, i) => (
          <div
            key={d.key}
            className={`week-col ${i === today ? 'today' : ''}`}
            tabIndex={0}
            aria-label={d.frozen ? `${d.label}: streak freeze` : `${d.label}: ${Math.round(d.minutes)} minutes`}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover((h) => (h === i ? null : h))}
            onFocus={() => setHover(i)}
            onBlur={() => setHover((h) => (h === i ? null : h))}
          >
            {d.minutes > 0 && <i style={{ height: `${(d.minutes / top) * 100}%` }} />}
            {d.frozen && (
              <span className="week-freeze">
                <FreezeIcon />
              </span>
            )}
            {i === today && d.minutes > 0 && hover !== i && (
              <span className="week-value" style={{ bottom: `${(d.minutes / top) * 100}%` }}>
                {Math.round(d.minutes)}
              </span>
            )}
            {hover === i && (
              <span className="week-tip" style={{ bottom: `${Math.min(80, (d.minutes / top) * 100)}%` }}>
                <b>{d.frozen ? 'Streak freeze' : `${Math.round(d.minutes)} min`}</b>
                <span>{d.label}</span>
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="week-axis" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.key} className={i === today ? 'today' : ''}>
            {d.label}
          </span>
        ))}
      </div>
      <button className="link-btn" onClick={() => setTable(true)}>
        Show as table
      </button>
    </div>
  );
}

export function Home() {
  const progress = useProgress();
  const settings = useSettings();
  const done = lessonsDone(progress);
  const next = nextLesson(done);
  const lessonCount = LESSONS.filter((l) => done[l.id]).length;

  const featured = (progress.lastSong && songById(progress.lastSong)) || SONGS.find((s) => s.id === 'ode-to-joy-theme') || SONGS[0];
  const minutes = Math.floor((progress.days[dayKey()] ?? 0) / 60);
  const streak = streakOf(progress);
  const frozen = new Set(streak.frozen);
  const stars = Object.values(progress.songs).reduce((n, s) => n + s.stars, 0);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const week: Day[] = lastDays(7).map((key) => ({
    key,
    label: weekday.format(new Date(`${key}T12:00:00`)),
    minutes: (progress.days[key] ?? 0) / 60,
    frozen: frozen.has(key),
  }));
  const toTry = SONGS.filter((s) => !progress.songs[s.id] && s.id !== featured.id).slice(0, 3);

  return (
    <div className="page home">
      <section className="hero">
        <Preview def={featured} />
        <div className="hero-text">
          <p className="muted">{progress.lastSong ? 'Pick up where you left off' : 'Try your first song'}</p>
          <h1>{featured.title}</h1>
          <p className="muted">{featured.composer}</p>
          <div className="row">
            <a className="btn primary big" href={`#play-${featured.id}`}>
              <PlayIcon /> Play
            </a>
            {next && (
              <a className="btn" href={`#lesson-${next.id}`}>
                {lessonCount === 0 ? 'Start the course' : `Next lesson: ${next.title}`}
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="stats" aria-label="Your practice">
        <div className="stat">
          <span className="stat-label">Today</span>
          <span className="stat-value">{minutes} min</span>
          <GoalMeter minutes={minutes} goal={settings.dailyGoal} />
        </div>
        <div className="stat">
          <span className="stat-label">Streak</span>
          <span className="stat-value">
            {streak.days} {streak.days === 1 ? 'day' : 'days'}
          </span>
          <span className="muted stat-note" title={`A freeze keeps your streak when you miss a day. Every ${FREEZES.earnEvery} days of practice earn one, up to ${FREEZES.max}.`}>
            <FreezeIcon /> {streak.freezes} {streak.freezes === 1 ? 'freeze' : 'freezes'} left
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Lessons done</span>
          <span className="stat-value">
            {lessonCount} <small>of {LESSONS.length}</small>
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Stars</span>
          <span className="stat-value">{stars}</span>
        </div>
      </section>

      <TeacherCard teacher={progress.teacher} />

      <InstallCard />

      <section className="card">
        <h2>Minutes this week</h2>
        <WeekChart days={week} goal={settings.dailyGoal} />
      </section>

      {toTry.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Songs to try</h2>
            <a href="#songs">All songs</a>
          </div>
          <ul className="song-grid">
            {toTry.map((s) => (
              <li key={s.id}>
                <SongCard def={s} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
