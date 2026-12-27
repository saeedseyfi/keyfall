import { describe, expect, it } from 'vitest';
import { KEYS } from '../lib/music/generate';
import { activityById } from './activities';
import { UNITS } from './course';
import * as drills from './drills';
import { BEYOND, PATH } from './path';
import { SKILLS } from './skills';
import { RETOLD, inSolfege } from './solfege';
import { SONGS } from './songs';

/** What a player never reads as text. */
const UNREAD = new Set(['id', 'kind', 'rh', 'lh', 'notes', 'key', 'keys', 'look', 'items', 'skills', 'after', 'piecesAfter', 'pieces', 'teaches', 'reviews', 'needs', 'refs', 'judge', 'strand', 'tags', 'composer', 'values', 'clef']);

const texts = [...collect()];

function collect(): Set<string> {
  const all = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') all.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!UNREAD.has(k)) walk(x);
  };
  walk([UNITS, SKILLS, SONGS, { ...drills }, Object.values(KEYS).map((k) => k.label), BEYOND]);
  for (const u of PATH) {
    walk(u.proofs);
    for (const id of [...u.proofs.flatMap((p) => p.items), ...u.pieces]) all.add(activityById(id)!.title);
  }
  return all;
}

/** Where a sentence begins. */
const START = '(?:^|[.!?:·“(]\\s*)';

describe('Do Re Mi', () => {
  it('takes the place of the letters', () => {
    expect(inSolfege('Find middle C')).toBe('Find middle Do');
    expect(inSolfege('From C to E♭ is a minor third.')).toBe('From Do to Mi♭ is a minor third.');
    expect(inSolfege('The black key between C and D is both C♯ and D♭.')).toBe('The black key between Do and Re is both Do♯ and Re♭.');
    expect(inSolfege('Finger 2 where two white keys meet, at E–F and B–C.')).toBe('Finger 2 where two white keys meet, at Mi–Fa and Si–Do.');
    expect(inSolfege('A minor scale')).toBe('La minor scale');
    expect(inSolfege('Bar 3: your left hand played A where the music has B. The right hand’s A went wrong 3 times.')).toBe('Bar 3: your left hand played La where the music has Si. The right hand’s La went wrong 3 times.');
    expect(inSolfege('Minuet in G')).toBe('Minuet in Sol');
    expect(inSolfege('the Cs an octave either side')).toBe('the Dos an octave either side');
  });

  it('leaves the article, the exams’ names and other words alone', () => {
    for (const t of ['A steady beat', 'A 3rd', 'Good. A little faster.', 'A French folk song.', 'Sight-reading, RCM Preparatory B', 'ABRSM Grade 1', 'Ah! vous dirai-je, maman']) expect(inSolfege(t)).toBe(t);
    expect(inSolfege('An A, an E or an F.')).toBe('A La, a Mi or a Fa.');
    expect(inSolfege('Say the letter aloud, then the next letters.')).toBe('Say the name aloud, then the next names.');
  });

  it('leaves no letter for a note in any text of the course, the path and the songs', () => {
    const letter = /(?<![\p{L}\p{N}])[A-G]s?(?![\p{L}\p{N}])/u;
    const kept = new RegExp(`(${START})A (?=[\\p{L}\\p{N}])|Preparatory [AB]`, 'gu');
    for (const t of texts) expect(inSolfege(t).replace(kept, '$1')).not.toMatch(letter);
  });

  it('tells the note A from the article at the start of a sentence', () => {
    // After the note comes a verb or a place: such a sentence needs other words, or it is taken for the article.
    for (const t of texts) expect(inSolfege(t)).not.toMatch(new RegExp(`${START}A (?:is|sits|comes|has|hangs|lies|and|or|to|on|in|above|below|with)\\b`));
    // The article before another note would be taken for the note. These all begin with the note.
    const begins = new RegExp(`${START}La(?! major| minor| harmonic)(?!\\p{L})`, 'u');
    expect(texts.map(inSolfege).filter((t) => begins.test(t)).sort()).toEqual([
      'La',
      'La♭',
      'La♯',
      'Lower the third note a half step and you have a minor pentascale: whole, half, whole and whole steps. From La: La Si Do Re Mi.',
      'One ledger line above the treble staff: La.',
      'Sol♯ is a half step above Sol, and the same key is a half step below La: La♭.',
    ]);
  });

  it('tells the lesson on the letters in its own words', () => {
    for (const t of Object.keys(RETOLD)) expect(texts, t).toContain(t);
    // Its questions keep their answers apart.
    for (const l of UNITS.flatMap((u) => u.lessons))
      for (const s of l.steps) if (s.kind === 'quiz') expect(new Set(s.options.map(inSolfege)).size, s.question).toBe(s.options.length);
  });
});
