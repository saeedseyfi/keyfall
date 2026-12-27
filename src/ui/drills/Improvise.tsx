// Making music up over chords I and V: a tune in a five-finger position, or an answer to a
// two-bar question that ends on the home note. It starts with a key.
import { useEffect, useMemo, useRef, useState } from 'react';
import { drillStars } from '../../content/drills';
import { piano } from '../../lib/audio/piano';
import { playSounds } from '../../lib/audio/sounds';
import { input } from '../../lib/input/hub';
import { mic } from '../../lib/input/mic';
import { KEYS, degreeMidi, rng, type KeyName, type Sound } from '../../lib/music/generate';
import { named } from '../../lib/names';
import { heardByMic, judgeImprovisation, type Improvised } from '../../lib/practice/improvise';
import { store } from '../../lib/store';
import { rangeFor } from '../geometry';
import { useGoOn } from '../GoOn';
import { Keyboard } from '../Keyboard';
import { useSoundOn } from '../sound';
import { DrillSummary } from './set';

const BPM = 72;
const BAR = 4;
/** Chords under the bars: I I V I, and for a question and its answer I V | V I. */
const PATTERN = [0, 0, 4, 0];
const QA = [0, 4, 4, 0];

/** A two-bar question by steps and skips in the position that stops on the second or fifth note, which want an answer. */
function question(key: KeyName, seed: number): Sound[] {
  const random = rng(seed);
  const degs = [[0, 2, 4][Math.floor(random() * 3)]];
  while (degs.length < 6) {
    const prev = degs[degs.length - 1];
    const options = [prev - 2, prev - 1, prev + 1, prev + 2].filter((d) => d >= 0 && d <= 4);
    degs.push(options[Math.floor(random() * options.length)]);
  }
  degs.push(random() < 0.5 ? 4 : 1);
  return degs.map((d, i) => ({ midi: degreeMidi(key, d, 4), at: i, dur: i === 6 ? 2 : 1, velocity: 0.7 }));
}

/** Seconds until another go begins by itself. */
const PAUSE = 2.5;

interface Props {
  keyName: KeyName;
  bars: number;
  answer?: boolean;
  /** Begins by itself, as another go does. */
  auto?: boolean;
  onDone?: (stars: number) => void;
}

export function Improvise({ keyName, bars, answer = false, auto = false, onDone }: Props) {
  const [phase, setPhase] = useState<'ready' | 'question' | 'playing' | 'done'>('ready');
  const [result, setResult] = useState<Improvised | null>(null);
  /** Nothing was heard, so it waits for the player. */
  const [away, setAway] = useState(false);
  const sound = useSoundOn();
  const played = useRef<{ midi: number; time: number }[]>([]);
  const timers = useRef<number[]>([]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const position = useMemo(() => [0, 1, 2, 3, 4].map((d) => degreeMidi(keyName, d, 4)), [keyName]);
  const total = answer ? 2 : bars;

  useEffect(() => {
    const off = input.subscribe((e) => {
      if (!e.on || (e.source === 'mic' && !heardByMic(position, e.midi, !!e.sure))) return;
      played.current.push({ midi: e.midi, time: e.time - store.settings.latencyMs });
    });
    return () => {
      off();
      timers.current.forEach((t) => window.clearTimeout(t));
      piano.cancelScheduled();
    };
  }, [position]);

  const start = () => {
    const sounds: Sound[] = answer ? question(keyName, Math.floor(Math.random() * 2 ** 31)) : [];
    const chords = answer ? QA : Array.from({ length: bars }, (_, b) => PATTERN[b % PATTERN.length]);
    chords.forEach((root, b) => {
      // Where the microphone listens, softly above the player's tune: below it, a chord's partials would cover their notes.
      const above = mic.state === 'on' && b >= chords.length - total;
      for (const d of [0, 2, 4]) sounds.push({ midi: degreeMidi(keyName, root + d, above ? 5 : 3, true), at: b * BAR, dur: BAR - 0.2, velocity: above ? 0.2 : 0.35 });
    });
    const beats = chords.length * BAR;
    const out = playSounds(sounds, BPM, { countIn: BAR, pulse: beats, bar: BAR });
    const from = out.start + (answer ? 2 * BAR * out.msPerBeat : 0);
    played.current = [];
    setAway(false);
    setPhase(answer ? 'question' : 'playing');
    const now = performance.now();
    timers.current.push(window.setTimeout(() => setPhase('playing'), from - now));
    timers.current.push(
      window.setTimeout(
        () => {
          if (!played.current.some((p) => p.time > from)) {
            setAway(true);
            setPhase('ready');
            return;
          }
          const r = judgeImprovisation(played.current, {
            start: from,
            msPerBeat: out.msPerBeat,
            bars: total,
            beatsPerBar: BAR,
            allowed: new Set(position.map((m) => m % 12)),
            home: answer ? position[0] % 12 : undefined,
          });
          setResult(r);
          setPhase('done');
          onDoneRef.current?.(drillStars(r.share));
        },
        out.end - now + 400,
      ),
    );
  };

  useGoOn(start, { on: sound && phase === 'ready', after: auto && !away ? PAUSE : undefined });

  const label = named(KEYS[keyName].label);
  const [lo, hi] = rangeFor(position[0] - 5, position[0] + 12);
  const lit = new Map(position.map((m) => [m, 'R' as const]));
  return (
    <div className="drill">
      <p className="drill-q">
        {answer
          ? `In ${label}: after the count-in, hear a two-bar question, then answer it in the next two bars. End on the home note.`
          : `In ${label}: after the count-in, make up a tune on the lit keys over ${bars} bars of chords. Play something in every bar.`}
      </p>
      {result ? (
        <DrillSummary
          stars={drillStars(result.share)}
          line={`You played in ${result.bars} of ${result.total} bars, with ${result.inPosition} of ${result.notes} notes on the lit keys${
            result.home === null ? '.' : result.home ? ', and came home at the end.' : ', but the last note wasn’t the home note.'
          }`}
        />
      ) : (
        <div className="drill-state" aria-live="polite">
          {phase === 'ready' ? (
            <>
              <span className="feedback">{away ? 'Keyfall heard nothing. When you’re ready, play any key.' : 'Play any key to start.'}</span>
              <button className="btn primary" onClick={start}>
                Start
              </button>
            </>
          ) : (
            <span className="drill-cue">{phase === 'question' ? 'Listen' : 'Your turn'}</span>
          )}
        </div>
      )}
      <Keyboard lo={lo} hi={hi} expected={lit} labels className="lesson-keys" />
    </div>
  );
}
