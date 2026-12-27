/* MUSICA v16.13 Service Worker (seamless auto-update + offline shell cache) */
const CACHE_NAME = 'musica-v16.13-shell-v12';
const NETWORK_TIMEOUT_MS = 3500;
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './glass-engine.js',
  './app.js',
  './manifest.json'
];
const STATIC_ASSETS = [
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png'
];
const SHELL_ASSETS = APP_SHELL_ASSETS.concat(STATIC_ASSETS);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        SHELL_ASSETS.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((resp) => (resp && resp.ok ? cache.put(url, resp) : null))
            .catch(() => cache.add(url).catch(() => null))
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isAppShellRequest(req, url) {
  if (req.mode === 'navigate') return true;
  const path = url.pathname;
  return (
    path.endsWith('/') ||
    path.endsWith('/index.html') ||
    path.endsWith('/app.js') ||
    path.endsWith('/styles.css') ||
    path.endsWith('/glass-engine.js') ||
    path.endsWith('/manifest.json')
  );
}

function networkFirstWithTimeout(req) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      caches.match(req).then((cached) => {
        resolve(cached || caches.match('./index.html') || Response.error());
      });
    }, NETWORK_TIMEOUT_MS);

    fetch(req, { cache: 'no-cache' })
      .then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(resp);
        }
      })
      .catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        caches.match(req).then((cached) => {
          resolve(cached || caches.match('./index.html') || Response.error());
        });
      });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never cache sw.js itself
  if (url.pathname.endsWith('/sw.js')) return;

  if (isAppShellRequest(req, url)) {
    event.respondWith(networkFirstWithTimeout(req));
    return;
  }

  // Cache-First for icons / static media
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
