// Runs any activity (content/activities.ts) for real and keeps what it showed: playing is
// recorded and read, drills are sets of questions. A good run goes on to what comes next, one
// that wasn't to the bars that went wrong or to another go, all without the screen.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import type { Activity } from '../content/activities';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS, sightSpec } from '../content/drills';
import { unitAsking } from '../content/path';
import { countFor, runOfDrill, type Run } from '../lib/journey';
import { sightPiece } from '../lib/music/generate';
import { named } from '../lib/names';
import { barsText, wayOn } from '../lib/practice/coach';
import { windowsFor } from '../lib/practice/session';
import { recordRun, saveStage } from '../lib/store';
import type { Advice } from '../lib/takes/report';
import { PieceCoach } from './Coach';
import { EarTest } from './drills/EarTest';
import { KeyTest } from './drills/KeyTest';
import { PlaybackTest } from './drills/PlaybackTest';
import { TapTest } from './drills/TapTest';
import { STAY, Ways, type Onward } from './GoOn';
import { CloseIcon } from './Icons';
import { Listening } from './Listening';
import { Outcome } from './Outcome';
import { Perform } from './Perform';
import { useAwake } from './wake';

interface Props {
  activity: Activity;
  subtitle?: ReactNode;
  onBack: () => void;
  onRun?: (run: Run) => void;
  /** What a run counts for; its proof or piece when left out. */
  outcome?: (run: Run) => ReactNode;
  /** What comes after a good run, or after a few that weren't. */
  next: Onward;
  /** Waits for the player after each run, as they opened this for itself. */
  stay?: boolean;
  /** Other ways on, with a tap. */
  more?: Onward[];
  /** A test: one go only, and no practice in between. */
  once?: boolean;
}

/** Seconds to look through a sight-reading piece: as the exams allow, and a little for each bar in practice. */
const LOOK = { test: 30, bar: 5 };

