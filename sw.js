// VMM Jharkhand Trackers service worker: makes the portal installable and opens fast.
// Pages are fetched fresh when online (so updates show at once); the saved copy is used only offline.
// Requests to the Google backend are never cached.
const CACHE = 'daily-tracker-v82';
const DATA = 'daily-tracker-data';   // kept across app updates; one copy per file
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const u = new URL(req.url);
  // fast-open demo: versioned data files (?v=…&c=1) never change, so they are served from the phone after the first download
  if (u.searchParams.get('c') === '1') {
    e.respondWith(caches.open(DATA).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { c.keys().then(ks => ks.forEach(k => { if (new URL(k.url).pathname === u.pathname && k.url !== req.url) c.delete(k); })); c.put(req, res.clone()); }
      return res;
    }))));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
});
