// Listening back to a run: the microphone's recording, or the keys played on the synth,
// then one thing to change next time.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../lib/audio/engine';
import { piano, RENDER_RATE } from '../lib/audio/piano';
import { renderTake } from '../lib/audio/render';
import type { Recording } from '../lib/audio/tape';
import { wavOf } from '../lib/audio/wav';
import type { TakeNote } from '../lib/practice/session';
import { dayKey, setFocus, useProgress } from '../lib/store';

/** Plays a take on the synth from now. Returns how long it lasts in ms. */
function playTake(notes: readonly TakeNote[]): number {
  const ctx = audio.ensure();
  const t0 = ctx.currentTime + 0.1;
  for (const n of notes) piano.playNote(n.midi, n.velocity, t0 + n.at / 1000, (n.end - n.at) / 1000);
  return notes.reduce((m, n) => Math.max(m, n.end), 0) + 1200;
}

function download(data: Uint8Array<ArrayBuffer>, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type: 'audio/wav' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ListenBack({ take, recording, id }: { take: TakeNote[]; recording: Recording | null; id: string }) {
  const saved = useProgress().focus[id] ?? '';
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState(false);
  const [text, setText] = useState(saved);
  const player = useRef<HTMLAudioElement | null>(null);
  const timer = useRef(0);
  const wav = useMemo(() => (recording ? wavOf(recording.samples, recording.rate) : null), [recording]);
  const url = useMemo(() => (wav ? URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })) : null), [wav]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  useEffect(() => {
    if (!recording) piano.prepare(take.map((n) => n.midi));
  }, [take, recording]);

  const stop = useCallback(() => {
    player.current?.pause();
    player.current = null;
    window.clearTimeout(timer.current);
    piano.cancelScheduled();
    piano.allOff();
    setPlaying(false);
  }, []);
  useEffect(() => stop, [stop]);

  if (!url && take.length === 0) return null;

  const listen = () => {
    if (playing) return stop();
    setHeard(true);
    setPlaying(true);
    if (url) {
      const a = new Audio(url);
      a.onended = () => setPlaying(false);
      player.current = a;
      void a.play().catch(() => setPlaying(false));
    } else {
      timer.current = window.setTimeout(() => setPlaying(false), playTake(take));
    }
  };
  const save = () => download(wav ?? wavOf(renderTake(take, (m, v) => piano.tone(m, v)), RENDER_RATE), `keyfall-${id}-${dayKey()}.wav`);
  const keep = () => {
    const next = text.trim();
    if (next !== saved) setFocus(id, next);
  };

  return (
    <div className="listen-back">
      <div className="row">
        <button className="btn" onClick={listen}>
          {playing ? 'Stop' : 'Listen back'}
        </button>
        <button className="btn" onClick={save}>
          Save recording
        </button>
      </div>
      {(heard || saved) && (
        <label className="field">
          <span>One thing to change next time</span>
          <input
            className="text-input"
            value={text}
            maxLength={140}
            onChange={(e) => setText(e.target.value)}
            onBlur={keep}
            onKeyDown={(e) => e.key === 'Enter' && keep()}
          />
        </label>
      )}
    </div>
  );
}
