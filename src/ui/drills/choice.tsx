// Answers to choose from, with a tap or with a key on the piano.
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { keysFor, onChoice } from '../../lib/input/choice';
import { named } from '../../lib/names';
import { useAutoListen, useHears } from '../Listening';

/** Answers no longer than this stand side by side, left to right like their keys, and four or more longer ones two by two. */
const SHORT = 9;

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
  /** What there is to say about the answer given, in place of how to give one. */
  said?: ReactNode;
}

export function Choices({ options, right, wrong, open, since, onChoose, said }: Props) {
  useAutoListen();
  const hears = useHears();
  const { shown, keys, names } = useMemo(() => {
    const shown = options.map(named);
    return { shown, ...keysFor(shown) };
  }, [options]);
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
      <div className={`options ${shown.every((o) => o.length <= SHORT) ? 'across' : options.length > 3 ? 'pairs' : ''}`}>
        {shown.map((o, k) => (
          <button
            key={k}
            className={`btn option ${k === right ? 'right' : ''} ${wrong.includes(k) ? 'wrong' : ''}`}
            disabled={!open || wrong.includes(k)}
            onClick={() => onChoose(k)}
          >
            {hears && names && <kbd>{named(names[k])}</kbd>}
            {o}
          </button>
        ))}
      </div>
      <p className={said ? `feedback ${right === null ? '' : 'good'}` : 'muted'} aria-live="polite">
        {said ?? (hears ? `Tap an answer, or play ${names ? 'the key beside it' : 'it on your piano'}, in any octave.` : '\u00a0')}
      </p>
    </>
  );
}
