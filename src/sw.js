// @ts-check
/// <reference lib="webworker" />
// Keyfall's service worker. The build writes it to sw.js next to index.html with VERSION
// and the lists of files filled in (the serviceWorker plugin in vite.config.ts). It keeps
// the build in a cache, so the app starts and runs offline. A new version waits until the
// app tells it to take over, so a version never changes under a practice run.

/** A hash of the build's files. When it changes, the browser installs the new worker. */
const VERSION = 'dev';
/** The build's files, relative to this worker. @type {string[]} */
const FILES = [];
/** Large files that only some players need, kept from their first use on. @type {string[]} */
const LATER = [];

const sw = /** @type {ServiceWorkerGlobalScope} */ (/** @type {unknown} */ (self));
const CACHE = `keyfall-${VERSION}`;
/** Outlives a version: the names of these files change only when they do. */
const LATER_CACHE = 'keyfall-later';
const ROOT = new URL('./', sw.location.href).href;
const INDEX = new URL('index.html', ROOT).href;
const LATER_URLS = new Set(LATER.map((f) => new URL(f, ROOT).href));

sw.addEventListener('install', (event) => {
  // 'reload' skips the HTTP cache, which may still hold the previous version's index.html.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('keyfall-') && key !== CACHE && key !== LATER_CACHE) await caches.delete(key);
      }
      const later = await caches.open(LATER_CACHE);
      for (const { url } of await later.keys()) if (!LATER_URLS.has(url)) await later.delete(url);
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
  event.respondWith(LATER_URLS.has(path) ? keptFromNow(event, path) : fromCache(page ? INDEX : request));
});

/** The kept copy of a large file, or the network's answer, which is kept. */
async function keptFromNow(/** @type {FetchEvent} */ event, /** @type {string} */ url) {
  const cache = await caches.open(LATER_CACHE);
  const kept = await cache.match(url);
  if (kept) return kept;
  const response = await fetch(url);
  // Kept in the background; without room for it, it is fetched again next time.
  if (response.ok) event.waitUntil(cache.put(url, response.clone()).catch(() => undefined));
  return response;
}

/** The cached copy of a file of the build, or the network's answer for anything else. */
async function fromCache(/** @type {RequestInfo} */ request) {
  const cache = await caches.open(CACHE);
  // Some hosts mark files as varying by origin, though they are the same for every request.
  return (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
}
