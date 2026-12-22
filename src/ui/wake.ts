// Keeps the screen on while the player's hands are on the piano: with one lock from the first
// screen of practice to the last, as Safari gives the first only within a moment of a tap.
import { useEffect } from 'react';

/** One screen follows another within this, in ms. */
const BETWEEN_MS = 1000;

/** Screens that want the light on. */
let wanted = 0;
let lock: WakeLockSentinel | null = null;
let asking = false;

function letGo() {
  if (wanted) return;
  void lock?.release();
  lock = null;
}

async function ask() {
  if (!wanted || asking || (lock && !lock.released) || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    lock = await navigator.wakeLock.request('screen');
  } catch {
    /* Refused, for example on low battery or before the first tap. */
  }
  asking = false;
  letGo();
}

export function useAwake() {
  useEffect(() => {
    if (!wanted++) {
      // The browser drops the lock whenever the page is hidden.
      document.addEventListener('visibilitychange', ask);
      window.addEventListener('click', ask, true);
    }
    void ask();
    return () => {
      if (--wanted) return;
      document.removeEventListener('visibilitychange', ask);
      window.removeEventListener('click', ask, true);
      window.setTimeout(letGo, BETWEEN_MS);
    };
  }, []);
}
