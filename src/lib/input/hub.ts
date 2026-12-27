// One stream of note events from the player's piano, by MIDI or through the microphone.

export type Source = 'midi' | 'mic';

export interface NoteEvent {
  midi: number;
  on: boolean;
  velocity: number;
  source: Source;
  /** performance.now() when the event happened. */
  time: number;
  /** Microphone only: the detector is sure of this key, so it may count as a wrong note. */
  sure?: boolean;
  /** Microphone only: about as strong as any other key struck with it, so not likely a partial of one. */
  strong?: boolean;
  /** Microphone only: far louder than what the room makes, so a key or a voice near it. */
  clear?: boolean;
}

/** A key pressed for certain, to go on or to answer with. */
export interface Press {
  midi: number;
  source: Source;
  /** performance.now() when it went down. */
  time: number;
}

type NoteListener = (e: NoteEvent) => void;
type PressListener = (p: Press) => void;
type PedalListener = (down: boolean) => void;

class InputHub {
  private listeners = new Set<NoteListener>();
  private pressListeners = new Set<PressListener>();
  private pedalListeners = new Set<PedalListener>();
  private held = new Map<number, Set<Source>>();
  pedal = false;

  subscribe(fn: NoteListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Keys that are the piano's for certain: from MIDI at once, through the microphone a moment later, once they can't be a voice. */
  onPress(fn: PressListener): () => void {
    this.pressListeners.add(fn);
    return () => this.pressListeners.delete(fn);
  }

  onPedal(fn: PedalListener): () => void {
    this.pedalListeners.add(fn);
    return () => this.pedalListeners.delete(fn);
  }

  noteOn(midi: number, velocity: number, source: Source, time = performance.now(), heard?: Pick<NoteEvent, 'sure' | 'strong' | 'clear'>) {
    const set = this.held.get(midi) ?? new Set<Source>();
    set.add(source);
    this.held.set(midi, set);
    this.emit({ midi, on: true, velocity, source, time, ...heard });
    if (source === 'midi') this.press({ midi, source, time });
  }

  /** Tells of a key pressed for certain. */
  press(p: Press) {
    this.pressListeners.forEach((fn) => fn(p));
  }

  noteOff(midi: number, source: Source, time = performance.now()) {
    const set = this.held.get(midi);
    if (!set || !set.has(source)) return;
    set.delete(source);
    if (set.size === 0) this.held.delete(midi);
    this.emit({ midi, on: false, velocity: 0, source, time });
  }

  /** Releases everything a source is holding (device unplugged, window lost focus). */
  releaseAll(source: Source) {
    for (const [midi, set] of [...this.held]) if (set.has(source)) this.noteOff(midi, source);
  }

  setPedal(down: boolean) {
    if (down === this.pedal) return;
    this.pedal = down;
    this.pedalListeners.forEach((fn) => fn(down));
  }

  isHeld(midi: number): boolean {
    return this.held.has(midi);
  }

  heldNotes(): number[] {
    return [...this.held.keys()].sort((a, b) => a - b);
  }

  private emit(e: NoteEvent) {
    this.listeners.forEach((fn) => fn(e));
  }
}

export const input = new InputHub();
