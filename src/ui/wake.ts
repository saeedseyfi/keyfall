// Keeps the screen on while the player's hands are on the piano.
import { useEffect } from 'react';

export function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let on = true;
    const ask = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (on) lock = got;
        else void got.release();
      } catch {
        /* Refused, for example on low battery. */
      }
    };
    void ask();
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener('visibilitychange', ask);
    return () => {
      on = false;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}
