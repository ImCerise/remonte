// Toujours la dernière version en ligne, copie locale si pas de réseau
const C = 'remonte-cache', KEEP = [C, 'remonte-modele'];
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin || r.url.includes('app.js?t=') || r.url.endsWith('.onnx')) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(r.url, { cache: 'no-store', redirect: r.mode === 'navigate' ? 'manual' : 'follow' });
      if (res.ok) { const c = await caches.open(C); c.put(r, res.clone()); }
      return res;
    } catch (err) { const m = await caches.match(r); if (m) return m; throw err; }
  })());
});
