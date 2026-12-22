// Playing back by ear: hear the key's chord and a short tune, then play the tune. It plays by
// itself, and again after a slip or while nothing is played.
import { useEffect, useMemo, useRef, useState } from 'react';
import { piano } from '../../lib/audio/piano';
import { playSounds } from '../../lib/audio/sounds';
import { onAnswer } from '../../lib/input/answer';
import { mic } from '../../lib/input/mic';
import { KEYS, degreeMidi, playbackItem, type PlaybackSpec } from '../../lib/music/generate';
import { markActivity } from '../../lib/store';
import { rangeFor } from '../geometry';
import { PlayIcon } from '../Icons';
import { Keyboard } from '../Keyboard';
import { useSoundOn } from '../sound';
import { DrillSummary, useDrillSet, useTimers, type DrillProps } from './set';

const BPM = 80;
/** Quiet before a tune, before it plays again after a slip or where nothing is played, and after it was played right, in ms. */
const PAUSE = { before: 900, slip: 2000, silence: 8000, right: 1300 };
/** Times a tune plays by itself with nothing played in between. */
const MOST_PLAYS = 3;
/** Slips after which the next key is shown. */
const SHOW_AFTER = 4;

export function PlaybackTest({ spec, count = 4, onDone, outcome }: { spec: PlaybackSpec } & DrillProps) {
  const set = useDrillSet(count, onDone);
  const { finished } = set;
  const item = useMemo(() => playbackItem(spec, set.seed + set.at), [spec, set.seed, set.at]);
  const sound = useSoundOn();
  const timers = useTimers();
  /** Times the tune has played since a key was last heard. */
  const [plays, setPlays] = useState(0);
  const [heard, setHeard] = useState(false);
  const [got, setGot] = useState(0);
  const [misses, setMisses] = useState(0);
  const [asked, setAsked] = useState(false);
  const reveal = asked || misses >= SHOW_AFTER;
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  const done = got >= item.notes.length;
  // Keys pressed while the tune still sounds don't count.
  const busyUntil = useRef(0);
  const live = useRef({ item, got, misses, reveal, heard, done, set });
  live.current = { item, got, misses, reveal, heard, done, set };

  const play = () => {
    piano.cancelScheduled();
    const triad = heard ? [] : [0, 2, 4].map((d) => ({ midi: degreeMidi(item.key, d, 4), at: 0, dur: 1.5, velocity: 0.55 }));
    const from = heard ? 0 : 2.5;
    const tune = item.notes.map((midi, i) => ({ midi, at: from + i, dur: 0.9, velocity: 0.75 }));
    busyUntil.current = playSounds([...triad, ...tune], BPM).end - 150;
    markActivity();
    setHeard(true);
    setGot(0);
    setPlays((n) => n + 1);
  };
  useEffect(() => () => piano.cancelScheduled(), []);
  const latest = useRef(play);
  latest.current = play;
  // The next tune by itself, or the same one again after a slip or a silence.
  const slipped = misses > 0 && got === 0;
  useEffect(() => {
    if (finished || done || !sound || plays >= MOST_PLAYS) return;
    const quiet = !heard ? PAUSE.before : slipped && !plays ? PAUSE.slip : PAUSE.silence;
    const timer = window.setTimeout(() => latest.current(), Math.max(0, busyUntil.current - performance.now()) + quiet);
    return () => window.clearTimeout(timer);
  }, [finished, done, sound, heard, plays, got, misses, slipped]);

  const next = () => {
    timers.clear();
    setPlays(0);
    setGot(0);
    setMisses(0);
    setAsked(false);
    setHeard(false);
    set.next();
  };
  const goOn = useRef(next);
  goOn.current = next;

  useEffect(() => {
    let timer = 0;
    const show = (midi: number, kind: 'good' | 'bad') => {
      setFlash(new Map([[midi, kind]]));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(new Map()), 300);
    };
    const nextNote = (midi: number) => midi === live.current.item.notes[live.current.got];
    const off = onAnswer(nextNote, (e, isRight) => {
      const s = live.current;
      if (!s.heard || s.done || e.time < busyUntil.current) return;
      markActivity();
      setPlays(0);
      if (!isRight) {
        show(e.midi, 'bad');
        setMisses(s.misses + 1);
        setGot(0);
        return;
      }
      show(e.midi, 'good');
      setGot(s.got + 1);
      if (s.got + 1 < s.item.notes.length) return;
      s.set.record(s.reveal ? 0 : s.misses === 0 ? 1 : s.misses <= 2 ? 0.5 : 0.25);
      timers.after(PAUSE.right, () => goOn.current());
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [timers]);

  useEffect(() => {
    if (mic.state !== 'on') return;
    mic.setExpected(done ? [] : [item.notes[got]]);
    return () => mic.setExpected([]);
  }, [item, got, done]);

  if (finished) return <DrillSummary stars={set.stars} line={`${Math.round((set.total / count) * 100)}% over ${count} tunes.`} outcome={outcome} />;
  const [lo, hi] = rangeFor(item.tonic - 5, item.tonic + 12);
  const expected = reveal && !done ? new Map([[item.notes[got], 'L' as const]]) : undefined;
  return (
    <div className="drill beside">
      <p className="drill-q">
        In {KEYS[item.key].label}: hear the chord and the tune, then play the tune on your piano. It has {item.notes.length} notes.
      </p>
      <div className="row">
        <button className="btn" onClick={play} disabled={done}>
          <PlayIcon /> {heard ? 'Hear the tune again' : 'Play'}
        </button>
        {!done && misses >= 2 && !reveal && (
          <button className="btn ghost" onClick={() => setAsked(true)}>
            Show me
          </button>
        )}
      </div>
      <p className="dots" aria-label={`${got} of ${item.notes.length} notes`}>
        {item.notes.map((_, i) => (
          <i key={i} className={i < got ? 'on' : ''} />
        ))}
      </p>
      <p className={`feedback ${done ? 'good' : ''}`} aria-live="polite">
        {done ? (misses ? 'Got it.' : 'Right first time.') : slipped ? 'Not that one. Start again from the first note.' : '\u00a0'}
      </p>
      <Keyboard lo={lo} hi={hi} expected={expected} flash={flash} labels="none" className="lesson-keys main" />
      <p className="muted">
        {set.at + 1} of {count}
      </p>
    </div>
  );
}
