// Plays the app's piano for the player's own key presses and keeps the audio
// settings applied.
import { audio } from './audio/engine';
import { piano } from './audio/piano';
import { input } from './input/hub';
import { markActivity, store } from './store';

let started = false;

export function startSound() {
  if (started) return;
  started = true;
  input.subscribe((e) => {
    markActivity();
    // A microphone hears the instrument itself; MIDI instruments may make their own sound.
    if (e.source === 'mic') return;
    if (e.source === 'midi' && !store.settings.midiSound) return;
    if (e.on) piano.noteOn(e.midi, e.velocity);
    else piano.noteOff(e.midi);
  });
  input.onPedal((down) => piano.setSustain(down));
  const apply = () => {
    audio.setVolume(store.settings.volume);
    audio.setReverb(store.settings.reverb);
  };
  apply();
  store.subscribe(apply);
}
