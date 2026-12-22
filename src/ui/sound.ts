// Whether sound may start without a tap, so that a screen can play by itself.
import { useEffect, useSyncExternalStore } from 'react';
import { audio } from '../lib/audio/engine';
import { isFull, parseHash } from '../lib/router';

export function useSoundOn(): boolean {
  return useSyncExternalStore(
    (fn) => audio.subscribe(fn),
    () => audio.running,
  );
}

/** Browsers allow sound from a tap on. The one that opens practice will do, as nothing in there should need another. */
export function useSoundFromTaps() {
  useEffect(() => {
    const allow = (e: MouseEvent) => {
      const link = (e.target as Element).closest('a[href^="#"]');
      if (isFull(parseHash(link?.getAttribute('href') ?? window.location.hash))) audio.ensure();
    };
    window.addEventListener('click', allow, true);
    return () => window.removeEventListener('click', allow, true);
  }, []);
}
