// This week's practice, at the top of Today: the piece the teacher set last, its rounds day by
// day until the lesson, and the start of today's.
import { useMemo } from 'react';
import { isLearned, setStatus, type DayPlan } from '../lib/journey';
import { scoreOf } from '../lib/music/parse';
import type { Score } from '../lib/music/score';
import { named, noteName } from '../lib/names';
import { allRight, readyOn, roundsLeft, roundsOf } from '../lib/practice/rounds';
import { dayKey, store, updateTeacher, useSettings, type Progress } from '../lib/store';
import { shortDate } from '../lib/teacher';
import { AddPiece } from './AddPiece';
import { CopyPiece } from './CopyPiece';
import { PlayIcon } from './Icons';
import { minutesText } from './plan';
import { RoundGrid } from './RoundGrid';

/** Minutes a round takes, with a second go here and there. */
const ROUND_MINUTES = 2;
/** More chords than this in the left hand are too many to list. */
const FEW = 4;

/** The left hand's chords, each once, with their fingers: "C E G with 5 3 1". */
function chordsOf(score: Score): string[] {
  const at = new Map<number, Score['notes']>();
  for (const n of score.notes) if (n.hand === 'L') at.set(n.start, [...(at.get(n.start) ?? []), n]);
  const chords = [...at.values()].filter((c) => c.length > 2);
  return [
    ...new Set(
      chords.map((c) => {
        const fingers = c.map((n) => n.finger).filter(Boolean);
        return `${c.map((n) => noteName(n.midi, score.keyFifths)).join(' ')}${fingers.length === c.length ? ` with ${fingers.join(' ')}` : ''}`;
      }),
    ),
  ];
}

/** Whether today's rounds of the piece set last are still to play, so that its card leads the day: every day, until it is learned and the lesson over. */
export function roundsDue(p: Progress): boolean {
  const { pieces, next } = p.teacher;
  const piece = pieces.at(-1);
  const today = dayKey();
  if (!piece || allRight(p.rounds[piece.id], today)) return false;
  return !(next && next < today && isLearned(setStatus(p, piece.id)));
}

export function WeekCard({ progress, plan }: { progress: Progress; plan: DayPlan }) {
  const { pieces, next } = progress.teacher;
  const piece = pieces.at(-1);
  const score = useMemo(() => piece && scoreOf(piece), [piece]);
  const { teacherCard } = useSettings();
  if (!piece || !score) {
    if (!teacherCard) return null;
    return (
      <section className="card week-card">
        <h2>From your teacher</h2>
        <p>Copy the text of the piece your teacher set, then paste it here. Its practice shows on this page every day.</p>
        <AddPiece
          beside={
            <button className="btn ghost" type="button" onClick={() => store.setSettings({ teacherCard: false })}>
              Not now
            </button>
          }
        />
      </section>
    );
  }
  const today = dayKey();
  const rounds = roundsOf(score);
  const log = progress.rounds[piece.id];
  const left = roundsLeft(log, today, rounds.length);
  const block = plan.blocks.find((b) => !b.done && b.kind === 'piece' && b.piece === piece.id);
  const chords = chordsOf(score);
  const by = next === today ? 'At your lesson today' : next > today ? `By ${shortDate(next)}` : 'By your next lesson';
  return (
    <section className="card week-card">
      <h2>{named(piece.title)}</h2>
      <p>{readyOn(log) === today ? 'Every round on the first go today: that is how to play it for your teacher.' : `${by}: each round without a stop, on the first go.`}</p>
      <RoundGrid rounds={rounds} log={log} lesson={next} />
      <a className={roundsDue(progress) ? 'btn primary big wide' : 'btn wide'} href={`#${left.length && block ? `now-${block.id}` : `play-${piece.id}`}`}>
        <PlayIcon />{' '}
        {left.length === rounds.length ? `Start · ${minutesText(ROUND_MINUTES * rounds.length)}` : left.length ? `Carry on with round ${left[0] + 1}` : 'All of them once more'}
      </a>
      {chords.length > 0 && chords.length <= FEW && <p>Left hand: {chords.join(', ')}.</p>}
      <div className="row">
        <CopyPiece piece={piece} />
      </div>
      <label className="lesson-day">
        Next lesson
        <input
          className="text-input"
          type="date"
          value={next}
          min={today}
          onChange={(e) => {
            const day = e.target.value;
            updateTeacher((t) => ({ ...t, next: day }));
          }}
        />
      </label>
    </section>
  );
}
