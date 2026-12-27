// Turns a Score into positioned drawing items for a time-proportional grand staff:
// x grows linearly with time so the sheet can scroll smoothly under a fixed cursor.
import { measureAt } from '../music/parse';
import type { Hand, Measure, Score, ScoreNote, ScoreRest } from '../music/score';
import { diatonicIndex, keyAlterations } from '../music/theory';
import { ENGRAVING, GLYPHS, type GlyphName } from './glyphs';

const EPS = 1e-6;

export type NoteValue = 'w' | 'h' | 'q' | 'e' | 's' | 't';

export interface Segment {
  start: number;
  dur: number;
  value: NoteValue;
  dots: number;
}

const VALUES: { d: number; value: NoteValue; dots: number }[] = [
  { d: 4, value: 'w', dots: 0 },
  { d: 3, value: 'h', dots: 1 },
  { d: 2, value: 'h', dots: 0 },
  { d: 1.5, value: 'q', dots: 1 },
  { d: 1, value: 'q', dots: 0 },
  { d: 0.75, value: 'e', dots: 1 },
  { d: 0.5, value: 'e', dots: 0 },
  { d: 0.375, value: 's', dots: 1 },
  { d: 0.25, value: 's', dots: 0 },
  { d: 0.125, value: 't', dots: 0 },
];

/**
 * Splits a duration into written values, breaking at bar lines. Pieces are joined by ties.
 * A length that no single value can show, starting off the beat, first fills up to the beat.
 */
export function splitDuration(start: number, dur: number, measures: Measure[], beat = 1): Segment[] {
  const out: Segment[] = [];
  let t = start;
  let left = dur;
  while (left > EPS) {
    const mi = measureAt({ measures } as Score, t);
    const m = measures[mi];
    const barEnd = m ? m.start + m.length : t + left;
    let chunk = Math.min(left, Math.max(barEnd - t, 0.125));
    left -= chunk;
    // A pickup bar is the end of a full bar, so its beats count back from the bar line.
    const full = m && mi === 0 && measures.length > 1 && m.length < measures[1].length - EPS ? measures[1].length : (m?.length ?? chunk);
    const origin = barEnd - full;
    const single = VALUES.some((v) => Math.abs(v.d - chunk) < EPS);
    while (chunk > EPS) {
      let span = chunk;
      const off = (((t - origin) % beat) + beat) % beat;
      if (!single && off > EPS && beat - off > EPS && chunk > beat - off + EPS) span = beat - off;
      chunk -= span;
      while (span > EPS) {
        const v = VALUES.find((x) => x.d <= span + EPS) ?? VALUES[VALUES.length - 1];
        const d = Math.min(v.d, span);
        out.push({ start: t, dur: d, value: v.value, dots: v.dots });
        t += d;
        span -= d;
        if (span > EPS && span < 0.125 - EPS) {
          // Leftovers too short to write (should not happen with standard values).
          out[out.length - 1].dur += span;
          t += span;
          span = 0;
        }
      }
    }
  }
  return out;
}

/** Beat length that eighths and sixteenths are beamed within. */
export function beamUnit(time: [number, number]): number {
  return time[1] === 8 ? 1.5 : 1;
}

// Staff geometry ------------------------------------------------------------------

export type Clef = 'treble' | 'bass';

/** Diatonic index of the bottom staff line: E4 for treble, G2 for bass. */
const BOTTOM_LINE: Record<Clef, number> = { treble: 30, bass: 18 };

/** Staff position: 0 = bottom line, 8 = top line, odd numbers are spaces. */
export function staffPos(n: Pick<ScoreNote, 'spelling'>, clef: Clef): number {
  return diatonicIndex(n.spelling) - BOTTOM_LINE[clef];
}

export function keySignaturePositions(fifths: number, clef: Clef): number[] {
  const treble = fifths >= 0 ? [8, 5, 9, 6, 3, 7, 4] : [4, 7, 3, 6, 2, 5, 1];
  const shift = clef === 'bass' ? -2 : 0;
  return treble.slice(0, Math.abs(fifths)).map((p) => p + shift);
}

// Drawing items -------------------------------------------------------------------

export type Item =
  | { t: 'glyph'; name: GlyphName; x: number; y: number; scale?: number; note?: number; cls?: string }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; note?: number; cls?: string }
  | { t: 'beam'; x1: number; y1: number; x2: number; y2: number; h: number; cls?: string }
  | { t: 'tie'; x1: number; x2: number; y: number; y2?: number; /** Control point of the curve, for a slur that must clear the notes under it. */ cy?: number; dir: 1 | -1; note?: number }
  | { t: 'text'; x: number; y: number; text: string; cls: string; note?: number };

export interface StaffLayout {
  hand: Hand;
  clef: Clef;
  /** y of the top and bottom lines. */
  top: number;
  bottom: number;
}

export interface SheetLayout {
  sp: number;
  /** x of any beat. */
  xOf: (beat: number) => number;
  /** Pixels to a beat where they are all alike, as they are unless the sheet is set for a page. */
  pxPerBeat: number;
  /** x of beat 0. */
  x0: number;
  width: number;
  height: number;
  headerWidth: number;
  staves: StaffLayout[];
  items: Item[];
  header: Item[];
  /** Notehead centre x for each note id. */
  noteX: number[];
}

