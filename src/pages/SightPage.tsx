import { SIGHT_LEVELS } from '../content/drills';
import { back } from '../lib/router';
import { SightReading } from '../ui/SightReading';

export function SightPage({ id }: { id: string }) {
  const level = SIGHT_LEVELS[Number(id) - 1];
  if (!level) {
    return (
      <div className="page">
        <h1>Level not found</h1>
        <p>
          <a href="#trainer">Back to the trainer</a>
        </p>
      </div>
    );
  }
  return <SightReading level={level} title="Sight-reading" subtitle={level.label} onBack={() => back('trainer')} />;
}
