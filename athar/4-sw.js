const CACHE_PREFIX = 'athar:/athar/:shell:';
const CACHE = CACHE_PREFIX + 'v1';
const SCOPE = new URL(self.registration.scope);
const SHELL = ['./', './index.html', './app.js', './app.css', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/icon-180.png'];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(() => caches.open(CACHE).then(cache => cache.match('./index.html'))));
        return;
    }
    event.respondWith(
        caches.open(CACHE).then(async cache => {
            const hit = await cache.match(request);
            if (hit) return hit;
            const response = await fetch(request);
            if (response.ok) await cache.put(request, response.clone()).catch(() => {});
            return response;
        })
    );
});

// A reminder shown by the page itself while the app is open. There is no server here, so nothing can wake the phone on its own.
self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
        for (const client of list) {
            const url = new URL(client.url);
            if ('focus' in client && url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname)) return client.focus();
        }
        return self.clients.openWindow('./');
    }));
});
