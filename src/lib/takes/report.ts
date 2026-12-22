// What a reading of a take means for the player: where it went wrong, bar by bar, the one
// thing to work on first, and where the music was at each moment of the recording.
import { GOOD, GOOD_SIGHT, breaksAllowed, heldRhythm, runOfTake, touchShare, unevenAllowed, type Run } from '../journey';
import { measureAt } from '../music/parse';
import type { Score } from '../music/score';
import { keyName } from '../music/theory';
import { clickUnit } from '../practice/session';
import type { Reading } from './judge';
import type { Misread, Rhythm } from './rhythm';

export type Sort = 'piece' | 'exercise' | 'technique' | 'sight';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** How one bar went. */
export interface BarReport {
  /** Its place in `score.measures`, and its number. */
  index: number;
  number: number;
  notes: number;
  /** Notes missed or played wrong. */
  slips: number;
  /** Stops before a note of it, and goings back from it. */
  breaks: number;
}

export function barsOf(score: Score, r: Reading): BarReport[] {
  const bars = score.measures.map((m, index) => ({ index, number: m.number, notes: 0, slips: 0, breaks: 0 }));
  const at = (beat: number) => bars[Math.min(bars.length - 1, measureAt(score, beat + 1e-6))];
  for (const n of r.notes) {
    const bar = at(score.notes[n.id].start);
    bar.notes++;
    if (n.verdict === 'missed' || n.verdict === 'wrong') bar.slips++;
  }
  for (const s of r.stops) at(s.beat).breaks++;
  for (const g of r.restarts) at(g.from).breaks++;
  return bars;
}

/** The tempo held over the one asked for. */
export const tempoShare = (r: Reading, bpm: number) => (r.bpm ? r.bpm / bpm : 1);

export function runOf(r: Reading, bpm: number, sort: Sort): Run {
  return runOfTake({ accuracy: r.accuracy, tempo: tempoShare(r, bpm), breaks: r.stops.length + r.restarts.length, touch: r.touch, rhythm: r.rhythm }, sort);
}

/** One thing a good run needs, and how this one did. */
export interface Need {
  text: string;
  need: string;
  met: boolean;
}

/** A tempo in quarter notes a minute as the beats a player counts: dotted quarters in 6/8. */
export const counted = (score: Score, bpm: number) => Math.round(bpm / clickUnit(score.time));

/** A length as a player reads it, in beats of a quarter note. */
const LENGTHS: Record<string, string> = {
  0.25: 'sixteenth notes',
  0.5: 'eighth notes',
  0.75: 'dotted eighth notes',
  1: 'quarter notes',
  1.5: 'dotted quarter notes',
  2: 'half notes',
  3: 'dotted half notes',
  4: 'whole notes',
};

const lengthName = (m: Misread) => (m.written === 'rest' ? 'rests' : (LENGTHS[m.beats] ?? 'tied notes'));

function rhythmNeed(r: Rhythm, sort: Sort): Need {
  const met = heldRhythm(r, sort);
  if (r.misread && !met) return { text: capital(`${lengthName(r.misread)} too ${r.misread.long ? 'long' : 'short'}`), need: 'as long as written', met };
  const allowed = unevenAllowed(r.total, sort);
  return { text: r.off.length ? `${plural(r.off.length, 'note')} early or late` : 'No notes early or late', need: allowed === 1 ? 'one at most' : `${allowed} at most`, met };
}

export function needsOf(score: Score, r: Reading, bpm: number, sort: Sort): Need[] {
  const least = sort === 'sight' ? GOOD_SIGHT : GOOD;
  const breaks = r.stops.length + r.restarts.length;
  const allowed = breaksAllowed(sort);
  const share = touchShare(r.touch);
  const out: Need[] = [
    { text: `${Math.round(r.accuracy * 100)}% of the notes right`, need: `at least ${Math.round(least.accuracy * 100)}%`, met: r.accuracy >= least.accuracy },
    {
      text: breaks === 0 ? 'No stops' : [r.stops.length && plural(r.stops.length, 'stop'), r.restarts.length && `${plural(r.restarts.length, 'step')} back`].filter(Boolean).join(', '),
      need: allowed ? 'one at most' : 'none',
      met: breaks <= allowed,
    },
  ];
  if (r.rhythm) out.splice(1, 0, rhythmNeed(r.rhythm, sort));
  if (r.bpm) out.push({ text: `${counted(score, r.bpm)} beats a minute`, need: `at least ${counted(score, bpm * least.tempo)}`, met: r.bpm >= bpm * least.tempo });
  if (share !== null && sort !== 'sight') out.push({ text: touchLines(r).join(', '), need: `at least ${Math.round(GOOD.touch * 100)}%`, met: share >= GOOD.touch });
  return out;
}

export interface Advice {
  text: string;
  /** Bars to practise alone, by number. */
  bars?: [number, number];
  /** More than one slip there, so to be mended even after a good run. */
  mend?: boolean;
  /** Too new to play through yet, so back to its first steps. */
  learn?: boolean;
}

