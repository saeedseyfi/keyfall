// Whether Keyfall can hear the piano, and the way to let it: everything the player does on
// the piano waits for this.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { audio } from '../lib/audio/engine';
import { mic, type MicState } from '../lib/input/mic';
import { midi } from '../lib/input/midi';
import { store, useSettings } from '../lib/store';
import { CableIcon, MicIcon } from './Icons';
import { SoundCheck } from './SoundCheck';

export function useMidiStatus() {
  return useSyncExternalStore(
    (fn) => midi.subscribe(fn),
    () => midi.status,
  );
}

export function useMicState(): MicState {
  return useSyncExternalStore(
    (fn) => mic.subscribe(fn),
    () => mic.state,
  );
}

export function startMic() {
  audio.ensure();
  mic.setSensitivity(store.settings.micSensitivity);
  mic.setEase(store.settings.keyEase);
  void mic.start();
}

export function startMidi() {
  audio.ensure();
  void midi.start();
}

export const MIC_TEXT: Record<MicState, string> = {
  off: 'Put this device on the music stand and Keyfall listens to your piano. The sound stays on the device.',
  starting: 'Asking for the microphone…',
  on: 'Listening.',
  denied: 'Microphone access was blocked. Allow it in the browser’s site settings, then try again.',
  blocked: 'The page that embeds Keyfall doesn’t allow the microphone. Open Keyfall at its own web address.',
  insecure: 'The microphone needs Keyfall to be opened from a secure (https) address.',
  unsupported: 'This browser can’t use the microphone. Current versions of Chrome, Edge, Firefox and Safari can.',
  error: 'The microphone could not be started. Check that one is connected and that no other app is using it.',
};

export const canAskMic = (s: MicState) => s === 'off' || s === 'starting' || s === 'denied' || s === 'error';

/** True while a MIDI keyboard is connected or the microphone listens. */
export function useHears(): boolean {
  const status = useMidiStatus();
  const state = useMicState();
  return state === 'on' || (status.state === 'ready' && status.devices.length > 0);
}

/** True once the piano is heard and the sound check is behind the player, so that keys can start things and answer. */
export function useListens(): boolean {
  const hears = useHears();
  const status = useMidiStatus();
  const { soundChecked } = useSettings();
  return hears && (soundChecked || (status.state === 'ready' && status.devices.length > 0));
}

/** Starts the microphone by itself where the player has let it listen before and the browser still allows it. */
export function useAutoListen(on = true) {
  const hears = useHears();
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!on || tried || hears || mic.state !== 'off' || !store.settings.listen) return;
    setTried(true);
    startMic();
  }, [on, tried, hears]);
}

/** Shows its children once Keyfall can hear the piano, and how to get there until then: the microphone or a cable, and one sound check. */
export function Listening({ children }: { children: ReactNode }) {
  const hears = useHears();
  const listens = useListens();
  const state = useMicState();
  const status = useMidiStatus();
  useAutoListen();
  if (hears) return listens ? <>{children}</> : <SoundCheck onDone={() => undefined} />;
  return (
    <div className="listening">
      <MicIcon />
      <h2>Let Keyfall hear your piano</h2>
      <p>{MIC_TEXT[state]}</p>
      <div className="row">
        {canAskMic(state) && (
          <button
            className="btn primary"
            disabled={state === 'starting'}
            onClick={() => {
              store.setSettings({ listen: true });
              startMic();
            }}
          >
            Listen with the microphone
          </button>
        )}
        {(status.state === 'idle' || status.state === 'denied') && (
          <button className="btn" onClick={startMidi}>
            <CableIcon /> Connect by MIDI
          </button>
        )}
      </div>
      {status.state === 'ready' && status.devices.length === 0 && <p className="muted">No MIDI keyboard found. Plug one in by USB or Bluetooth.</p>}
    </div>
  );
}
