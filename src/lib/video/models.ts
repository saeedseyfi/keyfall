// The models that find the joints of a hand or a body in a picture: MediaPipe's, run on the
// device. They are large, so they load when a video check first needs them, from Keyfall's
// own site, and the service worker keeps them from then on. The library stays at 0.10.35:
// from 1.0 on, each version reports its use to Google.
import type { HandLandmarker, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import engineUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Joint } from './checks';
import handUrl from './models/hand_landmarker.task?url';
import bodyUrl from './models/pose_landmarker_full.task?url';
import type { View } from './views';

/** Bytes to load, about, for the progress shown. */
const SIZE = { engine: 11.2e6, hand: 7.8e6, body: 9.4e6 };

export const megabytes = (view: View) => Math.round((SIZE.engine + (view === 'body' ? SIZE.body : SIZE.hand)) / 1e6);

export interface Finder {
  /** The joints in a picture, or null when there is nobody. Each picture follows on from the one before, so `now` has to rise. */
  find(picture: HTMLCanvasElement, now: number): Joint[] | null;
  close(): void;
}

async function load(url: string, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${response.status} for ${url}`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let length = 0;
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    length += value.length;
    onBytes(value.length);
  }
  const all = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}

/** Loads what a view needs. `onProgress` gets the share loaded so far, 0 to 1. */
export async function loadFinder(view: View, onProgress: (share: number) => void): Promise<Finder> {
  const total = SIZE.engine + (view === 'body' ? SIZE.body : SIZE.hand);
  let got = 0;
  const count = (n: number) => {
    got += n;
    onProgress(Math.min(1, got / total));
  };
  const [vision, engine, model] = await Promise.all([import('@mediapipe/tasks-vision'), load(engineUrl, count), load(view === 'body' ? bodyUrl : handUrl, count)]);
  const engineBlob = URL.createObjectURL(new Blob([engine], { type: 'application/wasm' }));
  const files = { wasmLoaderPath: loaderUrl, wasmBinaryPath: engineBlob };
  // On the processor: slower than on graphics hardware, but the same everywhere.
  const options = { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' as const }, runningMode: 'VIDEO' as const };
  let marker: HandLandmarker | PoseLandmarker;
  try {
    marker =
      view === 'body'
        ? await vision.PoseLandmarker.createFromOptions(files, options)
        : await vision.HandLandmarker.createFromOptions(files, {
            ...options,
            // The other hand may be in the picture too: the nearer one counts.
            numHands: 2,
            minHandDetectionConfidence: 0.4,
            minHandPresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          });
  } finally {
    URL.revokeObjectURL(engineBlob);
  }
  return {
    find(picture, now) {
      const aspect = picture.width / picture.height;
      const { landmarks } = marker.detectForVideo(picture, now);
      const span = (l: NormalizedLandmark[]) => Math.hypot((l[0].x - l[9].x) * aspect, l[0].y - l[9].y);
      const found = view === 'body' ? landmarks[0] : landmarks.sort((a, b) => span(b) - span(a))[0];
      return found ? found.map((p) => ({ x: p.x * aspect, y: p.y, seen: view === 'body' ? p.visibility : 1 })) : null;
    },
    close: () => marker.close(),
  };
}
