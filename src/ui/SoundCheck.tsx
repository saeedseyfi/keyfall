// Done once before the first playing: whether the microphone hears the piano, and how long
// sound takes out of the speaker and back in, which judging against the clicks allows for.
import { useEffect, useRef, useState } from 'react';
import { playSounds } from '../lib/audio/sounds';
import { input } from '../lib/input/hub';
import { mic } from '../lib/input/mic';
import { MOST, roundTrip } from '../lib/input/roundtrip';
import { keyName } from '../lib/music/theory';
import { store, useSettings } from '../lib/store';
import { CheckIcon } from './Icons';

/** Notes the app plays for itself to hear, two octaves above where the player answers. */
const TONES = [84, 88, 91, 88, 84, 91];
const BPM = 110;
const MIDDLE_C = 60;

type Phase = 'ready' | 'playing' | 'unheard' | 'piano' | 'done';

export function SoundCheck({ onDone }: { onDone: () => void }) {
  const [phase, setPhase] = useState<Phase>('ready');
  const [other, setOther] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  const settings = useSettings();
  const timer = useRef(0);
  const stop = useRef<() => void>(() => undefined);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      stop.current();
      mic.hearsApp = false;
      mic.setExpected([]);
    },
    [],
  );

  const listen = () => {
    setPhase('playing');
    const heard: { midi: number; at: number }[] = [];
    mic.hearsApp = true;
    mic.setExpected(TONES);
    stop.current = input.subscribe((e) => {
      if (e.on && e.source === 'mic') heard.push({ midi: e.midi, at: e.time });
    });
    const out = playSounds(
      TONES.map((midi, at) => ({ midi, at, dur: 0.6, velocity: 0.85 })),
      BPM,
      { delay: 0.3 },
    );
    const played = TONES.map((midi, i) => ({ midi, at: out.start + i * out.msPerBeat }));
    timer.current = window.setTimeout(
      () => {
        stop.current();
        mic.hearsApp = false;
        const late = roundTrip(played, heard);
        if (late === null) return setPhase('unheard');
        store.setSettings({ latencyMs: Math.min(250, Math.round(late / 5) * 5) });
        setPhase('piano');
      },
      played[played.length - 1].at + MOST + 250 - performance.now(),
    );
  };

  // The player's middle C ends the check.
  useEffect(() => {
    if (phase !== 'piano') return;
    mic.setExpected([MIDDLE_C]);
    const off = input.subscribe((e) => {
      if (!e.on) return;
      if (e.midi === MIDDLE_C) setPhase('done');
      else if (e.source === 'midi' || e.sure) setOther(e.midi);
    });
    const late = window.setTimeout(() => setSlow(true), 9000);
    return () => {
      off();
      window.clearTimeout(late);
      mic.setExpected([]);
    };
  }, [phase]);

  const finish = () => {
    store.setSettings({ soundChecked: true });
    onDone();
  };

  return (
    <div className="listening sound-check" aria-live="polite">
      {phase === 'ready' && (
        <>
          <h2>A quick sound check</h2>
          <p>Put this device on the music stand and turn its volume up. Keyfall plays six notes and listens for them, to learn how sound travels in your room.</p>
          <div className="row">
            <button className="btn primary" onClick={listen}>
              Start
            </button>
            <button className="btn ghost" onClick={finish}>
              Skip
            </button>
          </div>
        </>
      )}
      {phase === 'playing' && (
        <>
          <h2>Listening…</h2>
          <p>Stay quiet for a moment.</p>
        </>
      )}
      {phase === 'unheard' && (
        <>
          <h2>Keyfall couldn’t hear itself</h2>
          <p>Turn the volume up, switch silent mode off and disconnect headphones. Then try again.</p>
          <div className="row">
            <button className="btn primary" onClick={listen}>
              Try again
            </button>
            <button className="btn" onClick={() => setPhase('piano')}>
              Go on without
            </button>
          </div>
        </>
      )}
      {phase === 'piano' && (
        <>
          <h2>Now play middle C on your piano</h2>
          <p>{other === null ? 'It’s the C nearest the middle, usually below the maker’s name.' : `That was ${keyName(other, 'letters')}${Math.floor(other / 12) - 1}. Middle C is C4.`}</p>
          {slow && (
            <>
              <p className="muted">Not heard yet? Move the device closer to the piano, or raise the sensitivity.</p>
              <label className="field" htmlFor="check-sens">
                Sensitivity
                <input
                  id="check-sens"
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
            </>
          )}
          <button className="btn ghost" onClick={finish}>
            Skip
          </button>
        </>
      )}
      {phase === 'done' && (
        <>
          <h2>
            <CheckIcon /> Keyfall hears your piano
          </h2>
          <button className="btn primary" autoFocus onClick={finish}>
            Carry on
          </button>
        </>
      )}
    </div>
  );
}
