// Takes the player through a list of stages (lib/practice/coach.ts), one at a time, with their
// hands on the piano. After a run it goes on by itself: to the next stage, to the bars that
// went wrong, slowly until they are right three times running, or to the whole once more.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { ownById } from '../content/own';
import { MOST_PASSES, MOST_TRIES, RIGHT_RUNNING, afterPass, barsText, loopOf, nextFor, slowerThan, stagesFor, startDrill, type Drill, type Stage } from '../lib/practice/coach';
import { scoreOf } from '../lib/music/parse';
import type { Score, SongDef } from '../lib/music/score';
import type { Goal, RunResult, SessionConfig, Windows } from '../lib/practice/session';
import { named } from '../lib/names';
import { lessonsDone, saveStage, store, useProgress } from '../lib/store';
import { STAY, Ways, type Onward } from './GoOn';
import { Dots } from './Icons';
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
  /** Something else for now: where a few runs that went wrong lead, or any once the minutes are over. */
  rest?: Onward & { minutes?: number };
}

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The practice setup for a stage, slower if asked, or for repeating a spot. */
function setupFor(score: Score, stage: Stage, drill: Pick<Drill, 'bars' | 'tempo'> | null, sentBack: boolean, slow?: number): Partial<SessionConfig> {
  if (!drill) return { ...stage.config, ...(slow ? { tempo: slow } : {}), loop: null };
  const loop = loopOf(score, drill.bars);
  // Bars sent back from a take are worked on in time, with both hands.
  if (sentBack) return { mode: 'play', hands: 'both', accompany: false, tempo: drill.tempo, loop };
  return stage.config.mode === 'play' ? { ...stage.config, tempo: drill.tempo, loop } : { ...stage.config, mode: 'wait', loop };
}

