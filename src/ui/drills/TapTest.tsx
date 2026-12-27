// Rhythm drills on one key of the piano: read a rhythm and play it with the clicks, or hear
// one and play it back. The first waits for a key; from there one follows the other, and a
// rhythm that went wrong comes again.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RhythmLevel } from '../../content/drills';
import { playSounds } from '../../lib/audio/sounds';
import { input } from '../../lib/input/hub';
import { mic } from '../../lib/input/mic';
import { barBeats, onsetsOf, rhythm, rhythmSong, rhythmSounds, rng } from '../../lib/music/generate';
import { named } from '../../lib/names';
import { MOST_TRIES } from '../../lib/practice/coach';
import { STRETCH, judgeTaps, type TapResult } from '../../lib/practice/rhythm';
import { WINDOWS, type Windows } from '../../lib/practice/session';
import { store } from '../../lib/store';
import { useGoOn } from '../GoOn';
import { Keyboard } from '../Keyboard';
import { useSoundOn } from '../sound';
import { StaticSheet } from '../StaticSheet';
import { DrillSummary, Question, useDrillSet, type DrillProps } from './set';

type Phase = 'ready' | 'listen' | 'tap' | 'judged';

interface Props extends DrillProps {
  level: RhythmLevel;
  /** Hear the rhythm and play it back, rather than read it. */
  echo: boolean;
  windows?: Windows;
  /** Begins by itself, as in a set that follows another. */
  auto?: boolean;
  /** What to do, in place of the usual words. */
  ask?: string;
}

/** The key to play on. The microphone counts it, and any other key it is sure of. */
const KEY = 60;
const MARKED = new Map([[KEY, 'R' as const]]);
const HEARD = new Map([[KEY, 'good' as const]]);

/** Seconds to look at a new rhythm before its bar of clicks, before one to hear, and to see how the last one went. */
const PAUSE = { read: 1.5, echo: 0.7, right: 1.5, wrong: 3 };
/** Least share in time for a rhythm not to come again. */
const RIGHT = 0.75;
/** With nothing played for this long after a rhythm to play back, in ms, nobody is there. */
const NOBODY_MS = 8000;
/** Playing one back can begin this long before its last note is over, in ms: the first note falls on the next beat, or a little before. */
const EARLY_MS = 150;

function verdict(r: TapResult, echo: boolean): string {
  const n = r.offsets.length;
  const hit = n - r.missed;
  if (echo && r.stretch > STRETCH[1]) return 'The right rhythm, but much slower than you heard it.';
  if (echo && r.stretch < STRETCH[0]) return 'The right rhythm, but much faster than you heard it.';
  const parts = [hit === n ? `All ${n} notes in time.` : `${hit} of ${n} notes in time.`];
  if (echo && r.stretch > 1.1) parts.push('You slowed down a little.');
  if (echo && r.stretch < 0.9) parts.push('You sped up a little.');
  if (r.extra) parts.push(r.extra === 1 ? 'One note too many.' : `${r.extra} notes too many.`);
  return parts.join(' ');
}

