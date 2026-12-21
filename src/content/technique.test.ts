import { describe, expect, it } from 'vitest';
import type { KeyName } from '../lib/music/generate';
import { buildScore } from '../lib/music/parse';
import { skillById } from './skills';
import { TECHNIQUE_GROUPS, technique, techniqueById, techniqueTitle, type TechniqueSpec } from './technique';

const KEYS: KeyName[] = ['C', 'G', 'D', 'A', 'F', 'Am', 'Em', 'Dm'];

function all(): TechniqueSpec[] {
  const out: TechniqueSpec[] = [];
  for (const key of KEYS) {
    for (const hands of ['R', 'L'] as const) {
      out.push({ kind: 'pentascale', key, hands, value: 'q', bpm: 100 });
      out.push({ kind: 'pentascale', key, hands, value: 'e', bpm: 60 });
      for (const octaves of [1, 2] as const) {
        out.push({ kind: 'scale', key, hands, octaves, bpm: 69 });
        if (key.endsWith('m')) out.push({ kind: 'scale', key, hands, octaves, harmonic: true, bpm: 69 });
      }
      out.push({ kind: 'broken-triads', key, hands, bpm: 150 });
      out.push({ kind: 'solid-triads', key, hands, bpm: 100 });
      out.push({ kind: 'arpeggio', key, hands, octaves: 1, bpm: 58 });
      out.push({ kind: 'arpeggio', key, hands, octaves: 0, bpm: 52 });
    }
    out.push({ kind: 'scale', key, hands: 'both', octaves: 1, bpm: 60 });
  }
  for (const octaves of [0, 1, 2] as const) out.push({ kind: 'contrary', key: 'C', hands: 'both', octaves, bpm: 60 });
  for (const hands of ['R', 'L'] as const) out.push({ kind: 'chromatic', key: 'C', hands, bpm: 69 });
  return out;
}

const fingersOf = (spec: TechniqueSpec, hand: 'R' | 'L') =>
  buildScore(technique(spec))
    .score.notes.filter((n) => n.hand === hand)
    .map((n) => n.finger);

describe('technique', () => {
  it('writes every exercise in notation that parses cleanly, with every note fingered', () => {
    for (const spec of all()) {
      const { score, errors, warnings } = buildScore(technique(spec));
      expect(errors, techniqueTitle(spec)).toEqual([]);
      expect(warnings, techniqueTitle(spec)).toEqual([]);
      expect(score.notes.every((n) => n.finger !== undefined)).toBe(true);
    }
  });

  it('fingers scales as teachers do', () => {
    expect(fingersOf({ kind: 'scale', key: 'C', hands: 'R', bpm: 60 }, 'R').slice(0, 8)).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
    expect(fingersOf({ kind: 'scale', key: 'F', hands: 'R', bpm: 60 }, 'R').slice(0, 8)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(fingersOf({ kind: 'scale', key: 'G', hands: 'L', bpm: 60 }, 'L')).toEqual([5, 4, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 3, 4, 5]);
    expect(fingersOf({ kind: 'scale', key: 'Am', hands: 'R', octaves: 2, bpm: 60 }, 'R').slice(0, 15)).toEqual([1, 2, 3, 1, 2, 3, 4, 1, 2, 3, 1, 2, 3, 4, 5]);
    expect(fingersOf({ kind: 'chromatic', key: 'C', hands: 'R', bpm: 60 }, 'R').slice(0, 13)).toEqual([1, 3, 1, 3, 1, 2, 3, 1, 3, 1, 3, 1, 2]);
    expect(fingersOf({ kind: 'chromatic', key: 'C', hands: 'L', bpm: 60 }, 'L').slice(0, 13)).toEqual([1, 3, 1, 3, 2, 1, 3, 1, 3, 1, 3, 2, 1]);
  });

  it('spells the harmonic minor and the chromatic scale', () => {
    const harmonic = buildScore(technique({ kind: 'scale', key: 'Am', hands: 'R', harmonic: true, bpm: 60 })).score;
    expect(harmonic.notes[6].midi).toBe(80); // G sharp above A4
    const chromatic = technique({ kind: 'chromatic', key: 'C', hands: 'R', bpm: 60 });
    expect(chromatic.rh).toMatch(/^C4e@1 C#4e@3/);
    expect(chromatic.rh).toContain('Db4e@3');
  });

  it('starts contrary motion on middle C in both hands and ends five-finger patterns on a chord', () => {
    const { score } = buildScore(technique({ kind: 'contrary', key: 'C', hands: 'both', octaves: 1, bpm: 60 }));
    const first = score.notes.filter((n) => n.start === 0);
    expect(first.map((n) => `${n.hand}${n.midi}`).sort()).toEqual(['L60', 'R60']);
    const penta = buildScore(technique({ kind: 'pentascale', key: 'G', hands: 'R', value: 'q', bpm: 100 })).score;
    const last = penta.notes.filter((n) => n.start === penta.notes[penta.notes.length - 1].start);
    expect(last.map((n) => n.midi)).toEqual([67, 71, 74]);
  });
});

describe('technique groups', () => {
  it('belong to technique skills, and an id always names the same exercise', () => {
    const ids = new Map<string, unknown>();
    for (const group of TECHNIQUE_GROUPS) {
      expect(skillById(group.skill)?.strand, group.skill).toBe('technique');
      for (const item of group.items) {
        for (const hands of item.hands) {
          const def = technique({ ...item.spec, hands });
          if (ids.has(def.id)) expect(def, def.id).toEqual(ids.get(def.id));
          ids.set(def.id, def);
          expect(techniqueById(def.id)).toEqual(def);
          const { errors, warnings } = buildScore(def);
          expect([...errors, ...warnings], def.id).toEqual([]);
        }
      }
    }
  });
});
