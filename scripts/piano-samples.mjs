// Makes Keyfall's piano sound from recordings of a real piano: the Steinway model B of the
// University of Iowa Musical Instrument Samples, which are free for any project. It takes
// every third key from C1 to C8 at pp, mf and ff, cuts each note from just before its attack,
// fades it out, measures its pitch and loudness, and writes it to public/piano/ as MP3.
// src/lib/audio/samples.ts gets each note's tuning correction and gain.
//
// Needs ffmpeg. Downloads go to bench/data/iowa-piano/, which git ignores. Behind a proxy,
// set NODE_USE_ENV_PROXY=1. `--measure` prints the measurements and writes nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const IOWA = 'https://theremin.music.uiowa.edu/sound%20files/MIS/Piano_Other/piano/';
const CACHE = new URL('../bench/data/iowa-piano/', import.meta.url);
const OUT = new URL('../public/piano/', import.meta.url);
const TABLE = new URL('../src/lib/audio/samples.ts', import.meta.url);
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LAYERS = ['pp', 'mf', 'ff'];
/** The velocity each dynamic stands for (DYNAMIC_LEVEL in src/lib/music/score.ts) and its level in dB, a narrower range than the recordings' so pp stays audible. */
const LEVELS = { pp: { velocity: 0.3, db: -9 }, mf: { velocity: 0.66, db: 0 }, ff: { velocity: 0.92, db: 6 } };
const KEYS = Array.from({ length: 29 }, (_, i) => 24 + 3 * i);
const RATE = 44100;
const MEASURE = process.argv.includes('--measure');

/** Seconds kept of each note: low notes ring longest. */
const lengthOf = (m) => (m < 48 ? 8 : m < 72 ? 6.5 : m < 84 ? 5 : m < 96 ? 4 : 3);
/** The tuning each key is set to, in cents: equal temperament up to C6, then the stretch of the recorded piano's treble, smoothed. */
const targetOf = (m) => 0.07 * Math.max(0, m - 84) ** 2;
/** Level in dB beside the dynamic's: the top two octaves a little softer, as the ear is most sensitive there. */
const tiltOf = (m) => -0.2 * Math.max(0, m - 84);

const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const nameOf = (m) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Decodes any audio file ffmpeg reads to mono float samples at RATE. */
function decode(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], {
    maxBuffer: 1 << 28,
  });
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/** The recording of a key at a dynamic, from the cache or the Iowa site. */
async function recording(dyn, m) {
  const cached = new URL(`${dyn}.${m}.f32`, CACHE);
  if (!existsSync(cached)) {
    const res = await fetch(`${IOWA}Piano.${dyn}.${nameOf(m)}.aiff`, { headers: { Range: 'bytes=0-4000000', 'User-Agent': 'dataset-fetch/1.0' } });
    if (!res.ok) throw new Error(`${dyn} ${nameOf(m)}: HTTP ${res.status}`);
    const tmp = join(tmpdir(), `keyfall-${dyn}-${m}.aiff`);
    writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    const s = decode(tmp);
    rmSync(tmp);
    writeFileSync(cached, Buffer.from(s.buffer, s.byteOffset, s.byteLength));
  }
  const raw = readFileSync(cached);
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
}

/** Where the attack starts: 4 ms before the first sample above a tenth of the peak. */
function onsetOf(s) {
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  let i = 0;
  while (i < s.length && Math.abs(s[i]) < 0.1 * peak) i++;
  return Math.max(0, i - Math.round(0.004 * RATE));
}

/** Squared difference between the signal at `at` and itself `tau` samples later, over `w` samples. */
function diff(s, at, tau, w) {
  let sum = 0;
  for (let i = 0; i < w; i++) {
    const v = s[at + i] - s[at + i + tau];
    sum += v * v;
  }
  return sum;
}

/** The lag between `lo` and `hi` where the difference is least, refined between samples; null at the edge. */
function leastLag(s, at, lo, hi, w) {
  let best = Infinity;
  let tau = lo;
  for (let t = lo; t <= hi; t++) {
    const v = diff(s, at, t, w);
    if (v < best) [best, tau] = [v, t];
  }
  if (tau === lo || tau === hi) return null;
  const a = diff(s, at, tau - 1, w);
  const c = diff(s, at, tau + 1, w);
  const den = a - 2 * best + c;
  return tau + (den > 0 ? (a - c) / (2 * den) : 0);
}

