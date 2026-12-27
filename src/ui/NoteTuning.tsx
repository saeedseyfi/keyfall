// Tunes what the microphone hears to the player's piano: each key of the middle octave is played
// once, and one that comes in faintly, or not at all, gets a lower bar to be heard.
import { useEffect, useState } from 'react';
import { input } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import { noteName } from '../lib/names';
import { store, useSettings } from '../lib/store';

const KEYS = [60, 62, 64, 65, 67, 69, 71, 72];
const MOST = 3;

export function NoteTuning({ onDone }: { onDone: () => void }) {
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState('');
  const [level, setLevel] = useState(0);
  const { keyEase } = useSettings();
  const midi = KEYS[at];

  const ease = (key: number, steps: number) => {
    const next = { ...store.settings.keyEase, [key]: steps };
    store.setSettings({ keyEase: next });
    mic.setEase(next);
  };
  const lower = (key: number, why: string) => {
    const steps = store.settings.keyEase[key] ?? 0;
    if (steps >= MOST) return setSaid(`${why} It can’t be made easier: move the device closer to the piano.`);
    ease(key, steps + 1);
    setSaid(`${why} Made it easier to hear. Play it again.`);
  };

  useEffect(() => mic.subscribe(() => setLevel(mic.level)), []);
  useEffect(() => {
    if (midi === undefined) return;
    mic.setExpected([]);
    return input.subscribe((e) => {
      if (!e.on || e.source !== 'mic') return;
      if (e.midi !== midi) return setSaid(`Heard ${noteName(e.midi)}. Waiting for ${noteName(midi)}.`);
      if (!e.clear) return lower(midi, 'Heard it faintly.');
      setSaid(`Heard ${noteName(midi)} well.`);
      setAt((i) => i + 1);
    });
  }, [midi]);

  return (
    <div className="listening" aria-live="polite">
      {midi === undefined ? (
        <p>All {KEYS.length} keys are heard.</p>
      ) : (
        <>
          <h2>
            Play {noteName(midi)}
            {midi === 72 ? ' (the next one up)' : midi === 60 ? ' (middle)' : ''}
          </h2>
          <p className="muted">
            Key {at + 1} of {KEYS.length}. Play it as you normally would.
          </p>
          <div className="meter-bar" style={{ '--level': level } as React.CSSProperties} />
          <p>{said || 'Listening…'}</p>
        </>
      )}
      <div className="row">
        {midi !== undefined && (
          <>
            <button className="btn" onClick={() => lower(midi, 'Not heard.')}>
              It didn’t hear me
            </button>
            <button className="btn ghost" onClick={() => (setSaid(''), setAt(at + 1))}>
              Skip
            </button>
          </>
        )}
        {Object.keys(keyEase).length > 0 && (
          <button className="btn ghost" onClick={() => (store.setSettings({ keyEase: {} }), mic.setEase({}), setSaid('Back to normal.'))}>
            Reset
          </button>
        )}
        <button className="btn primary" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
