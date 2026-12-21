import { describe, expect, it } from 'vitest';
import { featuresOf } from './features';
import { buildScore } from './parse';
import type { Hand, SongDef } from './score';

function features(parts: Partial<SongDef>, hands?: Hand[]) {
  const def: SongDef = { id: 't', title: 't', composer: 't', level: 1, bpm: 80, time: [4, 4], ...parts };
  const { score, errors } = buildScore(def);
  expect(errors).toEqual([]);
  return [...featuresOf(def, score, hands)].sort();
}

describe('featuresOf', () => {
  it('finds the metre and note values', () => {
    expect(features({ rh: 'C4q D4 E4h | F4w' })).toEqual(['four-four', 'half', 'quarter', 'whole']);
    expect(features({ time: [3, 4], rh: 'C4h. | D4q E4e F4 G4q' })).toEqual(['dotted-half', 'eighth', 'quarter', 'three-four']);
  });

  it('finds rests, ties and pickups', () => {
    expect(features({ rh: 'C4h rh | C4h~ C4q re D4e' })).toContain('tie');
    expect(features({ rh: 'C4h rh | C4h~ C4q re D4e' })).toEqual(['eighth', 'eighth-rest', 'four-four', 'half', 'quarter', 'rest', 'tie']);
    expect(features({ time: [3, 4], pickup: 1, rh: 'G4q | C5h. | C5h' })).toContain('pickup');
  });

  it('tells accidentals from the key signature', () => {
    expect(features({ key: 1, rh: 'G4q A4 B4 F#4 | G4w' })).toEqual(['black-key', 'four-four', 'key-signature', 'quarter', 'whole']);
    expect(features({ rh: 'D4q E4 F#4 G4 | A4w' })).toContain('accidental');
  });

  it('finds ledger notes near middle C and further out', () => {
    expect(features({ rh: 'C4w' })).not.toContain('ledger-near');
    expect(features({ rh: 'B3w' })).toContain('ledger-near');
    expect(features({ lh: 'C4w' })).toContain('ledger-near');
    expect(features({ rh: 'A5w' })).toContain('ledger-far');
    expect(features({ lh: 'E2w' })).toContain('ledger-far');
    expect(features({ lh: 'F2w' })).not.toContain('ledger-far');
  });

  it('finds chords, shifts and the thumb passing under', () => {
    expect(features({ rh: 'C4+E4+G4w' })).toContain('chord');
    expect(features({ rh: 'C4q D4 E4 F4 | G4 A4 B4 C5' })).toContain('shift');
    expect(features({ rh: 'C4q@1 D4@2 E4@3 F4@1 | G4w@2' })).toContain('thumb-under');
    expect(features({ rh: 'C4q@1 D4@2 E4@3 F4@4 | G4w@5' })).not.toContain('thumb-under');
    expect(features({ rh: 'G4h@5 C5h@1 | C5w' })).not.toContain('thumb-under');
  });

  it('tells hands taking turns from hands together', () => {
    const turns = { rh: 'C4w | rw', lh: 'rw | C3w' };
    expect(features(turns)).toContain('both-hands');
    expect(features(turns)).not.toContain('hands-together');
    expect(features({ rh: 'E4q D4 C4 D4', lh: 'C3w' })).toContain('held-under');
    expect(features({ rh: 'E4q D4 C4 D4', lh: 'C3w' })).not.toContain('hands-together');
    expect(features({ rh: 'E4q D4 C4 D4', lh: 'C3q E3 G3 E3' })).toContain('hands-together');
    expect(features({ rh: 'E4q D4 C4 D4', lh: 'C3w' }, ['R'])).not.toContain('both-hands');
  });
});

describe('expression features', () => {
  it('finds dynamics, hairpins, staccato, accents and slurs', () => {
    const def = { id: 'e', title: 'e', composer: 'e', level: 1 as const, bpm: 80, time: [4, 4] as [number, number], rh: "!mp (C4q D4) !< E4' F4> | !f G4w" };
    const f = featuresOf(def, buildScore(def).score);
    for (const name of ['mezzo', 'forte-piano', 'hairpin', 'staccato', 'accent', 'slur'] as const) expect(f.has(name), name).toBe(true);
  });
});
