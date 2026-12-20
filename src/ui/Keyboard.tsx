// On-screen piano. Shows held keys, the keys to press next (in the hand's colour, with
// fingering) and short hit or miss flashes; pointer and touch presses go to the input hub.
import { useEffect, useMemo, useRef, useState } from 'react';
import { input } from '../lib/input/hub';
import { keyLabel } from '../lib/input/keyboard';
import type { Hand } from '../lib/music/score';
import { keyName } from '../lib/music/theory';
import type { LabelStyle } from '../lib/store';
import { keyLayout } from './geometry';

export interface KeyboardProps {
  lo: number;
  hi: number;
  expected?: ReadonlyMap<number, Hand>;
  fingers?: ReadonlyMap<number, number>;
  flash?: ReadonlyMap<number, 'good' | 'bad'>;
  labels: LabelStyle;
  keyFifths?: number;
  /** Lowest note of the computer-key mapping, to print key hints; null hides them. */
  hintBase?: number | null;
  className?: string;
}

function useHeld(): ReadonlySet<number> {
  const [held, setHeld] = useState<ReadonlySet<number>>(() => new Set(input.heldNotes()));
  useEffect(() => input.subscribe(() => setHeld(new Set(input.heldNotes()))), []);
  return held;
}

export function Keyboard({ lo, hi, expected, fingers, flash, labels, keyFifths = 0, hintBase = null, className }: KeyboardProps) {
  const held = useHeld();
  const layout = useMemo(() => keyLayout(lo, hi, 100), [lo, hi]);
  const root = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, number>());

  const keyAt = (x: number, y: number): { midi: number; el: HTMLElement } | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-midi]');
    if (!el || !root.current?.contains(el)) return null;
    return { midi: Number(el.dataset.midi), el };
  };
  const velocity = (el: HTMLElement, y: number) => {
    const r = el.getBoundingClientRect();
    return Math.max(0.3, Math.min(1, 0.35 + (0.6 * (y - r.top)) / Math.max(1, r.height)));
  };

  const onDown = (e: React.PointerEvent) => {
    const hit = keyAt(e.clientX, e.clientY);
    if (!hit) return;
    e.preventDefault();
    root.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, hit.midi);
    input.noteOn(hit.midi, velocity(hit.el, e.clientY), 'touch');
  };
  const onMove = (e: React.PointerEvent) => {
    const old = pointers.current.get(e.pointerId);
    if (old === undefined) return;
    const hit = keyAt(e.clientX, e.clientY);
    if (hit?.midi === old) return;
    input.noteOff(old, 'touch');
    if (hit) {
      pointers.current.set(e.pointerId, hit.midi);
      input.noteOn(hit.midi, velocity(hit.el, e.clientY), 'touch');
    } else {
      pointers.current.delete(e.pointerId);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const old = pointers.current.get(e.pointerId);
    if (old === undefined) return;
    pointers.current.delete(e.pointerId);
    if (![...pointers.current.values()].includes(old)) input.noteOff(old, 'touch');
  };

  const label = (midi: number) => {
    if (labels === 'none') return null;
    const name = keyName(midi, labels, keyFifths);
    return labels === 'letters' && midi % 12 === 0 ? `${name}${Math.floor(midi / 12) - 1}` : name;
  };

  return (
    <div
      ref={root}
      className={`keyboard ${className ?? ''}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="group"
      aria-label="Piano keyboard"
    >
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
        const hint = hintBase !== null ? keyLabel(k.midi, hintBase) : null;
        const finger = hand ? fingers?.get(k.midi) : undefined;
        const name = k.black ? (hand ? label(k.midi) : null) : label(k.midi);
        return (
          <div key={k.midi} data-midi={k.midi} className={cls} style={{ left: `${k.x}%`, width: `${k.w}%` }}>
            {hint && <span className="hint">{hint}</span>}
            {finger !== undefined && <span className="finger">{finger}</span>}
            {name && <span className="name">{name}</span>}
          </div>
        );
      })}
    </div>
  );
}
