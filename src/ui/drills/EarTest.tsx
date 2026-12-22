// Ear tests: hear a short item, then say what it was, with a tap or a key. The items play by
// themselves, and again where no answer comes or it was wrong.
import { useEffect, useMemo, useRef, useState } from 'react';
import { piano } from '../../lib/audio/piano';
import { playSounds } from '../../lib/audio/sounds';
import { EAR_QUESTIONS, earItem, type EarDrill, type EarItem } from '../../lib/music/generate';
import { markActivity } from '../../lib/store';
import { PlayIcon } from '../Icons';
import { useSoundOn } from '../sound';
import { Choices } from './choice';
import { DrillSummary, useDrillSet, useTimers, type DrillProps } from './set';

/** Quiet before an item, and after an answer that was right or one that was wrong, in ms. */
const PAUSE = { before: 900, right: 1000, wrong: 1500 };
/** Without an answer an item plays again after this long, in ms, this many times in all. */
const REPEAT = { after: 6000, most: 3 };
/** The end of a sound rings on for a moment before a key can answer. */
const RING_MS = 250;

/** Plays an item and says when its last sound ends. */
function playItem(item: EarItem): number {
  const first = playSounds(item.sounds, item.bpm);
  if (!item.again) return first.end;
  // The second version follows the first after two beats.
  const beats = (first.end - first.start) / first.msPerBeat + 2;
  return playSounds(item.again, item.bpm, { delay: (beats * 60) / item.bpm }).end;
}

export function EarTest({ drill, count = 5, onDone, outcome }: { drill: EarDrill } & DrillProps) {
  const set = useDrillSet(count, onDone);
  const { finished } = set;
  const item = useMemo(() => earItem(drill, set.seed + set.at), [drill, set.seed, set.at]);
  const sound = useSoundOn();
  const timers = useTimers();
  /** Times the item has played. */
  const [plays, setPlays] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const end = useRef(0);

  const play = () => {
    piano.cancelScheduled();
    end.current = playItem(item);
    markActivity();
    setPlays((n) => n + 1);
  };
  useEffect(() => () => piano.cancelScheduled(), []);
  const latest = useRef(play);
  latest.current = play;
  // The next item, or the same one again while no answer comes.
  useEffect(() => {
    if (finished || answer !== null || !sound || plays >= REPEAT.most) return;
    const timer = window.setTimeout(() => latest.current(), plays ? end.current - performance.now() + REPEAT.after : PAUSE.before);
    return () => window.clearTimeout(timer);
  }, [finished, answer, sound, plays]);

  const next = () => {
    timers.clear();
    setAnswer(null);
    setPlays(0);
    set.next();
  };
  const choose = (k: number) => {
    if (answer !== null) return;
    markActivity();
    setAnswer(k);
    set.record(k === item.answer ? 1 : 0);
    if (k === item.answer) return timers.after(PAUSE.right, next);
    // Heard again, now that it is known what it was.
    timers.after(Math.max(PAUSE.before, end.current - performance.now()), () => {
      end.current = playItem(item);
      timers.after(end.current - performance.now() + PAUSE.wrong, next);
    });
  };

  if (finished) return <DrillSummary stars={set.stars} line={`${set.total} of ${count} right.`} outcome={outcome} />;
  const right = answer === item.answer;
  return (
    <div className="drill">
      <p className="drill-q">{EAR_QUESTIONS[drill]}</p>
      <button className="btn" onClick={play} disabled={answer !== null}>
        <PlayIcon /> {plays ? 'Hear it again' : 'Play'}
      </button>
      <Choices
        options={item.options}
        right={answer === null ? null : item.answer}
        wrong={answer === null || right ? [] : [answer]}
        open={plays > 0 && answer === null}
        since={() => end.current + RING_MS}
        onChoose={choose}
      />
      <p className={`feedback ${right ? 'good' : ''}`} aria-live="polite">
        {answer === null ? '\u00a0' : right ? 'Right.' : `It was ${item.options[item.answer].toLowerCase()}. Listen again.`}
      </p>
      <div className="row">
        {answer !== null && !right && (
          <button className="btn" onClick={next}>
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
