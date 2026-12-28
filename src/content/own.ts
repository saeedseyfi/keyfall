// The player's own pieces, such as those a teacher sets. Each is pasted in as text, kept with
// the progress on this device (lib/store.ts) and found here like the library's.
import { buildScore } from '../lib/music/parse';
import type { SongDef } from '../lib/music/score';

let pieces: readonly SongDef[] = [];

/** Called by the store with the pieces kept, whenever they may have changed. */
export function setOwn(list: readonly SongDef[]) {
  pieces = list;
}

export const ownById = (id: string): SongDef | undefined => pieces.find((p) => p.id === id);
export const isOwnTitle = (title: string): boolean => pieces.some((p) => p.title === title);

/** The same title gives the same id, so a piece pasted again takes the place of the old one and keeps what practice has shown. */
function idOf(title: string): string {
  let h = 5381;
  for (const c of title.toLowerCase()) h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return `own-${h.toString(36)}`;
}

const FIFTHS: Record<string, number> = { F: -1, C: 0, G: 1, D: 2, A: 3, E: 4, B: 5 };
const TIME = /(\d+)\s*\/\s*(\d+)/g;
const DEFAULT_BPM = 80;
/** How a line of notes begins: with a bar line, a mark, a rest or a note. */
const NOTES = /^(?:[|!<>()]|r[whqest.~]?(?:\s|$)|[A-G](?:#|b|n)*-?\d)/;

/** A key signature's name, as the major key that has it. */
function keyName(fifths: number): string {
  const sharps = fifths > 5 ? 1 : fifths < -1 ? -1 : 0;
  return 'FCGDAEB'[fifths - 7 * sharps + 1] + ['b', '', '#'][sharps + 1];
}

/** A piece as text that `readPiece` reads back the same, to send to someone else. */
export function pieceText({ title, time, bpm, key, pickup, rh = [], lh = [] }: SongDef): string {
  const head = [`${time[0]}/${time[1]}`, String(bpm), key !== undefined && `key ${keyName(key)}`, pickup && `upbeat ${pickup}`].filter(Boolean).join(', ');
  const hands = [...[rh].flat().map((notes) => `R: ${notes}`), ...[lh].flat().map((notes) => `L: ${notes}`)];
  return [title, head, ...hands].join('\n');
}

/** A hand's notes, without the words a message goes on with after them. */
function notesOf(part: string): string {
  const lines = part.split('\n').map((l) => l.trim()).filter(Boolean);
  const last = lines.findLastIndex((l) => NOTES.test(l));
  return lines.slice(0, Math.max(1, last + 1)).join(' ').replace(/\s+/g, ' ');
}

/** Whether something is a piece that can be played: from a file it could be anything. */
export function isPiece(p: unknown): p is SongDef {
  const def = p as SongDef | null;
  if (typeof def?.id !== 'string' || typeof def.title !== 'string' || !(def.bpm > 0) || !Array.isArray(def.time)) return false;
  try {
    const { score, errors } = buildScore(def);
    return !errors.length && score.notes.length > 0;
  } catch {
    return false;
  }
}

/**
 * A piece from its text: the title, then the time signature and the tempo, with the key and
 * the length of an upbeat if it has them, then each hand's notes (lib/music/parse.ts) after R:
 * or L:. Line breaks don't matter, as a message can lose them, and words around it are left out.
 *
 *     Au clair de la lune
 *     4/4, 90, key C
 *     R: C4q@1 C4 C4 D4@2 | E4h@3 D4@2 | C4q@1 E4@3 D4@2 D4 | C4w@1
 */
export function readPiece(text: string): { piece: SongDef } | { problem: string } {
  // Messages bring marks of writing direction, hard spaces and curly apostrophes with them.
  const clean = text.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[^\S\n]+/g, ' ');
  const [head, ...parts] = clean.trim().split(/(?:^|\s)([RL]) ?: ?/);
  const hands: Record<string, string[]> = { R: [], L: [] };
  for (let i = 0; i < parts.length; i += 2) hands[parts[i]].push(notesOf(parts[i + 1]));
  if (!parts.length) return { problem: 'No notes found. Put R: before the right hand’s notes, and L: before the left’s.' };

  const time = [...head.matchAll(TIME)].at(-1);
  const before = (time ? head.slice(0, time.index) : head).trim().split('\n');
  const title = (time ? before[before.length - 1] : before[0]).replace(/[\s,;:|]+$/, '');
  if (!title) return { problem: 'It needs a title first.' };
  const rest = time ? head.slice(time.index + time[0].length) : '';
  const key = /\bkey ([A-G])([#b]?) ?(m\b|minor)?/i.exec(rest);
  const upbeat = /\bupbeat (\d+(?:\.\d+)?)/i.exec(rest);
  const bpm = Number(/(?:^|[ ,])(\d{2,3})(?![\d.])/.exec(rest)?.[1] ?? DEFAULT_BPM);
  if (bpm < 20 || bpm > 300) return { problem: `The tempo is ${bpm}. It should be from 20 to 300 beats a minute.` };

  const piece: SongDef = {
    id: idOf(title),
    title,
    composer: 'From your teacher',
    level: 1,
    bpm,
    time: time ? [Number(time[1]), Number(time[2])] : [4, 4],
    ...(key && { key: FIFTHS[key[1].toUpperCase()] + (key[2] === '#' ? 7 : key[2] ? -7 : 0) - (key[3] ? 3 : 0) }),
    ...(upbeat && { pickup: Number(upbeat[1]) }),
    ...(hands.R.length && { rh: hands.R }),
    ...(hands.L.length && { lh: hands.L }),
  };
  const { score, errors, warnings } = buildScore(piece);
  if (errors.length) return { problem: `${errors[0]}.${errors.length > 1 ? ` And ${errors.length - 1} more like it.` : ''}` };
  if (!score.notes.length) return { problem: 'It has no notes.' };
  if (warnings.length) return { problem: 'The hands don’t end together. Is part of the text missing?' };
  return { piece };
}
