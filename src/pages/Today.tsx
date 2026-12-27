import { useMemo } from 'react';
import { activityById } from '../content/activities';
import { BEYOND, PATH } from '../content/path';
import { currentUnit, pieceStatus, toMend, unitStatus, withMore } from '../lib/journey';
import { named } from '../lib/names';
import { go } from '../lib/router';
import { dayKey, savePlan, streakOf, updateTeacher, useProgress, useSettings, type Progress } from '../lib/store';
import { FreezeIcon, PlayIcon } from '../ui/Icons';
import { InstallCard } from '../ui/Install';
import { Mind } from '../ui/Mind';
import { minutesText, usePlan } from '../ui/plan';
import { PlanList } from '../ui/PlanList';
import { SetPieces } from '../ui/SetPieces';
import { WeekCard, roundsDue } from '../ui/WeekCard';

export function Today() {
  const progress = useProgress();
  const { dailyGoal: goal, film } = useSettings();
  const plan = usePlan();
  const left = plan.blocks.filter((b) => !b.done);
  const minutes = Math.floor((progress.days[dayKey()] ?? 0) / 60);
  const streak = streakOf(progress);
  const begun = left.length < plan.blocks.length;
  // The teacher's piece leads the day, from its own card. The rest follows by itself.
  const due = roundsDue(progress);
  const lead = due ? left.find((b) => b.kind === 'piece' && b.piece === progress.teacher.pieces.at(-1)!.id) : undefined;
  const rest = plan.blocks.filter((b) => b !== lead);
  const total = left.reduce((sum, b) => sum + (b === lead ? 0 : b.minutes), 0);
  // Another set, for who wants to go on past the day's goal.
  const more = left.length ? plan : withMore(plan, progress, { today: dayKey(), minutes: goal, film });

  return (
    <div className="page today">
      <header className="page-head">
        <p className="muted">{new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
        <h1>{left.length || due || !begun ? 'Today’s practice' : 'Today’s goal reached'}</h1>
      </header>

      <WeekCard progress={progress} plan={plan} />

      {left.length ? (
        <section className="plan">
          {due && rest.length > 0 && (
            <h2>
              After that <span className="muted">{minutesText(total)}</span>
            </h2>
          )}
          {rest.length > 0 && <PlanList blocks={rest} />}
          {!due && (
            <a className="btn primary big wide" href="#now">
              <PlayIcon /> {begun ? 'Carry on' : 'Start'} · {minutesText(total)}
            </a>
          )}
          <p className="muted">Sit at your piano with this device on the music stand.</p>
          <Mind />
        </section>
      ) : (
        <section className="plan">
          {plan.blocks.length > 0 && <PlanList blocks={plan.blocks} />}
          {more !== plan && (
            <button
              className={due ? 'btn wide' : 'btn primary big wide'}
              onClick={() => {
                savePlan(more);
                go('now');
              }}
            >
              <PlayIcon /> Keep going
            </button>
          )}
          <ForPleasure progress={progress} />
        </section>
      )}

      <section className="stats" aria-label="Your practice">
        <div className="stat">
          <span className="stat-label">Practised today</span>
          <span className="stat-value">{minutes} min</span>
          <div className="meter-goal">
            <div className="meter-track" role="meter" aria-label="Today’s goal" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, minutes)}>
              <i style={{ width: `${Math.min(1, minutes / goal) * 100}%` }} />
            </div>
            <span className="muted">{minutes >= goal ? 'Goal reached' : `of ${goal} min`}</span>
          </div>
        </div>
        <div className="stat">
          <span className="stat-label">Days running</span>
          <span className="stat-value">{streak.days}</span>
          {streak.freezes > 0 && (
            <span className="muted stat-note" title="A freeze covers a day you miss.">
              <FreezeIcon /> {streak.freezes} {streak.freezes === 1 ? 'freeze' : 'freezes'}
            </span>
          )}
        </div>
        <Where progress={progress} />
      </section>

      <TeacherTasks progress={progress} />
      <InstallCard />
    </div>
  );
}

/** Where the player is on the path. */
function Where({ progress }: { progress: Progress }) {
  const u = currentUnit(progress);
  if (!u) {
    return (
      <a className="stat" href="#path">
        <span className="stat-label">The path</span>
        <span className="stat-value">All passed</span>
      </a>
    );
  }
  const s = unitStatus(progress, u);
  const next = toMend(progress, u).length ? 'Its test showed what to practise' : 'Ready for its test';
  return (
    <a className="stat" href="#path">
      <span className="stat-label">
        Unit {PATH.indexOf(u) + 1} of {PATH.length}
      </span>
      <span className="stat-value small">{named(u.unit.title)}</span>
      <span className="muted">{s.state === 'ready' ? next : `${s.learned} of ${s.asked} learned`}</span>
    </a>
  );
}

/** Pieces the player has learned, or could try for fun, once the day's work is done. */
function ForPleasure({ progress }: { progress: Progress }) {
  const ids = useMemo(() => {
    const open = PATH.flatMap((u) => u.pieces.filter((id) => pieceStatus(progress, id, u).state !== 'waiting'));
    return [...new Set([...open.reverse(), ...(currentUnit(progress) ? [] : BEYOND)])].slice(0, 4);
  }, [progress]);
  if (!ids.length) return null;
  return (
    <>
      <h2>For pleasure</h2>
      <div className="row">
        {ids.map((id) => (
          <a key={id} className="btn" href={`#play-${id}`}>
            {named(activityById(id)!.title)}
          </a>
        ))}
      </div>
    </>
  );
}

/** This week's other tasks from the teacher, to tick off between lessons, and the pieces they set before. */
function TeacherTasks({ progress }: { progress: Progress }) {
  const { tasks, pieces } = progress.teacher;
  const earlier = pieces.slice(0, -1);
  if (!tasks.length && !earlier.length) return null;
  return (
    <section className="card teacher-card">
      <div className="section-head">
        <h2>Also from your teacher</h2>
        <a href="#teacher">Change</a>
      </div>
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
      {earlier.length > 0 && <SetPieces progress={progress} pieces={earlier} />}
    </section>
  );
}
