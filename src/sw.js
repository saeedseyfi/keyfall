// @ts-check
/// <reference lib="webworker" />
// Keyfall's service worker. The build writes it to sw.js next to index.html with VERSION
// and FILES filled in (the serviceWorker plugin in vite.config.ts). It keeps every file of
// the build in a cache, so the app starts and runs offline. A new version waits until the
// app tells it to take over, so a version never changes under a practice run.

/** A hash of the build's files. When it changes, the browser installs the new worker. */
const VERSION = 'dev';
/** The build's files, relative to this worker. @type {string[]} */
const FILES = [];

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const CACHE = `keyfall-${VERSION}`;
const ROOT = new URL('./', sw.location.href).href;
const INDEX = new URL('index.html', ROOT).href;

sw.addEventListener('install', (event) => {
  // 'reload' skips the HTTP cache, which may still hold the previous version's index.html.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('keyfall-') && key !== CACHE) await caches.delete(key);
      }
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('message', (event) => {
  if (event.data === 'update') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== sw.location.origin) return;
  // The pages are hash routes, so opening the app at its address always loads index.html.
  const path = url.origin + url.pathname;
  const page = request.mode === 'navigate' && (path === ROOT || path === INDEX);
  event.respondWith(fromCache(page ? INDEX : request));
});

/** The cached copy of a file of the build, or the network's answer for anything else. */
async function fromCache(/** @type {RequestInfo} */ request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request, { ignoreSearch: true })) ?? fetch(request);
}
