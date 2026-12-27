// Activities to play for real, one after another: a block of the day's practice, or what a
// test showed to need work.
import { useState } from 'react';
import { activityById } from '../content/activities';
import { named } from '../lib/names';
import { dayKey, store } from '../lib/store';
import { Do, Screen } from './Do';
import { GoOn } from './GoOn';

interface Props {
  items: string[];
  title: string;
  onBack: () => void;
  onDone: () => void;
  /** What comes after the last of them. */
  then: string;
}

export function Prove({ items, title, onBack, onDone, then }: Props) {
  // Picked up again, it goes on from the first not tried today.
  const [i, setI] = useState(() => {
    const at = items.findIndex((id) => store.progress.runs[id]?.last.on !== dayKey());
    return at < 0 ? 0 : at;
  });
  const activity = activityById(items[i]);
  if (!activity) return <Gone title={title} onBack={onBack} onDone={onDone} />;
  const following = items[i + 1] && activityById(items[i + 1]);
  return (
    <Do
      key={i}
      activity={activity}
      subtitle={items.length > 1 ? `${title} · ${i + 1} of ${items.length}` : title === named(activity.title) ? undefined : title}
      onBack={onBack}
      next={following ? { label: `Next: ${named(following.title)}`, go: () => setI(i + 1) } : { label: then, go: onDone }}
    />
  );
}

/** A plan made before an update can name something that no longer exists. */
export function Gone({ title, onBack, onDone }: Pick<Props, 'title' | 'onBack' | 'onDone'>) {
  return (
    <Screen title={title} onBack={onBack} foot={<GoOn onGo={onDone}>Carry on</GoOn>}>
      <p>This has changed since the plan was made.</p>
    </Screen>
  );
}
