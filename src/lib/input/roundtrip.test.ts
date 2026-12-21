import { describe, expect, it } from 'vitest';
import { roundTrip } from './roundtrip';

const played = [84, 88, 91, 88, 84, 91].map((midi, i) => ({ midi, at: 1000 + i * 545 }));

describe('round trip', () => {
  it('is the middle delay, whatever one tone does', () => {
    const late = [60, 62, 190, 58, 61, 63];
    expect(roundTrip(played, played.map((p, i) => ({ midi: p.midi, at: p.at + late[i] })))).toBe(62);
  });

  it('does without a few tones, but not without most', () => {
    const heard = played.map((p) => ({ midi: p.midi, at: p.at + 40 }));
    expect(roundTrip(played, heard.slice(0, 3))).toBe(40);
    expect(roundTrip(played, heard.slice(0, 2))).toBeNull();
    expect(roundTrip(played, [])).toBeNull();
  });

  it('takes no other key, and no echo a second late, for a tone', () => {
    expect(roundTrip(played, played.map((p) => ({ midi: p.midi + 1, at: p.at + 40 })))).toBeNull();
    expect(roundTrip(played, played.map((p) => ({ midi: p.midi, at: p.at + 500 })))).toBeNull();
  });

  it('is never less than nothing', () => {
    expect(roundTrip(played, played.map((p) => ({ midi: p.midi, at: p.at - 10 })))).toBe(0);
  });
});
