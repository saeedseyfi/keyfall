// Reads each take again against pages with one note changed, so that the key struck there is
// wrong or a written note was never played, and writes how each came out to changed.json
// beside the takes (README.md): node bench/proven/changed.mjs bench/proven/takes
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const load = async (path) => (await runnerImport(fileURLToPath(new URL(`../../src/lib/${path}`, import.meta.url)))).module;
const [{ Ear }, { read }, { scoreOf }] = await Promise.all(['takes/hear.ts', 'takes/judge.ts', 'music/parse.ts'].map(load));

function saved(path) {
  const data = readFileSync(path);
  const parts = {};
  for (let at = 12; at < data.length; ) {
    const size = data.readUInt32LE(at + 4);
    parts[data.toString('latin1', at, at + 4)] = data.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  const text = parts.LIST.toString('latin1');
  const samples = new Int16Array(parts.data.length / 2).map((_, i) => parts.data.readInt16LE(2 * i));
  return { samples, rate: parts['fmt '].readUInt32LE(4), take: JSON.parse(text.slice(text.indexOf('ICMT') + 8).split('\0')[0]) };
}

const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);
/** The next white key up or down. */
function beside(midi, way) {
  do midi += way;
  while (!WHITE.has(midi % 12));
  return midi;
}

/** Every page with one note changed: the note, and the notes of its page. */
function* changes(score) {
  const { notes, measures } = score;
  const free = (midi, start) => !notes.some((n) => n.midi === midi && Math.abs(n.start - start) < 1e-6);
  for (const n of notes) {
    // Written a key lower or higher than it was struck.
    for (const way of [-1, 1]) {
      const other = { ...n, midi: beside(n.midi, way) };
      if (free(other.midi, n.start)) yield { kind: 'wrong', note: other, page: notes.map((m) => (m === n ? other : m)) };
    }
    // A long note written as two, of which the second was never struck: the same key, or the next one.
    if (n.dur < 2) continue;
    const [first, start] = [{ ...n, dur: n.dur / 2 }, n.start + n.dur / 2];
    for (const midi of [n.midi, beside(n.midi, 1)]) {
      const second = { ...first, start, midi };
      if (free(midi, start)) yield { kind: 'missing', note: second, page: [...notes.map((m) => (m === n ? first : m)), second] };
    }
  }
  // A left hand's note under each bar of a tune for the right hand alone.
  if (score.hands.length > 1) return;
  for (const m of measures) {
    const tune = notes.find((n) => n.start >= m.start - 1e-6);
    const under = { ...notes[0], hand: 'L', midi: tune && [0, 4, 7].includes(tune.midi % 12) ? 48 : 55, start: m.start, dur: m.length };
    if (tune) yield { kind: 'missing', note: under, page: [...notes, under] };
  }
}

const folder = process.argv[2];
const takes = [];
for (const file of readdirSync(folder).filter((f) => f.endsWith('.wav'))) {
  const { samples, rate, take } = saved(join(folder, file));
  const score = scoreOf(take.def);
  const ear = new Ear(samples, rate);
  const again = read(ear, score, take.bpm);
  const same = again.notes.every((n, i) => n.verdict === take.reading.notes[i].verdict && Math.abs((n.at ?? 0) - (take.reading.notes[i].at ?? 0)) < 0.002);
  const cases = [];
  for (const { kind, note, page } of changes(score)) {
    const notes = page.sort((a, b) => a.start - b.start || a.midi - b.midi).map((n, id) => (n === note ? Object.assign(note, { id }) : { ...n, id }));
    const { verdict } = read(ear, { ...score, notes }, take.bpm).notes[note.id];
    cases.push({ kind, beat: note.start, midi: note.midi, verdict });
  }
  takes.push({ file, same, cases });
  console.log(`${file}: ${same ? 'read here as on the phone' : 'READ OTHERWISE HERE THAN ON THE PHONE'}, ${cases.length} changed pages`);
}
writeFileSync(join(folder, 'changed.json'), JSON.stringify(takes));
