// Shows how the player can play along (MIDI keyboard, microphone, computer keys,
// touch) and connects the first two on request.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { audio } from '../lib/audio/engine';
import { computerKeys } from '../lib/input/keyboard';
import { mic } from '../lib/input/mic';
import { midi } from '../lib/input/midi';
import { store, useSettings } from '../lib/store';
import { CableIcon, CloseIcon, KeysIcon, MicIcon } from './Icons';

function useMidiStatus() {
  return useSyncExternalStore(
    (fn) => midi.subscribe(fn),
    () => midi.status,
  );
}

function useMicState() {
  const [, force] = useState(0);
  useEffect(() => mic.subscribe(() => force((n) => n + 1)), []);
  return mic;
}

/** The note the computer's Z key plays, kept in step with octave changes. */
export function useKeysBase() {
  return useSyncExternalStore(
    (fn) => computerKeys.subscribe(fn),
    () => computerKeys.base,
  );
}

const octaveName = (base: number) => `C${Math.floor(base / 12) - 1}`;

export function InputPanel() {
  const status = useMidiStatus();
  const m = useMicState();
  const settings = useSettings();
  const base = useKeysBase();

  const midiText =
    status.state === 'ready'
      ? status.devices.length
        ? `Connected: ${status.devices.join(', ')}`
        : 'No MIDI keyboard found. Plug one in by USB or Bluetooth.'
      : status.state === 'denied'
        ? 'MIDI access was blocked. Allow it in the browser’s site settings, then try again.'
        : status.state === 'unsupported'
          ? 'This browser can’t reach MIDI devices here. Chrome and Edge can, on a page opened from its own address.'
          : 'Play on a digital piano or keyboard connected to this device.';

  const micText = {
    off: 'Play an acoustic piano and Keyfall listens. Use headphones so the app’s own sound isn’t heard as your playing.',
    starting: 'Asking for the microphone…',
    on: 'Listening.',
    denied: 'Microphone access was blocked. Allow it in the browser’s site settings, then try again.',
    unsupported: 'This page can’t use a microphone. Open Keyfall from its own address to play with an acoustic piano.',
    error: 'The microphone could not be started here. Open Keyfall from its own address to play with an acoustic piano.',
  }[m.state];

  return (
    <div className="inputs">
      <section>
        <h3>
          <CableIcon /> MIDI keyboard
        </h3>
        <p>{midiText}</p>
        {status.state !== 'ready' && status.state !== 'unsupported' && (
          <button
            className="btn"
            onClick={() => {
              audio.ensure();
              void midi.start();
            }}
          >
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
      <section>
        <h3>
          <MicIcon /> Microphone
        </h3>
        <p>{micText}</p>
        {m.state === 'on' ? (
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
            <button className="btn ghost" onClick={() => mic.stop()}>
              Stop listening
            </button>
          </>
        ) : (
          m.state !== 'unsupported' && (
            <button
              className="btn"
              disabled={m.state === 'starting'}
              onClick={() => {
                audio.ensure();
                mic.setSensitivity(settings.micSensitivity);
                void mic.start();
              }}
            >
              Listen with the microphone
            </button>
          )
        )}
      </section>
      <section>
        <h3>
          <KeysIcon /> Computer keys
        </h3>
        <p>
          Z to / play the white keys from {octaveName(base)}, with the row above for the black keys. Q to ] carry on an octave higher.
        </p>
        <div className="row">
          <button className="btn" onClick={() => computerKeys.shift(-12)}>
            Octave down
          </button>
          <button className="btn" onClick={() => computerKeys.shift(12)}>
            Octave up
          </button>
        </div>
      </section>
    </div>
  );
}

function MicMeter() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => mic.subscribe(() => bar.current?.style.setProperty('--level', String(mic.level))), []);
  return <div ref={bar} className="meter-bar" />;
}

/** A button that opens the input panel in a dialog. */
export function InputButton() {
  const status = useMidiStatus();
  const m = useMicState();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const label = status.state === 'ready' && status.devices.length ? 'MIDI' : m.state === 'on' ? 'Mic' : 'Inputs';
  return (
    <>
      <button className={`btn chip ${label !== 'Inputs' ? 'live' : ''}`} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {label === 'Mic' ? <MicIcon /> : label === 'MIDI' ? <CableIcon /> : <KeysIcon />}
        <span>{label === 'Inputs' ? 'How to play' : label === 'Mic' ? 'Listening' : 'MIDI on'}</span>
      </button>
      <dialog ref={dialog} className="sheet-dialog" onClose={() => setOpen(false)} onClick={(e) => e.target === dialog.current && setOpen(false)}>
        <div className="dialog-head">
          <h2>Play along</h2>
          <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <InputPanel />
      </dialog>
    </>
  );
}
