/** A mono 16-bit WAV file of `samples` (16-bit, or -1 to 1) at `rate` samples a second. */
export function wavOf(samples: Int16Array | Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  const whole = samples instanceof Int16Array;
  for (let i = 0; i < n; i++) {
    const s = whole ? samples[i] : Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
    v.setInt16(44 + i * 2, s, true);
  }
  return new Uint8Array(buf);
}
