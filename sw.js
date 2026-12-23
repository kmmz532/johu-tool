const BUILD_VERSION = '20261223-03';
const CACHE_NAME = `database-studio-shell-${BUILD_VERSION}`;
const RUNTIME_CACHE = `database-studio-runtime-${BUILD_VERSION}`;
const CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/+esm',
  'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.3/dist/index.js',
  'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/worker.mjs',
  'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/worker-entry.mjs',
  'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/index.mjs',
  'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/lite4mariadb.js',
  'https://cdn.jsdelivr.net/npm/sql.js@1.13.0/dist/sql-wasm.wasm',
  'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/css/fontawesome.min.css',
  'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/css/solid.min.css',
  'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@7.3.1/webfonts/fa-solid-900.woff2'
];
const SHELL = [
  './',
  './index.html',
  `./app.js?v=${BUILD_VERSION}`,
  `./database-worker.js?v=${BUILD_VERSION}`,
  `./mariadb-engine-worker.js?v=${BUILD_VERSION}`,
  `./assets/style.css?v=${BUILD_VERSION}`,
  './assets/favicon.svg',
  './manifest.webmanifest',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL);
    const runtime = await caches.open(RUNTIME_CACHE);
    await Promise.all(CDN_ASSETS.map(async url => {
      try {
        const response = await fetch(url, { mode: 'cors' });
        if (response.ok) await runtime.put(url, response);
      } catch {
        // The app shell can still install; successful runtime requests are cached later.
      }
    }));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      name.startsWith('database-studio-') &&
      name !== CACHE_NAME &&
      name !== RUNTIME_CACHE
    ).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

function withIsolationHeaders(response) {
  if (!response || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function withWorkerIsolationHeaders(response) {
  if (!response || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isCdn = url.origin === 'https://cdn.jsdelivr.net';
  const isMariaRuntimeWorker = url.origin === self.location.origin &&
    url.pathname.endsWith('/mariadb-engine-runtime.js');
  if (isMariaRuntimeWorker) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      const upstreamUrl = 'https://cdn.jsdelivr.net/npm/lite4mariadb@0.1.2/dist/lite4mariadb.js';
      const cached = await cache.match(upstreamUrl);
      if (cached) return withWorkerIsolationHeaders(cached);
      const response = await fetch(upstreamUrl, { mode: 'cors' });
      if (response.ok && response.type !== 'opaque') {
        try { await cache.put(upstreamUrl, response.clone()); }
        catch { /* The runtime worker can still load without a persistent cache. */ }
      }
      return withWorkerIsolationHeaders(response);
    })());
    return;
  }
  if (url.origin !== self.location.origin && !isCdn) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put('./index.html', response.clone());
        return withIsolationHeaders(response);
      } catch {
        const cached = (await cache.match(request)) || (await cache.match('./index.html'));
        return cached ? withIsolationHeaders(cached) : cached;
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(isCdn ? RUNTIME_CACHE : CACHE_NAME);
    const isSameOriginWorker = request.destination === 'worker' && url.origin === self.location.origin;
    const decorate = response => isSameOriginWorker
      ? withWorkerIsolationHeaders(response)
      : response;
    const cached = await cache.match(request);
    if (cached) return decorate(cached);
    const response = await fetch(request);
    if (response.ok && response.type !== 'opaque') {
      try { await cache.put(request, response.clone()); }
      catch { /* Large WASM assets must still load when Cache Storage is full. */ }
    }
    return decorate(response);
  })());
});
