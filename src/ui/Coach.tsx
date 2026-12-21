// Takes the player through a list of stages (lib/practice/coach.ts), one at a time. After a
// run it says what to do next: go on, or take the bars that went wrong out and repeat them
// slowly until they are right three times running.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { RIGHT_RUNNING, afterPass, loopOf, nextFor, stagesFor, startDrill, type Drill, type Stage } from '../lib/practice/coach';
import { scoreOf } from '../lib/music/parse';
import type { Score, SongDef } from '../lib/music/score';
import type { Goal, RunResult, SessionConfig, Windows } from '../lib/practice/session';
import { lessonsDone, saveStage, store, useProgress } from '../lib/store';
import { Practice, RunSummary } from './Practice';

interface CoachProps {
  def: SongDef;
  title: ReactNode;
  subtitle?: ReactNode;
  stages: Stage[];
  at: number;
  onStage: (at: number) => void;
  /** Bars to work on, by number, in place of the stages: those a take went wrong in. */
  bars?: [number, number];
  goal?: Goal;
  windows?: Windows;
  onBack: () => void;
  onResult?: (r: RunResult) => void;
  /** After the last stage, or once the bars to work on are right. */
  onReady: () => void;
  readyLabel: string;
  /** What passing over the last stage is called; it leads to what comes after. */
  skipLast?: string;
  /** Another way out, with each result. */
  extra?: ReactNode;
}

const barsText = ([a, b]: [number, number]) => (a === b ? `bar ${a}` : `bars ${a} to ${b}`);
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The practice setup for a stage, or for repeating a spot. */
function setupFor(score: Score, stage: Stage, drill: Pick<Drill, 'bars' | 'tempo'> | null, sentBack: boolean): Partial<SessionConfig> {
  if (!drill) return { ...stage.config, loop: null };
  const loop = loopOf(score, drill.bars);
  // Bars sent back from a take are worked on in time, with both hands.
  if (sentBack) return { mode: 'play', hands: 'both', accompany: false, tempo: drill.tempo, loop };
  return stage.config.mode === 'play' ? { ...stage.config, tempo: drill.tempo, loop } : { ...stage.config, mode: 'wait', loop };
}

