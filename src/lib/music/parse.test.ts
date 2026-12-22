import { describe, expect, it } from 'vitest';
import { buildScore, measureAt, parseVoice, scoreOf } from './parse';
import { describeChord, keyAlterations, midiLabel, noteToMidi, spellMidi } from './theory';

describe('theory', () => {
  it('converts note names', () => {
    expect(noteToMidi('C4')).toBe(60);
    expect(noteToMidi('A4')).toBe(69);
    expect(noteToMidi('F#3')).toBe(54);
    expect(noteToMidi('Bb2')).toBe(46);
    expect(noteToMidi('Cb4')).toBe(59);
    expect(() => noteToMidi('H2')).toThrow();
  });

  it('spells black keys to suit the key', () => {
    expect(midiLabel(61)).toBe('C♯4');
    expect(midiLabel(61, -2)).toBe('D♭4');
    expect(spellMidi(70, -1)).toEqual({ step: 6, alter: -1, octave: 4 });
  });

  it('knows key signatures', () => {
    expect(keyAlterations(1)).toEqual([0, 0, 0, 1, 0, 0, 0]);
    expect(keyAlterations(-2)).toEqual([0, 0, -1, 0, 0, 0, -1]);
  });

  it('names chords and intervals', () => {
    expect(describeChord([60, 64, 67])).toBe('C');
    expect(describeChord([57, 60, 64])).toBe('Am');
    expect(describeChord([64, 67, 72])).toBe('C/E');
    expect(describeChord([55, 59, 62, 65])).toBe('G7');
    expect(describeChord([60, 64])).toBe('Major third');
    expect(describeChord([60])).toBeNull();
  });
});

describe('parseVoice', () => {
  it('reads durations, dots and repeats the last duration', () => {
    const r = parseVoice('C4q D4 E4h | F4h. G4q', 'R', 0, 4);
    expect(r.errors).toEqual([]);
    expect(r.notes.map((n) => [n.midi, n.start, n.dur])).toEqual([
      [60, 0, 1],
      [62, 1, 1],
      [64, 2, 2],
      [65, 4, 3],
      [67, 7, 1],
    ]);
    expect(r.length).toBe(8);
  });

  it('flags bars with the wrong length', () => {
    const r = parseVoice('C4q D4 E4 | F4h', 'R', 0, 4);
    expect(r.errors).toEqual(['Right hand, bar 1: 3 beats, expected 4', 'Right hand, bar 2: 2 beats, expected 4']);
  });

  it('reads chords, fingering and rests', () => {
    const r = parseVoice('C4+E4+G4h@135 rq G3q@5', 'L', 0, 4);
    expect(r.errors).toEqual([]);
    expect(r.notes.map((n) => [n.midi, n.finger])).toEqual([
      [60, 1],
      [64, 3],
      [67, 5],
      [55, 5],
    ]);
    expect(r.rests).toEqual([{ start: 2, dur: 1, hand: 'L', voice: 0 }]);
  });

  it('merges tied notes across a bar line', () => {
    const r = parseVoice('C4h. D4q~ | D4h E4h', 'R', 0, 4);
    expect(r.errors).toEqual([]);
    expect(r.notes.map((n) => [n.midi, n.start, n.dur])).toEqual([
      [60, 0, 3],
      [62, 3, 3],
      [64, 6, 2],
    ]);
  });

  it('accepts a pickup and a matching short final bar', () => {
    const r = parseVoice('G4q | C5h. | E5h', 'R', 0, 3, 1);
    expect(r.errors).toEqual([]);
  });

  it('rejects unknown tokens', () => {
    expect(parseVoice('C4q X9', 'R', 0, 4).errors[0]).toContain('cannot read "X9"');
    expect(parseVoice('C4.', 'R', 0, 4).errors[0]).toContain('no duration letter');
  });
});

