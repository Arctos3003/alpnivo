// Macht die Web-App ohne Netz startbar. __FILES__ und __VERSION__ setzt scripts/pwa.mjs beim Bauen ein.
const BASE = new URL('./', location).pathname, APP = 'alpnivo-__VERSION__', TILES = 'alpnivo:tiles';
const FILES = __FILES__.map((f) => BASE + f);
const MAX_TILES = 2500;

// Holt nur, was fehlt. Läuft auch nach dem Start, weil andere Apps unter derselben Adresse den Cache leeren können.
async function fill() {
  const c = await caches.open(APP);
  await Promise.all(FILES.map(async (f) => { if (!(await c.match(f))) await c.add(new Request(f, { cache: 'reload' })); }));
}
self.addEventListener('install', (e) => e.waitUntil(fill().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('alpnivo-') && k !== APP).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

let count = 0;
async function tile(request) {
  const c = await caches.open(TILES);
  const hit = await c.match(request.url);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) {
    c.put(request.url, res.clone()).catch(() => {});
    if (++count % 100 === 0) c.keys().then((ks) => Promise.all(ks.slice(0, Math.max(0, ks.length - MAX_TILES)).map((k) => c.delete(k))));
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) {
    if (!u.pathname.startsWith(BASE)) return;
    if (e.request.mode === 'navigate') {
      e.waitUntil(fill().catch(() => {}));
      e.respondWith(fetch(e.request).then((r) => (r.ok ? r : Promise.reject())).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? caches.match(BASE)));
    } else e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
  } else if (u.hostname === 'tiles.openfreemap.org' || u.pathname.startsWith('/elevation-tiles-prod/')) e.respondWith(tile(e.request));
});
