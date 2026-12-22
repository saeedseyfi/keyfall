// The camera, for the video checks. What it films stays on the device.
import { policyAllows, refusedByFrame } from './policy';

export type CameraState = 'off' | 'starting' | 'on' | 'denied' | 'blocked' | 'insecure' | 'unsupported' | 'error';

/** 'off' when the camera can be asked for, else the reason it can't. */
function startingState(): CameraState {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return policyAllows('camera') === false ? 'blocked' : 'off';
}

/** The camera on the screen's side, where the player can watch the picture, or the one on the back. */
export type Facing = 'user' | 'environment';

class Camera {
  state: CameraState = startingState();
  stream: MediaStream | null = null;
  facing: Facing = 'user';
  private listeners = new Set<() => void>();
  /** Counts requests, so a stop while one is pending drops its stream. */
  private request = 0;

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async start(facing: Facing = this.facing) {
    if ((this.state === 'on' || this.state === 'starting') && facing === this.facing) return;
    this.stop();
    this.facing = facing;
    const allowed = startingState();
    if (allowed !== 'off') return this.setState(allowed);
    const request = ++this.request;
    this.setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (request !== this.request) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      this.setState('on');
    } catch (err) {
      if (request !== this.request) return;
      const name = err instanceof DOMException ? err.name : '';
      const refused = name === 'NotAllowedError' || name === 'SecurityError';
      this.setState(refused ? (refusedByFrame('camera') ? 'blocked' : 'denied') : 'error');
    }
  }

  stop() {
    this.request++;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.state === 'on' || this.state === 'starting') this.setState('off');
  }

  private setState(state: CameraState) {
    this.state = state;
    this.listeners.forEach((fn) => fn());
  }
}

export const camera = new Camera();
