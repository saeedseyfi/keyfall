import { describe, expect, it } from 'vitest';
import { buildScore } from '../lib/music/parse';
import { layoutSheet } from '../lib/notation/layout';
import { SONGS } from './songs';

describe('song library', () => {
  it('has unique ids', () => {
    const ids = SONGS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const song of SONGS) {
    it(`${song.title} reads without errors or warnings`, () => {
      const { score, errors, warnings } = buildScore(song);
      expect(errors).toEqual([]);
      expect(warnings).toEqual([]);
      expect(score.notes.length).toBeGreaterThan(10);
      const sheet = layoutSheet(score, { height: 200, showFingers: true });
      expect(sheet.items.filter((it) => it.t === 'glyph' && it.note !== undefined).length).toBeGreaterThanOrEqual(score.notes.length);
    });
  }
});
