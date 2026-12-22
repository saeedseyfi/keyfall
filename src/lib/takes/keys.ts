// A take played on a MIDI keyboard, for the same reader as a recording (judge.ts). Here the
// keys, how hard they went down and when they came up are known exactly.
import type { TakeNote } from '../practice/session';
import { HI, LO } from './hear';
import type { Source } from './judge';

/** Keys struck within this of the first are one chord. */
const TOGETHER_MS = 45;

export function keysSource(notes: readonly TakeNote[]): Source {
  const groups: TakeNote[][] = [];
  for (const n of notes.filter((x) => x.midi >= LO && x.midi <= HI).sort((a, b) => a.at - b.at)) {
    const last = groups[groups.length - 1];
    if (last && n.at - last[0].at <= TOGETHER_MS) last.push(n);
    else groups.push([n]);
  }
  return {
    attacks: groups.map((g) => {
      const keys = new Float32Array(HI - LO + 1);
      for (const n of g) keys[n.midi - LO] = 1;
      return { at: g[0].at / 1000, strength: 1, db: 0, keys, found: g.map((n) => ({ midi: n.midi, share: 1 })) };
    }),
    keysIn: (i) => groups[i].map((n) => ({ midi: n.midi, share: 1, fundamental: 1, kept: 1 })),
    level: () => 0,
    struck: (i, midi) => groups[i].find((n) => n.midi === midi) ?? null,
  };
}
