// Notes fall towards the keyboard: each bar is a note, as wide as its key and as long
// as it lasts. Drawn on a canvas once per frame. The notes can be drawn faintly, so that
// the player reads the sheet above them instead.
import { useRef } from 'react';
import { keyName } from '../lib/music/theory';
import { HIT, MISSED, type PracticeSession } from '../lib/practice/session';
import type { LabelStyle } from '../lib/store';
import { useFrame } from './frame';
import { keyLayout, type KeyLayout } from './geometry';

/** Seconds of music visible above the keyboard. */
const VISIBLE_SECONDS = 3.2;

interface Palette {
  R: string;
  L: string;
  ink: string;
  muted: string;
  line: string;
  bad: string;
}

interface Props {
  session: PracticeSession;
  lo: number;
  hi: number;
  labels: LabelStyle;
  /** Opacity of the notes, 1 for full. */
  fade?: number;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

export function FallingNotes({ session, lo, hi, labels, fade = 1 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const swatches = useRef<HTMLDivElement>(null);
  const cache = useRef<{ layout: KeyLayout | null; palette: Palette | null; frame: number }>({ layout: null, palette: null, frame: 0 });

  useFrame((now) => {
    const c = canvas.current;
    if (!c) return;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const st = cache.current;
    if (!st.layout || st.layout.width !== W || st.layout.lo > lo || st.layout.hi < hi) st.layout = keyLayout(lo, hi, W);
    if (!st.palette || st.frame++ % 30 === 0) {
      const sw = swatches.current?.children;
      const col = (i: number) => (sw?.[i] ? getComputedStyle(sw[i]).color : '#888');
      st.palette = { R: col(0), L: col(1), ink: col(2), muted: col(3), line: col(4), bad: col(5) };
    }
    const kl = st.layout;
    const pal = st.palette;
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    const s = session;
    const score = s.score;
    const pxPerBeat = (H / VISIBLE_SECONDS) * s.secondsPerBeat;
    const pos = s.pos - (s.countingIn ? s.countInLeft : 0);
    const yOf = (beat: number) => H - (beat - pos) * pxPerBeat;

    // Octave guides at every C, lighter at every F.
    g.lineWidth = 1;
    for (const k of kl.keys) {
      if (k.black || (k.midi % 12 !== 0 && k.midi % 12 !== 5)) continue;
      g.strokeStyle = pal.line;
      g.globalAlpha = k.midi % 12 === 0 ? 1 : 0.5;
      g.beginPath();
      g.moveTo(Math.round(k.x) + 0.5, 0);
      g.lineTo(Math.round(k.x) + 0.5, H);
      g.stroke();
    }
    g.globalAlpha = 1;

    // Bar lines with bar numbers.
    g.font = '600 11px "Figtree Variable", system-ui, sans-serif';
    g.textBaseline = 'bottom';
    for (const m of score.measures) {
      const y = yOf(m.start);
      if (y < -1 || y > H + 1) continue;
      g.strokeStyle = pal.line;
      g.beginPath();
      g.moveTo(0, Math.round(y) + 0.5);
      g.lineTo(W, Math.round(y) + 0.5);
      g.stroke();
      if (m.number > 0) {
        g.fillStyle = pal.muted;
        g.fillText(String(m.number), 6, y - 3);
      }
    }

    // Loop edges.
    const loop = s.config.loop;
    if (loop) {
      g.fillStyle = pal.R;
      g.globalAlpha = 0.07;
      const ya = yOf(loop.start);
      const yb = yOf(loop.end);
      g.fillRect(0, Math.max(0, yb), W, Math.min(H, ya) - Math.max(0, yb));
      g.globalAlpha = 1;
    }

    // Notes.
    const pulse = 0.55 + 0.45 * Math.sin(now / 160);
    const step = s.currentStep();
    const waitingIds = s.waiting && step ? new Set(step.ids) : null;
    const top = pos + H / pxPerBeat;
    const notes = score.notes;
    g.textAlign = 'center';
    for (let i = s.lowerBound(pos - 16); i < notes.length; i++) {
      const n = notes[i];
      if (n.start > top) break;
      const y1 = yOf(n.start);
      const y0 = yOf(n.start + n.dur);
      if (y1 < 0 || y0 > H) continue;
      const k = kl.byMidi.get(n.midi);
      if (!k) continue;
      // Notes for the hand the player is not practising are drawn faintly.
      const auto = s.config.mode !== 'listen' && !s.isUser[n.id];
      const status = s.status[n.id];
      const inset = k.black ? 1 : 2;
      const x = k.x + inset;
      const w = k.w - inset * 2;
      const h = Math.max(4, y1 - y0 - 2);
      roundRect(g, x, y0 + 1, w, h, Math.min(7, w / 3));
      g.fillStyle = status === MISSED ? pal.muted : pal[n.hand];
      g.globalAlpha = fade * (auto ? 0.3 : status === MISSED ? 0.55 : status === HIT ? 0.55 : 1);
      g.fill();
      if (k.black && !auto) {
        g.globalAlpha = fade * 0.18;
        g.fillStyle = pal.ink;
        g.fill();
      }
      g.globalAlpha = 1;
      if (waitingIds?.has(n.id)) {
        g.lineWidth = 3;
        g.strokeStyle = pal[n.hand];
        g.globalAlpha = fade * pulse;
        roundRect(g, x - 2, y0 - 1, w + 4, h + 4, Math.min(9, w / 2));
        g.stroke();
        g.globalAlpha = 1;
        g.lineWidth = 1;
      }
      if (labels !== 'none' && h >= 18 && w >= 13 && !auto) {
        g.fillStyle = '#ffffff';
        g.globalAlpha = fade;
        g.font = `700 ${w >= 20 ? 12 : 10}px "Figtree Variable", system-ui, sans-serif`;
        g.fillText(keyName(n.midi, labels, score.keyFifths), x + w / 2, y1 - 4);
        g.globalAlpha = 1;
      }
    }
    g.textAlign = 'start';
  });

  return (
    <div className="falling">
      <canvas ref={canvas} aria-label="Falling notes" role="img" />
      <div ref={swatches} className="swatches" aria-hidden="true">
        <i className="sw-r" />
        <i className="sw-l" />
        <i className="sw-ink" />
        <i className="sw-muted" />
        <i className="sw-line" />
        <i className="sw-bad" />
      </div>
    </div>
  );
}
