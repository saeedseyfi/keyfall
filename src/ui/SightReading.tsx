// A sight-reading run: a new piece at a level, read from a page after a timed look through,
// in Play mode without lit keys or note names. A new piece comes with a new seed.
import { useMemo, useState, type ReactNode } from 'react';
import { sightSpec, type SightLevel } from '../content/drills';
import { sightPiece } from '../lib/music/generate';
import { windowsFor, type RunResult } from '../lib/practice/session';
import { Practice } from './Practice';

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/** Seconds to look through a piece, as the exams allow. */
const PREVIEW = 30;

interface Props {
  level: SightLevel;
  title: ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  onResult?: (r: RunResult) => void;
  onContinue?: () => void;
  actions?: ReactNode;
}

export function SightReading({ level, title, subtitle, onBack, onResult, onContinue, actions }: Props) {
  const [seed, setSeed] = useState(newSeed);
  const def = useMemo(() => sightPiece(sightSpec(level, seed), seed), [level, seed]);
  return (
    <Practice
      key={seed}
      def={def}
      title={title}
      subtitle={subtitle}
      onBack={onBack}
      onResult={onResult}
      onContinue={onContinue}
      actions={actions}
      initial={{ mode: 'play', hands: 'both', countIn: true }}
      goal={{ mode: 'play', hands: 'both', tempo: 1, guide: 'sheet' }}
      guide="sheet"
      page
      preview={PREVIEW}
      sight
      onNew={() => setSeed(newSeed())}
      windows={windowsFor(level.stage)}
    />
  );
}
