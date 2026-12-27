// Rete prima, copia salvata se manca la connessione. Aumenta il numero a ogni pubblicazione.
const CACHE = 'vigilanza-1';
const FILES = ['./', 'index.html', 'css/theme.css', 'css/app.css', 'js/logic.js', 'js/store.js', 'js/app.js', 'data/quesiti.json', 'data/fonti.json', 'fonts/titillium-400.woff2', 'fonts/titillium-600.woff2', 'fonts/titillium-700.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('vigilanza-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!saved) return net;
    net.catch(() => {});
    return Promise.race([net.catch(() => saved), new Promise(r => setTimeout(() => r(saved), 3000))]);
  })());
});
