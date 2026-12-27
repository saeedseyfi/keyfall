// A picture of the piano's keys: those held, those to press next (in the hand's colour, with
// fingering) and short hit or miss flashes. Playing is done on the piano itself.
import { useEffect, useMemo, useState } from 'react';
import { input } from '../lib/input/hub';
import type { Hand } from '../lib/music/score';
import { naming, noteName } from '../lib/names';
import { keyLayout } from './geometry';

export interface KeyboardProps {
  lo: number;
  hi: number;
  expected?: ReadonlyMap<number, Hand>;
  fingers?: ReadonlyMap<number, number>;
  flash?: ReadonlyMap<number, 'good' | 'bad'>;
  /** Names on the white keys, and on the black ones to press. */
  labels?: boolean;
  keyFifths?: number;
  className?: string;
}

function useHeld(): ReadonlySet<number> {
  const [held, setHeld] = useState<ReadonlySet<number>>(() => new Set(input.heldNotes()));
  useEffect(() => input.subscribe(() => setHeld(new Set(input.heldNotes()))), []);
  return held;
}

function described(expected: KeyboardProps['expected'], keyFifths: number): string {
  if (!expected?.size) return 'Piano keys';
  return `Piano keys, with ${[...expected.keys()].sort((a, b) => a - b).map((m) => `${noteName(m, keyFifths)}${Math.floor(m / 12) - 1}`).join(', ')} marked`;
}

export function Keyboard({ lo, hi, expected, fingers, flash, labels = false, keyFifths = 0, className }: KeyboardProps) {
  const held = useHeld();
  const layout = useMemo(() => keyLayout(lo, hi, 100), [lo, hi]);

  const label = (midi: number) => {
    if (!labels) return null;
    const name = noteName(midi, keyFifths);
    return naming() === 'letters' && midi % 12 === 0 ? `${name}${Math.floor(midi / 12) - 1}` : name;
  };

  return (
    <div className={`keyboard ${className ?? ''}`} role="img" aria-label={described(expected, keyFifths)}>
      {layout.keys.map((k) => {
        const hand = expected?.get(k.midi);
        const f = flash?.get(k.midi);
        const cls = [
          'key',
          k.black ? 'black' : 'white',
          held.has(k.midi) ? 'down' : '',
          hand ? `want-${hand}` : '',
          f ? `flash-${f}` : '',
        ].join(' ');
        const finger = hand ? fingers?.get(k.midi) : undefined;
        const name = k.black ? (hand ? label(k.midi) : null) : label(k.midi);
        return (
          <div key={k.midi} className={cls} style={{ left: `${k.x}%`, width: `${k.w}%` }}>
            {finger !== undefined && <span className="finger">{finger}</span>}
            {name && <span className="name">{name}</span>}
          </div>
        );
      })}
    </div>
  );
}
