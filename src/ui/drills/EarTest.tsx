// Ear tests: hear a short item, then say what it was.
import { useEffect, useMemo, useRef, useState } from 'react';
import { playSounds } from '../../lib/audio/sounds';
import { EAR_QUESTIONS, earItem, type EarDrill, type EarItem } from '../../lib/music/generate';
import { PlayIcon } from '../Icons';
import { DrillSummary, useDrillSet, type DrillProps } from './set';

function playItem(item: EarItem) {
  const first = playSounds(item.sounds, item.bpm);
  if (item.again) {
    // The second version follows the first after two beats.
    const beats = (first.end - first.start) / first.msPerBeat + 2;
    playSounds(item.again, item.bpm, { delay: (beats * 60) / item.bpm });
  }
}

export function EarTest({ drill, count = 5, onDone, outcome, once }: { drill: EarDrill } & DrillProps) {
  const set = useDrillSet(count, onDone);
  const item = useMemo(() => earItem(drill, set.seed + set.at), [drill, set.seed, set.at]);
  const [heard, setHeard] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  // The next item plays by itself once the player has started.
  const auto = useRef(false);
  const timer = useRef(0);
  useEffect(() => {
    if (!auto.current) return;
    auto.current = false;
    playItem(item);
    setHeard(true);
  }, [item]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const play = () => {
    playItem(item);
    setHeard(true);
  };
  const next = () => {
    window.clearTimeout(timer.current);
    auto.current = true;
    setAnswer(null);
    set.next();
  };
  const choose = (k: number) => {
    if (answer !== null) return;
    setAnswer(k);
    set.record(k === item.answer ? 1 : 0);
    if (k === item.answer) timer.current = window.setTimeout(next, 900);
  };

  if (set.finished) {
    return (
      <DrillSummary
        stars={set.stars}
        line={`${set.total} of ${count} right.`}
        outcome={outcome}
        once={once}
        onAgain={() => {
          auto.current = true;
          setAnswer(null);
          set.again();
        }}
      />
    );
  }
  const right = answer === item.answer;
  return (
    <div className="drill">
      <p className="drill-q">{EAR_QUESTIONS[drill]}</p>
      <button className="btn" onClick={play}>
        <PlayIcon /> {heard ? 'Hear it again' : 'Play'}
      </button>
      <div className="options">
        {item.options.map((o, k) => (
          <button
            key={k}
            className={`btn option ${answer !== null && k === item.answer ? 'right' : ''} ${answer === k && !right ? 'wrong' : ''}`}
            disabled={!heard || answer !== null}
            onClick={() => choose(k)}
          >
            {o}
          </button>
        ))}
      </div>
      <p className={`feedback ${right ? 'good' : ''}`} aria-live="polite">
        {answer === null ? '\u00a0' : right ? 'Right.' : `It was ${item.options[item.answer].toLowerCase()}. Listen again, then go on.`}
      </p>
      <div className="row">
        {answer !== null && !right && (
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
