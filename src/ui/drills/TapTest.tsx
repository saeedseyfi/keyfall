// Rhythm drills tapped on any key, the pad or the space bar: read a rhythm and tap it with
// the clicks, or hear one and tap it back.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RhythmLevel } from '../../content/drills';
import { playSounds } from '../../lib/audio/sounds';
import { input } from '../../lib/input/hub';
import { barBeats, onsetsOf, rhythm, rhythmSong, rhythmSounds, rng } from '../../lib/music/generate';
import { judgeTaps, tapTimes, type Tap, type TapResult } from '../../lib/practice/rhythm';
import { WINDOWS, type Windows } from '../../lib/practice/session';
import { store } from '../../lib/store';
import { StaticSheet } from '../StaticSheet';
import { DrillSummary, useDrillSet } from './set';

type Phase = 'ready' | 'listen' | 'tap' | 'judged';

interface Props {
  level: RhythmLevel;
  /** Hear the rhythm and tap it back, rather than read it. */
  echo: boolean;
  count?: number;
  windows?: Windows;
  onDone?: (stars: number) => void;
}

function verdict(r: TapResult, echo: boolean): string {
  const n = r.offsets.length;
  const hit = n - r.missed;
  const parts = [hit === n ? `All ${n} notes in time.` : `${hit} of ${n} notes in time.`];
  if (echo && r.stretch > 1.1) parts.push('You slowed down a little.');
  if (echo && r.stretch < 0.9) parts.push('You sped up a little.');
  if (r.extra) parts.push(r.extra === 1 ? 'One tap too many.' : `${r.extra} taps too many.`);
  return parts.join(' ');
}

export function TapTest({ level, echo, count = 4, windows = WINDOWS, onDone }: Props) {
  const set = useDrillSet(count, onDone);
  const bars = useMemo(() => rhythm(level.spec, rng(set.seed + set.at)), [level, set.seed, set.at]);
  const onsets = useMemo(() => onsetsOf(bars), [bars]);
  const def = useMemo(() => rhythmSong(bars, level.spec.time, level.bpm), [bars, level]);
  const bar = barBeats(level.spec.time);
  const length = bar * level.spec.bars;

  const [phase, setPhase] = useState<Phase>('ready');
  const [result, setResult] = useState<TapResult | null>(null);
  const taps = useRef<Tap[]>([]);
  const run = useRef({ start: 0, msPerBeat: 0, anchored: false });
  const timer = useRef(0);
  const live = useRef({ phase, judge: () => {}, tap: (_t: number, _mic?: boolean) => {} });

  const judge = () => {
    window.clearTimeout(timer.current);
    const { start, msPerBeat, anchored } = run.current;
    const all = tapTimes(taps.current);
    const times = anchored ? all.map((t) => t - start).filter((t) => t > -windows.ok) : all;
    const r = judgeTaps(onsets, times, msPerBeat, windows, anchored);
    setResult(r);
    setPhase('judged');
    set.record(r.accuracy);
  };
  const tap = (time: number, mic = false) => {
    if (live.current.phase !== 'tap') return;
    taps.current.push({ time: time - store.settings.latencyMs, mic });
    // Tapped back from memory, the rhythm ends when the taps stop.
    if (!run.current.anchored) {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => live.current.judge(), Math.max(1500, 2 * run.current.msPerBeat));
    }
  };
  live.current = { phase, judge, tap };

  useEffect(() => {
    const offInput = input.subscribe((e) => {
      if (e.on) live.current.tap(e.time, e.source === 'mic');
    });
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const owns = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || (el?.tagName === 'BUTTON' && !el.classList.contains('tap-pad'));
      if (e.code !== 'Space' || e.repeat || owns) return;
      e.preventDefault();
      live.current.tap(e.timeStamp);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      offInput();
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer.current);
    };
  }, []);

  const start = () => {
    taps.current = [];
    setResult(null);
    window.clearTimeout(timer.current);
    if (echo) {
      const p = playSounds(rhythmSounds(bars), level.bpm, { countIn: bar, bar });
      run.current = { start: 0, msPerBeat: p.msPerBeat, anchored: false };
      setPhase('listen');
      timer.current = window.setTimeout(() => setPhase('tap'), p.end - performance.now() + 150);
    } else {
      const p = playSounds([], level.bpm, { countIn: bar, pulse: length, bar });
      run.current = { start: p.start, msPerBeat: p.msPerBeat, anchored: true };
      setPhase('tap');
      timer.current = window.setTimeout(() => live.current.judge(), p.end - performance.now() + windows.ok + 100);
    }
  };
  const next = () => {
    setPhase('ready');
    setResult(null);
    set.next();
  };

  if (set.finished) {
    const pct = Math.round((set.total / count) * 100);
    return (
      <DrillSummary
        stars={set.stars}
        line={`${pct}% in time over ${count} rhythms.`}
        onAgain={() => {
          setPhase('ready');
          set.again();
        }}
      />
    );
  }
  return (
    <div className="drill">
      <p className="drill-q">{echo ? 'Listen to the rhythm after a bar of clicks, then tap it back.' : 'After a bar of clicks, tap the rhythm while the clicks go on.'}</p>
      {(!echo || phase === 'judged') && <StaticSheet def={def} marks={result?.offsets.map((o) => o !== null)} label="The rhythm" />}
      <button className="tap-pad" disabled={phase !== 'tap'} onPointerDown={(e) => tap(e.timeStamp)}>
        {phase === 'listen' ? 'Listen…' : phase === 'tap' ? 'Tap here, on any key or with the space bar' : '\u00a0'}
      </button>
      <p className={`feedback ${result && result.missed === 0 ? 'good' : ''}`} aria-live="polite">
        {result ? verdict(result, echo) : '\u00a0'}
      </p>
      <div className="row">
        {phase === 'ready' && (
          <button className="btn primary" onClick={start}>
            {echo ? 'Listen' : 'Start'}
          </button>
        )}
        {phase === 'tap' && echo && (
          <button className="btn" onClick={judge}>
            Done
          </button>
        )}
        {phase === 'judged' && (
          <button className="btn primary" onClick={next}>
            Next
          </button>
        )}
        <span className="muted">
          {set.at + 1} of {count}
        </span>
      </div>
    </div>
  );
}
