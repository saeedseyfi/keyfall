// Downloads the real recordings the microphone benchmark runs on into bench/data/.
// Run it once with `npm run bench:fetch`. Behind a proxy, set NODE_USE_ENV_PROXY=1.
//
// - MAESTRO v3.0.0 (CC BY-NC-SA 4.0): the first minute of 24 performances on Yamaha
//   Disklaviers at the International Piano-e-Competition, with their MIDI. Read
//   straight out of the 108 GB archive with byte-range requests.
// - University of Iowa Musical Instrument Samples (free to use): single notes of a
//   Steinway model B from C2 to C7, at pp, mf and ff.
// - DEMAND (CC BY 4.0 on its Zenodo record, CC BY-SA 3.0 in its description): five
//   minutes of noise recorded in a living room.
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import zlib from 'node:zlib';

const DATA = new URL('./data/', import.meta.url);
const MAESTRO = 'https://storage.googleapis.com/magentadata/datasets/maestro/v3.0.0/';
const IOWA = 'https://theremin.music.uiowa.edu/sound%20files/MIS/Piano_Other/piano/';
const DEMAND = 'https://zenodo.org/api/records/1227121/files/DLIVING_48k.zip/content';
const SECONDS = 60;
const PIECES = { test: 16, validation: 8 };
const LO = 36;
const HI = 96;
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bytes [start, end] of a URL, retried with backoff. */
async function range(url, start, end) {
  for (let attempt = 0; ; attempt++) {
    try {
      // Zenodo turns away Node's default user agent.
      const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}`, 'User-Agent': 'dataset-fetch/1.0' } });
      if (r.status !== 206 && r.status !== 200) throw new Error(`HTTP ${r.status} for ${url}`);
      const total = Number((r.headers.get('content-range') ?? '').split('/')[1]) || null;
      const body = Buffer.from(await r.arrayBuffer());
      // A server that ignores Range sends the whole file.
      return { body: r.status === 200 ? body.subarray(start, end + 1) : body, total };
    } catch (err) {
      if (attempt >= 4) throw err;
      await sleep(1000 * 2 ** attempt);
    }
  }
}

/** A zip archive read over HTTP, member by member. */
class RemoteZip {
  constructor(url) {
    this.url = url;
  }

  async open() {
    const { total } = await range(this.url, 0, 0);
    const tailLength = Math.min(total, 65558);
    const { body: tail } = await range(this.url, total - tailLength, total - 1);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    let count = tail.readUInt16LE(eocd + 10);
    let size = tail.readUInt32LE(eocd + 12);
    let offset = tail.readUInt32LE(eocd + 16);
    if (offset === 0xffffffff || size === 0xffffffff || count === 0xffff) {
      const locator = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x06, 0x07]), eocd);
      const at = Number(tail.readBigUInt64LE(locator + 8));
      const { body: rec } = await range(this.url, at, at + 55);
      count = Number(rec.readBigUInt64LE(32));
      size = Number(rec.readBigUInt64LE(40));
      offset = Number(rec.readBigUInt64LE(48));
    }
    const { body: cd } = await range(this.url, offset, offset + size - 1);
    this.entries = new Map();
    let p = 0;
    for (let i = 0; i < count; i++) {
      const method = cd.readUInt16LE(p + 10);
      let compressed = cd.readUInt32LE(p + 20);
      let length = cd.readUInt32LE(p + 24);
      const nameLength = cd.readUInt16LE(p + 28);
      const extraLength = cd.readUInt16LE(p + 30);
      const commentLength = cd.readUInt16LE(p + 32);
      let local = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nameLength);
      // ZIP64 sizes and offsets, in this order, for the fields that overflowed.
      for (let e = p + 46 + nameLength; e + 4 <= p + 46 + nameLength + extraLength; ) {
        const id = cd.readUInt16LE(e);
        const len = cd.readUInt16LE(e + 2);
        if (id === 1) {
          let q = e + 4;
          if (length === 0xffffffff) (length = Number(cd.readBigUInt64LE(q))), (q += 8);
          if (compressed === 0xffffffff) (compressed = Number(cd.readBigUInt64LE(q))), (q += 8);
          if (local === 0xffffffff) local = Number(cd.readBigUInt64LE(q));
        }
        e += 4 + len;
      }
      this.entries.set(name, { method, compressed, length, local });
      p += 46 + nameLength + extraLength + commentLength;
    }
    return this;
  }

  /** The first `bytes` bytes of the member whose path ends with `name`, uncompressed; all of it without `bytes`. */
  async read(name, bytes) {
    const path = [...this.entries.keys()].find((n) => n === name || n.endsWith(`/${name}`));
    if (!path) throw new Error(`${name} is not in ${this.url}`);
    const e = this.entries.get(path);
    const { body: head } = await range(this.url, e.local, e.local + 29);
    const start = e.local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    // Deflate shrinks audio a little, so this many compressed bytes always cover `bytes`.
    const want = bytes === undefined ? e.compressed : Math.min(e.compressed, bytes + 65536);
    const { body } = await range(this.url, start, start + want - 1);
    if (e.method === 0) return bytes === undefined ? body : body.subarray(0, bytes);
    const out = zlib.inflateRawSync(body, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
    return bytes === undefined ? out : out.subarray(0, bytes);
  }
}

/** Mono samples from 16-bit PCM WAV bytes, which may be cut short. */
function decodeWav(buf) {
  let p = 12;
  let channels = 0;
  let rate = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      if (buf.readUInt16LE(p + 8) !== 1 || buf.readUInt16LE(p + 22) !== 16) throw new Error('expected 16-bit PCM');
      channels = buf.readUInt16LE(p + 10);
      rate = buf.readUInt32LE(p + 12);
    } else if (id === 'data') {
      const end = Math.min(buf.length, p + 8 + size);
      const frames = Math.floor((end - p - 8) / (2 * channels));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += buf.readInt16LE(p + 8 + (i * channels + c) * 2);
        out[i] = sum / channels / 32768;
      }
      return { rate, samples: out };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('no data chunk');
}

/** Mono samples from 16-bit AIFF bytes, which may be cut short. */
function decodeAiff(buf) {
  let p = 12;
  let channels = 0;
  let rate = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32BE(p + 4);
    if (id === 'COMM') {
      channels = buf.readUInt16BE(p + 8);
      if (buf.readUInt16BE(p + 14) !== 16) throw new Error('expected 16-bit AIFF');
      // 80-bit extended float.
      const exp = buf.readUInt16BE(p + 16) & 0x7fff;
      const mant = Number(buf.readBigUInt64BE(p + 18));
      rate = Math.round(mant * Math.pow(2, exp - 16383 - 63));
    } else if (id === 'SSND') {
      const start = p + 16 + buf.readUInt32BE(p + 8);
      const end = Math.min(buf.length, p + 8 + size);
      const frames = Math.floor((end - start) / (2 * channels));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let sum = 0;
        for (let c = 0; c < channels; c++) sum += buf.readInt16BE(start + (i * channels + c) * 2);
        out[i] = sum / channels / 32768;
      }
      return { rate, samples: out };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('no SSND chunk');
}

function encodeWav(samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), 44 + i * 2);
  }
  return buf;
}

/** Notes from a Standard MIDI File: { midi, on, off, velocity } with times in seconds. */
function parseMidi(buf) {
  if (buf.toString('ascii', 0, 4) !== 'MThd') throw new Error('not a MIDI file');
  const tracks = buf.readUInt16BE(10);
  const division = buf.readUInt16BE(12);
  if (division & 0x8000) throw new Error('SMPTE time is not supported');
  const events = [];
  let p = 8 + buf.readUInt32BE(4);
  for (let t = 0; t < tracks; t++) {
    const end = p + 8 + buf.readUInt32BE(p + 4);
    p += 8;
    let tick = 0;
    let status = 0;
    const vlq = () => {
      let v = 0;
      let b;
      do {
        b = buf[p++];
        v = (v << 7) | (b & 0x7f);
      } while (b & 0x80);
      return v;
    };
    while (p < end) {
      tick += vlq();
      let b = buf[p];
      if (b & 0x80) {
        status = b;
        p++;
      }
      if (status === 0xff) {
        const type = buf[p++];
        const len = vlq();
        if (type === 0x51) events.push({ tick, tempo: buf.readUIntBE(p, 3) });
        p += len;
      } else if (status === 0xf0 || status === 0xf7) {
        p += vlq();
      } else {
        const kind = status & 0xf0;
        const a = buf[p++];
        const b2 = kind === 0xc0 || kind === 0xd0 ? 0 : buf[p++];
        if (kind === 0x90 || kind === 0x80) events.push({ tick, midi: a, velocity: kind === 0x90 ? b2 : 0 });
      }
    }
    p = end;
  }
  // At the same tick: tempo changes, then releases, then presses.
  const rank = (e) => (e.tempo ? 0 : e.velocity === 0 ? 1 : 2);
  events.sort((x, y) => x.tick - y.tick || rank(x) - rank(y));
  let tempo = 500000;
  let lastTick = 0;
  let seconds = 0;
  const open = new Map();
  const notes = [];
  for (const e of events) {
    seconds += ((e.tick - lastTick) * tempo) / division / 1e6;
    lastTick = e.tick;
    if (e.tempo) {
      tempo = e.tempo;
      continue;
    }
    const held = open.get(e.midi);
    if (held) {
      held.off = seconds;
      open.delete(e.midi);
    }
    if (e.velocity > 0) {
      const n = { midi: e.midi, on: seconds, off: seconds, velocity: e.velocity };
      notes.push(n);
      open.set(e.midi, n);
    }
  }
  return notes.sort((a, b) => a.on - b.on || a.midi - b.midi);
}

/** Deterministic shuffle (mulberry32), so the same pieces are picked every time. */
function shuffled(items, seed) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n') row.push(field), rows.push(row), (row = []), (field = '');
    else if (c !== '\r') field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

async function fetchMaestro() {
  const csv = parseCsv(Buffer.from((await range(`${MAESTRO}maestro-v3.0.0.csv`, 0, 10_000_000)).body).toString('utf8'));
  const zip = await new RemoteZip(`${MAESTRO}maestro-v3.0.0.zip`).open();
  const pieces = [];
  for (const [split, count] of Object.entries(PIECES)) {
    const rows = shuffled(
      csv.filter((r) => r.split === split),
      split === 'test' ? 1 : 2,
    ).slice(0, count);
    rows.forEach((r, i) => pieces.push({ split, id: `${split}-${String(i + 1).padStart(2, '0')}`, row: r }));
  }
  await mkdir(new URL('maestro/', DATA), { recursive: true });
  await pool(pieces, 4, async ({ split, id, row }) => {
    const wav = new URL(`maestro/${id}.wav`, DATA);
    const json = new URL(`maestro/${id}.json`, DATA);
    if (existsSync(wav) && existsSync(json)) return;
    const notes = parseMidi(await zip.read(row.midi_filename)).filter((n) => n.on < SECONDS);
    // 48 kHz stereo is the largest format in the set.
    const audio = decodeWav(await zip.read(row.audio_filename, 4096 + SECONDS * 48000 * 4));
    const samples = audio.samples.subarray(0, Math.min(audio.samples.length, SECONDS * audio.rate));
    await writeFile(wav, encodeWav(samples, audio.rate));
    const meta = { split, composer: row.canonical_composer, title: row.canonical_title, year: Number(row.year), audio: row.audio_filename, rate: audio.rate, notes };
    await writeFile(json, JSON.stringify(meta));
    console.log(`MAESTRO ${id}: ${row.canonical_composer}, ${row.canonical_title} (${row.year}), ${notes.length} notes`);
  });
  return pieces.map((p) => p.id);
}

async function fetchIowa() {
  await mkdir(new URL('iowa/', DATA), { recursive: true });
  const jobs = [];
  for (const dyn of ['pp', 'mf', 'ff']) for (let m = LO; m <= HI; m++) jobs.push({ dyn, m });
  const done = [];
  await pool(jobs, 6, async ({ dyn, m }) => {
    const file = new URL(`iowa/${dyn}.${m}.wav`, DATA);
    if (existsSync(file)) return done.push(`${dyn}.${m}`);
    const name = `Piano.${dyn}.${NAMES[m % 12]}${Math.floor(m / 12) - 1}.aiff`;
    let audio;
    try {
      audio = decodeAiff((await range(IOWA + name, 0, 1_800_000)).body);
    } catch (err) {
      return console.warn(`Iowa ${name}: ${err.message}`);
    }
    const s = audio.samples;
    let peak = 0;
    for (const x of s) peak = Math.max(peak, Math.abs(x));
    let onset = 0;
    while (onset < s.length && Math.abs(s[onset]) < 0.1 * peak) onset++;
    // One second of the room before the note, two and a half of the note.
    const from = Math.max(0, onset - audio.rate);
    const clip = s.subarray(from, Math.min(s.length, onset + 2.5 * audio.rate));
    if (onset + 2.5 * audio.rate > s.length) return console.warn(`Iowa ${name}: the note starts too late`);
    await writeFile(file, encodeWav(clip, audio.rate));
    done.push(`${dyn}.${m}`);
  });
  console.log(`Iowa: ${done.length} of ${jobs.length} notes`);
}

async function fetchDemand() {
  const file = new URL('demand-living.wav', DATA);
  if (existsSync(file)) return;
  const zip = await new RemoteZip(DEMAND).open();
  const name = [...zip.entries.keys()].find((n) => /ch01\.wav$/i.test(n));
  const audio = decodeWav(await zip.read(name));
  await writeFile(file, encodeWav(audio.samples, audio.rate));
  console.log(`DEMAND ${name}: ${(audio.samples.length / audio.rate).toFixed(0)} s at ${audio.rate} Hz`);
}

await mkdir(DATA, { recursive: true });
await fetchDemand();
await fetchIowa();
const pieces = await fetchMaestro();
await writeFile(new URL('manifest.json', DATA), JSON.stringify({ seconds: SECONDS, pieces }, null, 2));
console.log('Done.');
