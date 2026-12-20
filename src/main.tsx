import '@fontsource-variable/figtree';
import '@fontsource-variable/fraunces';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { computerKeys } from './lib/input/keyboard';
import { midi } from './lib/input/midi';
import { pwa } from './lib/pwa';
import { startSound } from './lib/sound';
import { startPracticeClock } from './lib/store';

startSound();
computerKeys.start();
startPracticeClock();
pwa.start();

// Reconnect a MIDI keyboard without asking when the browser already allows it.
if (midi.supported && navigator.permissions) {
  navigator.permissions
    .query({ name: 'midi' as PermissionName })
    .then((p) => {
      if (p.state === 'granted') void midi.start();
    })
    .catch(() => {
      /* this browser can't report MIDI permission; the Connect button still works */
    });
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