export interface LayoutOptions {
  height: number;
  showFingers?: boolean;
  /** Which hands get a staff. Defaults to the hands present in the score. */
  hands?: Hand[];
  /** Staff space in pixels; the height then follows from it. */
  sp?: number;
  /** Sets the score as a system of a page, spaced as in print rather than by time. */
  page?: {
    /** Width to fill in pixels; without one the music takes its natural width. */
    width?: number;
    /** The first system writes the time signature, and the last ends in a double bar. */
    first: boolean;
    last: boolean;
  };
}

interface ChordSeg {
  hand: Hand;
  voice: number;
  notes: ScoreNote[];
  seg: Segment;
  /** First segment of the note (draw accidentals, fingering). */
  first: boolean;
  /** Tied into the next segment. */
  tieNext: boolean;
  stemUp: boolean;
  beam: number;
  /** Stem tip y, filled in for beamed groups. */
  tipY?: number;
}

/** Standard stem length in staff spaces. */
const STEM = 3.5;
/** From one finger number of a chord to the next. */
const FINGER = 1.25;

/** Staff spaces from a bar line to the beat after it, and when that beat opens with an accidental. */
export const BAR_GAP = 1.15;
const BAR_GAP_ACCIDENTAL = 2.2;
/** From the thin to the thick line of a final double bar. */
const FINAL_BAR = 0.6;

/** Ids of the notes that need a sharp, flat or natural written before them. */
function accidentalsOf(score: Score): Set<number> {
  const key = keyAlterations(score.keyFifths);
  const inBar = new Map<string, number>();
  const out = new Set<number>();
  let bar = -1;
  for (const n of score.notes) {
    const m = measureAt(score, n.start);
    if (m !== bar) {
      inBar.clear();
      bar = m;
    }
    const line = `${n.hand}${n.spelling.step}${n.spelling.octave}`;
    if ((inBar.get(line) ?? key[n.spelling.step]) === n.spelling.alter) continue;
    inBar.set(line, n.spelling.alter);
    out.add(n.id);
  }
  return out;
}

/** Room for a quarter note in print, in staff spaces. A note twice as long gets 1.4 times the room. */
const QUARTER_ROOM = 3;
const roomFor = (beats: number) => QUARTER_ROOM * 1.4 ** Math.log2(beats);
/** The least space between one note and the next, or a note and a bar line. */
const APART = 0.45;

/** How far what starts on a beat reaches to each side of it, in staff spaces. */
interface Reach {
  hand: Hand;
  start: number;
  left: number;
  right: number;
}

function reachesOf(segs: ChordSeg[], score: Score, accidentals: Set<number>): Reach[] {
  const HEAD = 0.6;
  const out: Reach[] = segs.map((cs) => {
    const { value, dots, start } = cs.seg;
    const ps = cs.notes.map((n) => staffPos(n, cs.hand === 'R' ? 'treble' : 'bass')).sort((a, b) => a - b);
    // Notes a step apart stand on both sides of the stem, and accidentals near each other in columns.
    const second = ps.some((p, i) => i > 0 && p - ps[i - 1] === 1) ? 1.1 : 0;
    const signs = cs.first ? cs.notes.filter((n) => accidentals.has(n.id)).length : 0;
    const flag = cs.beam < 0 && cs.stemUp && (value === 'e' || value === 's' || value === 't') ? 1 : 0;
    return {
      hand: cs.hand,
      start,
      left: HEAD + (signs ? 0.15 + 1.1 * signs : 0) + (cs.stemUp ? 0 : second),
      right: (value === 'w' ? 0.85 : HEAD) + Math.max(flag, dots ? 0.75 : 0) + (cs.stemUp ? second : 0),
    };
  });
  for (const r of score.rests) for (const seg of splitDuration(r.start, r.dur, score.measures, beamUnit(score.time))) out.push({ hand: r.hand, start: seg.start, left: HEAD, right: HEAD + (seg.dots ? 0.6 : 0) });
  return out;
}

/** Spaces music as print does: more room for longer notes, though less than in proportion, and nothing touching. `bars` maps the beats bar lines stand before to their distance. Returns the place of a beat in staff spaces from the first. */
function printed(reaches: Reach[], bars: Map<number, number>, length: number): (beat: number) => number {
  const beats: number[] = [];
  for (const b of [0, length, ...bars.keys(), ...reaches.map((r) => r.start)].sort((a, c) => a - c)) if (!beats.length || b - beats[beats.length - 1] > EPS) beats.push(b);
  const xs = [0];
  const at = (beat: number) => xs[beats.findIndex((b) => Math.abs(b - beat) < EPS)];
  const last = new Map<Hand, { start: number; right: number }>();
  beats.forEach((beat, i) => {
    const here = reaches.filter((r) => Math.abs(r.start - beat) < EPS);
    if (i) {
      const bar = [...bars].find(([b]) => Math.abs(b - beat) < EPS)?.[1];
      let x = xs[i - 1] + roomFor(beat - beats[i - 1]);
      for (const [hand, before] of last) {
        const edge = at(before.start) + before.right + APART;
        if (bar !== undefined) x = Math.max(x, edge + bar);
        for (const r of here) if (r.hand === hand) x = Math.max(x, edge + r.left);
      }
      xs.push(x);
    }
    for (const r of here) last.set(r.hand, { start: beat, right: Math.max(r.right, last.get(r.hand)?.start === beat ? last.get(r.hand)!.right : 0) });
  });
  return (beat) => {
    const i = Math.max(1, beats.findIndex((b) => b >= beat - EPS));
    const [a, b] = beat > length ? [beats.length - 2, beats.length - 1] : [i - 1, i];
    return xs[a] + ((beat - beats[a]) / (beats[b] - beats[a])) * (xs[b] - xs[a]);
  };
}

