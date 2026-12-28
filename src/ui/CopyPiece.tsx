// Copies a teacher's piece as the text it is pasted in as, to send to someone on the same course.
import { useState } from 'react';
import { pieceText } from '../content/own';
import type { SongDef } from '../lib/music/score';

export function CopyPiece({ piece, className = 'btn ghost' }: { piece: SongDef; className?: string }) {
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pieceText(piece));
      setSaid('Copied');
    } catch {
      setSaid('Couldn’t copy');
    }
  };
  return (
    <button className={className} type="button" aria-label={said ?? `Copy ${piece.title}`} onClick={() => void copy()} onBlur={() => setSaid(null)}>
      {said ?? 'Copy'}
    </button>
  );
}