/**
 * The period of the tone in samples at `at`, where the signal best matches itself shifted
 * (as YIN and tuners measure it), within half a semitone of the expected period. Short
 * periods are then measured again over several cycles, for precision.
 */
function periodAt(s, at, expected) {
  const P = RATE / expected;
  const w = Math.max(2048, Math.round(3 * P));
  if (at + w + 2 * P + 4 > s.length) return null;
  const p = leastLag(s, at, Math.floor(P / 1.03), Math.ceil(P * 1.03) + 1, w);
  if (p === null) return null;
  const cycles = Math.max(1, Math.round(300 / p));
  if (cycles === 1) return p;
  const q = leastLag(s, at, Math.floor(cycles * p - 0.3 * p), Math.ceil(cycles * p + 0.3 * p), Math.max(w, Math.round(3 * cycles * p)));
  return q === null ? null : q / cycles;
}

/** The pitch of a note in cents from equal temperament over its first second and a half, with the spread of the readings. */
function periodCents(s, onset, m) {
  const out = [];
  for (let t = 0.1; t <= 1.5; t += 0.1) {
    const p = periodAt(s, onset + Math.round(t * RATE), freq(m));
    if (p) out.push(1200 * Math.log2(RATE / p / freq(m)));
  }
  if (out.length < 5) return null;
  out.sort((a, b) => a - b);
  return { cents: median(out), spread: out[Math.floor(out.length * 0.75)] - out[Math.floor(out.length * 0.25)] };
}

/**
 * The pitch of a high note in cents, from the peak of its fundamental in half a second of
 * the note (Hann window, a scan in cents a semitone and a half each way, refined between
 * steps). High notes ring briefly and their fundamental dominates, so this reads them as a
 * tuner does. The mf recordings named A7 and C8 sound a semitone below their names.
 */
function spectralCents(s, onset, m) {
  const n = Math.round(0.5 * RATE);
  const at = onset + Math.round(0.08 * RATE);
  if (at + n > s.length) return null;
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = s[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  const power = (c) => {
    const w = (2 * Math.PI * freq(m) * Math.pow(2, c / 1200)) / RATE;
    const k = 2 * Math.cos(w);
    let s1 = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) {
      const s0 = x[i] + k * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return s1 * s1 + s2 * s2 - k * s1 * s2;
  };
  let best = -1;
  let at0 = 0;
  for (let c = -150; c <= 150; c += 1) {
    const v = power(c);
    if (v > best) [best, at0] = [v, c];
  }
  const a = power(at0 - 0.5);
  const b = power(at0);
  const c = power(at0 + 0.5);
  const den = a - 2 * b + c;
  return { cents: at0 + (den < 0 ? (0.5 * (a - c)) / (2 * den) : 0), spread: 0, spectral: true };
}

const pitchOf = (s, onset, m) => (m >= 84 ? spectralCents(s, onset, m) : periodCents(s, onset, m));

function rmsOf(s, from, seconds) {
  let sum = 0;
  const n = Math.round(seconds * RATE);
  for (let i = from; i < from + n; i++) sum += s[i] * s[i];
  return Math.sqrt(sum / n);
}

if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
const notes = [];
const jobs = KEYS.flatMap((m) => LAYERS.map((dyn) => ({ m, dyn })));
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < jobs.length) {
      const { m, dyn } = jobs[next++];
      const s = await recording(dyn, m);
      const onset = onsetOf(s);
      const pitch = pitchOf(s, onset, m);
      notes.push({ m, dyn, s, onset, cents: pitch?.cents ?? null, spread: pitch?.spread ?? null, spectral: pitch?.spectral ?? false, rms: rmsOf(s, onset, 0.1), seconds: (s.length - onset) / RATE });
    }
  }),
);
notes.sort((a, b) => a.m - b.m || LAYERS.indexOf(a.dyn) - LAYERS.indexOf(b.dyn));

if (MEASURE) {
  console.log('key   ' + LAYERS.map((d) => `${d} cents  ${d} dB   `).join('') + 'length');
  for (const m of KEYS) {
    const row = LAYERS.map((dyn) => notes.find((n) => n.m === m && n.dyn === dyn));
    console.log(
      nameOf(m).padEnd(6) +
        row.map((n) => `${n.cents === null ? '     n/a' : n.cents.toFixed(1).padStart(8)} ${(20 * Math.log10(n.rms)).toFixed(1).padStart(8)}   `).join('') +
        'spread ' + row.map((n) => (n.spread === null ? 'n/a' : n.spread.toFixed(1))).join('/'),
    );
  }
}

