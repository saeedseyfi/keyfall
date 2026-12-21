// Runs any activity (content/activities.ts) for real and keeps what it showed: playing is
// recorded and read, drills are sets of questions. Playing can turn into practice and back.
import { useMemo, useState, type ReactNode } from 'react';
import type { Activity } from '../content/activities';
import { PLAYBACK_LEVELS, RHYTHM_LEVELS, SIGHT_LEVELS, sightSpec } from '../content/drills';
import { unitAsking } from '../content/path';
import { countFor, runOfDrill, type Run } from '../lib/journey';
import { sightPiece } from '../lib/music/generate';
import { windowsFor } from '../lib/practice/session';
import { recordRun } from '../lib/store';
import { PieceCoach } from './Coach';
import { EarTest } from './drills/EarTest';
import { KeyTest } from './drills/KeyTest';
import { PlaybackTest } from './drills/PlaybackTest';
import { TapTest } from './drills/TapTest';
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
  /** Buttons once there is a run. */
  actions?: (run: Run) => ReactNode;
  /** A test: one go only, and no practice in between. */
  once?: boolean;
}

/** Seconds to look through a sight-reading piece, as the exams allow. */
const LOOK = 30;

export function Do({ activity, subtitle, onBack, onRun, outcome, actions, once }: Props) {
  const [practise, setPractise] = useState<{ bars?: [number, number] } | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const sight = activity.kind === 'sight' ? SIGHT_LEVELS[activity.level] : null;
  const piece = useMemo(() => (sight ? sightPiece(sightSpec(sight, seed), seed) : null), [sight, seed]);
  const done = (r: Run) => {
    recordRun(activity.id, r);
    setRun(r);
    onRun?.(r);
  };
  const shown = outcome ?? ((r: Run) => <Outcome activity={activity.id} run={r} />);

  if (practise && activity.kind === 'play') {
    return (
      <PieceCoach
        key={practise.bars?.join()}
        def={activity.song}
        id={activity.id}
        bars={practise.bars}
        onBack={() => setPractise(null)}
        onReady={() => setPractise(null)}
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
        actions={actions}
        once={once}
      />
    );
  }
  if (piece) {
    return (
      <Perform
        key={seed}
        id={activity.id}
        def={piece}
        title={activity.title}
        subtitle={subtitle ?? 'Sight-reading: a piece you haven’t seen'}
        sort="sight"
        preview={LOOK}
        onBack={onBack}
        onRun={done}
        outcome={shown}
        actions={(r) => (
          <>
            {!once && (
              <button className="btn" onClick={() => setSeed((s) => s + 1)}>
                New piece
              </button>
            )}
            {actions?.(r)}
          </>
        )}
        // A piece can be read at sight only once.
        once
      />
    );
  }

  const count = countFor(activity.kind);
  const drill = {
    count,
    once,
    onDone: (_: number, share: number) => done(runOfDrill(activity.kind, share)),
    outcome: run && shown(run),
  };
  return (
    <Screen title={activity.title} subtitle={subtitle} onBack={onBack} foot={run && actions?.(run)}>
      {activity.kind === 'ear' ? (
        <EarTest drill={activity.drill} {...drill} />
      ) : (
        <Listening>
          {activity.kind === 'keys' && <KeyTest pool={activity} {...drill} />}
          {activity.kind === 'notes' && <KeyTest pool={activity} {...drill} />}
          {activity.kind === 'tap' && (
            <TapTest level={RHYTHM_LEVELS[activity.level]} echo={activity.echo} windows={windowsFor(unitAsking(activity.id)?.unit.stage ?? 2)} {...drill} />
          )}
          {activity.kind === 'playback' && <PlaybackTest spec={PLAYBACK_LEVELS[activity.level].spec} {...drill} />}
        </Listening>
      )}
    </Screen>
  );
}

/** A full-screen page for one task at a time. */
export function Screen({ title, subtitle, onBack, children, foot }: { title: ReactNode; subtitle?: ReactNode; onBack: () => void; children: ReactNode; foot?: ReactNode }) {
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
      </header>
      <main className="screen-body">{children}</main>
      {foot && <footer className="screen-foot row">{foot}</footer>}
    </div>
  );
}
