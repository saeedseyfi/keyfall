import { afterEach, describe, expect, it } from 'vitest';
import { readPiece } from '../content/own';
import { named, noteName } from './names';
import { addPiece, store } from './store';

afterEach(() => store.reset());

describe('names of notes', () => {
  it('follow the player’s choice', () => {
    expect([named('Find middle C'), noteName(60), noteName(66, 1), noteName(70, -1)]).toEqual(['Find middle C', 'C', 'F♯', 'B♭']);
    store.setSettings({ names: 'solfege' });
    expect([named('Find middle C'), noteName(60), noteName(66, 1), noteName(70, -1)]).toEqual(['Find middle Do', 'Do', 'Fa♯', 'Si♭']);
  });

  it('leave a title as the teacher wrote it', () => {
    store.setSettings({ names: 'solfege' });
    const r = readPiece('Study in B\nR: B4w');
    if ('piece' in r) addPiece(r.piece);
    expect(named('Study in B')).toBe('Study in B');
    expect(named('Study in C')).toBe('Study in Do');
  });
});
