import { describe, expect, it } from 'vitest';
import { PATH } from '../../content/path';
import { SONGS } from '../../content/songs';
import { techniqueById } from '../../content/technique';
import { buildScore } from '../music/parse';
import type { SongDef } from '../music/score';
import { beamUnit, keySignaturePositions, layoutSheet, splitDuration, staffPos } from './layout';

const fourFour = [
  { index: 0, number: 1, start: 0, length: 4 },
  { index: 1, number: 2, start: 4, length: 4 },
];

describe('splitDuration', () => {
  it('writes standard values as one segment', () => {
    expect(splitDuration(0, 3, fourFour)).toEqual([{ start: 0, dur: 3, value: 'h', dots: 1 }]);
    expect(splitDuration(1, 0.75, fourFour)).toEqual([{ start: 1, dur: 0.75, value: 'e', dots: 1 }]);
  });

  it('breaks at bar lines and into tied pieces', () => {
    expect(splitDuration(3, 2, fourFour).map((s) => [s.start, s.value, s.dots])).toEqual([
      [3, 'q', 0],
      [4, 'q', 0],
    ]);
    expect(splitDuration(0, 2.5, fourFour).map((s) => [s.value, s.dur])).toEqual([
      ['h', 2],
      ['e', 0.5],
    ]);
  });

  it('fills up to the beat before an off-beat length that no single value shows', () => {
    expect(splitDuration(0.25, 1.75, fourFour).map((s) => [s.start, s.value, s.dots])).toEqual([
      [0.25, 'e', 1],
      [1, 'q', 0],
    ]);
    // A syncopated quarter keeps its single value.
    expect(splitDuration(0.5, 1, fourFour).map((s) => [s.value, s.dots])).toEqual([['q', 0]]);
  });
});

describe('staff positions', () => {
  const sp = (step: number, octave: number) => ({ spelling: { step, alter: 0, octave } });
  it('places notes on the treble and bass staves', () => {
    expect(staffPos(sp(2, 4), 'treble')).toBe(0); // E4 bottom line
    expect(staffPos(sp(0, 4), 'treble')).toBe(-2); // middle C, one ledger line
    expect(staffPos(sp(3, 5), 'treble')).toBe(8); // F5 top line
    expect(staffPos(sp(4, 2), 'bass')).toBe(0); // G2 bottom line
    expect(staffPos(sp(0, 4), 'bass')).toBe(10); // middle C above the bass staff
  });

  it('places key signatures', () => {
    expect(keySignaturePositions(1, 'treble')).toEqual([8]);
    expect(keySignaturePositions(-2, 'bass')).toEqual([2, 5]);
  });

  it('beams by beat, or dotted quarter in compound time', () => {
    expect(beamUnit([4, 4])).toBe(1);
    expect(beamUnit([6, 8])).toBe(1.5);
  });
});

describe('layoutSheet', () => {
  const def: SongDef = {
    id: 'l',
    title: 'Layout',
    composer: 'Test',
    level: 1,
    bpm: 90,
    time: [4, 4],
    key: 1,
    rh: 'D5e C5 B4 A4 G4q F#4 | G4h rh',
    lh: 'G2w | G2h rh',
  };

  it('draws a grand staff with beams, accidentals and ledger lines', () => {
    const { score, errors } = buildScore(def);
    expect(errors).toEqual([]);
    const lay = layoutSheet(score, { height: 220 });
    expect(lay.staves.map((s) => s.clef)).toEqual(['treble', 'bass']);
    const beams = lay.items.filter((i) => i.t === 'beam');
    expect(beams.length).toBe(2); // two pairs of eighths
    const glyphs = lay.items.filter((i) => i.t === 'glyph').map((i) => (i.t === 'glyph' ? i.name : ''));
    // F# is in the key of G, so no accidental is drawn on the notes.
    expect(glyphs.filter((g) => g === 'accidentalSharp').length).toBe(2); // key signature on both staves
    expect(glyphs).toContain('restHalf');
    expect(glyphs).toContain('brace');
    // Notes move right with time.
    const xs = score.notes.filter((n) => n.hand === 'R').map((n) => lay.noteX[n.id]);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(xs[1] - xs[0]).toBeGreaterThan(0);
  });

  it('stacks the fingering of a chord like its notes', () => {
    const { score } = buildScore({ ...def, rh: 'C4+G4w@15 | G4w@5', lh: 'C3+G3w@51 | C3w@5' });
    const lay = layoutSheet(score, { height: 220, showFingers: true });
    const at = (name: number, hand: string) => {
      const n = score.notes.find((x) => x.midi === name && x.hand === hand)!;
      const text = lay.items.find((i) => i.t === 'text' && i.cls === 'finger' && i.note === n.id);
      return text?.t === 'text' ? { finger: text.text, y: text.y } : null;
    };
    const [low, high] = [at(60, 'R')!, at(67, 'R')!];
    expect([low.finger, high.finger]).toEqual(['1', '5']);
    expect(high.y).toBeLessThan(low.y);
    const [bassLow, bassHigh] = [at(48, 'L')!, at(55, 'L')!];
    expect([bassLow.finger, bassHigh.finger]).toEqual(['5', '1']);
    expect(bassHigh.y).toBeLessThan(bassLow.y);
  });

  it('keeps every finger number on the sheet, clear of the bar numbers', () => {
    const exercises = [...new Set(PATH.flatMap((u) => u.proofs.flatMap((p) => p.items)))].map(techniqueById).filter((x) => !!x);
    const chords: SongDef = { ...def, key: 0, rh: 'C4+E4+G4h@135 C4+E4+G4q r | G4+B4+D5w', lh: '!f C3+E3+G3w@531 | D3+G3+B3h@521 D3+G3+B3q r' };
    for (const song of [chords, ...SONGS, ...exercises]) {
      const { score } = buildScore(song);
      // Fitted to a height, and on a page in print.
      for (const opts of [{ height: 400 }, { height: 0, sp: 9, page: { width: 0, first: true, last: true } }]) {
        const lay = layoutSheet(score, { ...opts, showFingers: true });
        for (const i of lay.items) {
          if (i.t !== 'text' || i.cls !== 'finger') continue;
          expect(i.y / lay.sp, song.id).toBeGreaterThan(2.4);
          expect((lay.height - i.y) / lay.sp, song.id).toBeGreaterThan(0.2);
        }
      }
    }
  });

  it('marks an accidental once per bar', () => {
    const { score } = buildScore({ ...def, key: 0, rh: 'F#4q F#4 F4 F#4 | F#4w', lh: 'C3w | C3w' });
    const lay = layoutSheet(score, { height: 220 });
    const acc = lay.items.filter((i) => i.t === 'glyph' && i.name.startsWith('accidental')).map((i) => (i.t === 'glyph' ? i.name : ''));
    expect(acc).toEqual(['accidentalSharp', 'accidentalNatural', 'accidentalSharp', 'accidentalSharp']);
  });
});
