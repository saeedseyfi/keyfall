import { afterEach, describe, expect, it, vi } from 'vitest';
import { audio } from './engine';

describe('the keys the app sounds', () => {
  afterEach(() => {
    audio.ctx = null;
    vi.restoreAllMocks();
  });

  it('remembers every time a key is to sound, so a microphone leaves out each note of a part scheduled at once', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    audio.ctx = { currentTime: 0 } as unknown as AudioContext;
    // Middle C three times, half a second apart, scheduled all at once.
    for (const when of [0.5, 1, 1.5]) audio.sounds(60, when);
    const heardAt = (ms: number) => {
      now.mockReturnValue(10_000 + ms);
      return audio.soundedWithin(400).includes(60);
    };
    expect([400, 600, 1150, 1440, 1700, 2000].map(heardAt)).toEqual([false, true, true, false, true, false]);
    expect(audio.soundedWithin(400)).toEqual([]);
  });
});
