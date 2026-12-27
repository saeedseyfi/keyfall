// The rounds of a teacher's piece by the days of the week: which came right on the first go,
// which after more practice, and which not yet.
import { dayKey } from '../lib/store';
import { weekOf, type Mark, type Round, type RoundLog } from '../lib/practice/rounds';
import { shortDate } from '../lib/teacher';
import { CheckIcon } from './Icons';

const MEANING: Record<Mark, string> = { first: 'right on the first go', later: 'right after practice', tried: 'not right yet' };

/** A sign for how a round went, which its shape tells as well as its colour. */
export function RoundMark({ mark }: { mark: Mark | null }) {
  return (
    <i className={`round-mark ${mark ?? 'none'}`} aria-hidden="true">
      {mark === 'first' && <CheckIcon />}
    </i>
  );
}

export function RoundGrid({ rounds, log, lesson }: { rounds: Round[]; log: RoundLog | undefined; /** The day of the next lesson, or empty. */ lesson?: string }) {
  const today = dayKey();
  const days = weekOf(log, today, lesson);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  return (
    <div className="round-grid">
      <table>
        <thead>
          <tr>
            <th>
              <span className="sr-only">Round</span>
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className={d === today ? 'today' : undefined} aria-label={shortDate(d)}>
                {weekday.format(new Date(`${d}T12:00:00`))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rounds.map((r, i) => (
            <tr key={r.how}>
              <th scope="row">
                <span className="muted">{i + 1}</span> {r.title}
              </th>
              {days.map((d) => {
                const mark = log?.[d]?.[i] ?? null;
                return (
                  <td key={d} className={d === today ? 'today' : undefined}>
                    <RoundMark mark={mark} />
                    <span className="sr-only">{mark ? MEANING[mark] : 'not played'}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="round-legend muted" aria-hidden="true">
        {(['first', 'later', 'tried'] as const).map((m) => (
          <span key={m}>
            <RoundMark mark={m} /> {{ first: 'First go', later: 'After practice', tried: 'Not yet' }[m]}
          </span>
        ))}
      </p>
    </div>
  );
}
