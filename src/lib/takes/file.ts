// A take as a file: its recording, sample for sample, with what Keyfall read in it written
// as the WAV file's comment, so the two can't be parted.
import { dayKey } from '../store';
import type { Take } from './library';

function chunk(id: string, body: Uint8Array): Uint8Array<ArrayBuffer> {
  // Chunks start on even bytes.
  const out = new Uint8Array(8 + body.length + (body.length % 2));
  out.set(new TextEncoder().encode(id));
  new DataView(out.buffer).setUint32(4, body.length, true);
  out.set(body, 8);
  return out;
}

/** The take to save or send, or null once its sound has been dropped to save room. */
export function fileOf(take: Take): File | null {
  const { audio, ...rest } = take;
  if (!audio) return null;
  // Comments are plain ASCII.
  const text = JSON.stringify(rest).replace(/[^ -~]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const comment = chunk('ICMT', new TextEncoder().encode(`${text}\0`));
  const list = chunk('LIST', new Uint8Array([...new TextEncoder().encode('INFO'), ...comment]));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, audio.size - 8 + list.length, true);
  const at = new Date(take.id);
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map((n) => String(n).padStart(2, '0')).join('');
  return new File([audio.slice(0, 4), size, audio.slice(8), list], `keyfall-${take.activity}-${dayKey(at)}-${time}.wav`, { type: 'audio/wav' });
}
