// Playing back by ear: hear the key's chord and a short tune, then play the tune.
import { useEffect, useMemo, useRef, useState } from 'react';
import { playSounds } from '../../lib/audio/sounds';
import { input } from '../../lib/input/hub';
import { mic } from '../../lib/input/mic';
import { KEYS, degreeMidi, playbackItem, type PlaybackSpec } from '../../lib/music/generate';
import { rangeFor } from '../geometry';
import { PlayIcon } from '../Icons';
import { Keyboard } from '../Keyboard';
import { DrillSummary, useDrillSet, type DrillProps } from './set';

const BPM = 80;

export function PlaybackTest({ spec, count = 4, onDone, outcome, once }: { spec: PlaybackSpec } & DrillProps) {
  const set = useDrillSet(count, onDone);
  const item = useMemo(() => playbackItem(spec, set.seed + set.at), [spec, set.seed, set.at]);
  const [heard, setHeard] = useState(false);
  const [got, setGot] = useState(0);
  const [misses, setMisses] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [flash, setFlash] = useState<Map<number, 'good' | 'bad'>>(new Map());
  const done = got >= item.notes.length;
  // Keys pressed while the tune still sounds don't count.
  const busyUntil = useRef(0);
  const live = useRef({ item, got, misses, reveal, heard, done, set });
  live.current = { item, got, misses, reveal, heard, done, set };

  const play = (chord: boolean) => {
    const triad = chord ? [0, 2, 4].map((d) => ({ midi: degreeMidi(item.key, d, 4), at: 0, dur: 1.5, velocity: 0.55 })) : [];
    const from = chord ? 2.5 : 0;
    const tune = item.notes.map((midi, i) => ({ midi, at: from + i, dur: 0.9, velocity: 0.75 }));
    busyUntil.current = playSounds([...triad, ...tune], BPM).end - 150;
    setHeard(true);
  };

  useEffect(() => {
    let timer = 0;
    const show = (midi: number, kind: 'good' | 'bad') => {
      setFlash(new Map([[midi, kind]]));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setFlash(new Map()), 300);
    };
    const off = input.subscribe((e) => {
      const s = live.current;
      if (!e.on || !s.heard || s.done || e.time < busyUntil.current) return;
      if (e.midi !== s.item.notes[s.got]) {
        // The microphone can take a partial or the last note for a key: only a sure one is wrong.
        if (e.source === 'mic' && !e.sure) return;
        show(e.midi, 'bad');
        setMisses(s.misses + 1);
        setGot(0);
        return;
      }
      show(e.midi, 'good');
      setGot(s.got + 1);
      if (s.got + 1 === s.item.notes.length) s.set.record(s.reveal ? 0 : s.misses === 0 ? 1 : s.misses <= 2 ? 0.5 : 0.25);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (mic.state !== 'on') return;
    mic.setExpected(done ? [] : [item.notes[got]]);
    return () => mic.setExpected([]);
  }, [item, got, done]);

  const reset = () => {
    setGot(0);
    setMisses(0);
    setReveal(false);
    setHeard(false);
  };
  const next = () => {
    reset();
    set.next();
  };

  if (set.finished) {
    return (
      <DrillSummary
        stars={set.stars}
        line={`${Math.round((set.total / count) * 100)}% over ${count} tunes.`}
        outcome={outcome}
        once={once}
        onAgain={() => {
          reset();
          set.again();
        }}
      />
    );
  }
  const [lo, hi] = rangeFor(item.tonic - 5, item.tonic + 12);
  const expected = reveal && !done ? new Map([[item.notes[got], 'L' as const]]) : undefined;
  return (
    <div className="drill beside">
      <p className="drill-q">
        In {KEYS[item.key].label}: hear the chord and the tune, then play the tune on your piano. It has {item.notes.length} notes.
      </p>
      <div className="row">
        <button className="btn" onClick={() => play(!heard)}>
          <PlayIcon /> {heard ? 'Hear the tune again' : 'Play'}
        </button>
        {!done && misses >= 2 && !reveal && (
          <button className="btn ghost" onClick={() => setReveal(true)}>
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
        {done ? (misses ? 'Got it.' : 'Right first time.') : misses && got === 0 ? 'Not that one. Start again from the first note.' : '\u00a0'}
      </p>
      <Keyboard lo={lo} hi={hi} expected={expected} flash={flash} labels="none" className="lesson-keys main" />
      <div className="row">
        {done && (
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
