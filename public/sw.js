// Basechan Staff PWA Service Worker
const CACHE_NAME = 'basechan-shell-v2';
const BRIEFING_CACHE = 'morning-briefing-v1';

const STATIC_ASSETS = [
  '/',
  '/favicon.png',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== BRIEFING_CACHE)
          .map((name) => caches.delete(name))
      );
    }).then(() => self.clients.claim())
  );
});

// Network-First strategy with Cache Fallback for navigation and static resources
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Exclude Firebase API endpoints and WebSockets/gRPC calls from SW fetch interception
  if (
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('firestore') ||
    event.request.method !== 'GET'
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(event.request);
        if (cachedResponse) {
          return cachedResponse;
        }
        if (event.request.mode === 'navigate') {
          return caches.match('/');
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
  );
});

// Interactive Notification Logic
self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action;

  notification.close();

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      let client = clientList.find((c) => c.visibilityState === 'visible') || clientList[0];

      if (client) {
        client.focus();
        if (action === 'clock-in') {
          client.postMessage({ type: 'TRIGGER_ACTION', action: 'trigger-clock-in' });
        } else if (action === 'sign-out') {
          client.postMessage({ type: 'TRIGGER_ACTION', action: 'trigger-signout' });
        }
        return;
      }

      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});

// Morning Preloading via Periodic Sync
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'morning-debrief-preload') {
    event.waitUntil(preloadDebriefData());
  }
});

async function preloadDebriefData() {
  const cache = await caches.open(BRIEFING_CACHE);
  return cache.addAll([
    '/',
    '/favicon.png'
  ]);
}
