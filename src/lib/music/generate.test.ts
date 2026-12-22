import { describe, expect, it } from 'vitest';
import { buildScore } from './parse';
import {
  BEATS,
  EAR_QUESTIONS,
  KEYS,
  barBeats,
  degree,
  degreeMidi,
  earItem,
  onsetsOf,
  pitchText,
  playbackItem,
  rhythm,
  rhythmParts,
  rhythmSong,
  rng,
  sightPiece,
  type EarDrill,
  type KeyName,
  type RhythmSpec,
  type SightSpec,
} from './generate';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('keys and degrees', () => {
  it('spells each scale degree in its key', () => {
    expect(pitchText(degree('G', 6, 4))).toBe('F#5');
    expect(pitchText(degree('F', 3, 4))).toBe('Bb4');
    expect(pitchText(degree('Dm', 6, 4))).toBe('C5');
    expect(pitchText(degree('Dm', 6, 4, true))).toBe('C#5');
    expect(pitchText(degree('Am', -1, 4, true))).toBe('G#4');
    expect(pitchText(degree('C', -1, 4))).toBe('B3');
  });

  it('repeats a seeded sequence', () => {
    const a = rng(42);
    const b = rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('rhythms', () => {
  const specs: RhythmSpec[] = [
    { time: [4, 4], bars: 2, values: ['w', 'h', 'q'] },
    { time: [4, 4], bars: 4, values: ['h', 'q', 'ee', 'rq'], must: 'ee' },
    { time: [3, 4], bars: 4, values: ['h.', 'h', 'q', 'ee', 'rq'] },
    { time: [2, 4], bars: 6, values: ['h', 'q', 'ee', 'rq'] },
    { time: [4, 4], bars: 3, values: ['h', 'q', 'q.e', 'ee', 'rq', 'rh'], must: 'q.e' },
  ];

  it('fills every bar, keeps rests apart and ends on a note', () => {
    for (const spec of specs) {
      for (const seed of SEEDS) {
        const bars = rhythm(spec, rng(seed));
        expect(bars).toHaveLength(spec.bars);
        const parts = rhythmParts(bars);
        for (const bar of parts) expect(bar.reduce((sum, p) => sum + BEATS[p.dur], 0)).toBe(barBeats(spec.time));
        const flat = parts.flat();
        expect(flat[0].rest).toBe(false);
        expect(flat[flat.length - 1].rest).toBe(false);
        flat.forEach((p, i) => i > 0 && p.rest && expect(flat[i - 1].rest).toBe(false));
        if (spec.must) expect(bars.flat()).toContain(spec.must);
      }
    }
  });

  it('writes a rhythm on one pitch and lists its onsets', () => {
    const bars = [['q', 'ee', 'h'], ['rq', 'q', 'h']] as const;
    const song = rhythmSong(bars.map((b) => [...b]), [4, 4], 80);
    expect(song.rh).toBe('C4q C4e C4e C4h | rq C4q C4h');
    expect(buildScore(song).errors).toEqual([]);
    expect(onsetsOf(bars.map((b) => [...b]))).toEqual([0, 1, 1.5, 2, 5, 6]);
  });
});

describe('sight-reading pieces', () => {
  const specs: SightSpec[] = [
    { key: 'C', hands: 'R', time: [4, 4], bars: 1, values: ['q'], leap: 1, oneWay: true, bpm: 72 },
    { key: 'C', hands: 'L', time: [4, 4], bars: 4, values: ['w', 'h', 'q'], leap: 1, bpm: 72 },
    { key: 'G', hands: 'RL', time: [4, 4], bars: 4, values: ['w', 'h', 'q'], leap: 2, bpm: 76 },
    { key: 'Dm', hands: 'R', time: [2, 4], bars: 6, values: ['h', 'q', 'ee', 'rq'], leap: 2, bpm: 80 },
    { key: 'F', hands: 'LR', time: [3, 4], bars: 4, values: ['h.', 'h', 'q', 'ee'], leap: 4, bpm: 80 },
    { key: 'Am', hands: 'L', time: [3, 4], bars: 8, values: ['h.', 'h', 'q', 'ee', 'rq'], leap: 2, bpm: 80 },
  ];

  it('parses cleanly, keeps each hand in its five-finger position and ends on the tonic', () => {
    for (const spec of specs) {
      for (const seed of SEEDS) {
        const def = sightPiece(spec, seed);
        const { score, errors, warnings } = buildScore(def);
        expect(errors).toEqual([]);
        expect(warnings).toEqual([]);
        for (const hand of ['R', 'L'] as const) {
          const notes = score.notes.filter((n) => n.hand === hand);
          if (!notes.length) continue;
          const octave = hand === 'R' ? 4 : KEYS[spec.key].step <= 2 ? 3 : 2;
          const position = [0, 1, 2, 3, 4].map((d) => degreeMidi(spec.key, d, octave));
          for (const n of notes) expect(position).toContain(n.midi);
          expect(notes[0].finger).toBeDefined();
          expect(notes.slice(1).every((n) => n.finger === undefined)).toBe(true);
          for (let i = 1; i < notes.length; i++) {
            const steps = Math.abs(position.indexOf(notes[i].midi) - position.indexOf(notes[i - 1].midi));
            expect(steps).toBeLessThanOrEqual(spec.leap);
          }
        }
        if (!spec.oneWay) {
          const last = score.notes[score.notes.length - 1];
          expect(last.midi % 12).toBe(degreeMidi(spec.key, 0, 4) % 12);
        }
      }
    }
  });
});

describe('ear tests', () => {
  const drills = Object.keys(EAR_QUESTIONS) as EarDrill[];

  it('gives every item sounds and an answer among its options', () => {
    for (const drill of drills) {
      for (const seed of SEEDS) {
        const item = earItem(drill, seed);
        expect(item.sounds.length).toBeGreaterThan(1);
        expect(item.answer).toBeGreaterThanOrEqual(0);
        expect(item.answer).toBeLessThan(item.options.length);
        for (const s of [...item.sounds, ...(item.again ?? [])]) {
          expect(s.midi).toBeGreaterThanOrEqual(36);
          expect(s.midi).toBeLessThanOrEqual(84);
          expect(s.dur).toBeGreaterThan(0);
        }
      }
    }
  });

  it('answers match what is played', () => {
    for (const seed of SEEDS) {
      const hl = earItem('high-low', seed);
      expect(hl.answer).toBe(hl.sounds[1].midi > hl.sounds[0].midi ? 0 : 1);
      const third = earItem('thirds', seed);
      expect(Math.abs(third.sounds[1].midi - third.sounds[0].midi)).toBe(third.answer === 0 ? 4 : 3);
      const chord = earItem('major-minor', seed);
      expect(chord.sounds[1].midi - chord.sounds[0].midi).toBe(chord.answer === 0 ? 4 : 3);
      const change = earItem('change', seed);
      const again = change.again ?? [];
      if (change.answer === 0) expect(again.length).toBe(change.sounds.length + 1);
      else expect(again.filter((s, i) => s.midi !== change.sounds[i].midi)).toHaveLength(1);
    }
  });
});

describe('playing back', () => {
  it('moves by step from an allowed start within the span', () => {
    const keys: KeyName[] = ['C', 'G', 'Am'];
    for (const seed of SEEDS) {
      const item = playbackItem({ keys, span: 5, starts: [0, 4], length: 5 }, seed);
      const scale = [0, 1, 2, 3, 4].map((d) => degreeMidi(item.key, d, 4));
      expect(item.notes).toHaveLength(5);
      expect([scale[0], scale[4]]).toContain(item.notes[0]);
      item.notes.forEach((m, i) => {
        expect(scale).toContain(m);
        if (i > 0) expect(Math.abs(scale.indexOf(m) - scale.indexOf(item.notes[i - 1]))).toBe(1);
      });
      expect(item.tonic).toBe(scale[0]);
    }
  });
});
