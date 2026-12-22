// Works through today's practice, one block after another, with a breath in between.
import { useState, type ReactNode } from 'react';
import { activityById } from '../content/activities';
import { lessonById } from '../content/course';
import { pathOf } from '../content/path';
import { ASKED, provenOn, type Block } from '../lib/journey';
import { back } from '../lib/router';
import { dayKey, finishBlock, saveLook, store, useProgress } from '../lib/store';
import { PieceCoach, isLearned } from '../ui/Coach';
import { Do, Screen } from '../ui/Do';
import { CheckIcon } from '../ui/Icons';
import { Mind } from '../ui/Mind';
import { blockText, minutesText, usePlan } from '../ui/plan';
import { PlanList } from '../ui/PlanList';
import { VideoCheck } from '../ui/VideoCheck';
import { LessonRunner } from './LessonPage';
import { TestRunner } from './TestPage';

const leave = () => back('today');

export function NowPage({ id }: { id: string }) {
  const plan = usePlan();
  const first = plan.blocks.find((b) => b.id === id && !b.done) ?? plan.blocks.find((b) => !b.done);
  // The block being done; between blocks, null.
  const [at, setAt] = useState<string | null>(first?.id ?? null);
  const block = plan.blocks.find((b) => b.id === at);
  const next = plan.blocks.find((b) => !b.done);

  if (block) {
    const done = () => {
      finishBlock(block.id);
      setAt(null);
    };
    return <BlockScreen key={block.id} block={block} onDone={done} />;
  }
  if (!next) return <DayDone />;
  const { what, title } = blockText(next);
  return (
    <Screen
      title="Today’s practice"
      onBack={leave}
      foot={
        <button className="btn primary big wide" autoFocus onClick={() => setAt(next.id)}>
          Carry on · {minutesText(next.minutes)}
        </button>
      }
    >
      <div className="between">
        <p className="muted">Next: {what.toLowerCase()}</p>
        <h2>{title}</h2>
        {next.kind !== 'video' && <Mind />}
        <PlanList blocks={plan.blocks} />
      </div>
    </Screen>
  );
}

function BlockScreen({ block, onDone }: { block: Block; onDone: () => void }) {
  switch (block.kind) {
    case 'lesson': {
      const found = lessonById(block.lesson);
      return found ? <LessonRunner lesson={found.lesson} unit={found.unit} onBack={leave} onDone={onDone} /> : <Gone onDone={onDone} />;
    }
    case 'prove':
      return <ProveBlock items={block.items} title={block.title} onDone={onDone} />;
    case 'piece':
      return <PieceBlock id={block.piece} onDone={onDone} />;
    case 'test': {
      const u = pathOf(block.unit);
      return u ? <TestRunner u={u} onBack={leave} onDone={onDone} /> : <Gone onDone={onDone} />;
    }
    case 'video': {
      const skip = () => {
        saveLook({ on: dayKey(), view: block.view, good: [], fix: [], skipped: true });
        onDone();
      };
      return <VideoCheck view={block.view} onBack={leave} onDone={onDone} onSkip={skip} />;
    }
  }
}

/** A plan made before an update can name something that no longer exists. */
function Gone({ onDone }: { onDone: () => void }) {
  return (
    <Screen title="Today’s practice" onBack={leave}>
      <p>This has changed since the plan was made.</p>
      <button className="btn primary" onClick={onDone}>
        Carry on
      </button>
    </Screen>
  );
}

/** Activities to play for real, one after another. */
function ProveBlock({ items, title, onDone }: { items: string[]; title: string; onDone: () => void }) {
  // Picked up again, it goes on from the first not tried today.
  const [i, setI] = useState(() => {
    const at = items.findIndex((id) => store.progress.runs[id]?.last.on !== dayKey());
    return at < 0 ? 0 : at;
  });
  const activity = activityById(items[i]);
  if (!activity) return <Gone onDone={onDone} />;
  const following = items[i + 1] && activityById(items[i + 1]);
  return (
    <Do
      key={i}
      activity={activity}
      subtitle={items.length > 1 ? `${title} · ${i + 1} of ${items.length}` : title === activity.title ? undefined : title}
      onBack={leave}
      actions={() => (
        <button className="btn primary" onClick={() => (following ? setI(i + 1) : onDone())}>
          {following ? `Next: ${following.title}` : 'Carry on'}
        </button>
      )}
    />
  );
}

/** Learning a piece with the coach, or playing it for real once it is learned. */
function PieceBlock({ id, onDone }: { id: string; onDone: () => void }) {
  const activity = activityById(id);
  const song = activity?.kind === 'play' ? activity.song : null;
  const [real, setReal] = useState(() => !!song && isLearned(id, song));
  if (!activity || !song) return <Gone onDone={onDone} />;
  if (!real) {
    return (
      <PieceCoach
        id={id}
        def={song}
        onBack={leave}
        onReady={() => setReal(true)}
        extra={
          <button className="btn ghost" onClick={onDone}>
            Enough for today
          </button>
        }
      />
    );
  }
  return (
    <Do
      activity={activity}
      onBack={leave}
      actions={() => (
        <button className="btn primary" onClick={onDone}>
          Carry on
        </button>
      )}
    />
  );
}

/** The end of the day's practice: what it came to. */
function DayDone() {
  const progress = useProgress();
  const today = dayKey();
  const minutes = Math.floor((progress.days[today] ?? 0) / 60);
  const right = Object.entries(progress.runs).filter(([id, r]) => r.good.at(-1) === today && activityById(id));
  const proven = ASKED.filter((a) => provenOn(progress, a.id, a.items) === today);
  const line = (text: ReactNode) => (
    <li>
      <CheckIcon /> <span>{text}</span>
    </li>
  );
  return (
    <Screen
      title="Done for today"
      onBack={leave}
      foot={
        <a className="btn primary big wide" href="#today">
          Finish
        </a>
      }
    >
      <div className="between">
        <h2>{minutes ? `${minutes} minutes at the piano` : 'All done'}</h2>
        <ul className="done-list">
          {proven.map((p) => (
            <li key={p.id} className="proven">
              <CheckIcon /> <span>Proven today: {p.title}</span>
            </li>
          ))}
          {right.length > 0 && line(`Played right: ${right.map(([id]) => activityById(id)!.title).join(', ')}`)}
        </ul>
        <p className="muted">Stop here, while it still feels good. What you practised today settles while you sleep.</p>
      </div>
    </Screen>
  );
}