export function layoutSheet(score: Score, opts: LayoutOptions): SheetLayout {
  const hands = opts.hands ?? (score.hands.length ? score.hands : (['R'] as Hand[]));
  const clefOf = (h: Hand): Clef => (h === 'R' ? 'treble' : 'bass');

  // Vertical extent in staff positions, so ledger lines and fingering fit.
  const extent = hands.map((h) => {
    const ps = score.notes.filter((n) => n.hand === h).map((n) => staffPos(n, clefOf(h)));
    return { hi: Math.max(8, ...ps), lo: Math.min(0, ...ps) };
  });

  // Chord segments per hand and voice.
  const unit = beamUnit(score.time);
  const segs: ChordSeg[] = [];
  const groups = new Map<string, ScoreNote[]>();
  for (const n of score.notes) {
    if (!hands.includes(n.hand)) continue;
    const key = `${n.hand}|${n.voice}|${n.start}|${n.dur}`;
    const g = groups.get(key);
    if (g) g.push(n);
    else groups.set(key, [n]);
  }
  for (const notes of groups.values()) {
    const n0 = notes[0];
    const parts = splitDuration(n0.start, n0.dur, score.measures, unit);
    parts.forEach((seg, i) => {
      segs.push({ hand: n0.hand, voice: n0.voice, notes, seg, first: i === 0, tieNext: i < parts.length - 1, stemUp: true, beam: -1 });
    });
  }
  segs.sort((a, b) => a.seg.start - b.seg.start);

  // Stem directions and beam groups.
  const multiVoice = (h: Hand) => score.voices[h] > 1;
  const posOf = (cs: ChordSeg) => cs.notes.map((n) => staffPos(n, clefOf(cs.hand)));
  const naturalUp = (ps: number[]) => {
    const hi = Math.max(...ps) - 4;
    const lo = 4 - Math.min(...ps);
    return hi === lo ? ps.reduce((a, b) => a + b, 0) / ps.length < 4 : lo > hi;
  };
  let beamId = 0;
  for (const h of hands) {
    for (let v = 0; v < Math.max(1, score.voices[h]); v++) {
      const line = segs.filter((s) => s.hand === h && s.voice === v);
      let run: ChordSeg[] = [];
      const flush = () => {
        if (run.length >= 2) {
          const id = beamId++;
          const ps = run.flatMap(posOf);
          const up = multiVoice(h) ? v === 0 : naturalUp(ps);
          for (const s of run) {
            s.beam = id;
            s.stemUp = up;
          }
        }
        run = [];
      };
      let prevEnd = -1;
      let prevGroup = '';
      for (const s of line) {
        const beamable = s.seg.value === 'e' || s.seg.value === 's' || s.seg.value === 't';
        const m = score.measures[measureAt(score, s.seg.start)];
        const group = `${m.index}:${Math.floor((s.seg.start - m.start) / unit + EPS)}`;
        if (!beamable || Math.abs(s.seg.start - prevEnd) > EPS || group !== prevGroup) flush();
        if (beamable) run.push(s);
        prevEnd = s.seg.start + s.seg.dur;
        prevGroup = group;
        if (s.beam < 0) s.stemUp = multiVoice(h) ? v === 0 : naturalUp(posOf(s));
      }
      flush();
    }
  }

  /** How far from the staff the `k`th finger number of a chord stands, in staff spaces: above the treble staff and below the bass, past the stem. */
  const fingerAt = (cs: ChordSeg, k: number) => {
    const over = clefOf(cs.hand) === 'treble';
    const ps = posOf(cs);
    const past = over ? (Math.max(...ps) - 8) / 2 : -Math.min(...ps) / 2;
    return Math.max(0, past + (cs.seg.value !== 'w' && cs.stemUp === over ? STEM : 1)) + (over ? 1 : 2) + k * FINGER;
  };
  const fingered = (cs: ChordSeg) => (opts.showFingers && cs.first ? cs.notes.filter((n) => n.finger).sort((a, b) => a.midi - b.midi) : []);
  const reach = (h: Hand) => Math.max(0, ...segs.map((cs) => (cs.hand === h && fingered(cs).length ? fingerAt(cs, fingered(cs).length - 1) : 0)));
  const fingerRoom = opts.showFingers ? 2.4 : 0;
  const above = (p: number) => Math.max(0, p - 8) / 2;
  const below = (p: number) => Math.max(0, -p) / 2;
  // Dynamics and hairpins sit in a band below each staff that has them.
  const DYN_ROOM = 2.6;
  const dynRoom = hands.map((h) => (score.marks.some((mk) => mk.hand === h && (mk.t === 'dyn' ? mk.at >= 0 : mk.t === 'hairpin' && mk.to > mk.from)) ? DYN_ROOM : 0));
  // Slurs under low notes need room of their own, and the band goes under them and the bass fingering.
  const slurRoom = hands.map((h) => (score.marks.some((mk) => mk.t === 'slur' && mk.hand === h && mk.to > mk.from) ? 1.5 : 0));
  const low = hands.length - 1;
  const underBass = Math.max(fingerRoom, reach('L') - 1.7 - below(extent[low].lo) + (dynRoom[low] || slurRoom[low] ? 0.6 : 0));
  const dynBand = hands.map((h, i) => below(extent[i].lo) + (h === 'L' ? underBass : 0) + slurRoom[i] + 2);

  // Heights in staff spaces.
  const topSpace = 2.6 + above(extent[0].hi) + (hands[0] === 'R' ? Math.max(fingerRoom, reach('R') + 0.2 - above(extent[0].hi)) : 0);
  let gap = 0;
  if (hands.length === 2) gap = Math.max(5, 2.5 + below(extent[0].lo) + above(extent[1].hi) + fingerRoom) + dynRoom[0] + slurRoom[0];
  const last = extent[extent.length - 1];
  const bottomSpace = 2 + below(last.lo) + (hands[hands.length - 1] === 'L' ? underBass : 0) + dynRoom[hands.length - 1] + slurRoom[hands.length - 1];
  const totalSp = topSpace + 4 * hands.length + gap + bottomSpace;
  const sp = opts.sp ?? Math.max(5, Math.min(13, opts.height / totalSp));

  const staves: StaffLayout[] = [];
  let y = topSpace * sp;
  hands.forEach((h, i) => {
    staves.push({ hand: h, clef: clefOf(h), top: y, bottom: y + 4 * sp });
    y += 4 * sp + (i === 0 ? gap * sp : 0);
  });
  const staffOf = (h: Hand) => staves.find((s) => s.hand === h);
  const posY = (st: StaffLayout, p: number) => st.bottom - (p * sp) / 2;

  // Header: clef, key signature, time signature.
  const keyCount = Math.abs(score.keyFifths);
  const [num, den] = score.time;
  const digitsWidth = (n: number) => String(n).split('').reduce((w, d) => w + GLYPHS[`timeSig${d}` as GlyphName].w, 0);
  const page = opts.page;
  const meter = !page || page.first;
  const timeW = meter ? Math.max(digitsWidth(num), digitsWidth(den)) : -1;
  // A grand staff opens with a brace and a system line.
  const grand = hands.length === 2;
  const systemH = grand ? 8 * sp + gap * sp : 4 * sp;
  const braceScale = systemH / ((GLYPHS.brace.box[3] - GLYPHS.brace.box[1]) * sp);
  const braceW = GLYPHS.brace.w * braceScale * sp;
  const lineX = 0.2 * sp + braceW + 0.25 * sp;
  const clefX = grand ? lineX + 0.7 * sp : 0.6 * sp;
  const headerWidth = clefX + (GLYPHS.gClef.w + 0.8 + keyCount * 1.05 + 0.6 + timeW + 1.4) * sp;
  const x0 = headerWidth + 1.5 * sp;

  // Horizontal places: in proportion to time, on a scale set by the shortest note, or as in print.
  const accidentals = accidentalsOf(score);
  const barGap = new Map(score.measures.slice(1).map((m) => [m.start, score.notes.some((n) => accidentals.has(n.id) && Math.abs(n.start - m.start) < EPS) ? BAR_GAP_ACCIDENTAL : BAR_GAP]));
  let pxPerBeat = Math.max(6.5, 3 / Math.min(1, ...score.notes.map((n) => n.dur))) * sp;
  let xOf = (beat: number) => x0 + beat * pxPerBeat;
  if (page) {
    const place = printed(reachesOf(segs, score, accidentals), new Map([...barGap, [score.length, page.last ? BAR_GAP + FINAL_BAR : BAR_GAP]]), score.length);
    // Stretched to the end of the line, unless there is too little music to fill it.
    const natural = place(score.length) * sp;
    const fill = page.width ? (page.width - x0 + BAR_GAP * sp - 1) / natural : 1;
    const k = (fill > 2 ? 1.2 : fill) * sp;
    xOf = (beat) => x0 + place(beat) * k;
    pxPerBeat = (natural * k) / sp / score.length;
  }
  // The staff lines end at the last bar line.
  const endX = xOf(score.length) + (page ? -BAR_GAP : 1.2) * sp;
  const width = page ? endX : endX + 1.8 * sp;

  const header: Item[] = [];
  const items: Item[] = [];
  const lineW = ENGRAVING.staffLineThickness * sp;

  for (const st of staves) {
    // Staff lines run under the header and the music.
    for (let i = 0; i < 5; i++) {
      const ly = st.top + i * sp;
      items.push({ t: 'line', x1: 0, y1: ly, x2: endX, y2: ly, w: lineW, cls: 'staff' });
      header.push({ t: 'line', x1: 0, y1: ly, x2: headerWidth, y2: ly, w: lineW, cls: 'staff' });
    }
    for (const out of [header, items]) {
      let hx = clefX;
      out.push({ t: 'glyph', name: st.clef === 'treble' ? 'gClef' : 'fClef', x: hx, y: posY(st, st.clef === 'treble' ? 2 : 6) });
      hx += GLYPHS.gClef.w * sp + 0.8 * sp;
      const sym: GlyphName = score.keyFifths >= 0 ? 'accidentalSharp' : 'accidentalFlat';
      for (const p of keySignaturePositions(score.keyFifths, st.clef)) {
        out.push({ t: 'glyph', name: sym, x: hx, y: posY(st, p) });
        hx += 1.05 * sp;
      }
      hx += 0.6 * sp;
      if (out === items && meter) {
        const drawDigits = (n: number, p: number) => {
          let dx = hx + (timeW - digitsWidth(n)) * sp * 0.5;
          for (const d of String(n)) {
            const name = `timeSig${d}` as GlyphName;
            out.push({ t: 'glyph', name, x: dx, y: posY(st, p) });
            dx += GLYPHS[name].w * sp;
          }
        };
        drawDigits(num, 6);
        drawDigits(den, 2);
      }
    }
  }
  if (grand) {
    for (const out of [header, items]) {
      out.push({ t: 'glyph', name: 'brace', x: 0.2 * sp, y: staves[1].bottom, scale: braceScale });
      out.push({ t: 'line', x1: lineX, y1: staves[0].top, x2: lineX, y2: staves[1].bottom, w: ENGRAVING.thinBarlineThickness * sp, cls: 'bar' });
    }
  }

  // Bar lines and numbers.
  const sysTop = staves[0].top;
  const sysBottom = staves[staves.length - 1].bottom;
  const barW = ENGRAVING.thinBarlineThickness * sp;
  score.measures.forEach((m, i) => {
    if (i > 0) {
      const bx = xOf(m.start) - barGap.get(m.start)! * sp;
      items.push({ t: 'line', x1: bx, y1: sysTop, x2: bx, y2: sysBottom, w: barW, cls: 'bar' });
    }
    if (m.number > 0) {
      // In the free band at the top of the sheet, above ledger lines and fingering.
      items.push({ t: 'text', x: xOf(m.start) - BAR_GAP * sp, y: 1.3 * sp, text: String(m.number), cls: 'mnum' });
    }
  });
  if (page && !page.last) {
    items.push({ t: 'line', x1: endX, y1: sysTop, x2: endX, y2: sysBottom, w: barW, cls: 'bar' });
  } else {
    const thin = endX - FINAL_BAR * sp;
    items.push({ t: 'line', x1: thin, y1: sysTop, x2: thin, y2: sysBottom, w: barW, cls: 'bar' });
    items.push({ t: 'line', x1: endX, y1: sysTop, x2: endX, y2: sysBottom, w: ENGRAVING.thickBarlineThickness * sp, cls: 'bar' });
  }

  // Beam geometry: one straight beam per group.
  const headW = GLYPHS.noteheadBlack.w * sp;
  const stemW = ENGRAVING.stemThickness * sp;
  const stemX = (cs: ChordSeg) => {
    const cx = xOf(cs.seg.start);
    return cs.stemUp ? cx + headW / 2 - stemW / 2 : cx - headW / 2 + stemW / 2;
  };
  const beams = new Map<number, ChordSeg[]>();
  for (const s of segs) if (s.beam >= 0) beams.set(s.beam, [...(beams.get(s.beam) ?? []), s]);
  for (const group of beams.values()) {
    const st = staffOf(group[0].hand)!;
    const up = group[0].stemUp;
    const levels = Math.max(...group.map((s) => (s.seg.value === 'e' ? 1 : s.seg.value === 's' ? 2 : 3)));
    const len = (STEM + (levels - 1) * 0.5) * sp;
    const ideal = group.map((s) => {
      const ps = posOf(s);
      const end = up ? posY(st, Math.max(...ps)) - len : posY(st, Math.min(...ps)) + len;
      const mid = posY(st, 4);
      return up ? Math.min(end, mid) : Math.max(end, mid);
    });
    const xs = group.map(stemX);
    const first = ideal[0];
    const lastY = ideal[ideal.length - 1];
    const maxRise = sp;
    let slope = (lastY - first) / Math.max(1, xs[xs.length - 1] - xs[0]);
    const rise = slope * (xs[xs.length - 1] - xs[0]);
    if (Math.abs(rise) > maxRise) slope = (Math.sign(rise) * maxRise) / Math.max(1, xs[xs.length - 1] - xs[0]);
    // Shift the beam so every stem reaches its ideal length.
    let offset = 0;
    group.forEach((_, i) => {
      const yAt = first + slope * (xs[i] - xs[0]);
      const need = up ? ideal[i] - yAt : yAt - ideal[i];
      if (need < offset) offset = need;
    });
    group.forEach((s, i) => {
      const yAt = first + slope * (xs[i] - xs[0]) + (up ? offset : -offset);
      s.tipY = yAt;
    });
    const bh = ENGRAVING.beamThickness * sp;
    const dir = up ? 1 : -1;
    const x1 = xs[0] - stemW / 2;
    const x2 = xs[xs.length - 1] + stemW / 2;
    items.push({ t: 'beam', x1, y1: group[0].tipY!, x2, y2: group[group.length - 1].tipY!, h: bh * dir });
    // Secondary beams for sixteenths.
    const step = (ENGRAVING.beamThickness + ENGRAVING.beamSpacing) * sp * dir;
    const yLine = (x: number) => group[0].tipY! + ((group[group.length - 1].tipY! - group[0].tipY!) * (x - x1)) / Math.max(1, x2 - x1);
    let i = 0;
    while (i < group.length) {
      if (group[i].seg.value === 'e') {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < group.length && group[j + 1].seg.value !== 'e') j++;
      let bx1 = xs[i] - stemW / 2;
      let bx2 = xs[j] + stemW / 2;
      if (i === j) {
        const stub = 1.1 * sp;
        if (i > 0) bx1 = bx2 - stub;
        else bx2 = bx1 + stub;
      }
      items.push({ t: 'beam', x1: bx1, y1: yLine(bx1) + step, x2: bx2, y2: yLine(bx2) + step, h: bh * dir });
      i = j + 1;
    }
  }

  // Notes.
  const noteX: number[] = new Array(score.notes.length).fill(0);
  const ledgerExt = ENGRAVING.legerLineExtension * sp;
  const ledgerW = ENGRAVING.legerLineThickness * sp;

  const headY: number[] = [];
  const stemUpOf: boolean[] = [];
  for (const cs of segs) {
    const st = staffOf(cs.hand)!;
    const cx = xOf(cs.seg.start);
    const sorted = [...cs.notes].sort((a, b) => staffPos(a, st.clef) - staffPos(b, st.clef));
    const ps = sorted.map((n) => staffPos(n, st.clef));
    const value = cs.seg.value;
    const head: GlyphName = value === 'w' ? 'noteheadWhole' : value === 'h' ? 'noteheadHalf' : 'noteheadBlack';
    const hw = GLYPHS[head].w * sp;
    const left = cx - hw / 2;

    // Seconds in a chord sit on the other side of the stem.
    const flipped = new Array(sorted.length).fill(false);
    if (cs.stemUp || value === 'w') {
      for (let i = 1; i < ps.length; i++) if (ps[i] - ps[i - 1] === 1 && !flipped[i - 1]) flipped[i] = true;
    } else {
      for (let i = ps.length - 2; i >= 0; i--) if (ps[i + 1] - ps[i] === 1 && !flipped[i + 1]) flipped[i] = true;
    }
    const shift = cs.stemUp || value === 'w' ? hw - stemW : -(hw - stemW);

    sorted.forEach((n, i) => {
      const p = ps[i];
      const hx = left + (flipped[i] ? shift : 0);
      const hy = posY(st, p);
      if (cs.first) {
        noteX[n.id] = hx + hw / 2;
        headY[n.id] = hy;
        stemUpOf[n.id] = cs.stemUp;
      }
      items.push({ t: 'glyph', name: head, x: hx, y: hy, note: n.id });
      // Ledger lines.
      for (let lp = -2; lp >= p; lp -= 2) {
        const ly = posY(st, lp);
        items.push({ t: 'line', x1: hx - ledgerExt, y1: ly, x2: hx + hw + ledgerExt, y2: ly, w: ledgerW, note: n.id, cls: 'ledger' });
      }
      for (let lp = 10; lp <= p; lp += 2) {
        const ly = posY(st, lp);
        items.push({ t: 'line', x1: hx - ledgerExt, y1: ly, x2: hx + hw + ledgerExt, y2: ly, w: ledgerW, note: n.id, cls: 'ledger' });
      }
      // Augmentation dots sit in a space.
      if (cs.seg.dots) {
        const dp = p % 2 === 0 ? p + 1 : p;
        const dotX = left + hw + (flipped.some(Boolean) && cs.stemUp ? hw : 0) + 0.35 * sp;
        items.push({ t: 'glyph', name: 'augmentationDot', x: dotX, y: posY(st, dp), note: n.id });
      }
      // Ties to the next segment.
      if (cs.tieNext) {
        const nextX = xOf(cs.seg.start + cs.seg.dur) - hw / 2;
        const dir: 1 | -1 = cs.stemUp ? 1 : -1;
        items.push({ t: 'tie', x1: hx + hw + 0.15 * sp, x2: nextX - 0.15 * sp, y: hy + dir * 0.55 * sp, dir, note: n.id });
      }
    });

    // Accidentals, stacked leftwards when they would collide.
    if (cs.first) {
      const placed: { p: number; col: number }[] = [];
      for (let i = sorted.length - 1; i >= 0; i--) {
        const n = sorted[i];
        if (!accidentals.has(n.id)) continue;
        const name: GlyphName =
          n.spelling.alter === 1
            ? 'accidentalSharp'
            : n.spelling.alter === -1
              ? 'accidentalFlat'
              : n.spelling.alter === 2
                ? 'accidentalDoubleSharp'
                : n.spelling.alter === -2
                  ? 'accidentalDoubleFlat'
                  : 'accidentalNatural';
        let col = 0;
        while (placed.some((q) => q.col === col && Math.abs(q.p - ps[i]) < 6)) col++;
        placed.push({ p: ps[i], col });
        const flippedLeft = !cs.stemUp && flipped.some(Boolean) ? hw - stemW : 0;
        const ax = left - flippedLeft - (GLYPHS[name].w + 0.25 + col * 1.1) * sp;
        items.push({ t: 'glyph', name, x: ax, y: posY(st, ps[i]), note: n.id });
      }
    }

    // Stem, flag.
    if (value !== 'w') {
      const sx = stemX(cs);
      const topP = ps[ps.length - 1];
      const botP = ps[0];
      let y1: number;
      let y2: number;
      if (cs.stemUp) {
        y1 = posY(st, botP) - 0.168 * sp;
        y2 = cs.tipY ?? Math.min(posY(st, topP) - STEM * sp, posY(st, 4));
      } else {
        y1 = posY(st, topP) + 0.168 * sp;
        y2 = cs.tipY ?? Math.max(posY(st, botP) + STEM * sp, posY(st, 4));
      }
      items.push({ t: 'line', x1: sx, y1, x2: sx, y2, w: stemW, note: sorted[0].id, cls: 'stem' });
      if (cs.beam < 0 && (value === 'e' || value === 's' || value === 't')) {
        const name: GlyphName = cs.stemUp ? (value === 'e' ? 'flag8thUp' : 'flag16thUp') : value === 'e' ? 'flag8thDown' : 'flag16thDown';
        items.push({ t: 'glyph', name, x: sx - stemW / 2, y: y2, note: sorted[0].id });
      }
    }

    // Fingering: above the treble staff, below the bass staff, stacked like the notes, the highest one's on top.
    const numbers = fingered(cs);
    numbers.forEach((n, k) => {
      const y = st.clef === 'treble' ? st.top - fingerAt(cs, k) * sp : st.bottom + fingerAt(cs, numbers.length - 1 - k) * sp;
      items.push({ t: 'text', x: cx, y, text: String(n.finger), cls: 'finger', note: n.id });
    });
  }

  // Staccato dots and accents, on the notehead side of the chord, away from the stem.
  const chords = new Map<string, ScoreNote[]>();
  for (const n of score.notes) {
    if (headY[n.id] === undefined) continue;
    const key = `${n.hand}${n.voice}@${n.start}`;
    chords.set(key, [...(chords.get(key) ?? []), n]);
  }
  for (const group of chords.values()) {
    const staccato = group.some((n) => n.staccato);
    const accent = group.some((n) => n.accent);
    if (!staccato && !accent) continue;
    const down = stemUpOf[group[0].id];
    const dir = down ? 1 : -1;
    const edge = (down ? Math.max : Math.min)(...group.map((n) => headY[n.id]));
    const cx = noteX[group[0].id];
    let y = edge + dir * 1.1 * sp;
    if (staccato) {
      const w = GLYPHS.augmentationDot.w * sp;
      items.push({ t: 'glyph', name: 'augmentationDot', x: cx - w / 2, y, note: group[0].id, cls: 'artic' });
      y += dir * 0.9 * sp;
    }
    if (accent) {
      const a = 0.6 * sp;
      const h = 0.32 * sp;
      const yc = y + dir * 0.2 * sp;
      items.push({ t: 'line', x1: cx - a, y1: yc - h, x2: cx + a, y2: yc, w: 0.12 * sp, note: group[0].id, cls: 'artic' });
      items.push({ t: 'line', x1: cx + a, y1: yc, x2: cx - a, y2: yc + h, w: 0.12 * sp, note: group[0].id, cls: 'artic' });
    }
  }

  // Slurs from the first note under them to the last, curving away from the stems.
  score.marks.forEach((mk, k) => {
    if (mk.t !== 'slur') return;
    const under = score.notes.filter((n) => n.slur === k && headY[n.id] !== undefined);
    if (under.length < 2) return;
    const first = under[0];
    const lastNote = under[under.length - 1];
    if (lastNote.start - first.start < EPS) return;
    const dir: 1 | -1 = stemUpOf[first.id] ? 1 : -1;
    const outer = (list: ScoreNote[]) => (dir > 0 ? Math.max : Math.min)(...list.map((n) => headY[n.id]));
    const y1 = outer(under.filter((n) => n.start === first.start)) + dir * 1.2 * sp;
    const y2 = outer(under.filter((n) => n.start === lastNote.start)) + dir * 1.2 * sp;
    const x1 = noteX[first.id];
    const x2 = noteX[lastNote.id];
    // The lowest control point (or highest, above the notes) that keeps the curve clear of every note under it.
    let cy = (y1 + y2) / 2 + dir * Math.min(1.5 * sp, 0.08 * (x2 - x1));
    for (const n of under) {
      const t = (noteX[n.id] - x1) / (x2 - x1);
      if (t <= 0.02 || t >= 0.98) continue;
      const need = headY[n.id] + dir * 1.6 * sp;
      const c = (need - (1 - t) ** 2 * y1 - t ** 2 * y2) / (2 * t * (1 - t));
      cy = dir > 0 ? Math.max(cy, c) : Math.min(cy, c);
    }
    items.push({ t: 'tie', x1, x2, y: y1, y2, cy, dir, note: first.id });
  });

  // Dynamics and hairpins in the band below their staff.
  for (const mk of score.marks) {
    if (mk.t === 'slur') continue;
    const i = hands.indexOf(mk.hand);
    const st = staffOf(mk.hand);
    if (i < 0 || !st) continue;
    const band = st.bottom + dynBand[i] * sp;
    if (mk.t === 'dyn') {
      if (mk.at >= 0) items.push({ t: 'text', x: xOf(mk.at) - 0.6 * sp, y: band + 1.2 * sp, text: mk.text, cls: 'dyn' });
      continue;
    }
    if (mk.to <= mk.from) continue;
    // A hairpin starts after a dynamic on its first beat and stops short of the next.
    const xa = xOf(mk.from) + (score.marks.some((d) => d.t === 'dyn' && d.hand === mk.hand && Math.abs(d.at - mk.from) < EPS) ? 1.6 * sp : 0);
    const xb = xOf(mk.to) - 1.4 * sp;
    if (xb - xa < sp) continue;
    const yc = band + 0.8 * sp;
    const open = 0.5 * sp;
    const [narrow, wide] = mk.kind === 'cresc' ? [xa, xb] : [xb, xa];
    for (const s of [-1, 1]) items.push({ t: 'line', x1: narrow, y1: yc, x2: wide, y2: yc + s * open, w: 0.1 * sp, cls: 'hairpin' });
  }

  // Rests.
  for (const r of score.rests) {
    const st = staffOf(r.hand);
    if (!st) continue;
    layoutRest(r, st, score, items, { sp, xOf, posY, multi: multiVoice(r.hand) });
  }

  return { sp, xOf, pxPerBeat, x0, width, height: y + bottomSpace * sp, headerWidth, staves, items, header, noteX };
}

