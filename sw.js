// Fabriqué à chaque publication. L'app s'ouvre depuis le téléphone ; une version neuve n'est gardée que si tous ses fichiers sont arrivés intacts.
const FILES = {
 "index.html": "fa2e8b8fdc0f125c73d43b603c1d519dff9d1f4bb3af54c79715ad2712e241c3",
 "app.css": "5c5252c59fe602bb94c9ece58000956816f69374cf85ab704d13fa24e04bffcf",
 "icone-gilet.png": "df36ebeddf8ed24e6b661187ab57054698cd236139e8459c23cd9550abe49a41",
 "prompts.js": "1dd91ef919f740373607474d581cf1b6fb82db8a671b06db53f340f91c3783d8",
 "app.js": "a6eb69b90e2fc4ac221ff1c1ac8e5900a07d0f7f4e7433fdda521e27b93beed9",
 "apparence.js": "7d3f8168967b7e605564acbec040d22476f3693c0d8974613ce345886144b6f1",
 "android.js": "05b19a7910eaf2c28a76babeee86b5d7566790d28027f4ff87eb897ab7059594",
 "lib.js": "d53c17a19565ff5e91e1dffb55dfae2587d3dcfaf2e6e60ce997b65eec30b540",
 "trous.js": "98bd39e1d7de00599fb4368ef06a4b79db7dfeb3eeb6c1f93fa353ffc8c80254",
 "sauvegarde.js": "7850218da52aee64dae79fb1b8bcbac3294283a8c3177d671f3ddac8ff554658",
 "crop.js": "ae85312b5de72785eca53d36f167c058376cc9f36129b90c180356041e85a1fa",
 "vue.js": "c527bd13de45771c0bbdb295a4c2196020023f4694ba7cb2dbd53bc503e0441f",
 "recadrer.js": "975440e6fba6e980754ef460623b2bbd6de63f014014ccb08223a03ff5b02adc",
 "annonce.js": "2d317574f859b3b03765382fdd4fc8e81717b48ceebcf81a715729789dffb8a1",
 "choisir.js": "ab0ecb9207c3b36fe391d87e0a933f5702f4f5305097b3f2371e146dcde27425",
 "gemini.js": "6f51972c654b4fd5cea21b22e1c8bedb1ccaa20c850878762e38bb08e8e409a0",
 "chat.js": "f1fe743b983bf8268dcda79da443abc6d2de8d7a14fb609b4f0c453bc20d8d75",
 "taille.js": "9b79583fa76928c09f4d4487eb208a45d0db43f6eca9cf52e334edefb98de814",
 "mesures.js": "69cca71c8f828b967b3c5b288130a1dcc934a831a2953666236521a802e1f5f6",
 "etiquette.js": "442a92822956309e95b2b44c04b8e3d7fb79b5bc2bb4bb20f878e3361bd93bd8",
 "mini-70.jpg": "ce88db2efeba87bd8dc3ceb0390a662d7d9fd36cc5302cc65715a045ef930ab1",
 "mini-air.jpg": "e0dda6a7f2038a3b8887f744accf8c82378a5e508f17e7c09635b0b880a5b1bb",
 "mini-cosmos.jpg": "b518e3aba4f16b95556c2647b03cc7932457e32ba6307401fc8c2a2a5b686142",
 "mini-denim.jpg": "e8b077bf9ad2ca1b08ef2711983820d21a5c05e1afff0b20c4f7cc039a979083",
 "mini-eau.jpg": "10c76a82cbeda8db993af82972faffe24de091cd42f9831e8d7226b134e2cd94",
 "mini-feu.jpg": "462398b9f3f87d746a4a5ae2f37539a55767bf6e2bb32d6ead4514587ad47e8d",
 "mini-galet.jpg": "60e2f399bd64a1b1fbefaa045858328551aa6bed00fe2449ebb79b2d00281650",
 "mini-minuit.jpg": "bebe4a0f703328548a21f08586d491547f65c1fc980172d0dde8b15e973c3513",
 "mini-plante.jpg": "e7857cf57282c7cdde90f8a55d881d6de52e693d4158c9fed89120b2961f39a1",
 "mini-terre.jpg": "b48c6975f573bd20e165590842d13d36a199ec219dbf2c038ac310079a1e94ec"
};
const BACKS = {
 "fond-70.jpg": "c5f9743890dd",
 "fond-air.jpg": "65fccf6b5c7c",
 "fond-cosmos.jpg": "04d75aa465e2",
 "fond-denim.jpg": "8b1b6d780587",
 "fond-eau.jpg": "3800b804d806",
 "fond-feu.jpg": "24574098f0b4",
 "fond-galet.jpg": "a5096607ced1",
 "fond-minuit.jpg": "ed097dc4e4f1",
 "fond-plante.jpg": "7249f5374d36",
 "fond-terre.jpg": "e35d9c228b4b"
};
const CACHE = 'remonte-785264b9f7', BACK = 'remonte-fonds', BASE = new URL('./', location.href).pathname;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
self.addEventListener('install', e => e.waitUntil((async () => {
  try {
    const c = await caches.open(CACHE);
    await Promise.all(Object.entries(FILES).map(async ([f, sum]) => {
      const r = await fetch(f + '?h=' + sum.slice(0, 12), { cache: 'no-store' }), b = await r.arrayBuffer();
      if (!r.ok || hex(await crypto.subtle.digest('SHA-256', b)) !== sum) throw new Error('Fichier incomplet : ' + f);
      await c.put(f, new Response(b, { headers: { 'content-type': r.headers.get('content-type') || 'text/plain' } }));
    }));
  } catch (err) { await caches.delete(CACHE); throw err; }
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== BACK) await caches.delete(k);
  const b = await caches.open(BACK); for (const r of await b.keys()) { const u = new URL(r.url), f = u.pathname.slice(BASE.length); if (u.search !== '?h=' + BACKS[f]) await b.delete(r); }
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.searchParams.has('t') || !u.pathname.startsWith(BASE)) return;
  const f = u.pathname.slice(BASE.length) || 'index.html', back = f in BACKS, key = back ? f + '?h=' + BACKS[f] : f; if (!back && !(f in FILES)) return;
  e.respondWith((async () => {
    const c = await caches.open(back ? BACK : CACHE), had = await c.match(key); if (had) return had;
    const r = await fetch(back ? key : e.request); if (r.ok && back) await c.put(key, r.clone()).catch(() => {}); return r;
  })());
});
