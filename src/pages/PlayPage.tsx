import { useCallback } from 'react';
import { songById } from '../content/songs';
import type { RunResult } from '../lib/practice/session';
import { back } from '../lib/router';
import { recordSong } from '../lib/store';
import { Practice } from '../ui/Practice';

export function PlayPage({ id }: { id: string }) {
  const def = songById(id);
  const onResult = useCallback((r: RunResult) => recordSong(id, r), [id]);
  if (!def) {
    return (
      <div className="page">
        <h1>Song not found</h1>
        <p>
          <a href="#songs">See all songs</a>
        </p>
      </div>
    );
  }
  return (
    <Practice
      key={id}
      def={def}
      title={def.title}
      subtitle={`${def.composer} · Level ${def.level}`}
      onBack={() => back('songs')}
      onResult={onResult}
    />
  );
}
