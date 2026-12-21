import { describe, expect, it } from 'vitest';
import { judgeTaps, tapTimes } from './rhythm';
import { WINDOWS } from './session';

// Quarter, two eighths, half: at 60 bpm a beat is 1000 ms.
const ONSETS = [0, 1, 1.5, 2];

describe('judgeTaps', () => {
  it('scores taps in time after a count-in', () => {
    expect(judgeTaps(ONSETS, [0, 1000, 1500, 2000], 1000, WINDOWS, true)).toMatchObject({ perfect: 4, missed: 0, extra: 0, accuracy: 1 });
    const loose = judgeTaps(ONSETS, [30, 1100, 1700, 2000], 1000, WINDOWS, true);
    expect(loose).toMatchObject({ perfect: 2, good: 1, ok: 1, missed: 0 });
    expect(loose.offsets).toEqual([30, 100, 200, 0]);
  });

  it('counts missing and extra taps', () => {
    const r = judgeTaps(ONSETS, [0, 1000, 2000, 2600], 1000, WINDOWS, true);
    expect(r).toMatchObject({ perfect: 3, missed: 1, extra: 1 });
    expect(r.offsets[2]).toBeNull();
    expect(r.accuracy).toBeCloseTo(3 / 4.5, 5);
  });

  it('takes a tapped-back rhythm from its first tap, at a steady tempo near the one played', () => {
    const slower = judgeTaps(ONSETS, [5000, 6100, 6650, 7200], 1000, WINDOWS, false);
    expect(slower.stretch).toBeCloseTo(1.1, 5);
    expect(slower).toMatchObject({ perfect: 4, accuracy: 1 });
    // Far too slow: the tempo stretches a quarter at most, so the notes fall outside the windows.
    expect(judgeTaps(ONSETS, [0, 2000, 3000, 4000], 1000, WINDOWS, false).stretch).toBe(1.25);
    expect(judgeTaps(ONSETS, [], 1000, WINDOWS, false)).toMatchObject({ missed: 4, accuracy: 0 });
  });
});

describe('tapTimes', () => {
  it('takes the microphone’s taps only when there are no others', () => {
    expect(tapTimes([{ time: 0, mic: true }, { time: 500, mic: true }])).toEqual([0, 500]);
    // Taps on the screen, which the microphone hears as well.
    const both = [
      { time: 0, mic: false },
      { time: 15, mic: true },
      { time: 500, mic: false },
      { time: 510, mic: true },
    ];
    expect(tapTimes(both)).toEqual([0, 500]);
  });
});
