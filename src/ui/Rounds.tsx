// The day's rounds of a teacher's piece (lib/practice/rounds.ts), one straight after another.
// The first go of each is what counts, as at the lesson, so it comes before anything else; only
// a round that has never been right begins with the coach's steps. What went wrong is mended
// with the coach, then played again.
import { useMemo, useRef, useState } from 'react';
import { scoreOf } from '../lib/music/parse';
import type { Score, SongDef } from '../lib/music/score';
import { named } from '../lib/names';
import { barsText, stagesFor, wayOn } from '../lib/practice/coach';
import { allRight, everRight, helpFor, readyOn, roundDef, roundsLeft, roundsOf, stageAfter, type Round } from '../lib/practice/rounds';
import { dayKey, lessonsDone, saveRound, saveStage, store, useProgress } from '../lib/store';
import type { Advice } from '../lib/takes/report';
import { Coach } from './Coach';
import { Screen } from './Do';
import { GoOn, STAY, Ways, type Onward } from './GoOn';
import { Perform } from './Perform';
import { ReadAloud } from './ReadAloud';
import { RoundGrid, RoundMark } from './RoundGrid';

/** Seconds to get ready for a round that follows another. */
const READY = 5;
/** With the coach before the round is played: through its steps, or at the bars to mend, after a go that was right or not. */
type Help = 'steps' | { bars: [number, number]; right: boolean };

interface Props {
  piece: SongDef;
  onBack: () => void;
  /** What comes after the rounds. */
  then: Onward;
}

export function Rounds({ piece, onBack, then }: Props) {
  const score = useMemo(() => scoreOf(piece), [piece]);
  const rounds = useMemo(() => roundsOf(score), [score]);
  /** What is left of the day's, or all of them once more. */
  const [turns] = useState(() => {
    const left = roundsLeft(store.progress.rounds[piece.id], dayKey(), rounds.length);
    return left.length ? left : rounds.map((_, i) => i);
  });
  const [at, setAt] = useState(0);
  if (at >= turns.length) return <RoundsDone piece={piece} rounds={rounds} onBack={onBack} then={then} />;
  const next: Onward = { label: at + 1 < turns.length ? `Next: round ${turns[at + 1] + 1}` : 'See how today went', go: () => setAt(at + 1) };
  return <OneRound key={at} piece={piece} score={score} rounds={rounds} i={turns[at]} follows={at > 0} onBack={onBack} next={next} />;
}

interface OneProps {
  piece: SongDef;
  score: Score;
  rounds: Round[];
  i: number;
  /** Another round came before, so the player is at the piano and it starts by itself. */
  follows: boolean;
  onBack: () => void;
  next: Onward;
}

