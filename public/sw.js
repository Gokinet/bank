/*
 * Димс Банк · Service Worker (PWA)
 *   * офлайн-страница /offline.html предзагружается в кэш;
 *   * навигационные запросы — network-first, при обрыве сети отдаём офлайн-страницу;
 *   * статика (/_next/static, /icons, manifest) — stale-while-revalidate;
 *   * НИКАКИЕ данные банка (HTML с балансом, RSC-ответы, Supabase) не кэшируются.
 */
const VERSION = 'dims-bank-v1';
const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Обслуживаем только свой источник. Supabase и прочие API — всегда напрямую в сеть.
  if (url.origin !== self.location.origin) return;

  // Навигация: сеть -> кэш офлайн-страницы.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(VERSION);
        const offline = await cache.match(OFFLINE_URL);
        if (offline) return offline;
        return new Response('Нет подключения к интернету', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }),
    );
    return;
  }

  // Статические ресурсы: отдаём из кэша, параллельно обновляем.
  const isStaticAsset =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest';

  if (isStaticAsset) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
  }
});
