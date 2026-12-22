import { describe, expect, it } from 'vitest';
import { wavOf } from '../audio/wav';
import { fileOf } from './file';
import type { Take } from './library';

const samples = Int16Array.from({ length: 1001 }, (_, i) => Math.round(9000 * Math.sin(i / 7)));
const take = {
  id: '2026-12-22T09:05:07.000Z',
  kind: 'take',
  activity: 'hot-cross-buns',
  title: 'The player’s take',
  bpm: 92,
  reading: { accuracy: 0.97 },
  run: { good: true, score: 0.94 },
  audio: new Blob([wavOf(samples, 24000)], { type: 'audio/wav' }),
} as unknown as Take;

/** The chunks of a RIFF file, as any program walks them. */
async function chunks(file: Blob) {
  const v = new DataView(await file.arrayBuffer());
  const text = (at: number, n: number) => String.fromCharCode(...new Uint8Array(v.buffer, at, n));
  expect([text(0, 4), v.getUint32(4, true), text(8, 4)]).toEqual(['RIFF', v.byteLength - 8, 'WAVE']);
  const out: Record<string, Uint8Array> = {};
  for (let at = 12; at < v.byteLength; ) {
    const size = v.getUint32(at + 4, true);
    out[text(at, 4)] = new Uint8Array(v.buffer, at + 8, size);
    at += 8 + size + (size % 2);
  }
  return out;
}

describe('a take as a file', () => {
  it('keeps every sample as it was recorded', async () => {
    const { data } = await chunks(fileOf(take)!);
    expect(new Int16Array(data.slice().buffer)).toEqual(samples);
  });

  it('carries what Keyfall read in it as its comment', async () => {
    const { LIST } = await chunks(fileOf(take)!);
    const text = new TextDecoder('ascii').decode(LIST);
    expect(text.slice(0, 8)).toBe('INFOICMT');
    const { audio: _, ...rest } = take;
    expect(JSON.parse(text.slice(12, text.indexOf('\0', 12)))).toEqual(rest);
  });

  it('is named after the piece and the time it was played', () => {
    const at = new Date(take.id);
    expect(fileOf(take)!.name).toBe(`keyfall-hot-cross-buns-2026-12-22-${String(at.getHours()).padStart(2, '0')}0507.wav`);
  });

  it('is nothing once the sound is gone', () => {
    expect(fileOf({ ...take, audio: undefined })).toBeNull();
  });
});