export function Do({ activity, subtitle, onBack, onRun, outcome, next, stay, more, once }: Props) {
  /** Practising the piece, or the bars that went wrong, and then on from there where the run was good. */
  const [practise, setPractise] = useState<{ bars?: [number, number]; good?: boolean } | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  // Goes since this opened: each set of questions and piece to read is a new one.
  const [round, setRound] = useState(0);
  const tally = useRef({ good: 0, failed: 0 });
  /** Keys missed in the last set, which come first in the next. */
  const missed = useRef<number[]>([]);
  const sight = activity.kind === 'sight' ? SIGHT_LEVELS[activity.level] : null;
  const piece = useMemo(() => (sight ? sightPiece(sightSpec(sight, seed + round), seed + round) : null), [sight, seed, round]);
  const done = (r: Run) => {
    tally.current[r.good ? 'good' : 'failed']++;
    recordRun(activity.id, r);
    setRun(r);
    onRun?.(r);
  };
  const shown = outcome ?? ((r: Run) => <Outcome activity={activity.id} run={r} repeat={tally.current.good > 1} />);

  /** `seconds` is how long another go waits; left out, it waits for the player. */
  const ways = (r: Run, again: Onward, seconds?: number, advice?: Advice | null) => {
    const plays = activity.kind === 'play' && !once;
    const bars = advice?.bars;
    const learn = !!advice?.learn;
    const way = wayOn({ good: r.good, failed: tally.current.failed, spot: plays && (learn || (!!bars && (!r.good || !!advice.mend))), once });
    const practising = () => {
      // Its first step is to listen, which the player has been past.
      if (learn) saveStage(activity.id, 1);
      setPractise({ bars, good: r.good });
    };
    const wait = way === 'again' ? seconds : way === 'next' && (r.good || once) ? STAY.result : STAY.report;
    return (
      <>
        {way === 'next' && !r.good && !once && <p>Leave this for now. It comes back, and goes more easily after something else.</p>}
        <Ways
          way={way}
          after={stay ? undefined : wait}
          next={next}
          again={once ? undefined : again}
          practise={plays ? { label: learn ? 'Learn it step by step' : `Practise ${bars ? barsText(bars) : 'it'}`, go: practising } : undefined}
          more={more}
        />
      </>
    );
  };

  if (practise && activity.kind === 'play') {
    return (
      <PieceCoach
        key={practise.bars?.join()}
        def={activity.song}
        id={activity.id}
        bars={practise.bars}
        rest={next}
        onBack={() => setPractise(null)}
        {...(practise.good && practise.bars ? { readyLabel: next.label, onReady: next.go } : { onReady: () => setPractise(null) })}
      />
    );
  }
  if (activity.kind === 'play') {
    return (
      <Perform
        id={activity.id}
        def={activity.song}
        title={activity.title}
        subtitle={subtitle}
        sort={activity.sort}
        onBack={onBack}
        onRun={done}
        onPractise={once ? undefined : (bars) => setPractise({ bars })}
        outcome={shown}
        ways={(r, again, advice) => ways(r, { label: 'Play it again', go: again }, undefined, advice)}
        once={once}
        test={once}
      />
    );
  }
  if (piece && sight) {
    return (
      <Perform
        key={round}
        id={activity.id}
        def={piece}
        title={activity.title}
        subtitle={subtitle ?? 'Sight-reading: a piece you haven’t seen'}
        sort="sight"
        preview={once ? LOOK.test : LOOK.bar * sight.bars}
        auto={round > 0}
        onBack={onBack}
        onRun={done}
        outcome={shown}
        ways={(r) => ways(r, { label: 'New piece', go: () => setRound((n) => n + 1) }, STAY.report)}
        // A piece can be read at sight only once.
        once
        test={once}
      />
    );
  }

  const again = () => {
    setRun(null);
    setRound((n) => n + 1);
  };
  const drill = {
    count: countFor(activity.kind),
    once,
    onDone: (_: number, share: number) => done(runOfDrill(activity.kind, share)),
    outcome: run && shown(run),
  };
  return (
    <Screen title={named(activity.title)} subtitle={subtitle} onBack={onBack} foot={run && ways(run, { label: 'Another set', go: again }, STAY.result)}>
      {activity.kind === 'ear' ? (
        <EarTest key={round} drill={activity.drill} {...drill} />
      ) : (
        <Listening>
          {(activity.kind === 'keys' || activity.kind === 'notes') && <KeyTest key={round} pool={activity} missed={missed} {...drill} />}
          {activity.kind === 'tap' && (
            <TapTest
              key={round}
              level={RHYTHM_LEVELS[activity.level]}
              echo={activity.echo}
              windows={windowsFor(unitAsking(activity.id)?.unit.stage ?? 2)}
              auto={round > 0}
              {...drill}
            />
          )}
          {activity.kind === 'playback' && <PlaybackTest key={round} spec={PLAYBACK_LEVELS[activity.level].spec} {...drill} />}
        </Listening>
      )}
    </Screen>
  );
}

interface ScreenProps {
  title: ReactNode;
  subtitle?: ReactNode;
  onBack: () => void;
  children: ReactNode;
  foot?: ReactNode;
  /** The share of a longer task that is done, from 0 to 1. */
  done?: number;
  /** Which of its steps is on it: each starts at its top, however far the one before was scrolled. */
  step?: number;
}

/** A full-screen page for one task at a time. */
export function Screen({ title, subtitle, onBack, children, foot, done, step }: ScreenProps) {
  useAwake();
  return (
    <div className="screen">
      <header className="practice-top">
        <button className="icon-btn" onClick={onBack} aria-label="Close">
          <CloseIcon />
        </button>
        <div className="practice-title">
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {done !== undefined && <i className="screen-done" style={{ width: `${100 * done}%` }} />}
      </header>
      <main className="screen-body" key={step}>
        {children}
      </main>
      {foot && <footer className="screen-foot">{foot}</footer>}
    </div>
  );
}