export function Coach({ def, title, subtitle, stages, at, onStage, bars, goal, windows, onBack, onResult, onReady, readyLabel, skipLast = 'Skip', extra }: CoachProps) {
  const score = useMemo(() => scoreOf(def), [def]);
  const stage = stages[at];
  const last = at + 1 >= stages.length;
  const [drill, setDrill] = useState<Drill | null>(() => (bars ? startDrill(bars, 1) : null));
  const [mended, setMended] = useState<[number, number] | null>(null);

  const go = (to: number) => {
    setDrill(null);
    setMended(null);
    onStage(to);
  };
  const forward = () => (last ? onReady() : go(at + 1));

  // The same object until the stage, the spot or its tempo changes, as a new one starts the screen again.
  const spot = drill?.bars.join();
  const tempo = drill?.tempo;
  const setup = useMemo(() => {
    const [from, to] = spot ? spot.split(',').map(Number) : [];
    return setupFor(score, stage, spot && tempo ? { bars: [from, to], tempo } : null, !!bars);
  }, [score, stage, spot, tempo, bars]);

  const onPass = useCallback(
    (accuracy: number) => {
      if (!drill) return;
      const next = afterPass(drill, accuracy);
      if (next.right >= RIGHT_RUNNING) {
        setMended(drill.bars);
        setDrill(null);
      } else setDrill(next);
    },
    [drill],
  );

  let task: ReactNode;
  if (mended) {
    task = (
      <Task title={`${upper(barsText(mended))}: right three times running`} tip={bars ? 'Now play the whole piece again.' : 'Now put it back into the whole.'}>
        <button className="btn primary small" onClick={bars ? onReady : () => setMended(null)}>
          {bars ? readyLabel : 'Carry on'}
        </button>
      </Task>
    );
  } else if (drill) {
    task = (
      <Task
        title={`${upper(barsText(drill.bars))}, until right three times running`}
        tip={setup.mode === 'wait' ? 'The music waits for each note.' : `At ${Math.round(drill.tempo * 100)}% of the tempo, round and round.`}
      >
        <span className="days" role="img" aria-label={`Right ${drill.right} times running`}>
          {Array.from({ length: RIGHT_RUNNING }, (_, i) => (
            <i key={i} className={i < drill.right ? 'on' : ''} />
          ))}
        </span>
        <button className="btn ghost small" onClick={bars ? onReady : () => setDrill(null)}>
          Skip
        </button>
      </Task>
    );
  } else {
    task = (
      <Task title={stage.title} tip={stage.tip} step={stages.length > 1 ? [at + 1, stages.length] : undefined}>
        <button className="btn ghost small" onClick={forward}>
          {last ? skipLast : 'Skip'}
        </button>
      </Task>
    );
  }

  // Whether a run was at least what the stage asks for.
  const asked = (r: RunResult) =>
    r.complete &&
    r.mode === stage.config.mode &&
    (r.hands === 'both' || r.hands === stage.config.hands || score.hands.length === 1) &&
    (r.mode === 'wait' || r.tempo >= stage.config.tempo - 1e-6);

  const results = (r: RunResult | null, again: () => void) => {
    const onward = (primary: boolean) => (
      <button className={`btn ${primary ? 'primary' : 'ghost'}`} onClick={forward}>
        {last ? readyLabel : `Next: ${stages[at + 1].title.toLowerCase()}`}
      </button>
    );
    if (!r) {
      return (
        <>
          <h2>That’s how it goes</h2>
          <p className="muted">Hear it as often as you like, and hum along the second time.</p>
          <div className="row">
            {onward(true)}
            <button className="btn" onClick={again}>
              Hear it again
            </button>
            {extra}
          </div>
        </>
      );
    }
    const next = nextFor(r);
    if (next.kind === 'on' && asked(r)) {
      return (
        <>
          <RunSummary result={r} heading="Well played" />
          <div className="row">
            {onward(true)}
            <button className="btn" onClick={again}>
              Once more
            </button>
            {extra}
          </div>
        </>
      );
    }
    const easier = next.kind === 'on';
    return (
      <>
        <RunSummary result={r} heading={easier ? 'Well played' : 'Not there yet'} />
        <p>
          {easier
            ? 'That was easier than this step asks. Play it as set to go on.'
            : next.kind === 'loop'
              ? `Most of the slips were in ${barsText(next.bars)}. Work on ${next.bars[0] === next.bars[1] ? 'it' : 'them'} alone, slowly, then come back to the whole.`
              : 'The slips are spread out, so go slower and keep it even.'}
        </p>
        <div className="row">
          {next.kind === 'loop' && (
            <button className="btn primary" onClick={() => setDrill(startDrill(next.bars, stage.config.tempo))}>
              Work on {barsText(next.bars)}
            </button>
          )}
          <button className={`btn ${next.kind === 'loop' ? '' : 'primary'}`} onClick={again}>
            Play it again
          </button>
          {extra ?? onward(false)}
        </div>
      </>
    );
  };

  return (
    <Practice
      def={def}
      title={title}
      subtitle={subtitle}
      onBack={onBack}
      setup={setup}
      guide={bars ? 'lights' : stage.guide}
      goal={goal}
      windows={windows}
      task={task}
      onPass={onPass}
      onResult={onResult}
      results={results}
    />
  );
}

/** What to do now, above the music. */
function Task({ title, tip, step, children }: { title: string; tip: string; step?: [number, number]; children?: ReactNode }) {
  return (
    <section className="task" aria-live="polite">
      <div>
        <h2>
          {step && (
            <span className="muted">
              {step[0]} of {step[1]}{' '}
            </span>
          )}
          {title}
        </h2>
        <p>{tip}</p>
      </div>
      <div className="task-aside">{children}</div>
    </section>
  );
}

interface PieceProps {
  /** The activity the piece is, which its stage is kept by. */
  id: string;
  def: SongDef;
  bars?: [number, number];
  onBack: () => void;
  /** Plays it for real. */
  onReady: () => void;
  extra?: ReactNode;
}

const stagesOf = (def: SongDef) => stagesFor(scoreOf(def), !!lessonsDone(store.progress)['from-staff']);

/** Whether the player has come to the last stage of a piece, so that it's time to play it for real. */
export const isLearned = (id: string, def: SongDef) => (store.progress.stages[id] ?? 0) >= stagesOf(def).length;

/** Learning a piece from first hearing to playing it for real, picking up at the stage it had come to. */
export function PieceCoach({ id, def, bars, onBack, onReady, extra }: PieceProps) {
  const stages = useMemo(() => stagesOf(def), [def]);
  const kept = useProgress().stages[id] ?? 0;
  return (
    <Coach
      def={def}
      title={def.title}
      subtitle={def.composer || undefined}
      stages={stages}
      // Learned before, it starts from the last stage: up to tempo from the sheet.
      at={Math.min(kept, stages.length - 1)}
      onStage={(n) => saveStage(id, n)}
      bars={bars}
      onBack={onBack}
      onReady={() => {
        if (!bars) saveStage(id, stages.length);
        onReady();
      }}
      readyLabel="Play it for real"
      skipLast="For real"
      extra={extra}
    />
  );
}
