// Records what the microphone hears as 16-bit samples. It keeps the last second while idle,
// so a run that starts on its first note keeps that note's attack.
const PRE_ROLL_S = 1;
const MAX_S = 20 * 60;

export interface Recording {
  samples: Int16Array;
  rate: number;
}

export class Tape {
  private node: ScriptProcessorNode | null = null;
  private sink: GainNode | null = null;
  private step = 1;
  private rate = 0;
  private recent: Int16Array[] = [];
  private chunks: Int16Array[] = [];
  private length = 0;
  private state: 'off' | 'recording' | 'paused' = 'off';

  attach(ctx: AudioContext, source: AudioNode) {
    this.detach();
    // Half the rate is plenty for listening back, and halves the memory.
    this.step = ctx.sampleRate >= 44100 ? 2 : 1;
    this.rate = ctx.sampleRate / this.step;
    const node = ctx.createScriptProcessor(4096, 1, 1);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    node.onaudioprocess = (e) => this.add(e.inputBuffer.getChannelData(0));
    source.connect(node);
    node.connect(sink);
    sink.connect(ctx.destination);
    this.node = node;
    this.sink = sink;
  }

  detach() {
    if (this.node) this.node.onaudioprocess = null;
    this.node?.disconnect();
    this.sink?.disconnect();
    this.node = null;
    this.sink = null;
    this.recent = [];
    this.discard();
  }

  private add(input: Float32Array) {
    const out = new Int16Array(Math.floor(input.length / this.step));
    for (let i = 0; i < out.length; i++) {
      let s = 0;
      for (let k = 0; k < this.step; k++) s += input[i * this.step + k];
      out[i] = Math.max(-32768, Math.min(32767, Math.round((s / this.step) * 32767)));
    }
    if (this.state === 'recording' && this.length < MAX_S * this.rate) {
      this.chunks.push(out);
      this.length += out.length;
    }
    this.recent.push(out);
    let kept = this.recent.reduce((sum, c) => sum + c.length, 0);
    while (this.recent.length > 1 && kept - this.recent[0].length >= PRE_ROLL_S * this.rate) kept -= this.recent.shift()!.length;
  }

  /** Starts a recording, with the last second before it unless `fresh`. Does nothing while no microphone is attached. */
  start(fresh = false) {
    if (!this.node) return;
    this.chunks = fresh ? [] : [...this.recent];
    this.length = this.chunks.reduce((sum, c) => sum + c.length, 0);
    this.state = 'recording';
  }

  pause() {
    if (this.state === 'recording') this.state = 'paused';
  }

  resume() {
    if (this.state === 'paused') this.state = 'recording';
  }

  /** Ends the recording and returns it, or null if none was going. */
  stop(): Recording | null {
    if (this.state === 'off') return null;
    const samples = new Int16Array(this.length);
    let at = 0;
    for (const c of this.chunks) {
      samples.set(c.subarray(0, Math.min(c.length, this.length - at)), at);
      at += c.length;
      if (at >= this.length) break;
    }
    const rate = this.rate;
    this.discard();
    return { samples, rate };
  }

  discard() {
    this.state = 'off';
    this.chunks = [];
    this.length = 0;
  }
}