function OneRound({ piece, score, rounds, i, follows, onBack, next }: OneProps) {
  const round = rounds[i];
  const id = piece.id;
  const def = useMemo(() => roundDef(piece, round), [piece, round]);
  const stages = useMemo(() => stagesFor(score, !!lessonsDone(store.progress)['from-staff'], true), [score]);
  const steps = useMemo(() => helpFor(round, stages), [round, stages]);
  const [help, setHelp] = useState<Help | null>(() => (everRight(store.progress.rounds[id], i) ? null : 'steps'));
  const [step, setStep] = useState(0);
  /** Nothing of the round has been practised yet today. */
  const cold = useRef(help === null);
  const failed = useRef(0);
  /** Goes since this opened, the coach's among them, after which it starts by itself. */
  const [goes, setGoes] = useState(0);

  const done = (good: boolean) => {
    failed.current = good ? 0 : failed.current + 1;
    saveRound(id, i, rounds.length, { good, cold: cold.current });
    cold.current = false;
    // Then the coach goes on from here, up to the piece's own tempo.
    const { rounds: logs, stages: come } = store.progress;
    if (allRight(logs[id], dayKey())) saveStage(id, Math.max(come[id] ?? 0, stageAfter(stages)));
  };
  const back = () => {
    setHelp(null);
    setGoes((n) => n + 1);
  };
  const practise = (what: Help) => {
    setStep(0);
    setHelp(what);
  };

  const title = named(piece.title);
  const where = `Round ${i + 1} of ${rounds.length}`;
  if (help) {
    const { bars, right } = help === 'steps' ? { bars: undefined, right: false } : help;
    return (
      <Coach
        key={bars?.join()}
        def={bars ? def : piece}
        title={title}
        subtitle={`${where} · ${round.title}`}
        stages={steps}
        at={bars ? steps.length - 1 : step}
        onStage={setStep}
        bars={bars}
        onBack={onBack}
        onReady={right ? next.go : back}
        readyLabel={right ? next.label : bars ? 'The round again' : 'Now without help'}
      />
    );
  }

  const outcome = (good: boolean) => <Came id={id} i={i} good={good} />;
  const ways = (good: boolean, again: () => void, advice?: Advice | null) => {
    const { bars, learn = false, mend = false } = advice ?? {};
    const spot = learn || (!!bars && (!good || mend));
    return (
      <Ways
        way={wayOn({ good, failed: failed.current, spot })}
        // There is a report to read where something went wrong.
        after={advice !== undefined && (spot || !good) ? STAY.report : STAY.result}
        next={next}
        again={{ label: 'Once more', go: again }}
        practise={learn ? { label: 'Practise it first', go: () => practise('steps') } : bars && { label: `Practise ${barsText(bars)}`, go: () => practise({ bars, right: good }) }}
      />
    );
  };
  const auto = follows || goes > 0;
  if (round.how === 'read') {
    return (
      <ReadAloud
        key={goes}
        def={def}
        title={title}
        subtitle={`${where} · ${round.title}`}
        task={round.task}
        auto={auto ? READY : undefined}
        onBack={onBack}
        onDone={done}
        ways={(good, again) => (
          <>
            {outcome(good)}
            {ways(good, again)}
          </>
        )}
      />
    );
  }
  return (
    <Perform
      key={goes}
      id={`${id}-${round.how}`}
      def={def}
      title={piece.title}
      subtitle={`${where} · ${round.title}`}
      part={round.title}
      // The rounds are to run without a stop.
      sort="exercise"
      task={round.task}
      aloud={round.how !== 'play'}
      preview={READY}
      auto={auto}
      onBack={onBack}
      onRun={(run) => done(run.good)}
      outcome={(run) => outcome(run.good)}
      ways={(run, again, advice) => ways(run.good, again, advice)}
    />
  );
}

/** What the round has come to today, under a verdict. */
function Came({ id, i, good }: { id: string; i: number; good: boolean }) {
  const mark = useProgress().rounds[id]?.[dayKey()]?.[i] ?? null;
  const text = !good ? 'Mend it now. Tomorrow’s first go counts afresh.' : mark === 'first' ? 'Right on the first go, as at your lesson.' : 'Right after practice. Tomorrow, on the first go.';
  return (
    <p className="outcome">
      <RoundMark mark={good ? mark : 'tried'} /> {text}
    </p>
  );
}

/** How the day's rounds went, beside the days before. */
function RoundsDone({ piece, rounds, onBack, then }: Props & { rounds: Round[] }) {
  const { rounds: logs, teacher } = useProgress();
  const log = logs[piece.id];
  const first = log?.[dayKey()]?.filter((m) => m === 'first').length ?? 0;
  return (
    <Screen
      title={named(piece.title)}
      subtitle="Today’s rounds"
      onBack={onBack}
      foot={
        <GoOn onGo={then.go} after={STAY.report}>
          {then.label}
        </GoOn>
      }
    >
      <div className="between rounds-done">
        <h2>
          {first} of {rounds.length} on the first go
        </h2>
        <RoundGrid rounds={rounds} log={log} lesson={teacher.next} />
        <p>{readyOn(log) === dayKey() ? 'That is how to play it for your teacher.' : 'Tomorrow you start afresh, with one go at each.'}</p>
      </div>
    </Screen>
  );
}
