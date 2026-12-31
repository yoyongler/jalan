/* Jalan service worker — offline app shell and runtime image caching. */

const CACHE = 'jalan-v4';

const SHELL = [
  './',
  './index.html',
  './about.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './data/meta.js',
  './data/questions.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/fonts/atkinson-400.woff2',
  './assets/fonts/atkinson-700.woff2',
  './assets/fonts/bricolage-grotesque.woff2',
  './data/images/BTT-1-Q02.webp',
  './data/images/BTT-1-Q37.webp',
  './data/images/BTT-4-Q06.webp',
];

const STATIC_MEDIA = /\/assets\/fonts\/|\/data\/images\/|\.(?:woff2|jpg|jpeg|png|svg|webp)$/i;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) { return key.indexOf('jalan-') === 0 && key !== CACHE; })
          .map(function (key) { return caches.delete(key); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isCacheable(response) {
  return response && response.ok && response.type === 'basic';
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then(function (response) {
    if (isCacheable(response)) cache.put(request, response.clone());
    return response;
  }).catch(function () { return null; });

  if (cached) {
    network.catch(function () {});
    return cached;
  }
  const fresh = await network;
  if (fresh) return fresh;
  if (request.mode === 'navigate') {
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
  }
  throw new Error('Offline and not cached');
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    const cache = await caches.open(CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (STATIC_MEDIA.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
