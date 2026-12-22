// What the camera films for a check: a hand close up from its side, or the whole player
// from the side. Each shows what the other can't.
export type View = 'right' | 'left' | 'body';

export const VIEWS: View[] = ['body', 'right', 'left'];
export const VIEW_TITLE: Record<View, string> = { right: 'Your right hand', left: 'Your left hand', body: 'How you sit' };
/** For the teacher's summary and the names of files. */
export const VIEW_NAME: Record<View, string> = { right: 'right hand', left: 'left hand', body: 'sitting' };

/** What a video check showed. */
export interface Look {
  /** Local date (YYYY-MM-DD). */
  on: string;
  view: View;
  /** Checks that were right, by id (checks.ts). */
  good: string[];
  /** What to change: a check and the side it was off to, like `wrist-high`. */
  fix: string[];
  /** Passed over: nothing was filmed. */
  skipped?: boolean;
}
