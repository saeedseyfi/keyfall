import { useRef, useState } from 'react';
import type { Naming } from '../lib/music/theory';
import { importState, store, useSettings } from '../lib/store';
import { clearRecordings } from '../lib/takes/library';
import { saveCopy } from '../ui/copy';
import { InputPanel } from '../ui/InputPanel';
import { InstallPanel } from '../ui/Install';
import { useMicState } from '../ui/Listening';
import { Segmented } from '../ui/Segmented';
import { NoteTuning } from '../ui/NoteTuning';
import { SoundCheck } from '../ui/SoundCheck';

/** Saves progress and settings to a file, and loads them back from one. */
function CopyPanel() {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ text: string; saved: string } | null>(null);
  const [message, setMessage] = useState('');

  const save = () => {
    saveCopy();
    setMessage('');
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    let saved = '';
    try {
      const at = JSON.parse(text)?.saved;
      if (typeof at === 'string') saved = new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
      /* importState reports it */
    }
    setPending({ text, saved });
    setMessage('');
  };

  return (
    <>
      <div className="row">
        <button className="btn" onClick={save}>
          Save a copy
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          Load a copy
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {pending && (
        <div className="confirm">
          <p>Replace everything here with the copy{pending.saved ? ` saved on ${pending.saved}` : ''}?</p>
          <div className="row">
            <button
              className="btn danger"
              onClick={() => {
                setMessage(importState(pending.text) ? 'Loaded.' : 'That file isn’t a Keyfall copy. Nothing changed.');
                setPending(null);
              }}
            >
              Replace
            </button>
            <button className="btn ghost" onClick={() => setPending(null)}>
              Keep what’s here
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
    </>
  );
}

export function Options() {
  const s = useSettings();
  const [confirmReset, setConfirmReset] = useState(false);
  const [checking, setChecking] = useState(false);
  const [tuning, setTuning] = useState(false);
  const listening = useMicState() === 'on';
  const set = store.setSettings;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Options</h1>
      </header>

      <section className="panel">
        <h2>Your piano</h2>
        <InputPanel />
        {listening && !checking && (
          <button className="btn" onClick={() => setChecking(true)}>
            Sound check
          </button>
        )}
        {listening && checking && <SoundCheck onDone={() => setChecking(false)} />}
        {listening && !checking && !tuning && (
          <button className="btn" onClick={() => setTuning(true)}>
            Tune note recognition
          </button>
        )}
        {listening && tuning && <NoteTuning onDone={() => setTuning(false)} />}
        <label className="field" htmlFor="latency">
          <span>
            Timing offset <b>{s.latencyMs} ms</b>
          </span>
          <input id="latency" type="range" min={0} max={250} step={10} value={s.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} />
          <small className="muted">The sound check sets it. If notes played on time still count as late, raise it.</small>
        </label>
      </section>

      <section className="panel">
        <h2>Sound</h2>
        <label className="field" htmlFor="volume">
          <span>
            Volume <b>{Math.round(s.volume * 100)}%</b>
          </span>
          <input id="volume" type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => set({ volume: Number(e.target.value) })} />
        </label>
        <label className="field" htmlFor="metro-volume">
          <span>
            Metronome volume <b>{Math.round(s.metronomeVolume * 100)}%</b>
          </span>
          <input
            id="metro-volume"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={s.metronomeVolume}
            onChange={(e) => set({ metronomeVolume: Number(e.target.value) })}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={s.reverb} onChange={(e) => set({ reverb: e.target.checked })} />
          Room sound
        </label>
      </section>

      <section className="panel">
        <h2>Display</h2>
        <span className="field-label">Note names</span>
        <Segmented<Naming>
          label="Note names"
          value={s.names}
          onChange={(v) => set({ names: v })}
          options={[
            { value: 'letters', label: 'C D E' },
            { value: 'solfege', label: 'Do Re Mi' },
          ]}
        />
        <label className="check">
          <input type="checkbox" checked={s.labels} onChange={(e) => set({ labels: e.target.checked })} />
          Names on the keys
        </label>
        <label className="check">
          <input type="checkbox" checked={s.fingers} onChange={(e) => set({ fingers: e.target.checked })} />
          Fingering numbers
        </label>
      </section>

      <section className="panel">
        <h2>Daily practice</h2>
        <span className="field-label">Minutes a day</span>
        <Segmented<number>
          label="Minutes a day"
          value={s.dailyGoal}
          onChange={(v) => set({ dailyGoal: v })}
          // With the goal kept from an earlier version, which offered others.
          options={[...new Set([10, 20, 30, 45, s.dailyGoal])].sort((a, b) => a - b).map((m) => ({ value: m, label: `${m} min` }))}
        />
        <label className="check">
          <input type="checkbox" checked={s.film} onChange={(e) => set({ film: e.target.checked })} />
          Film and check my hands and posture every few days
        </label>
        <label className="check">
          <input type="checkbox" checked={s.goOn} onChange={(e) => set({ goOn: e.target.checked })} />
          Go on by itself after a moment
        </label>
        <small className="muted">So that your hands can stay on the piano. Without it, any key on the piano still goes on.</small>
      </section>

      <section className="panel">
        <h2>Progress</h2>
        <p className="muted">
          What you have learned, your practice time and settings are saved in this browser. Save a copy to keep them safe or to move them to another device.
          Recordings stay on this device.
        </p>
        <CopyPanel />
        {confirmReset ? (
          <div className="row">
            <button
              className="btn danger"
              onClick={() => {
                store.reset();
                void clearRecordings();
                setConfirmReset(false);
              }}
            >
              Erase everything
            </button>
            <button className="btn ghost" onClick={() => setConfirmReset(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmReset(true)}>
            Reset progress
          </button>
        )}
      </section>

      <InstallPanel />

      <section className="panel">
        <h2>About</h2>
        <p className="muted">The songs are public-domain melodies in Keyfall’s own arrangements.</p>
        <p className="muted">
          The music symbols come from Bravura, a font by Steinberg Media Technologies. The type is Fraunces and Figtree. All three fonts are under the
          SIL Open Font License 1.1. Keyfall is built with React, under the MIT License, and finds your hands and posture on video with MediaPipe,
          under the Apache License 2.0. The full licence texts come with the app, in its licenses folder.
        </p>
      </section>
    </div>
  );
}
