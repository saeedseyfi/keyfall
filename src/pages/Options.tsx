import { useRef, useState } from 'react';
import { dayKey, exportState, importState, store, useSettings, type LabelStyle, type ViewChoice } from '../lib/store';
import { InputPanel } from '../ui/InputPanel';
import { InstallPanel } from '../ui/Install';
import { Segmented } from '../ui/Practice';

/** Saves progress and settings to a file, and loads them back from one. */
function CopyPanel() {
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ text: string; saved: string } | null>(null);
  const [message, setMessage] = useState('');

  const save = () => {
    const url = URL.createObjectURL(new Blob([exportState()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `keyfall-${dayKey()}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const set = store.setSettings;

  return (
    <div className="page options">
      <header className="page-head">
        <h1>Options</h1>
      </header>

      <section className="panel">
        <h2>How you play</h2>
        <InputPanel />
        <label className="field" htmlFor="latency">
          <span>
            Timing offset <b>{s.latencyMs} ms</b>
          </span>
          <input id="latency" type="range" min={0} max={250} step={10} value={s.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} />
          <small className="muted">If Play mode marks your notes late while they sound on time, raise this until it stops.</small>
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
        <Segmented<LabelStyle>
          label="Note names"
          value={s.labels}
          onChange={(v) => set({ labels: v })}
          options={[
            { value: 'letters', label: 'C D E' },
            { value: 'solfege', label: 'Do Re Mi' },
            { value: 'none', label: 'Off' },
          ]}
        />
        <span className="field-label">While practising, show</span>
        <Segmented<ViewChoice>
          label="While practising, show"
          value={s.view}
          onChange={(v) => set({ view: v })}
          options={[
            { value: 'both', label: 'Sheet and notes' },
            { value: 'sheet', label: 'Sheet' },
            { value: 'notes', label: 'Notes' },
          ]}
        />
        <label className="check">
          <input type="checkbox" checked={s.lightKeys} onChange={(e) => set({ lightKeys: e.target.checked })} />
          Light up the keys to play
        </label>
        <label className="check">
          <input type="checkbox" checked={s.fadeNotes} onChange={(e) => set({ fadeNotes: e.target.checked })} />
          Fade the falling notes under the sheet as you earn stars on a piece
        </label>
        <label className="check">
          <input type="checkbox" checked={s.fingers} onChange={(e) => set({ fingers: e.target.checked })} />
          Fingering numbers
        </label>
        <label className="check">
          <input type="checkbox" checked={s.keyHints} onChange={(e) => set({ keyHints: e.target.checked })} />
          Computer key letters on the keyboard
        </label>
      </section>

      <section className="panel">
        <h2>Daily goal</h2>
        <Segmented<number>
          label="Minutes a day"
          value={s.dailyGoal}
          onChange={(v) => set({ dailyGoal: v })}
          options={[5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))}
        />
      </section>

      <section className="panel">
        <h2>Progress</h2>
        <p className="muted">Stars, practice time and settings are saved in this browser. Save a copy to keep them safe or to move them to another device.</p>
        <CopyPanel />
        {confirmReset ? (
          <div className="row">
            <button
              className="btn danger"
              onClick={() => {
                store.reset();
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
          SIL Open Font License 1.1. Keyfall is built with React, under the MIT License. The full licence texts come with the app, in its licenses
          folder.
        </p>
      </section>
    </div>
  );
}
