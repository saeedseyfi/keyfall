// Minutes practised on each of the last seven days, against the daily goal.
import { useState } from 'react';
import { lastDays, streakOf, useProgress, useSettings } from '../lib/store';
import { FreezeIcon } from './Icons';

interface Day {
  key: string;
  label: string;
  minutes: number;
  /** A streak freeze covered the day. */
  frozen: boolean;
}

export function PracticeWeek() {
  const progress = useProgress();
  const goal = useSettings().dailyGoal;
  const frozen = new Set(streakOf(progress).frozen);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const week: Day[] = lastDays(7).map((key) => ({
    key,
    label: weekday.format(new Date(`${key}T12:00:00`)),
    minutes: (progress.days[key] ?? 0) / 60,
    frozen: frozen.has(key),
  }));
  return <WeekChart days={week} goal={goal} />;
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
        <div className="week-goal" style={{ bottom: `${(goal / top) * 100}%` }} />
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
      <div className="week-foot">
        <span className="muted">
          <i className="week-goal-key" aria-hidden="true" /> Your goal, {goal} minutes
        </span>
        <button className="link-btn" onClick={() => setTable(true)}>
          Show as table
        </button>
      </div>
    </div>
  );
}