export function TapTest({ level, echo, count = 4, windows = WINDOWS, auto = false, ask, onDone, outcome, once }: Props) {
  const set = useDrillSet(count, onDone);
  const bars = useMemo(() => rhythm(level.spec, rng(set.seed + set.at)), [level, set.seed, set.at]);
  const onsets = useMemo(() => onsetsOf(bars), [bars]);
  const def = useMemo(() => rhythmSong(bars, level.spec.time, level.bpm), [bars, level]);
  const bar = barBeats(level.spec.time);
  const length = bar * level.spec.bars;

  const [phase, setPhase] = useState<Phase>('ready');
  const [result, setResult] = useState<TapResult | null>(null);
  /** Goes at this rhythm. */
  const [goes, setGoes] = useState(0);
  /** Waits for the player: at the start, or as nobody was heard. */
  const [waits, setWaits] = useState<'start' | 'away' | null>(auto ? null : 'start');
  /** The beat of the count-in, or 0 outside it. */
  const [beat, setBeat] = useState(0);
  const [heard, setHeard] = useState(false);
  const sound = useSoundOn();
  const taps = useRef<number[]>([]);
  const run = useRef({ start: 0, msPerBeat: 0, anchored: false });
  const timer = useRef(0);
  const beats = useRef<number[]>([]);
  const flash = useRef(0);
  const live = useRef({ phase, judge: () => {}, tap: (_t: number) => {} });

  const judge = () => {
    window.clearTimeout(timer.current);
    if (!taps.current.length) {
      setWaits('away');
      setPhase('ready');
      return;
    }
    const { start, msPerBeat, anchored } = run.current;
    const times = anchored ? taps.current.map((t) => t - start).filter((t) => t > -windows.ok) : taps.current;
    const r = judgeTaps(onsets, times, msPerBeat, windows, anchored);
    setResult(r);
    setGoes((n) => n + 1);
    setPhase('judged');
    set.record(r.accuracy);
  };
  const tap = (time: number) => {
    if (live.current.phase !== 'tap') return;
    taps.current.push(time - store.settings.latencyMs);
    setHeard(true);
    window.clearTimeout(flash.current);
    flash.current = window.setTimeout(() => setHeard(false), 200);
    // Played back from memory, the rhythm ends when the notes stop.
    if (!run.current.anchored) {
      window.clearTimeout(timer.current);
      const longest = Math.max(1, ...onsets.slice(1).map((b, i) => b - onsets[i]));
      timer.current = window.setTimeout(() => live.current.judge(), 1.3 * longest * run.current.msPerBeat + 600);
    }
  };
  live.current = { phase, judge, tap };

  useEffect(() => {
    mic.setExpected([KEY]);
    const off = input.subscribe((e) => {
      if (e.on && (e.source !== 'mic' || e.midi === KEY || e.sure)) live.current.tap(e.time);
    });
    return () => {
      off();
      mic.setExpected([]);
      for (const t of [timer.current, flash.current, ...beats.current]) window.clearTimeout(t);
    };
  }, []);

  /** Shows the bar of clicks as it counts up to `at`. */
  const countUp = (at: number, msPerBeat: number) => {
    beats.current = Array.from({ length: bar + 1 }, (_, i) => window.setTimeout(() => setBeat(i < bar ? i + 1 : 0), at - (bar - i) * msPerBeat - performance.now()));
  };
  const start = () => {
    taps.current = [];
    setResult(null);
    setWaits(null);
    for (const t of [timer.current, ...beats.current]) window.clearTimeout(t);
    if (echo) {
      const p = playSounds(rhythmSounds(bars), level.bpm, { countIn: bar, bar });
      run.current = { start: 0, msPerBeat: p.msPerBeat, anchored: false };
      countUp(p.start, p.msPerBeat);
      setPhase('listen');
      timer.current = window.setTimeout(
        () => {
          setPhase('tap');
          timer.current = window.setTimeout(() => live.current.judge(), NOBODY_MS);
        },
        p.end - performance.now() - EARLY_MS,
      );
    } else {
      const p = playSounds([], level.bpm, { countIn: bar, pulse: length, bar });
      run.current = { start: p.start, msPerBeat: p.msPerBeat, anchored: true };
      countUp(p.start, p.msPerBeat);
      setPhase('tap');
      timer.current = window.setTimeout(() => live.current.judge(), p.end - performance.now() + windows.ok + 100);
    }
  };
  const next = () => {
    setPhase('ready');
    setResult(null);
    setGoes(0);
    set.next();
  };
  const again = !once && !!result && result.accuracy < RIGHT && goes < MOST_TRIES;
  const judged = phase === 'judged';
  const onward = judged && !again ? next : start;
  useGoOn(onward, {
    on: sound && !set.finished && (judged || phase === 'ready'),
    after: judged ? (again ? PAUSE.wrong : PAUSE.right) : waits ? undefined : echo ? PAUSE.echo : PAUSE.read,
    of: `${phase} ${set.at} ${goes}`,
  });

  if (set.finished) return <DrillSummary stars={set.stars} line={`${Math.round((set.total / count) * 100)}% in time over ${count} rhythms.`} outcome={outcome} />;
  const music = !echo || judged;
  return (
    <div className="drill beside">
      <Question at={set.at} count={count}>
        {named(
          ask ??
            (echo ? 'Listen to the rhythm after a bar of clicks, then play it back on middle C.' : 'After a bar of clicks, play the rhythm on middle C while the clicks go on.'),
        )}
      </Question>
      <div className={`drill-state ${music ? '' : 'main'}`} aria-live="polite">
        {phase === 'listen' || phase === 'tap' ? (
          <span className="drill-cue">{beat || (phase === 'listen' ? 'Listen' : echo ? 'Now play it' : 'Play')}</span>
        ) : (
          <>
            <span className={`feedback ${result?.missed === 0 ? 'good' : ''}`}>
              {result ? verdict(result, echo) : waits === 'away' ? 'Keyfall heard nothing. When you’re ready, play any key.' : waits ? 'Play any key to start.' : ''}
            </span>
            <button className={`btn ${waits ? 'primary' : ''}`} onClick={onward}>
              {!judged ? (echo ? 'Listen' : 'Start') : again ? 'Once more' : 'Next'}
            </button>
          </>
        )}
      </div>
      {music && <StaticSheet def={def} marks={result?.offsets.map((o) => o !== null)} label="The rhythm" />}
      <Keyboard lo={48} hi={71} expected={MARKED} flash={heard ? HEARD : undefined} className="lesson-keys" />
    </div>
  );
}
