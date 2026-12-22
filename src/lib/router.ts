// Hash routes with plain names (#path, #lesson-find-c), so links survive being embedded in
// pages that only pass a simple fragment through.
import { useMemo, useSyncExternalStore } from 'react';

export type Route =
  | { page: 'today' }
  | { page: 'path' }
  /** What practice has shown, or the part of it for a teacher. */
  | { page: 'progress'; teacher?: boolean }
  | { page: 'options' }
  /** The day's practice, at a block of the plan or at the first one left. */
  | { page: 'now'; id: string }
  | { page: 'lesson'; id: string }
  /** Learning a piece or exercise with the coach. */
  | { page: 'play'; id: string }
  /** Doing an activity for real. */
  | { page: 'do'; id: string }
  | { page: 'test'; id: string }
  | { page: 'take'; id: string }
  /** A video check of a view (lib/video/views.ts). */
  | { page: 'film'; id: string };

const WITH_ID = ['now', 'lesson', 'play', 'do', 'test', 'take', 'film'] as const;

/** Pages Keyfall once had, and where their work is done now. */
const MOVED: Record<string, Route> = {
  songs: { page: 'path' },
  courses: { page: 'path' },
};

export function parseHash(hash: string): Route {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  for (const page of WITH_ID) if (h.startsWith(`${page}-`)) return { page, id: h.slice(page.length + 1) };
  switch (h) {
    case 'path':
    case 'progress':
    case 'options':
      return { page: h };
    case 'now':
      return { page: 'now', id: '' };
    case 'teacher':
      return { page: 'progress', teacher: true };
    default:
      return MOVED[h] ?? { page: 'today' };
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

/** Pages that take the whole screen, and leave for the page they were opened from. */
export const isFull = (r: Route) => !['today', 'path', 'progress', 'options'].includes(r.page);

// The last list page visited, so leaving a full-screen page returns there.
let lastPage = '';
if (typeof window !== 'undefined') {
  const remember = () => {
    const h = window.location.hash;
    if (!isFull(parseHash(h))) lastPage = h.replace(/^#/, '') || 'today';
  };
  remember();
  window.addEventListener('hashchange', remember);
}

export function back(fallback: string) {
  go(lastPage || fallback);
}
