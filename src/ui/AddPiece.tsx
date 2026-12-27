// Putting in a piece the teacher set: copied as text, then pasted with one tap, or into the box
// where the browser keeps the clipboard to itself.
import { useState, type ReactNode } from 'react';
import { readPiece } from '../content/own';
import { addPiece } from '../lib/store';

const NOTATION = 'https://github.com/saeedseyfi/keyfall#writing-songs';
const EXAMPLE = `Hot Cross Buns
4/4, 80
R: E4h@3 D4h@2 | C4w@1 | …
L: C3w@5 | C3w | …`;

export function AddPiece({ beside }: { /** What stands beside the button, in place of the way to write one. */ beside?: ReactNode }) {
  const [box, setBox] = useState(false);
  const [text, setText] = useState('');
  const [added, setAdded] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const add = (from: string) => {
    const read = readPiece(from);
    setProblem('problem' in read ? read.problem : null);
    if ('problem' in read) {
      setText(from);
      return setBox(true);
    }
    addPiece(read.piece);
    setAdded(read.piece.title);
    setText('');
    setBox(false);
  };
  const paste = async () => {
    setAdded(null);
    try {
      add(await navigator.clipboard.readText());
    } catch {
      setBox(true);
      setProblem('Keyfall can’t read what you copied by itself here. Paste it into the box instead.');
    }
  };
  return (
    <form
      className="piece-add"
      onSubmit={(e) => {
        e.preventDefault();
        add(text);
      }}
    >
      <div className="row">
        <button className="btn" type="button" onClick={() => void paste()}>
          Paste a piece
        </button>
        {beside ??
          (!box && (
            <button className="btn ghost" type="button" onClick={() => setBox(true)}>
              Write one
            </button>
          ))}
      </div>
      {box && (
        <>
          <label className="sr-only" htmlFor="piece-text">
            A piece’s notes, written as text
          </label>
          <textarea
            id="piece-text"
            className="text-input"
            rows={4}
            value={text}
            placeholder={EXAMPLE}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              setText(e.target.value);
              setAdded(null);
              setProblem(null);
            }}
          />
          <div className="row">
            <button className="btn" type="submit" disabled={!text.trim()}>
              Add
            </button>
            <a href={NOTATION} target="_blank" rel="noreferrer">
              How to write them
            </a>
          </div>
        </>
      )}
      <p aria-live="polite" className={problem ? 'problem' : 'muted'}>
        {problem ?? (added && `${added} is in, and comes next in today’s practice.`)}
      </p>
    </form>
  );
}
