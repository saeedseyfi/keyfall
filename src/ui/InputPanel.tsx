// How Keyfall hears the piano: through the microphone or a MIDI cable.
import { useEffect, useRef, useState } from 'react';
import { mic } from '../lib/input/mic';
import { store, useSettings } from '../lib/store';
import { CableIcon, CloseIcon, MicIcon } from './Icons';
import { MIC_TEXT, canAskMic, startMic, startMidi, useMicState, useMidiStatus } from './Listening';

export function InputPanel() {
  const status = useMidiStatus();
  const state = useMicState();
  const settings = useSettings();

  const midiText =
    status.state === 'ready'
      ? status.devices.length
        ? `Connected: ${status.devices.join(', ')}`
        : 'No MIDI keyboard found. Plug one in by USB or Bluetooth.'
      : status.state === 'denied'
        ? 'MIDI access was blocked. Allow it in the browser’s site settings, then try again.'
        : status.state === 'blocked'
          ? 'The page that embeds Keyfall doesn’t allow MIDI. Open Keyfall at its own web address to connect a keyboard.'
          : status.state === 'insecure'
            ? 'MIDI needs Keyfall to be opened from a secure (https) address.'
            : status.state === 'unsupported'
              ? 'This browser can’t connect to MIDI devices. Chrome and Edge can.'
              : 'A digital piano on a USB or Bluetooth connection tells Keyfall each key exactly, and how hard you play it.';

  return (
    <div className="inputs">
      <section>
        <h3>
          <MicIcon /> Microphone
        </h3>
        <p>{MIC_TEXT[state]}</p>
        {state === 'on' ? (
          <>
            <div className="meter" aria-hidden="true">
              <MicMeter />
            </div>
            <label className="field" htmlFor="mic-sens">
              Sensitivity
              <input
                id="mic-sens"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.micSensitivity}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  store.setSettings({ micSensitivity: v });
                  mic.setSensitivity(v);
                }}
              />
            </label>
            <button
              className="btn ghost"
              onClick={() => {
                store.setSettings({ listen: false });
                mic.stop();
              }}
            >
              Stop listening
            </button>
          </>
        ) : (
          canAskMic(state) && (
            <button
              className="btn"
              disabled={state === 'starting'}
              onClick={() => {
                store.setSettings({ listen: true });
                startMic();
              }}
            >
              Listen with the microphone
            </button>
          )
        )}
      </section>
      <section>
        <h3>
          <CableIcon /> MIDI
        </h3>
        <p>{midiText}</p>
        {(status.state === 'idle' || status.state === 'denied') && (
          <button className="btn" onClick={startMidi}>
            Connect MIDI
          </button>
        )}
        {status.state === 'ready' && (
          <label className="check">
            <input type="checkbox" id="midi-sound" checked={settings.midiSound} onChange={(e) => store.setSettings({ midiSound: e.target.checked })} />
            Play Keyfall’s piano sound
          </label>
        )}
      </section>
    </div>
  );
}

function MicMeter() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => mic.subscribe(() => bar.current?.style.setProperty('--level', String(mic.level))), []);
  return <div ref={bar} className="meter-bar" />;
}

/** Says how Keyfall is hearing the piano, and opens the panel to change it. */
export function InputButton() {
  const status = useMidiStatus();
  const state = useMicState();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const live = status.state === 'ready' && status.devices.length ? 'MIDI on' : state === 'on' ? 'Listening' : null;
  return (
    <>
      <button className={`btn chip ${live ? 'live' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {live === 'MIDI on' ? <CableIcon /> : <MicIcon />}
        <span>{live ?? 'Not listening'}</span>
      </button>
      <dialog ref={dialog} className="sheet-dialog" onClose={() => setOpen(false)} onClick={(e) => e.target === dialog.current && setOpen(false)}>
        <div className="dialog-head">
          <h2>Your piano</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <InputPanel />
      </dialog>
    </>
  );
}
