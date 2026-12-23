// Outils partagés par tous les écrans
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n[k] = v;
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.filter(k => k != null));
  return n;
}
export const icon = id => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + id); s.setAttribute('aria-hidden', 'true'); s.append(u); return s;
};
let tt;
export function toast(m, ms = 2800) {
  const t = $('#toast'), top = $('dialog[open]') || document.body; if (t.parentNode !== top) { top.append(t); t.offsetWidth; } // visible au-dessus d'un panneau ouvert
  t.textContent = m; t.classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), ms);
}
// Safari perd l'accès aux fichiers relus depuis sa base dès que la fiche est réécrite : on range les octets, et on refait un fichier en mémoire à la lecture.
async function inside(v, f) {
  if (v instanceof Blob || (v && v.octets)) return f(v); if (Array.isArray(v)) return Promise.all(v.map(x => inside(x, f)));
  if (v && Object.getPrototypeOf(v) === Object.prototype) { const o = {}; for (const k in v) o[k] = await inside(v[k], f); return o; } return v;
}
const down = v => inside(v, async b => b instanceof Blob ? { octets: await b.arrayBuffer(), type: b.type } : b);
const back = v => inside(v, async b => { try { return new Blob([b instanceof Blob ? await b.arrayBuffer() : b.octets], { type: b.type || 'image/jpeg' }); } catch { return null; } });
export function store(dbName, table) {
  const open = () => new Promise((ok, ko) => {
    const q = indexedDB.open(dbName, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(table, { keyPath: 'id' });
    q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error);
  });
  const run = async (mode, fn, after = v => v) => {
    const db = await open();
    try {
      return await after(await new Promise((ok, ko) => {
        const t = db.transaction(table, mode), r = fn(t.objectStore(table));
        t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error);
      }));
    } finally { db.close(); }
  };
  return {
    all: () => run('readonly', s => s.getAll(), back),
    get: id => run('readonly', s => s.get(id), back),
    keys: () => run('readonly', s => s.getAllKeys()),
    put: async v => { const d = await down(v); return run('readwrite', s => s.put(d)); },
    del: id => run('readwrite', s => s.delete(id))
  };
}
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
export const toBlob = (c, q = .95) => new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error('Image trop lourde')), 'image/jpeg', q));
// Lit un fichier image et renvoie un canvas limité à `max` pixels de côté
export async function toCanvas(blob, max) {
  const b = await createImageBitmap(blob), k = Math.min(1, max / Math.max(b.width, b.height));
  const c = canvas(b.width * k, b.height * k), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, c.height); b.close && b.close();
  return c;
}
export async function share(blobs, name) {
  const files = blobs.map((b, i) => new File([b], `${name}_${i + 1}.jpg`, { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; if (e.name === 'NotAllowedError') { toast('Touche Enregistrer encore une fois pour envoyer dans Photos', 4500); return false; } }
  }
  files.forEach((f, i) => setTimeout(() => {
    const a = el('a', { download: f.name }); a.href = URL.createObjectURL(f); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 400 * i));
  return true;
}
export const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
export const series = store('remonte', 'series');
const index = store('remonte_index', 'i'); // fiche légère de chaque série (nom, date, 3 vignettes) : les photos ne sont lues qu'au besoin
async function card(rec) {
  const mini = []; for (const b of rec.blobs.filter(Boolean).slice(0, 3)) try { mini.push(await toBlob(await toCanvas(b, 420), .85)); } catch {}
  return turnOf(rec.id, async () => { const c = { name: rec.name, ...await index.get(rec.id), id: rec.id, date: rec.date, n: rec.blobs.filter(Boolean).length, dec: !!rec.srcs, mini }; await index.put(c); return c; }); // le nom et l'annonce déjà rangés restent
}
export async function listSeries() {
  const have = await index.all(), out = [];
  for (const id of await series.keys()) { const c = have.find(c => c.id === id); if (c) { if (c.dec === undefined) try { const r = await series.get(id), v = !!(r && r.srcs); await turnOf(id, async () => { const k = await index.get(id); if (k) await index.put({ ...k, dec: v }); }); c.dec = v; } catch {} out.push(c); continue; } try { const rec = await series.get(id); await series.put(rec); out.push(await card(rec)); } catch {} } // anciennes séries converties une fois
  return out.sort((a, b) => b.date - a.date);
}
export const openSeries = async id => { const r = await series.get(id); return { blobs: r.blobs.filter(Boolean), srcs: r.srcs && r.srcs.every(Boolean) ? r.srcs : null }; };
// Nom donné à la main : il reste. Sinon la série porte le titre de son annonce.
const lane = {}, turnOf = (id, f) => { const p = (lane[id] || Promise.resolve()).then(f); lane[id] = p.catch(() => {}); return p; };
export const seriesCard = id => index.get(id).then(c => c || null);
export const nameSeries = (id, name) => turnOf(id, async () => { const c = await index.get(id); if (c) await index.put({ ...c, name: name || (c.ad && c.ad.title) || '', auto: !name }); });
export const saveAd = (id, ad) => turnOf(id, async () => { const c = await index.get(id); if (c) await index.put({ ...c, ad, ...(!c.name || c.auto ? { name: ad.title || c.name || '', auto: true } : {}) }); });
export const titleOf = c => c.name || 'Article sans nom';
export const setPublished = (id, on) => turnOf(id, async () => { const c = await index.get(id); if (c) await index.put({ ...c, pub: on ? Date.now() : 0 }); });
// série relue depuis une sauvegarde
export async function putBack(rec, { name, auto, ad, pub }) { await series.put(rec); await card(rec); await turnOf(rec.id, async () => index.put({ ...await index.get(rec.id), name: name || '', auto: !!auto, ad, pub: pub || 0 })); }
// perm : anciennes places dans le nouvel ordre. L'ordre est retenu, pour qu'un « Enregistrer » depuis l'onglet d'origine ne le défasse pas
export async function reorder(id, perm) {
  const rec = await series.get(id), move = a => a && a.length === perm.length ? perm.map(i => a[i]) : a; if (!rec || rec.blobs.length !== perm.length || !rec.blobs.every(Boolean)) throw new Error('Photos illisibles');
  rec.blobs = move(rec.blobs); rec.srcs = move(rec.srcs); await series.put(rec); await card(rec); await turnOf(id, async () => { const c = await index.get(id); await index.put({ ...c, order: c.order && c.order.length === perm.length ? move(c.order) : perm }); });
}
export const dropSeries = async id => { await series.del(id); await index.del(id); };
// Même travail enregistré deux fois : la série est mise à jour au lieu d'être doublée. `srcs` : photos avant décor.
export async function saveSeries(blobs, from, srcs) {
  const K = 'remonte_serie_' + from, id = +localStorage.getItem(K) || Date.now(); localStorage.setItem(K, id); // réservé tout de suite : deux appuis rapprochés ne font qu'une série
  try {
    const old = await seriesCard(id), o = old && old.order, sort = a => a && o && o.length === a.length ? o.map(i => a[i]) : a, rec = { id, date: old ? old.date : Date.now(), blobs: sort(blobs), srcs: sort(srcs) }; await series.put(rec); await card(rec); tell('serie', { from, id }); return true;
  } catch { toast('Plus de place sur le téléphone : supprime une série', 5000); return false; }
}
export async function createSeries(blobs) { const rec = { id: Date.now(), date: Date.now(), blobs }; await series.put(rec); await card(rec); return rec.id; }
// « Enregistrer » mettra à jour cette série ; un autre onglet qui y était relié en refera une à part
export const linkSeries = (from, id) => { for (const t of ['crop', 'decor']) if (localStorage.getItem('remonte_serie_' + t) === String(id)) newSeries(t); localStorage.setItem('remonte_serie_' + from, id); turnOf(+id, async () => { const c = await index.get(+id); if (c && c.order) { const { order, ...rest } = c; await index.put(rest); } }).catch(() => {}); };
// Un transfert remplace le contenu de l'onglet : on retient d'où viennent les photos et leur état, pour savoir si quelque chose serait perdu
export const mark = (tab, sigs, origin) => localStorage.setItem('remonte_origine_' + tab, JSON.stringify({ sigs, origin }));
export async function safe(tab, sigs, from) {
  let m; try { m = JSON.parse(localStorage.getItem('remonte_origine_' + tab)); } catch { /* rien */ }
  if (!m || !m.origin || !sigs.every(s => m.sigs.includes(s))) return false;
  return m.origin === from || (await series.keys()).some(id => 'serie' + id === m.origin);
}
// garde à part un travail qui n'est dans aucune série ; faux si on renonce au transfert
export async function rescue(blobs, srcs) {
  try { const id = Date.now(), rec = { id, date: id, blobs, srcs }; await series.put(rec); await card(rec); toast('Les photos d\'avant sont gardées dans Séries', 4500); return true; }
  catch { return confirm('Plus de place pour garder les photos déjà dans cet onglet. Les remplacer quand même ?'); }
}
export const seriesOf = from => 'serie' + localStorage.getItem('remonte_serie_' + from);
export const newSeries = from => { localStorage.removeItem('remonte_serie_' + from); tell('detache', { from }); };
const ears = {}, tell = (k, v) => (ears[k] || []).forEach(f => f(v)); export const hear = (k, f) => { (ears[k] = ears[k] || []).push(f); };
// Travail en cours, gardé sur le téléphone jusqu'à ce qu'on le retire
const desk = store('remonte_travail', 't'); let full = false;
// une écriture et un retrait de la même photo se font dans l'ordre demandé : sans cela, une photo retirée pendant son enregistrement reviendrait à la réouverture
const line = {}, after = (id, f) => { const p = (line[id] || Promise.resolve()).then(f), end = () => { if (line[id] === q) delete line[id]; }, q = p.then(end, end); line[id] = q; return p; };
export const keep = async rec => { try { await after(rec.id, () => desk.put(rec)); } catch { if (!full) { full = true; toast('Plus de place : ce travail ne sera pas gardé à la fermeture', 5000); } } };
export const drop = id => after(id, () => desk.del(id)).catch(() => {});
export const kept = async kind => (await desk.all().catch(() => [])).filter(r => r.kind === kind).sort((a, b) => a.ord - b.ord);
export const copyOf = async f => new Blob([await f.arrayBuffer()], { type: f.type || 'image/jpeg' });
// Ouvre le choix de photos
export function pick(multiple, cb) {
  const i = $('#picker'); i.multiple = multiple; i.value = '';
  i.onchange = () => { const f = [...i.files]; if (f.length) cb(f); };
  i.click();
}
const hooks = {};
export const onShow = (tab, fn) => { hooks[tab] = fn; };
export function go(tab) {
  document.body.dataset.tab = tab; $('#toast').classList.remove('show');
  $$('.screen').forEach(s => { s.hidden = s.id !== 's-' + tab; });
  $$('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.go === (tab === 'serie' ? 'series' : tab) ? 'page' : 'false'));
  scrollTo(0, 0); hooks[tab] && hooks[tab]();
}
export function sheet(id, open) {
  const d = $(id);
  if (open) { d.showModal(); document.documentElement.classList.add('lock'); }
  else d.close();
}
