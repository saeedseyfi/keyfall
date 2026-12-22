// Answers to choose from, with a tap or with a key on the piano.
import { useEffect, useMemo, useRef } from 'react';
import { keysFor, onChoice } from '../../lib/input/choice';
import { useAutoListen, useHears } from '../Listening';

interface Props {
  options: string[];
  /** The right one, once it may show. */
  right: number | null;
  /** Those chosen that weren't. */
  wrong: number[];
  /** Whether an answer can be given now. */
  open: boolean;
  /** When the question is over, on the clock events use: keys pressed before don't answer. */
  since: () => number;
  onChoose: (answer: number) => void;
}

export function Choices({ options, right, wrong, open, since, onChoose }: Props) {
  useAutoListen();
  const hears = useHears();
  const { keys, names } = useMemo(() => keysFor(options), [options]);
  const latest = useRef({ since, onChoose, wrong });
  latest.current = { since, onChoose, wrong };
  useEffect(() => {
    if (!open || !hears) return;
    return onChoice(
      keys,
      (k) => !latest.current.wrong.includes(k) && latest.current.onChoose(k),
      () => latest.current.since(),
    );
  }, [open, hears, keys]);
  return (
    <>
      <div className="options">
        {options.map((o, k) => (
          <button
            key={k}
            className={`btn option ${k === right ? 'right' : ''} ${wrong.includes(k) ? 'wrong' : ''}`}
            disabled={!open || wrong.includes(k)}
            onClick={() => onChoose(k)}
          >
            {hears && names && <kbd>{names[k]}</kbd>}
            {o}
          </button>
        ))}
      </div>
      {hears && <p className="muted option-note">{names ? 'Tap an answer, or play the key beside it, in any octave.' : 'Tap an answer, or play it on your piano, in any octave.'}</p>}
    </>
  );
}
