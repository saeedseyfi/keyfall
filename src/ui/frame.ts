// One animation loop per practice screen; views register their per-frame work here.
import { createContext, useContext, useEffect, useRef } from 'react';

export type FrameFn = (now: number) => void;

export class FrameBus {
  private fns = new Set<FrameFn>();

  add(fn: FrameFn): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  run(now: number) {
    this.fns.forEach((fn) => fn(now));
  }
}

export const FrameContext = createContext<FrameBus | null>(null);

/** Runs `fn` on every frame of the surrounding practice screen. */
export function useFrame(fn: FrameFn) {
  const bus = useContext(FrameContext);
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => bus?.add((now) => latest.current(now)), [bus]);
}
