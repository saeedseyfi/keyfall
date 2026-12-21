import { useCallback } from 'react';
import { songById } from '../content/songs';
import { windowsFor, type RunResult, type SessionConfig } from '../lib/practice/session';
import { back } from '../lib/router';
import { recordSong, saveSetup, store, useProgress } from '../lib/store';
import { Practice } from '../ui/Practice';

export function PlayPage({ id }: { id: string }) {
  const def = songById(id);
  const stars = useProgress().songs[id]?.stars ?? 0;
  const onResult = useCallback((r: RunResult) => recordSong(id, r), [id]);
  // A song opens with the mode, hands, tempo and loop it was last practised with.
  const onConfig = useCallback(
    ({ mode, hands, tempo, loop, accompany, countIn }: SessionConfig) => saveSetup(id, { mode, hands, tempo, loop, accompany, countIn }),
    [id],
  );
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
      initial={store.progress.setups[id]}
      onConfig={onConfig}
      stars={stars}
      windows={windowsFor(def.level)}
    />
  );
}
