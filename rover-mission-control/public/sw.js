// Service Worker for TRAXIS Rover Control PWA
// v3 — Network-first with enhanced offline shell + background sync
const CACHE_NAME = 'traxis-v3';
const STATIC_CACHE = 'traxis-static-v3';
const API_CACHE = 'traxis-api-v3';

// Core shell assets (precached on install)
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/icon.svg',
  '/manifest.json'
];

// API paths that can be cached for offline reference (read-only endpoints)
const CACHEABLE_API = [
  '/api/weather/mission-safety',
  '/api/swarm/state',
  '/api/telemetry/history',
  '/api/vision/stats'
];

// Install: cache shell + skip waiting
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
});

// Activate: clean ALL old caches
self.addEventListener('activate', (event) => {
  const keepCaches = [CACHE_NAME, STATIC_CACHE, API_CACHE];
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter(n => !keepCaches.includes(n)).map(n => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// Fetch handler with strategy per request type
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET, socket.io, and POST/PUT/DELETE requests
  if (event.request.method !== 'GET') return;
  if (url.pathname.startsWith('/socket.io')) return;

  // Skip non-http(s) schemes (chrome-extension://, etc.) — they can't be cached
  if (!url.protocol.startsWith('http')) return;

  // Strategy 1: Cacheable API — Stale-while-revalidate (show cached, update in background)
  if (CACHEABLE_API.some(path => url.pathname.startsWith(path))) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        const fetchPromise = fetch(event.request).then((response) => {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  // Strategy 2: Non-cacheable API — Network only (real-time control data)
  if (url.pathname.startsWith('/api')) return;

  // Strategy 3: Static assets (JS/CSS/images) — Cache-first for Vite hashed files
  if (url.pathname.match(/\.(js|css|woff2?|png|jpg|svg|webp|ico|wasm)(\?.*)?$/)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        const response = await fetch(event.request);
        if (response.ok) cache.put(event.request, response.clone());
        return response;
      }).catch(() => caches.match(event.request))
    );
    return;
  }

  // Strategy 4: Navigation/HTML — Network-first (always try fresh)
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request) || caches.match('/index.html'))
  );
});

// Background sync for offline mission uploads
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-mission-data') {
    event.waitUntil(syncMissionData());
  }
});

async function syncMissionData() {
  // Placeholder for offline mission queue sync
  const cache = await caches.open(API_CACHE);
  const keys = await cache.keys();
  console.log('[SW] Sync: cached API entries:', keys.length);
}

// Push notifications for mission alerts
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'TRAXIS Alert', body: 'Mission update' };
  event.waitUntil(
    self.registration.showNotification(data.title || 'TRAXIS', {
      body: data.body || 'Rover status update',
      icon: '/icon.svg',
      badge: '/icon.svg',
      vibrate: [200, 100, 200],
      tag: 'traxis-alert',
      data: data.url || '/'
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data || '/')
  );
});
