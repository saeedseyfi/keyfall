// Works through today's practice, one block straight after another. While the day's goal isn't
// reached there is always another set, and after that as many as the player wants.
import { useState } from 'react';
import { activityById } from '../content/activities';
import { lessonById } from '../content/course';
import { ownById } from '../content/own';
import { pathOf } from '../content/path';
import { askedOf, learnedOn, provenOn, withMore, type Block } from '../lib/journey';
import { named } from '../lib/names';
import { allRight } from '../lib/practice/rounds';
import { back } from '../lib/router';
import { dayKey, finishBlock, saveLook, savePlan, store, useProgress, useSettings } from '../lib/store';
import { PieceCoach, isCoached } from '../ui/Coach';
import { Do, Screen } from '../ui/Do';
import { GoOn, type Onward } from '../ui/GoOn';
import { CheckIcon } from '../ui/Icons';
import { blockText, usePlan } from '../ui/plan';
import { Gone, Prove } from '../ui/Prove';
import { Rounds } from '../ui/Rounds';
import { VideoCheck } from '../ui/VideoCheck';
import { LessonRunner } from './LessonPage';
import { TestRunner } from './TestPage';

const leave = () => back('today');

/** Minutes on a piece after which something else comes first, as spaced practice keeps better. */
const PIECE_MINUTES = 9;

export function NowPage({ id }: { id: string }) {
  const plan = usePlan();
  // The block opened, and then each in turn.
  const [chosen, setChosen] = useState<string | null>(id);
  const left = plan.blocks.filter((b) => !b.done);
  const block = left.find((b) => b.id === chosen) ?? left[0];
  if (!block) return <DayDone />;
  const following = left.find((b) => b !== block);
  const then: Onward = {
    label: following ? `Next: ${blockText(following).title}` : 'Carry on',
    go: () => {
      setChosen(null);
      finishBlock(block.id);
    },
  };
  return <BlockScreen key={block.id} block={block} then={then} />;
}

function BlockScreen({ block, then }: { block: Block; then: Onward }) {
  const gone = <Gone title="Today’s practice" onBack={leave} onDone={then.go} />;
  switch (block.kind) {
    case 'lesson': {
      const found = lessonById(block.lesson);
      return found ? <LessonRunner lesson={found.lesson} unit={found.unit} onBack={leave} then={then} /> : gone;
    }
    case 'prove':
      return <Prove items={block.items} title={named(block.title)} onBack={leave} onDone={then.go} then={then.label} />;
    case 'piece':
      return activityById(block.piece)?.kind === 'play' ? <PieceBlock id={block.piece} then={then} /> : gone;
    case 'test': {
      const u = pathOf(block.unit);
      return u ? <TestRunner u={u} onBack={leave} then={then} /> : gone;
    }
    case 'video': {
      const skip = () => {
        saveLook({ on: dayKey(), view: block.view, good: [], fix: [], skipped: true });
        then.go();
      };
      return <VideoCheck view={block.view} onBack={leave} onDone={then.go} onSkip={skip} />;
    }
  }
}

/** The day's rounds of a teacher's piece, then up to its tempo; or learning a piece with the coach, and playing it for real once it is learned. */
function PieceBlock({ id, then }: { id: string; then: Onward }) {
  const own = ownById(id);
  const [rounds] = useState(() => !!own && !allRight(store.progress.rounds[id], dayKey()));
  if (own && rounds) return <Rounds piece={own} onBack={leave} then={then} />;
  return <Learn id={id} then={then} />;
}

function Learn({ id, then }: { id: string; then: Onward }) {
  const activity = activityById(id)!;
  const song = activity.kind === 'play' ? activity.song : null;
  const [real, setReal] = useState(() => !!song && isCoached(id, song));
  if (song && !real) return <PieceCoach id={id} def={song} onBack={leave} onReady={() => setReal(true)} rest={{ ...then, minutes: PIECE_MINUTES }} />;
  return <Do activity={activity} onBack={leave} next={then} />;
}

/** The day's goal reached: what the practice came to, and more of it for who wants it. */
function DayDone() {
  const progress = useProgress();
  const { dailyGoal: minutes, film } = useSettings();
  const today = dayKey();
  const played = Math.floor((progress.days[today] ?? 0) / 60);
  const right = Object.entries(progress.runs).filter(([id, r]) => r.good.at(-1) === today && activityById(id));
  const asked = askedOf(progress);
  const proven = asked.filter((a) => provenOn(progress, a.id, a.items) === today);
  const learned = asked.filter((a) => learnedOn(progress, a.id, a.items) === today && !proven.includes(a));
  const lines = [
    ...proven.map((a) => ({ text: `Proven today: ${named(a.title)}`, proven: true })),
    ...learned.map((a) => ({ text: `Learned today: ${named(a.title)}`, proven: true })),
    ...(right.length ? [{ text: `Played right: ${right.map(([id]) => named(activityById(id)!.title)).join(', ')}`, proven: false }] : []),
  ];
  const plan = progress.plan;
  const more = plan && withMore(plan, progress, { today, minutes, film });
  const finish = (
    <a className={more === plan ? 'btn primary big' : 'btn'} href="#today">
      Finish
    </a>
  );
  return (
    <Screen
      title="Today’s practice"
      onBack={leave}
      foot={
        more && more !== plan ? (
          <GoOn onGo={() => savePlan(withMore(plan, store.progress, { today, minutes, film }))} beside={finish}>
            Keep going
          </GoOn>
        ) : (
          finish
        )
      }
    >
      <div className="between">
        <h2>{played ? `${played} ${played === 1 ? 'minute' : 'minutes'} at the piano today` : 'All done'}</h2>
        <ul className="done-list">
          {lines.map((l) => (
            <li key={l.text} className={l.proven ? 'proven' : undefined}>
              <CheckIcon /> <span>{l.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </Screen>
  );
}
