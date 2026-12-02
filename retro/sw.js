/* Offline-Cache für RETRO REVIVAL AI – Version 2026-12-02-4
   - App-Shell + Plattform: beim Installieren vorgeladen, danach "erst Netz, sonst Cache" (Updates kommen an).
   - Laufzeiten (vendor/): "erst Cache, sonst Netz" – einmal geladen, dann offline. Eigener, versionierter Cache. */
const V = 'retro-2026-12-02-4', RT = 'retro-rt-v1';
const SHELL = ['./', './index.html', './player.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png',
  './platform/vault.js', './platform/controls.js', './platform/vm.js', './platform/views.js', './platform/player.js', './platform/platform.css'];
const CDN = [];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== RT && k !== 'retro-cdn').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url);
  if (u.origin === location.origin) {
    if (u.pathname.indexOf('/vendor/') >= 0 || u.pathname.indexOf('/free/') >= 0) {
      e.respondWith(caches.match(r, { ignoreSearch: true }).then(m => m || fetch(r).then(res => { if (res.ok && res.status === 200) { const c = res.clone(); caches.open(RT).then(x => x.put(r, c)); } return res; })));
      return;
    }
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })
      .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match(u.pathname.endsWith('player.html') ? './player.html' : './index.html') : undefined))));
    return;
  }
  if (CDN.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) {
    e.respondWith(caches.open('retro-cdn').then(c => c.match(r).then(m => m || fetch(r).then(res => { if (res.ok && (res.type === 'cors' || res.type === 'basic')) c.put(r, res.clone()); return res; }))));
  }
});