export function Coach({ def, title, subtitle, stages, at, onStage, bars, goal, windows, onBack, onResult, onReady, readyLabel, skipLast = 'Skip', rest }: CoachProps) {
  const score = useMemo(() => scoreOf(def), [def]);
  const stage = stages[at];
  const last = at + 1 >= stages.length;
  const [drill, setDrill] = useState<Drill | null>(() => (bars ? startDrill(bars, 1) : null));
  /** A spot just left, and whether it came right. */
  const [left, setLeft] = useState<{ bars: [number, number]; mended: boolean } | null>(null);
  const passes = useRef(0);
  // Counts what has been set up, so that the same can be set up again. The first waits for the player.
  const [round, setRound] = useState<{ n: number; slow?: number }>({ n: 0 });
  const failed = useRef(0);
  const [begun] = useState(() => performance.now());
  /** Whether it is time for something else, as of the last run. */
  const enough = useRef(false);

  const run = (slow?: number) => {
    setDrill(null);
    setLeft(null);
    setRound((r) => ({ n: r.n + 1, slow }));
  };
  const go = (to: number) => {
    failed.current = 0;
    onStage(to);
    run();
  };
  const forward = () => (last ? onReady() : go(at + 1));
  const work = (spot: [number, number]) => {
    passes.current = 0;
    setLeft(null);
    setDrill(startDrill(spot, bars ? 1 : stage.config.tempo));
    setRound((r) => ({ n: r.n + 1 }));
  };

  // Compared by value, as a new object starts the practice screen again.
  const wanted = JSON.stringify(setupFor(score, stage, drill, !!bars, round.slow));
  const setup = useMemo(() => JSON.parse(wanted) as Partial<SessionConfig>, [wanted, round.n]);

  const onPass = useCallback(
    (accuracy: number) => {
      if (!drill) return;
      const next = afterPass(drill, accuracy);
      const mended = next.right >= RIGHT_RUNNING;
      const over = mended || ++passes.current >= MOST_PASSES;
      if (over) setLeft({ bars: drill.bars, mended });
      setDrill(over ? null : next);
    },
    [drill],
  );

  let task: ReactNode;
  if (drill) {
    task = (
      <Task
        title={`${upper(barsText(drill.bars))}, until right three times running`}
        tip={setup.mode === 'wait' ? 'The music waits for each note.' : `At ${Math.round(drill.tempo * 100)}% of the tempo, round and round.`}
      >
        <Dots n={drill.right} of={RIGHT_RUNNING} label={`Right ${drill.right} of ${RIGHT_RUNNING} times running`} />
        <button className="btn ghost small" onClick={bars ? onReady : () => run()}>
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

  const tally = (r: RunResult) => {
    if (nextFor(r).kind !== 'on') failed.current++;
    else if (asked(r)) failed.current = 0;
    const over = rest?.minutes !== undefined && performance.now() - begun > rest.minutes * 60_000;
    enough.current = !!rest && (over || failed.current >= MOST_TRIES);
    onResult?.(r);
  };

  const onward: Onward = { label: last ? readyLabel : `Next: ${stages[at + 1].title.toLowerCase()}`, go: forward };
  const coming = !last && <p className="muted">{stages[at + 1].tip}</p>;
  // In the day's practice, something else can come first at any time.
  const anytime = rest?.minutes !== undefined ? [rest] : [];

  const whole: Onward = bars ? { label: readyLabel, go: onReady } : { label: 'Play the whole', go: () => run() };
  const card = left && (
    <>
      <h2>
        {upper(barsText(left.bars))}: {left.mended ? 'right three times running' : 'not yet'}
      </h2>
      {left.mended ? !bars && <p>Now put it back into the whole.</p> : <p>Leave it for now. It goes more easily after something else.</p>}
      <Ways
        way="next"
        after={left.mended ? STAY.short : STAY.result}
        next={left.mended ? whole : (rest ?? whole)}
        again={left.mended ? undefined : { label: 'Keep at it', go: () => work(left.bars) }}
        more={left.mended || !rest ? [] : [whole]}
      />
    </>
  );

  const results = (r: RunResult | null) => {
    if (!r) {
      return (
        <>
          <h2>That’s how it goes</h2>
          {coming}
          <Ways way="next" after={STAY.short} next={onward} again={{ label: 'Hear it again', go: () => run() }} more={anytime} />
        </>
      );
    }
    const next = nextFor(r);
    const done = next.kind === 'on' && asked(r);
    if (enough.current && rest) {
      return (
        <>
          <RunSummary result={r} heading={done ? 'Well played' : 'Enough of this for now'} />
          <p>{done ? 'Leave it here for now. It comes back, and picks up from this step.' : 'It comes back, and will go more easily after something else.'}</p>
          <Ways way="next" after={STAY.result} next={rest} again={done ? undefined : { label: 'Play it again', go: () => run() }} more={done ? [onward] : []} />
        </>
      );
    }
    if (done) {
      return (
        <>
          <RunSummary result={r} heading="Well played" />
          {coming}
          <Ways way="next" after={STAY.result} next={onward} again={{ label: 'Once more', go: () => run() }} more={anytime} />
        </>
      );
    }
    const leave = rest ?? onward;
    if (next.kind === 'on') {
      const slower = r.mode === 'play' && r.tempo < stage.config.tempo;
      return (
        <>
          <RunSummary result={r} heading="Well played" />
          <p>{slower ? `Right at ${Math.round(r.tempo * 100)}% of the tempo. Now as fast as this step asks.` : 'That was easier than this step asks. Now as it is set.'}</p>
          <Ways way="again" after={STAY.result} again={{ label: 'Play it again', go: () => run() }} next={leave} />
        </>
      );
    }
    if (next.kind === 'loop') {
      const { bars: spot } = next;
      return (
        <>
          <RunSummary result={r} heading="Not there yet" />
          <p>
            Most of the slips were in {barsText(spot)}. Work on {spot[0] === spot[1] ? 'it' : 'them'} alone, slowly, then come back to the whole.
          </p>
          <Ways
            way="practise"
            after={STAY.result}
            practise={{ label: `Work on ${barsText(spot)}`, go: () => work(spot) }}
            again={{ label: 'Play it again', go: () => run() }}
            next={leave}
          />
        </>
      );
    }
    const slow = r.mode === 'play' ? slowerThan(r.tempo) : undefined;
    return (
      <>
        <RunSummary result={r} heading="Not there yet" />
        <p>{slow ? 'The slips are spread out, so go slower and keep it even.' : 'The slips are spread out. Once more, with time for each note.'}</p>
        <Ways way="again" after={STAY.result} again={{ label: slow ? 'Slower' : 'Once more', go: () => run(slow) }} next={leave} />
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
      auto={round.n > 0 || !!bars || stage.config.mode === 'listen'}
      guide={bars ? 'lights' : stage.guide}
      goal={goal}
      windows={windows}
      task={task}
      onPass={onPass}
      onResult={tally}
      results={results}
      card={card}
      aloud={stage.aloud}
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

interface PieceProps extends Pick<CoachProps, 'rest'>, Partial<Pick<CoachProps, 'readyLabel'>> {
  /** The activity the piece is, which its stage is kept by. */
  id: string;
  def: SongDef;
  bars?: [number, number];
  onBack: () => void;
  /** Plays it for real, or whatever `readyLabel` says. */
  onReady: () => void;
}

const stagesOf = (def: SongDef) => stagesFor(scoreOf(def), !!lessonsDone(store.progress)['from-staff'], !!ownById(def.id));

/** Whether the player has come through every stage of a piece, so that it's time to play it for real. */
export const isCoached = (id: string, def: SongDef) => (store.progress.stages[id] ?? 0) >= stagesOf(def).length;

/** Learning a piece from first hearing to playing it for real, picking up at the stage it had come to. */
export function PieceCoach({ id, def, bars, onBack, onReady, readyLabel = 'Play it for real', rest }: PieceProps) {
  const stages = useMemo(() => stagesOf(def), [def]);
  const kept = useProgress().stages[id] ?? 0;
  return (
    <Coach
      def={def}
      title={named(def.title)}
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
      readyLabel={readyLabel}
      skipLast="For real"
      rest={rest}
    />
  );
}
