import { describe, expect, it } from 'vitest';
import { exerciseById, LESSONS } from '../content/course';
import { SONGS } from '../content/songs';
import { TECHNIQUE_GROUPS, technique } from '../content/technique';
import { buildScore, scoreOf } from '../lib/music/parse';
import { systemsFor } from './systems';

// A phone upright and on its side, and a tablet: the room the music has while it is played.
const PAGES: [string, number, number][] = [
  ['phone', 390, 640],
  ['phone on its side', 844, 270],
  ['tablet', 820, 1000],
];
const pieces = [...SONGS, ...TECHNIQUE_GROUPS.flatMap((g) => g.items.flatMap((i) => i.hands.map((hands) => technique({ ...i.spec, hands })))), ...LESSONS.flatMap((l) => l.steps.flatMap((s) => (s.kind === 'play' ? [exerciseById(s.song.id)!] : [])))];

describe('music on a page', () => {
  it('keeps every bar of every piece within the page, in order', () => {
    for (const def of pieces) {
      const score = scoreOf(def);
      for (const [name, width, height] of PAGES) {
        const systems = systemsFor(score, width, height, true);
        expect(systems[0].from, def.id).toBe(0);
        expect(systems.at(-1)!.to, def.id).toBe(score.length);
        systems.forEach((s, i) => {
          if (i) expect(s.from, def.id).toBe(systems[i - 1].to);
          expect(s.layout.width, `${def.id} on a ${name}`).toBeLessThanOrEqual(width);
        });
      }
    }
  });

  it('shows short pieces whole on a phone, larger where there is room', () => {
    const five = scoreOf(exerciseById('ex-five-fingers')!);
    const [small, large] = [systemsFor(five, 390, 640, true), systemsFor(five, 820, 1000, true)];
    expect(small.at(-1)!.top + small.at(-1)!.room).toBeLessThanOrEqual(640);
    expect(large[0].layout.sp).toBeGreaterThanOrEqual(small[0].layout.sp);
  });

  it('keeps notes, accidentals and bar lines apart', () => {
    const score = buildScore({ id: 'crowd', title: 't', composer: 't', level: 1, bpm: 60, time: [4, 4], rh: 'C4e D4 E4 F#4 G4 F#4 E4 D#4 | F#4q. E4e D4 C#4 C4q | C4+D4e E4 F4 G4 A4 Bb4 B4 C5 | C#5w' }).score;
    const [sys] = systemsFor(score, 400, 2000, false);
    const sp = sys.layout.sp;
    const wide = (name: string) => (name.startsWith('notehead') ? 1.18 * sp : 0.9 * sp);
    const marks = systemsFor(score, 400, 2000, false).flatMap((s) =>
      s.items.flatMap((it): { a: number; b: number; y: number | null; sys: number }[] =>
        it.t === 'glyph' && (it.name.startsWith('notehead') || it.name.startsWith('accidental')) && it.note !== undefined
          ? [{ a: it.x, b: it.x + wide(it.name), y: s.top + it.y, sys: s.from }]
          : it.t === 'line' && it.cls === 'bar' && it.x1 > s.layout.x0
            ? [{ a: it.x1, b: it.x1, y: null, sys: s.from }]
            : [],
      ),
    );
    for (const m of marks) {
      for (const n of marks) {
        if (m === n || m.sys !== n.sys || m.a > n.a) continue;
        // Chord notes share a place; everything else at the same height must not touch, nor cross a bar line.
        if (m.y !== null && n.y !== null && Math.abs(m.y - n.y) > sp * 0.4) continue;
        if (Math.abs(m.a - n.a) < 1e-6) continue;
        expect(m.b, JSON.stringify([m, n])).toBeLessThanOrEqual(n.a + 0.05 * sp);
      }
    }
  });
});
