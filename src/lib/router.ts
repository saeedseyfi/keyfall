// Hash routes with plain names (#songs, #play-ode-to-joy), so links survive being
// embedded in pages that only pass a simple fragment through.
import { useMemo, useSyncExternalStore } from 'react';

export type Route =
  | { page: 'home' }
  | { page: 'songs' }
  | { page: 'play'; id: string }
  | { page: 'courses' }
  | { page: 'lesson'; id: string }
  | { page: 'sight'; id: string }
  | { page: 'trainer' }
  | { page: 'free' }
  | { page: 'teacher' }
  | { page: 'options' };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h.startsWith('play-')) return { page: 'play', id: h.slice(5) };
  if (h.startsWith('lesson-')) return { page: 'lesson', id: h.slice(7) };
  if (h.startsWith('sight-')) return { page: 'sight', id: h.slice(6) };
  switch (h) {
    case 'songs':
      return { page: 'songs' };
    case 'courses':
      return { page: 'courses' };
    case 'trainer':
      return { page: 'trainer' };
    case 'free-play':
      return { page: 'free' };
    case 'teacher':
      return { page: 'teacher' };
    case 'options':
      return { page: 'options' };
    default:
      return { page: 'home' };
  }
}

function subscribe(fn: () => void): () => void {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => parseHash(hash), [hash]);
}

export function go(name: string) {
  window.location.hash = name;
}

// The last list page visited, so Back from a song or lesson returns there.
let lastPage = '';
if (typeof window !== 'undefined') {
  const remember = () => {
    const h = window.location.hash.replace(/^#/, '');
    if (!h.startsWith('play-') && !h.startsWith('lesson-')) lastPage = h || 'home';
  };
  remember();
  window.addEventListener('hashchange', remember);
}

/** Leaves a song or lesson for the page it was opened from. */
export function back(fallback: string) {
  go(lastPage || fallback);
}
