// Offline support. Bump VERSION whenever the app files change.
const VERSION = 'v17';
const CACHE = 'accounts-' + VERSION;
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'backend.js', 'icons.js', 'demo.js', 'xlsx.js', 'firebase-config.js', 'manifest.webmanifest', 'widget.html', 'widget.js', 'widget.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === location.origin;
  const lib = /(^|\.)gstatic\.com$/.test(url.hostname) && url.pathname.startsWith('/firebasejs/');
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!own && !lib && !font) return; // Firebase data and sign-in go straight to the network
  if (own) {
    // Network first, so updates arrive as soon as there's signal; cached copy when offline
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
    return;
  }
  // Libraries and fonts never change at a given URL: cache first
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
