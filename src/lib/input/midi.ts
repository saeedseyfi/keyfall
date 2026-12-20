// Web MIDI: listens to every connected input. Note on/off and the sustain pedal (CC 64).
import { input } from './hub';
import { policyAllows, refusedByFrame } from './policy';

export type MidiState = 'idle' | 'ready' | 'denied' | 'blocked' | 'insecure' | 'unsupported';

/** 'idle' when MIDI access can be asked for, else the reason it can't. */
function startingState(): MidiState {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!('requestMIDIAccess' in navigator)) return 'unsupported';
  return policyAllows('midi') === false ? 'blocked' : 'idle';
}

export interface MidiStatus {
  state: MidiState;
  devices: string[];
}

type Listener = (s: MidiStatus) => void;

class MidiInput {
  status: MidiStatus = { state: startingState(), devices: [] };
  private access: MIDIAccess | null = null;
  private listeners = new Set<Listener>();
  private starting: Promise<MidiStatus> | null = null;

  get supported(): boolean {
    return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(s: MidiStatus) {
    this.status = s;
    this.listeners.forEach((fn) => fn(s));
  }

  start(): Promise<MidiStatus> {
    if (this.starting) return this.starting;
    const allowed = startingState();
    if (allowed !== 'idle') {
      this.set({ state: allowed, devices: [] });
      return Promise.resolve(this.status);
    }
    this.starting = navigator
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        this.access = access;
        access.onstatechange = () => this.attach();
        this.attach();
        return this.status;
      })
      .catch(() => {
        this.set({ state: refusedByFrame('midi') ? 'blocked' : 'denied', devices: [] });
        this.starting = null;
        return this.status;
      });
    return this.starting;
  }

  private attach() {
    if (!this.access) return;
    const devices: string[] = [];
    this.access.inputs.forEach((port) => {
      if (port.state !== 'connected') return;
      devices.push(port.name || 'MIDI keyboard');
      port.onmidimessage = (e) => this.onMessage(e);
    });
    if (devices.length === 0) input.releaseAll('midi');
    this.set({ state: 'ready', devices });
  }

  private onMessage(e: MIDIMessageEvent) {
    const d = e.data;
    if (!d || d.length < 2) return;
    const cmd = d[0] & 0xf0;
    const time = e.timeStamp || performance.now();
    if (cmd === 0x90 && d[2] > 0) input.noteOn(d[1], d[2] / 127, 'midi', time);
    else if (cmd === 0x80 || (cmd === 0x90 && d[2] === 0)) input.noteOff(d[1], 'midi', time);
    else if (cmd === 0xb0 && d[1] === 64) input.setPedal(d[2] >= 64);
  }
}

export const midi = new MidiInput();