/**
 * Each note's reading, or where it is unreliable (none, or read from its period with a spread
 * over 10 cents or over 20 cents from the key's other dynamics), the median of the key's
 * reliable readings. A reading from the spectrum is clear enough to trust.
 */
function readingOf(n) {
  const same = notes.filter((o) => o.m === n.m && o.cents !== null && o.spread <= 10);
  const others = same.filter((o) => o !== n).map((o) => o.cents);
  const ok = (o) => o.cents !== null && (o.spectral || (o.spread <= 10 && (others.length === 0 || Math.abs(o.cents - median(others)) <= 20)));
  if (ok(n)) return n.cents;
  const good = same.filter(ok).map((o) => o.cents);
  if (good.length === 0) throw new Error(`No reliable pitch for ${nameOf(n.m)}`);
  return good.length === 2 ? (good[0] + good[1]) / 2 : median(good);
}

const crest = (n) => {
  const end = n.onset + Math.round(lengthOf(n.m) * RATE);
  let peak = 0;
  for (let i = n.onset; i < Math.min(end, n.s.length); i++) peak = Math.max(peak, Math.abs(n.s[i]));
  return { peak, ratio: peak / n.rms };
};
// Loudness reference: an mf note's peak lands near 0.4 at its dynamic's level.
const REF = 0.4 / median(notes.filter((n) => n.dyn === 'mf').map((n) => crest(n).ratio));

if (MEASURE) {
  console.log('\ncorrections (cents), pp/mf/ff:');
  for (const m of KEYS) console.log(nameOf(m).padEnd(5), LAYERS.map((dyn) => (targetOf(m) - readingOf(notes.find((n) => n.m === m && n.dyn === dyn))).toFixed(1)).join(' / '));
  process.exit(0);
}

if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const table = {};
let loudest = 0;
for (const n of notes) {
  const len = Math.min(n.s.length - n.onset, Math.round(lengthOf(n.m) * RATE));
  const clip = n.s.slice(n.onset, n.onset + len);
  const fade = Math.min(len, Math.max(Math.round(0.6 * RATE), Math.round(0.35 * len)));
  for (let i = 0; i < fade; i++) clip[len - 1 - i] *= Math.sin((Math.PI / 2) * (i / fade)) ** 2;
  let peak = 0;
  for (const v of clip) peak = Math.max(peak, Math.abs(v));
  const scale = 0.89 / peak;
  for (let i = 0; i < len; i++) clip[i] *= scale;
  // A note's peak stays within full scale.
  const level = Math.min((REF * Math.pow(10, (LEVELS[n.dyn].db + tiltOf(n.m)) / 20)) / n.rms, 1 / peak);
  loudest = Math.max(loudest, level * peak);
  const name = `${n.dyn}-${n.m}`;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-ar', '32000', '-c:a', 'libmp3lame', '-q:a', '5', new URL(`${name}.mp3`, OUT).pathname], {
    input: Buffer.from(clip.buffer, clip.byteOffset, clip.byteLength),
  });
  table[name] = { cents: Math.round((targetOf(n.m) - readingOf(n)) * 10) / 10, gain: Number((level / scale).toPrecision(4)) };
}

writeFileSync(
  TABLE,
  `// Generated by scripts/piano-samples.mjs from the University of Iowa Musical Instrument Samples: do not edit.
// Every third key from C1 to C8 at three dynamics: the correction in cents that tunes each
// recording, and the gain that brings it to its dynamic's level.

/** The recorded keys. */
export const SAMPLE_KEYS: readonly number[] = ${JSON.stringify(KEYS)};

/** The dynamics recorded, the velocity each stands for and its level in dB. */
export const LAYERS = ${JSON.stringify(LAYERS.map((name) => ({ name, ...LEVELS[name] })))} as const;

export const SAMPLES: Record<string, { cents: number; gain: number }> = ${JSON.stringify(table, null, 2)};
`,
);
console.log(`Wrote ${notes.length} notes to public/piano/; the loudest peaks at ${loudest.toFixed(2)} at its dynamic's level.`);

