const CACHE = 'athar-v7';
const SHELL = ['./', './index.html', './app.js', './sync.js', './app.css', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/icon-180.png'];

self.addEventListener('install', event => {
    // نجيب الملفات من الشبكة مباشرة، مش من كاش المتصفح، عشان النسخة الجديدة توصل فعلًا
    event.waitUntil(
        caches.open(CACHE).then(cache => Promise.all(SHELL.map(url =>
            fetch(new Request(url, { cache: 'reload' }))
                .then(res => { if (res && res.ok) return cache.put(url, res); })
                .catch(() => {})
        ))).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    if (request.mode === 'navigate') {
        event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
        return;
    }
    event.respondWith(
        caches.match(request).then(hit => hit || fetch(request).then(response => {
            const copy = response.clone();
            caches.open(CACHE).then(cache => cache.put(request, copy));
            return response;
        }))
    );
});

// A reminder shown by the page itself while the app is open. There is no server here, so nothing can wake the phone on its own.
self.addEventListener('notificationclick', event => {
    event.notification.close();
    event.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
        for (const client of list) { if ('focus' in client) return client.focus(); }
        return self.clients.openWindow('./');
    }));
});