describe('buildScore', () => {
  const def = {
    id: 't',
    title: 'Test',
    composer: 'Test',
    level: 1 as const,
    bpm: 100,
    time: [3, 4] as [number, number],
    pickup: 1,
    rh: 'G4q | C5q E5 G5 | C6h',
    lh: 'rq | C3h. | C3h',
  };

  it('builds measures with a pickup', () => {
    const { score, errors, warnings } = buildScore(def);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(score.measures.map((m) => [m.number, m.start, m.length])).toEqual([
      [0, 0, 1],
      [1, 1, 3],
      [2, 4, 2],
    ]);
    expect(score.length).toBe(6);
    expect(score.hands).toEqual(['R', 'L']);
    expect(score.range).toEqual([48, 84]);
    expect(measureAt(score, 0.5)).toBe(0);
    expect(measureAt(score, 4)).toBe(2);
  });

  it('sorts notes by time and pitch and numbers them', () => {
    const { score } = buildScore(def);
    expect(score.notes.map((n) => n.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(score.notes[1].midi).toBe(48);
    expect(score.notes[2].midi).toBe(72);
  });

  it('warns when the hands differ in length', () => {
    const { warnings } = buildScore({ ...def, lh: 'rq | C3h. |' });
    expect(warnings.length).toBe(1);
  });

  it('uses quarter-note beats for compound time', () => {
    const { score, errors } = buildScore({ ...def, time: [6, 8], pickup: 0, rh: 'C4q. D4q. | E4h.', lh: 'C3h. | C3h.' });
    expect(errors).toEqual([]);
    expect(score.measureBeats).toBe(3);
    expect(score.length).toBe(6);
  });
});

describe('expression marks', () => {
  const def = (rh: string) => ({ id: 'x', title: 'x', composer: 'x', level: 1 as const, bpm: 80, time: [4, 4] as [number, number], rh });

  it('reads dynamics and hairpins into loudness', () => {
    const { score, errors } = buildScore(def("!p C4q D4 !< E4 F4 | !f G4w"));
    expect(errors).toEqual([]);
    const loud = score.notes.map((n) => Math.round((n.loud ?? 0) * 100));
    expect(score.notes.map((n) => n.dyn)).toEqual(['p', 'p', 'p', 'p', 'f']);
    expect(loud).toEqual([42, 42, 42, 61, 80]);
    expect(score.marks.map((m) => m.t)).toEqual(['dyn', 'hairpin', 'dyn']);
    expect(score.notes[2].hairpin).toBe(1);
    expect(score.notes[4].hairpin).toBeUndefined();
  });

  it('moves a hairpin without a closing dynamic by one level', () => {
    const { score } = buildScore(def('!mf C4q D4 !> E4 F4 !/ | G4w'));
    expect(score.notes.map((n) => Math.round((n.loud ?? 0) * 100))).toEqual([66, 66, 66, 60, 66]);
  });

  it('reads staccato, accents and slurs', () => {
    const { score, errors } = buildScore(def("(C4q@1 D4 E4) F4' | G4w@5>"));
    expect(errors).toEqual([]);
    expect(score.notes.map((n) => n.slur)).toEqual([0, 0, 0, undefined, undefined]);
    expect(score.notes[3].staccato).toBe(true);
    expect(score.notes[4].accent).toBe(true);
    expect(score.notes[4].finger).toBe(5);
    expect(score.marks[0]).toMatchObject({ t: 'slur', from: 0, to: 2 });
  });

  it('reports slurs left open and unknown marks', () => {
    expect(buildScore(def('(C4q D4 E4 F4')).errors.length).toBe(1);
    expect(buildScore(def('!loud C4w')).errors.length).toBe(1);
  });
});

describe('cached scores', () => {
  const song = (rh: string) => ({ id: 'cached', title: 'T', composer: '', level: 1 as const, bpm: 80, time: [4, 4] as [number, number], rh });

  it('are kept for the same music, and not for other music under the same id', () => {
    const first = scoreOf(song('C4q D4 E4 F4'));
    expect(scoreOf(song('C4q D4 E4 F4'))).toBe(first);
    expect(scoreOf(song('C4h D4 | E4w')).notes.length).toBe(3);
  });
});
