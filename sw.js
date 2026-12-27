// Changer VERSION à chaque mise à jour de l'app.
const VERSION = 'v1', SHELL = 'tqm-shell-' + VERSION, TILES = 'tqm-tiles', MAX = 3000;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'sprites.js', 'mapstyle.js', 'manifest.webmanifest', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css',
  'fonts/dotgothic.woff2', 'fonts/mplus-500.woff2', 'fonts/mplus-800.woff2', 'data/poi.json', 'data/rail.json', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('tqm-shell-') && n !== SHELL).map(n => caches.delete(n)))).then(() => self.clients.claim())));

let puts = 0;
async function save(key, res) {
  try {
    const c = await caches.open(TILES); await c.put(key, res);
    if (++puts % 100 === 0) { const k = await c.keys(); await Promise.all(k.filter(r => r.url.endsWith('.pbf')).slice(0, Math.max(0, k.length - MAX)).map(r => c.delete(r))); }
  } catch {}
}
// Tuiles déjà vues : servies du cache. L'URL contient une version datée, retirée de la clé pour survivre aux mises à jour.
async function tile(e, url) {
  const key = url.origin + url.pathname.replace(/^\/planet\/[^/]+\//, '/planet/');
  const hit = await caches.match(key, { cacheName: TILES }); if (hit) return hit;
  const res = await fetch(e.request); if (res.ok) e.waitUntil(save(key, res.clone())); return res;
}
async function tilejson(e) {
  const net = fetch(e.request).then(r => { if (r.ok) e.waitUntil(save(e.request.url, r.clone())); return r; });
  net.catch(() => {});
  const old = await caches.match(e.request.url, { cacheName: TILES });
  if (!old) return net;
  return Promise.race([net.catch(() => old), new Promise(ok => setTimeout(ok, 2500, old))]);
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.hostname === 'tiles.openfreemap.org') return e.respondWith(url.pathname.endsWith('.pbf') ? tile(e, url) : tilejson(e));
  if (url.origin === location.origin) e.respondWith(caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
