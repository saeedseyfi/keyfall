// A film being made for a video check: pictures read as they come, a still of each, and the
// clip to watch back.
import type { Film } from '../takes/library';
import { judge, type Frame, type Joint, type Problem } from './checks';
import type { Finder } from './models';
import type { View } from './views';

/** The long side of the pictures read and kept, in pixels. */
const SIZE = 960;
/** The clip's bits a second: clear enough to see fingers, at some 5 MB a film. */
const BITS = 2_500_000;
/** What to record: MP4 plays everywhere, but not every browser makes it. */
const TYPES = ['video/mp4', 'video/webm'];

export interface Picture {
  joints: Joint[] | null;
  /** Its width over its height. */
  aspect: number;
  /** When it was taken, on the page's clock. */
  taken: number;
}

/** Reads the joints in what a live video shows. */
export class Eye {
  private readonly canvas = document.createElement('canvas');
  private readonly video: HTMLVideoElement;
  private readonly finder: Finder;

  constructor(video: HTMLVideoElement, finder: Finder) {
    this.video = video;
    this.finder = finder;
  }

  /** The picture showing now, or null until there is one. */
  look(): Picture | null {
    const { video, canvas } = this;
    if (video.readyState < 2 || !video.videoWidth) return null;
    const scale = Math.min(1, SIZE / Math.max(video.videoWidth, video.videoHeight));
    const [w, h] = [Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const taken = performance.now();
    canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
    return { joints: this.finder.find(canvas, taken), aspect: w / h, taken };
  }

  /** The picture just read, as a file. */
  still(): Promise<Blob | null> {
    return new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.8));
  }
}

/** Records the camera, with the sound the microphone hears when there is one. Null where the browser can't. */
function recorderOf(stream: MediaStream, sound: MediaStreamTrack | null): MediaRecorder | null {
  try {
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const both = new MediaStream([...stream.getVideoTracks(), ...(sound ? [sound] : [])]);
    return new MediaRecorder(both, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: BITS });
  } catch {
    return null;
  }
}

export class Filming {
  private readonly started = performance.now();
  private readonly frames: Frame[] = [];
  private readonly stills: Promise<Blob | null>[] = [];
  private readonly recorder: MediaRecorder | null;
  private readonly parts: Blob[] = [];
  private aspect = 1;

  constructor(stream: MediaStream, sound: MediaStreamTrack | null) {
    this.recorder = recorderOf(stream, sound);
    if (!this.recorder) return;
    this.recorder.ondataavailable = (e) => void (e.data.size && this.parts.push(e.data));
    this.recorder.start();
  }

  get seconds(): number {
    return (performance.now() - this.started) / 1000;
  }

  add(picture: Picture, still: Promise<Blob | null>) {
    this.aspect = picture.aspect;
    this.frames.push({ at: Math.max(0, picture.taken - this.started) / 1000, joints: picture.joints });
    this.stills.push(still);
  }

  /** Ends the clip and drops it. */
  cancel() {
    if (this.recorder?.state === 'recording') this.recorder.stop();
  }

  /** The finished film with what it shows, or why it can't be read. */
  async end(view: View): Promise<Film | Problem> {
    const seconds = this.seconds;
    const clip = await this.clip();
    const verdicts = judge(view, this.frames, this.aspect);
    if (typeof verdicts === 'string') return verdicts;
    const stills: Record<number, Blob> = {};
    for (const { frame } of verdicts) {
      const still = await this.stills[frame];
      if (still) stills[frame] = still;
    }
    return { id: new Date().toISOString(), kind: 'film', view, aspect: this.aspect, seconds, frames: this.frames, verdicts, stills, ...(clip ? { clip } : {}) };
  }

  private clip(): Promise<Blob | null> {
    const { recorder, parts } = this;
    if (!recorder || recorder.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      recorder.onstop = () => resolve(parts.length ? new Blob(parts, { type: recorder.mimeType || parts[0].type }) : null);
      recorder.onerror = () => resolve(null);
      recorder.stop();
    });
  }
}
