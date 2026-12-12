/* ============================================================
   sw.js — VideoHub service worker
   - precaches the app shell (HTML, CSS, JS, data, icons)
   - navigations: network first, then the cached shell
   - static files: stale-while-revalidate
   - library JSON: network first with a cached fallback
   - media: serves saved videos from the media cache, with Range support
   ============================================================ */

const VERSION = 'v1.0.2';
const SHELL_CACHE = `videohub-shell-${VERSION}`;
const RUNTIME_CACHE = `videohub-runtime-${VERSION}`;
const MEDIA_CACHE = 'videohub-media-v1';

const SCOPE = self.registration.scope;
const toUrl = (path) => new URL(path, SCOPE).href;

const SHELL_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './styles/tokens.css',
  './styles/base.css',
  './styles/layout.css',
  './styles/components.css',
  './styles/player.css',
  './styles/overlays.css',
  './styles/pages.css',
  './styles/responsive.css',
  './modules/main.js',
  './modules/core/config.js',
  './modules/core/dom.js',
  './modules/core/format.js',
  './modules/core/state.js',
  './modules/core/store.js',
  './modules/core/utils.js',
  './modules/app/router.js',
  './modules/data/video-model.js',
  './modules/data/videos.js',
  './modules/ui/icons.js',
  './modules/ui/menus.js',
  './modules/ui/modal.js',
  './modules/ui/palette.js',
  './modules/ui/toast.js',
  './modules/features/comments.js',
  './modules/features/filters.js',
  './modules/features/gallery.js',
  './modules/features/history.js',
  './modules/features/keyboard.js',
  './modules/features/library.js',
  './modules/features/mini-player.js',
  './modules/features/offline-media.js',
  './modules/features/player.js',
  './modules/features/playlists.js',
  './modules/features/pwa.js',
  './modules/features/queue.js',
  './modules/features/settings.js',
  './modules/features/share.js',
  './data/videos.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/favicon.svg'
];

const isStaticAsset = (path) =>
  /\.(css|js|json|webmanifest|svg|png|jpg|jpeg|webp|woff2?|vtt)$/i.test(path);

async function precache() {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(SHELL_ASSETS.map(async (path) => {
    try {
      const response = await fetch(toUrl(path), { cache: 'reload' });
      if (response.ok) await cache.put(toUrl(path), response);
    } catch (error) {
      console.warn('[VideoHub SW] could not precache', path, error);
    }
  }));
}

async function networkFirst(request, cacheName = SHELL_CACHE) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

async function serveMedia(request) {
  const cache = await caches.open(MEDIA_CACHE);
  let cached = null;
  try {
    cached = await cache.match(request.url, { ignoreVary: true });
  } catch { /* cache miss */ }

  if (!cached) return fetch(request);

  const range = request.headers.get('range');
  if (!range) return cached;

  const blob = await cached.blob();
  const size = blob.size;
  const match = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  const chunk = blob.slice(start, end + 1);

  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'video/mp4',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(chunk.size),
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await precache();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.map((name) => {
      if (name === MEDIA_CACHE) return undefined;
      if (name === SHELL_CACHE || name === RUNTIME_CACHE) return undefined;
      if (name.startsWith('videohub-')) return caches.delete(name);
      return undefined;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Media (any origin): serve a saved copy when one exists.
  if (/\.(mp4|webm|m4v|mov)$/i.test(url.pathname)) {
    event.respondWith(serveMedia(request).catch(() => Response.error()));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await networkFirst(request);
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match(toUrl('./index.html'))) ||
          (await cache.match(toUrl('./offline.html'))) ||
          new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  if (url.pathname.endsWith('/data/videos.json')) {
    event.respondWith((async () => {
      try {
        return await networkFirst(request, RUNTIME_CACHE);
      } catch {
        const cache = await caches.open(RUNTIME_CACHE);
        return (await cache.match(request)) || (await caches.match(toUrl('./data/videos.json'))) ||
          Response.error();
      }
    })());
    return;
  }

  if (isStaticAsset(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
