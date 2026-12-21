import { useState } from 'react';
import { activityById } from '../content/activities';
import { back, go } from '../lib/router';
import { PieceCoach } from '../ui/Coach';
import { Do } from '../ui/Do';
import { NotThere } from './TestPage';

const leave = () => back('path');

/** One activity for real, opened from the path. */
export function DoPage({ id }: { id: string }) {
  const activity = activityById(id);
  if (!activity) return <NotThere what="This piece or exercise doesn’t exist." onBack={leave} />;
  return (
    <Do
      activity={activity}
      onBack={leave}
      actions={() => (
        <button className="btn primary" onClick={leave}>
          Done
        </button>
      )}
    />
  );
}

/** A piece or exercise with the coach, opened from the path. */
export function PlayPage({ id }: { id: string }) {
  const activity = activityById(id);
  const [real, setReal] = useState(false);
  if (activity?.kind !== 'play') return <NotThere what="This piece doesn’t exist." onBack={leave} />;
  if (real) return <DoPage id={id} />;
  return (
    <PieceCoach
      id={id}
      def={activity.song}
      onBack={leave}
      onReady={() => setReal(true)}
      extra={
        <button className="btn ghost" onClick={() => go(`do-${id}`)}>
          Play it for real
        </button>
      }
    />
  );
}