const list = (items: (string | number)[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

const MARKS = {
  dynamics: 'changes between loud and quiet',
  accents: 'accents',
  staccato: 'staccato notes',
  legato: 'joined notes',
} as const;

const MARK_TIPS = {
  dynamics: 'Exaggerate: play the loud parts louder and the quiet ones quieter than feels natural.',
  accents: 'Drop more arm weight into the accented notes and keep the others light.',
  staccato: 'Let each staccato key come up at once.',
  legato: 'Hold each key until the next one is down.',
} as const;

/** How long a length lasts, as it is counted: 1 to 6 in 6/8, else in beats. */
function counts(score: Score, beats: number): string {
  const [n, unit] = score.time[1] === 8 ? [2 * beats, 'count'] : [beats, 'beat'];
  const parts: Record<string, string> = { 0.25: `a quarter of a ${unit}`, 0.5: `half a ${unit}`, 0.75: `three quarters of a ${unit}`, 1.5: `a ${unit} and a half` };
  return parts[n] ?? plural(n, unit);
}

/** What to do about the rhythm: a length misread all through, or else the bar with the most notes out of time. */
function rhythmAdvice(score: Score, r: Rhythm, once: boolean): Advice | null {
  const barOf = (beat: number) => score.measures[measureAt(score, beat + 1e-6)].number;
  const m = r.misread;
  if (m) {
    const how = m.written === 'rest' ? 'Count on through each rest' : `Each lasts ${counts(score, m.beats)}`;
    return {
      text: `You went on too ${m.long ? 'late' : 'soon'} after the ${lengthName(m)}. ${how}${once ? '' : ': clap the rhythm as you count aloud, then play it'}.`,
      bars: [Math.max(1, barOf(m.at)), Math.max(1, barOf(m.at + m.beats))],
      mend: true,
    };
  }
  const byBar = new Map<number, Rhythm['off']>();
  for (const o of r.off) if (barOf(o.to) > 0) byBar.set(barOf(o.to), [...(byBar.get(barOf(o.to)) ?? []), o]);
  const [worst] = [...byBar].sort((a, b) => b[1].length - a[1].length);
  if (!worst) return null;
  const [bar, off] = worst;
  const at = score.notes.filter((n) => Math.abs(n.start - off[0].to) < 1e-6);
  const which = at.length === 1 ? `the ${keyName(at[0].midi, 'letters', score.keyFifths)}` : 'a chord';
  const what = off.length > 1 ? `${off.length} notes came early or late` : `${which} came ${off[0].took < off[0].to - off[0].from ? 'early' : 'late'}`;
  return {
    text: `Bar ${bar}: ${what}.${once ? '' : ' Clap it as you count aloud, then play it slowly until it’s right three times running.'}`,
    bars: [Math.max(1, barOf(off[0].from)), bar],
    mend: off.length > 1,
  };
}

/**
 * The one thing to work on first. What good pianists do comes first here: find the spot that
 * went wrong exactly, and mend that before playing the whole piece again. A length misread
 * goes before slips, as it would be practised in, and so does an uneven rhythm where the rest
 * was good enough. Music played `once`, in a test or at sight, isn't practised afterwards, so
 * there it only says what to work on, or nothing.
 */
export function adviceFor(score: Score, r: Reading, bpm: number, sort: Sort, once = false): Advice | null {
  const heard = r.notes.filter((n) => n.verdict !== 'missed').length;
  if (heard < 0.25 * r.notes.length) {
    return { text: `Keyfall heard only a few of the notes. Check that it can hear the piano${once ? '' : ', then play the piece again'}.` };
  }
  const name = (midi: number) => keyName(midi, 'letters', score.keyFifths);
  // Says which hand only where both play.
  const hand = (id: number) => (score.hands.length > 1 ? `${score.notes[id].hand === 'R' ? 'right' : 'left'} hand` : null);
  const bars = barsOf(score, r).filter((b) => b.number > 0);
  const slips = r.notes.filter((n) => n.verdict === 'missed' || n.verdict === 'wrong');
  if (r.accuracy < 0.6) return once ? null : { text: `Too much of it is still new to play through. Go back to ${score.hands.length > 1 ? 'one hand at a time' : 'playing it note by note'}, slowly.`, learn: true };
  const breaks = r.stops.length + r.restarts.length;
  const least = sort === 'sight' ? GOOD_SIGHT : GOOD;
  const rhythm = r.rhythm ? rhythmAdvice(score, r.rhythm, once) : null;
  if (rhythm && (r.rhythm!.misread || (!heldRhythm(r.rhythm, sort) && r.accuracy >= least.accuracy && breaks <= breaksAllowed(sort)))) return rhythm;

  if (slips.length) {
    // The same key missed again and again, wherever it is.
    const byKey = new Map<string, typeof slips>();
    for (const s of slips) {
      const n = score.notes[s.id];
      const key = `${n.hand}${n.midi}`;
      byKey.set(key, [...(byKey.get(key) ?? []), s]);
    }
    const [often] = [...byKey.values()].sort((a, b) => b.length - a.length);
    const where = (ids: typeof slips) => [...new Set(ids.map((s) => score.measures[measureAt(score, score.notes[s.id].start)].number))].filter((x) => x > 0);
    if (often.length >= 3 && where(often).length >= 2) {
      const n = score.notes[often[0].id];
      const in_ = where(often).slice(0, 4);
      return {
        text: `The ${n.hand === 'R' ? 'right' : 'left'} hand’s ${name(n.midi)} went wrong ${often.length} times, in bars ${list(in_)}.${once ? '' : ' Find that key without looking before you start.'}`,
        bars: [in_[0], in_[0]],
        mend: true,
      };
    }
    const worst = [...bars].sort((a, b) => b.slips + b.breaks - (a.slips + a.breaks))[0];
    if (worst && worst.slips) {
      const here = slips.filter((s) => measureAt(score, score.notes[s.id].start) === worst.index);
      const wrong = here.find((s) => s.verdict === 'wrong');
      // A slip often starts at the end of the bar before.
      const from = Math.max(1, worst.number - 1);
      const last = bars[bars.length - 1].number;
      const to = Math.min(last, from === worst.number ? worst.number + 1 : worst.number);
      const what = wrong
        ? `${hand(wrong.id) ? `your ${hand(wrong.id)}` : 'you'} played ${name(wrong.played!)} where the music has ${name(score.notes[wrong.id].midi)}`
        : here.length === 1
          ? `the ${hand(here[0].id) ? `${hand(here[0].id)}’s ` : ''}${name(score.notes[here[0].id].midi)} didn’t sound`
          : `${here.length} notes didn’t come out`;
      const others = bars.filter((b) => b.slips && b !== worst).length;
      const mend = `Practise from bar ${from} into it slowly until it’s right three times running${others ? ', then play the whole piece again' : ''}.`;
      return { text: `Bar ${worst.number}: ${what}.${once ? '' : ` ${mend}`}`, bars: [from, to], mend: here.length > 1 };
    }
  }
  if (breaks) {
    const worst = [...bars].sort((a, b) => b.breaks - a.breaks)[0];
    const from = Math.max(1, worst.number - 1);
    const where = breaks === 1 ? ` at bar ${worst.number}` : ` ${plural(breaks, 'time')}`;
    const join = `${breaks === 1 ? 'Start' : `Begin with bar ${worst.number}: start`} in the bar before it and play across the join until it runs.`;
    return { text: `The notes are right, but the music broke off${where}. ${once ? 'Keep the beat going past a slip.' : join}`, bars: [from, worst.number], mend: true };
  }
  const tempo = tempoShare(r, bpm);
  if (tempo < 0.9) {
    const now = counted(score, r.bpm!);
    const asked = counted(score, bpm);
    return { text: once ? `The notes are right, but at ${now} beats a minute rather than ${asked}.` : `The notes are right at ${now} beats a minute. Bring it up to ${asked} a few beats at a time.` };
  }
  const missing = (Object.keys(MARKS) as (keyof typeof MARKS)[])
    .map((k) => ({ k, t: r.touch[k] }))
    .filter(({ t }) => t && t.right < t.total)
    .sort((a, b) => a.t!.right / a.t!.total - b.t!.right / b.t!.total)[0];
  if (missing && missing.t!.right / missing.t!.total < 0.7) {
    return { text: `Only ${missing.t!.right} of ${missing.t!.total} ${MARKS[missing.k]} could be heard. ${MARK_TIPS[missing.k]}` };
  }
  return rhythm ?? (once ? null : { text: 'Nothing to mend. Play something else, then come back to it.' });
}

/** How the marks came out, one line each, for those the piece has. */
export function touchLines(r: Reading): string[] {
  if (touchShare(r.touch) === null) return [];
  return (Object.keys(MARKS) as (keyof typeof MARKS)[]).flatMap((k) => {
    const t = r.touch[k];
    return t ? [`${t.right} of ${t.total} ${MARKS[k]}`] : [];
  });
}

/** Where the music was at each moment: a cursor for listening back. Beats go back where the player did. */
export function beatAt(r: Reading, score: Score, seconds: number): number | null {
  const { chords } = r;
  if (!chords.length || seconds < chords[0].at - 0.05) return null;
  let k = 0;
  while (k + 1 < chords.length && chords[k + 1].at <= seconds) k++;
  const here = chords[k];
  const next = chords[k + 1];
  const spb = 60 / (r.bpm ?? 80);
  // Before a stop or a step back the cursor waits at the end of the chord.
  const to = next && next.beat > here.beat ? next : { beat: Math.min(score.length, here.beat + 1), at: here.at + spb };
  const rate = (to.beat - here.beat) / Math.max(0.05, Math.min(to.at - here.at, 1.8 * (to.beat - here.beat) * spb));
  return Math.min(to.beat, here.beat + Math.max(0, seconds - here.at) * rate);
}
