import { useEffect, useRef, useState } from 'react';
import { audio } from '../lib/audio/engine';
import { click } from '../lib/audio/scheduler';
import { input } from '../lib/input/hub';
import { computerKeys } from '../lib/input/keyboard';
import { describeChord, keyName, midiLabel } from '../lib/music/theory';
import { useSettings } from '../lib/store';
import { MetronomeIcon } from '../ui/Icons';
import { InputButton, useKeysBase } from '../ui/InputPanel';
import { Keyboard } from '../ui/Keyboard';

function useWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** A metronome that schedules its clicks on the audio clock. */
function useMetronome(on: boolean, bpm: number, volume: number) {
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  useEffect(() => {
    if (!on) return;
    const ctx = audio.ensure();
    let next = ctx.currentTime + 0.05;
    let beat = 0;
    const id = window.setInterval(() => {
      while (next < ctx.currentTime + 0.15) {
        click(next, beat % 4 === 0, volume);
        next += 60 / bpmRef.current;
        beat++;
      }
    }, 25);
    return () => window.clearInterval(id);
  }, [on, volume]);
}

export function FreePlay() {
  const settings = useSettings();
  const [held, setHeld] = useState<number[]>(() => input.heldNotes());
  const [pedal, setPedal] = useState(input.pedal);
  const base = useKeysBase();
  const [metro, setMetro] = useState(false);
  const [bpm, setBpm] = useState(90);
  useMetronome(metro, bpm, Math.max(0.3, settings.metronomeVolume));

  useEffect(() => input.subscribe(() => setHeld(input.heldNotes())), []);
  useEffect(() => input.onPedal(setPedal), []);

  const width = useWidth();
  const octaves = width < 560 ? 2 : width < 980 ? 3 : 4;
  const lo = Math.max(21, Math.min(108 - octaves * 12, base - (octaves >= 3 ? 12 : 0)));
  const hi = lo + octaves * 12;

  const chord = describeChord(held);
  const labels = settings.labels === 'none' ? 'letters' : settings.labels;
  const big = held.length === 0 ? null : chord ?? (held.length === 1 ? midiLabel(held[0]) : null);
  const fine = window.matchMedia('(pointer: fine)').matches;

  return (
    <div className="page free">
      <header className="page-head row-head">
        <h1>Free play</h1>
        <InputButton />
      </header>
      <div className="free-display" aria-live="polite">
        <p className="free-big">{big ?? (held.length ? '' : 'Play anything')}</p>
        <p className="free-notes">{held.map((m) => keyName(m, labels)).join(' · ') || '\u00a0'}</p>
        <span className={`chip ${pedal ? 'live' : 'off'}`}>Pedal {pedal ? 'down' : 'up'}</span>
      </div>
      <div className="free-tools">
        <div className="row">
          <button className="btn" onClick={() => computerKeys.shift(-12)}>
            Octave down
          </button>
          <button className="btn" onClick={() => computerKeys.shift(12)}>
            Octave up
          </button>
        </div>
        <div className="row">
          <button className={`icon-btn ${metro ? 'on' : ''}`} aria-pressed={metro} aria-label="Metronome" title="Metronome" onClick={() => setMetro(!metro)}>
            <MetronomeIcon />
          </button>
          <label className="tempo" htmlFor="free-bpm">
            <span>
              <b>{bpm}</b> beats a minute
            </span>
            <input id="free-bpm" type="range" min={40} max={200} step={2} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
          </label>
        </div>
      </div>
      <Keyboard lo={lo} hi={hi} labels={settings.labels} hintBase={settings.keyHints && fine ? base : null} className="free-keys" />
    </div>
  );
}
