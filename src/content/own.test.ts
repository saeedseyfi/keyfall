import { afterEach, describe, expect, it } from 'vitest';
import { scoreOf } from '../lib/music/parse';
import type { SongDef } from '../lib/music/score';
import { activityById } from './activities';
import { isPiece, ownById, pieceText, readPiece, setOwn } from './own';

const TEXT = `Au clair de la lune
4/4, 90, key C
R: C4q@1 C4 C4 D4@2 | E4h@3 D4@2 | C4q@1 E4@3 D4@2 D4 | C4w@1
L: C3+E3+G3w@531 | C3+E3+G3w | B2+D3+G3w@521 | C3+E3+G3w@531`;

function read(text: string): SongDef {
  const r = readPiece(text);
  if ('problem' in r) throw new Error(r.problem);
  return r.piece;
}
const problem = (text: string) => {
  const r = readPiece(text);
  return 'problem' in r ? r.problem : null;
};

afterEach(() => setOwn([]));

describe('a piece pasted as text', () => {
  it('has its title, metre, tempo, key and both hands', () => {
    const p = read(TEXT);
    expect(p).toMatchObject({ title: 'Au clair de la lune', bpm: 90, time: [4, 4], key: 0 });
    const score = scoreOf(p);
    expect(score.measures.length).toBe(4);
    expect(score.notes.filter((n) => n.hand === 'R').map((n) => n.midi)).toEqual([60, 60, 60, 62, 64, 62, 60, 64, 62, 62, 60]);
    expect(score.notes.filter((n) => n.hand === 'L').length).toBe(12);
    expect(score.notes.filter((n) => n.hand === 'L').slice(0, 3).map((n) => n.finger)).toEqual([5, 3, 1]);
  });

  it('reads the same however a message broke its lines, and with what a phone adds', () => {
    const p = read(TEXT);
    expect(read(TEXT.replace(/\n/g, ' '))).toEqual(p);
    expect(read(`\n\n  ${TEXT.replace(/ \| /g, ' |\n').replace('R: ', 'R:\n')}  \n`)).toEqual(read(TEXT));
    expect(read(`\u200f${TEXT.replace(/ /g, '\u00a0')}\ufeff`)).toEqual(p);
    expect(read(TEXT.replace('D4@2 |', 'D4@2’ |'))).toEqual(read(TEXT.replace('D4@2 |', "D4@2' |")));
  });

  it('is found in a whole message', () => {
    const p = read(TEXT);
    const about = 'Here is this week’s piece, in 4/4 and 16 bars:';
    expect(read(`${about}\n\n${TEXT}\n\nCopy it, then open Today. Count 1 2 3 4 aloud.`)).toEqual(p);
    expect(read(`${about}\n\`\`\`\n${TEXT}\n\`\`\`\nThen tap Start.`)).toEqual(p);
    expect(read(TEXT.replace(/\n/g, '\n\n'))).toEqual(p);
    // A line that is wrong in the middle of the notes isn't taken for words after them.
    expect(problem(TEXT.replace('| C4q@1 E4@3', '|\nH4q E4@3\n|').replace('| C4w@1\n', '\n| C4w@1\n'))).toContain('H4');
  });

  it('can leave out all but the title and the notes', () => {
    expect(read('Three notes\nR: C4q D4 E4h')).toMatchObject({ title: 'Three notes', bpm: 80, time: [4, 4] });
    expect(read('Three notes R: C4q D4 E4h').title).toBe('Three notes');
    const left = read('Low, 3/4, 60 L: C3h.');
    expect(left).toMatchObject({ title: 'Low', time: [3, 4], bpm: 60 });
    expect(left.rh).toBeUndefined();
  });

  it('takes a key signature, minor too, and an upbeat', () => {
    const key = (k: string) => read(`T\n4/4, 80, key ${k}\nR: C4w`).key;
    expect(['G', 'Bb', 'F#', 'Cb', 'A minor', 'Em', 'F# minor', 'C minor'].map(key)).toEqual([1, -2, 6, -7, 0, 1, 3, -3]);
    const up = read('T\n3/4, 100, key G, upbeat 1\nR: D4q | G4h. | G4h');
    expect(up).toMatchObject({ pickup: 1, bpm: 100 });
    expect(scoreOf(up).measures[0].start).toBe(0);
    expect(scoreOf(up).measures[1].start).toBe(1);
  });

  it('keeps its id when it is pasted again, so that its progress stays', () => {
    const p = read(TEXT);
    expect(read(TEXT.replace('90', '100')).id).toBe(p.id);
    expect(read(TEXT.replace('lune', 'mer')).id).not.toBe(p.id);
    expect(p.id).toMatch(/^own-[a-z0-9]+$/);
  });

  it('says what is wrong with it', () => {
    expect(problem('Au clair de la lune')).toContain('No notes found');
    expect(problem('')).toContain('No notes found');
    expect(problem('R: C4w')).toContain('title');
    expect(problem('4/4, 80 R: C4w')).toContain('title');
    expect(problem('T, 4/4, 400 R: C4w')).toContain('400');
    expect(problem('T R: C4q X4 D4 E4')).toContain('X4');
    expect(problem('T R: C4q D4 E4 | F4w')).toContain('bar 1');
    // A message cut off on its way.
    expect(problem(TEXT.slice(0, TEXT.lastIndexOf('| C3')))).toContain('missing');
    expect(problem('T R: rw')).toBe('It has no notes.');
  });
});

describe('the pieces kept', () => {
  it('are played like any other, until they are taken out', () => {
    const p = read(TEXT);
    expect(activityById(p.id)).toBeUndefined();
    setOwn([p]);
    expect(ownById(p.id)).toBe(p);
    expect(activityById(p.id)).toMatchObject({ id: p.id, kind: 'play', title: p.title, song: p, sort: 'piece' });
    expect(activityById(p.id)).toBe(activityById(p.id));
    setOwn([]);
    expect(activityById(p.id)).toBeUndefined();
  });

  it('are told from anything else a file can hold', () => {
    const p = read(TEXT);
    expect(isPiece(JSON.parse(JSON.stringify(p)))).toBe(true);
    for (const bad of [null, 'scales', {}, { ...p, title: 3 }, { ...p, bpm: 'fast' }, { ...p, time: 4 }, { ...p, rh: 'X4' }, { ...p, rh: 7, lh: undefined }, { ...p, rh: undefined, lh: undefined }])
      expect(isPiece(bad), JSON.stringify(bad)).toBe(false);
  });
});

describe('pieceText', () => {
  it('is read back as the same piece', () => {
    for (const text of ['Hot Cross Buns\n4/4, 80\nR: E4h@3 D4h@2 | C4w@1\nL: C3w@5 | C3w', 'Tune\n3/4, 90, key Bb, upbeat 1\nR: D4q | Bb4h. | A4h.', 'Sharp\n2/4, 70, key F#\nR: F#4h | C#4h']) {
      const read = readPiece(text);
      if ('problem' in read) throw new Error(read.problem);
      expect(readPiece(pieceText(read.piece))).toEqual(read);
    }
  });
});