function layoutRest(
  r: ScoreRest,
  st: StaffLayout,
  score: Score,
  items: Item[],
  g: { sp: number; xOf: (b: number) => number; posY: (st: StaffLayout, p: number) => number; multi: boolean },
) {
  const { sp, xOf, posY } = g;
  // With two voices on a staff, the upper voice's rests go above the other voice's
  // notes and the lower voice's rests below them.
  const others = g.multi
    ? score.notes
        .filter((n) => n.hand === r.hand && n.voice !== r.voice && n.start < r.start + r.dur - EPS && n.start + n.dur > r.start + EPS)
        .map((n) => staffPos(n, st.clef))
    : [];
  const place = (name: GlyphName, base: number) => {
    if (!g.multi) return base;
    // Glyph boxes run downwards: [x0, top, x1, bottom] in staff spaces from the origin.
    const [, top, , bottom] = GLYPHS[name].box;
    if (r.voice === 0) return Math.max(base + 4, others.length ? Math.ceil(Math.max(...others) + 1.2 + 2 * bottom) : -Infinity);
    return Math.min(base - 4, others.length ? Math.floor(Math.min(...others) - 1.2 + 2 * top) : Infinity);
  };
  const m = score.measures[measureAt(score, r.start)];
  if (m && Math.abs(r.start - m.start) < EPS && Math.abs(r.dur - m.length) < EPS && m.length >= 2) {
    const cx = (xOf(m.start) + xOf(m.start + m.length)) / 2 - BAR_GAP * sp;
    items.push({ t: 'glyph', name: 'restWhole', x: cx - (GLYPHS.restWhole.w * sp) / 2, y: posY(st, place('restWhole', 6)) });
    return;
  }
  for (const seg of splitDuration(r.start, r.dur, score.measures, beamUnit(score.time))) {
    const name: GlyphName =
      seg.value === 'w' ? 'restWhole' : seg.value === 'h' ? 'restHalf' : seg.value === 'q' ? 'restQuarter' : seg.value === 'e' ? 'rest8th' : 'rest16th';
    const p = place(name, seg.value === 'w' ? 6 : 4);
    const x = xOf(seg.start) - (GLYPHS[name].w * sp) / 2;
    items.push({ t: 'glyph', name, x, y: posY(st, p) });
    if (seg.dots) items.push({ t: 'glyph', name: 'augmentationDot', x: x + GLYPHS[name].w * sp + 0.3 * sp, y: posY(st, p % 2 === 0 ? p + 1 : p) });
  }
}
