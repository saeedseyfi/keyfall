// The way on from a screen, for a player whose hands are on the piano: by itself after a
// moment, with any key, or with a tap. Touching the screen anywhere else stops the count.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { input } from '../lib/input/hub';
import { Remote } from '../lib/input/remote';
import type { Way } from '../lib/practice/coach';
import { useSettings } from '../lib/store';
import { useAutoListen, useHears } from './Listening';

/** Seconds a screen stays before it goes on by itself: with little to read, with a result, or with a report of what went wrong. */
export const STAY = { short: 3, result: 5, report: 10 };
/** Left at least once the player stops playing, in ms. */
const AFTER_PLAYING_MS = 3000;
const TICK_MS = 100;

interface Options {
  /** Whether it stands for anything now. */
  on?: boolean;
  /** Seconds until it goes on by itself, unless the player turned that off; left out, it waits for a key or a tap. */
  after?: number;
  /** Goes on when the time is up, whatever the player does or has set, as in the look through a piece to sight-read. */
  strict?: boolean;
  /** Whether a key goes on. */
  keys?: boolean;
  /** Quiet to wait for after a key, in ms: longer where the player may be trying out what is shown. */
  quiet?: number;
  /** What it stands for, where the screen stays: it begins again with each. */
  of?: string;
}

/** Calls `go` when the player presses a key on its own, or once the time is up. */
export function useGoOn(go: () => void, { on = true, after, strict = false, keys = true, quiet, of }: Options = {}) {
  useAutoListen(on);
  const time = useSettings().goOn || strict ? after : undefined;
  const latest = useRef(go);
  latest.current = go;
  const [left, setLeft] = useState(time);
  const [held, setHeld] = useState(false);
  /** How far a press has come to going on, from 0 to 1. */
  const [press, setPress] = useState(0);
  const stay = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!on) return;
    let then = performance.now();
    let rest = (time ?? 0) * 1000;
    let gone = false;
    stay.current = false;
    setHeld(false);
    setPress(0);
    setLeft(time);
    const remote = new Remote(then, quiet);
    const offKeys = input.subscribe((e) => remote.hear(e));
    const offPresses = input.onPress((p) => remote.press(p));
    const timer = window.setInterval(() => {
      const now = performance.now();
      const passed = Math.min(2 * TICK_MS, now - then);
      then = now;
      if (gone) return;
      if (keys) setPress(remote.passed(now));
      const pressed = remote.pressed(now) && keys;
      if (!pressed) {
        if (time === undefined || stay.current || document.visibilityState !== 'visible') return;
        if (!strict && remote.busy(now)) rest = Math.max(rest, AFTER_PLAYING_MS);
        else rest -= passed;
        setLeft(Math.max(0, rest / 1000));
        if (rest > 0) return;
      }
      gone = true;
      latest.current();
    }, TICK_MS);
    const hold = (e: Event) => {
      if (time === undefined || strict || box.current?.contains(e.target as Node)) return;
      stay.current = true;
      setHeld(true);
    };
    const signs = ['pointerdown', 'wheel', 'keydown'] as const;
    signs.forEach((s) => window.addEventListener(s, hold, { passive: true }));
    return () => {
      offKeys();
      offPresses();
      window.clearInterval(timer);
      signs.forEach((s) => window.removeEventListener(s, hold));
    };
  }, [on, time, strict, keys, quiet, of]);

  const hold = () => {
    stay.current = true;
    setHeld(true);
  };
  /** Counting down, from `time` seconds. */
  const counting = time !== undefined && left !== undefined && !held;
  return { left: left ?? 0, counting, filled: Math.max(press, counting ? 1 - (left ?? 0) / time : 0), hold, box };
}

/** A way on: what it leads to, and the going there. */
export interface Onward {
  label: string;
  go: () => void;
}

interface Props extends Pick<Options, 'after' | 'quiet'> {
  onGo: () => void;
  /** What it leads to. */
  children: ReactNode;
  /** Other ways on. */
  beside?: ReactNode;
}

/** The main button of a screen, which the piano presses too. */
export function GoOn({ onGo, after, quiet, children, beside }: Props) {
  const hears = useHears();
  const { left, counting, filled, hold, box } = useGoOn(onGo, { after, quiet });
  return (
    <div className="go-on" ref={box}>
      <div className="row">
        <button className="btn primary big" onClick={onGo}>
          {children}
          {filled > 0 && <i style={{ width: `${100 * filled}%` }} aria-hidden="true" />}
        </button>
        {counting && (
          <button className="btn ghost" onClick={hold}>
            Stay here
          </button>
        )}
        {beside}
      </div>
      {(counting || hears) && (
        <p className="muted" role={counting ? 'timer' : undefined}>
          {counting ? `Goes on by itself in ${Math.ceil(left)} s${hears ? ', or with any key' : ''}.` : 'Or play any key on your piano.'}
        </p>
      )}
    </div>
  );
}

/** The ways on after a run: the one that fits it best by itself or with any key, the others with a tap. */
export function Ways({ way, after, more = [], ...ways }: { way: Way; after?: number; more?: Onward[] } & Partial<Record<Way, Onward>>) {
  const main = ways[way];
  if (!main) return null;
  const others = [...(['practise', 'again', 'next'] as const).flatMap((w) => (w !== way && ways[w]) || []), ...more];
  return (
    <GoOn
      onGo={main.go}
      after={after}
      beside={others.map((o) => (
        <button key={o.label} className="btn" onClick={o.go}>
          {o.label}
        </button>
      ))}
    >
      {main.label}
    </GoOn>
  );
}
