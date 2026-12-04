/**
 * Drop Four Service Worker
 * Supports offline local gameplay, Daily Drop, and AI matches.
 */

const CACHE_VERSION = 'buildrivo-games-v8';
const RUNTIME_CACHE = 'buildrivo-games-runtime-v8';

const CORE_ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/arcadeRegistry.js',
  './js/engine.js',
  './js/ai.js',
  './js/daily.js',
  './js/audio.js',
  './js/fx.js',
  './js/storage.js',
  './js/progression.js',
  './js/network.js',
  './js/gameChat.js',
  './js/games/word-hunt/engine.js',
  './js/games/word-hunt/index.js',
  './js/games/ultimate-tic-tac-toe/engine.js',
  './js/games/ultimate-tic-tac-toe/index.js',
  './js/games/reflex-rush/engine.js',
  './js/games/reflex-rush/index.js',
  './js/games/memory-match/engine.js',
  './js/games/memory-match/index.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './404.html',
  './privacy.html',
  './terms.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      await Promise.allSettled(
        CORE_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([CACHE_VERSION, RUNTIME_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => !validCaches.has(key))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) {
    return networkResponse;
  }

  if (request.mode === 'navigate') {
    const fallback = (await cache.match('./index.html')) || (await cache.match('./404.html'));
    if (fallback) return fallback;
  }

  return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
}

async function networkFirstExternal(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function networkFirstSameOrigin(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const fallback = (await cache.match('./index.html')) || (await cache.match('./404.html'));
      if (fallback) return fallback;
    }
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirstSameOrigin(request));
  } else {
    event.respondWith(networkFirstExternal(request));
  }
});
