// Installing Keyfall as an app, and moving to a new version once it has downloaded. The
// service worker (src/sw.js) is registered only in the built app.
import { useSyncExternalStore } from 'react';

/** Chromium's install prompt, held back until the player asks for it. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * How Keyfall can be installed in this browser: through its install prompt, Share > Add to
 * Home Screen on iPhone and iPad, or File > Add to Dock in Safari on a Mac.
 */
export type InstallWay = 'prompt' | 'share-menu' | 'add-to-dock';

export interface AppStatus {
  /** How Keyfall can be installed here; null where it can't be or already runs as an app. */
  install: InstallWay | null;
  /** A new version has downloaded: update() restarts into it. */
  updateReady: boolean;
}

/** An open app looks for a new version when it comes back into view, at most this often. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

export interface Browser {
  userAgent: string;
  maxTouchPoints: number;
  /** Keyfall already runs as an installed app. */
  standalone: boolean;
  /** The browser has offered its install prompt. */
  prompt: boolean;
}

/** How Keyfall can be installed in this browser. An iPad's Safari reports a Mac with a touch screen. */
export function installWay(b: Browser): InstallWay | null {
  if (b.standalone) return null;
  if (b.prompt) return 'prompt';
  const ua = b.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && b.maxTouchPoints > 1)) return 'share-menu';
  const safari = /Macintosh/.test(ua) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(ua) ? /Version\/(\d+)[\d.]* Safari/.exec(ua) : null;
  return safari && Number(safari[1]) >= 17 ? 'add-to-dock' : null;
}

/** Keyfall runs as an installed app. */
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

type Listener = (s: AppStatus) => void;

class Pwa {
  status: AppStatus = { install: null, updateReady: false };
  private listeners = new Set<Listener>();
  private prompt: InstallPrompt | null = null;
  private registration: ServiceWorkerRegistration | null = null;
  private restarting = false;
  private checked = 0;

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<AppStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((fn) => fn(this.status));
  }

  private refresh() {
    this.set({ install: installWay({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, standalone: isStandalone(), prompt: this.prompt !== null }) });
  }

  start() {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.prompt = e as InstallPrompt;
      this.refresh();
    });
    window.addEventListener('appinstalled', () => {
      this.prompt = null;
      this.refresh();
    });
    window.matchMedia('(display-mode: standalone)').addEventListener('change', () => this.refresh());
    this.refresh();
    // Installed, the browser keeps what the player has saved even when the device runs short of room.
    if (isStandalone()) navigator.storage?.persist?.().catch(() => false);
    if (import.meta.env.PROD && 'serviceWorker' in navigator) void this.register();
  }

  /** Shows the browser's install prompt. A prompt can be shown once; the browser offers a new one later. */
  async install(): Promise<void> {
    const prompt = this.prompt;
    if (!prompt) return;
    this.prompt = null;
    await prompt.prompt();
    await prompt.userChoice;
    this.refresh();
  }

  /** Hides the update notice. The new version then starts the next time Keyfall opens. */
  later() {
    this.set({ updateReady: false });
  }

  /** Restarts the app into the version that has downloaded. */
  update() {
    const waiting = this.registration?.waiting;
    if (!waiting) return;
    this.restarting = true;
    waiting.postMessage('update');
  }

  private async register() {
    let reg: ServiceWorkerRegistration;
    try {
      reg = await navigator.serviceWorker.register('./sw.js');
    } catch {
      return; // without the worker the app still runs, only not offline
    }
    this.registration = reg;
    this.checked = Date.now();
    // A worker that has installed while an older one runs the page is a new version.
    const isUpdate = () => reg.waiting !== null && navigator.serviceWorker.controller !== null;
    const watch = (worker: ServiceWorker | null) => {
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && isUpdate()) this.set({ updateReady: true });
      });
    };
    if (isUpdate()) this.set({ updateReady: true });
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (this.restarting) window.location.reload();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - this.checked < CHECK_EVERY_MS) return;
      this.checked = Date.now();
      reg.update().catch(() => {
        /* offline: the next check tries again */
      });
    });
  }
}

export const pwa = new Pwa();

export function usePwa(): AppStatus {
  return useSyncExternalStore(
    (fn) => pwa.subscribe(fn),
    () => pwa.status,
  );
}
