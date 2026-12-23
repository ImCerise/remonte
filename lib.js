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
// undo : ajoute un bouton Annuler au message
export function toast(m, ms = 2800, undo) {
  const t = $('#toast'), top = $('dialog[open]') || document.body; if (t.parentNode !== top) { top.append(t); t.offsetWidth; } // visible au-dessus d'un panneau ouvert
  t.replaceChildren(m); t.classList.toggle('act', !!undo); if (undo) t.append(el('button', { type: 'button', onclick: () => { t.classList.remove('show', 'act'); undo(); } }, 'Annuler')); t.classList.add('show');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show', 'act'), ms);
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
    all: from => run('readonly', s => s.getAll(from && IDBKeyRange.bound(from, from + '\uffff')), back),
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
// copie réduite ; le canvas est vidé tout de suite, l'iPhone ne rend pas cette mémoire de lui-même
export async function shrink(blob, max, q) { const c = await toCanvas(blob, max); try { return await toBlob(c, q); } finally { c.width = c.height = 0; } }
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
  const mini = []; for (const b of rec.blobs.filter(Boolean).slice(0, 3)) try { mini.push(await shrink(b, 420, .85)); } catch {}
  return turnOf(rec.id, async () => { const c = { name: rec.name, ...await index.get(rec.id), id: rec.id, date: rec.date, n: rec.blobs.filter(Boolean).length, todo: Object.values(rec.crops || {}).filter(c => c.check).length, mini }; await index.put(c); return c; }); // le nom et l'annonce déjà rangés restent
}
export async function listSeries() {
  const have = await index.all(), out = [];
  for (const id of await series.keys()) { const c = have.find(c => c.id === id); if (c) { out.push(c); continue; } try { const rec = await series.get(id); await series.put(rec); out.push(await card(rec)); } catch {} } // anciennes séries converties une fois
  return out.sort((a, b) => b.date - a.date);
}
// chaque photo garde le même numéro d'un onglet à l'autre ; les séries d'avant en reçoivent un d'après leur place
let lastId = 0; export const newId = () => lastId = Math.max(Date.now(), lastId + 1);
export const newPid = () => 'p' + newId().toString(36) + Math.random().toString(36).slice(2, 6);
const idsOf = r => r.ids && r.ids.length === r.blobs.length ? r.ids : r.blobs.map((_, i) => r.id + '-' + i);
export const openSeries = async id => { const r = await series.get(id), ids = idsOf(r), ok = ids.map((_, i) => i).filter(i => r.blobs[i]); return { blobs: ok.map(i => r.blobs[i]), ids: ok.map(i => ids[i]), crops: r.crops || {}, srcs: r.srcs && r.srcs.every(Boolean) ? r.srcs : null }; };
// Nom donné à la main : il reste. Sinon la série porte le titre de son annonce.
const lane = {}, turnOf = (id, f) => { const p = (lane[id] || Promise.resolve()).then(f); lane[id] = p.catch(() => {}); return p; };
export const seriesCard = id => turnOf(id, () => index.get(id)).then(c => c || null);
const patchCard = (id, f) => turnOf(id, async () => { const c = await index.get(id); if (c) await index.put({ ...c, ...f(c) }); });
export const nameSeries = (id, name) => patchCard(id, c => ({ name: name || (c.ad && c.ad.title) || '', auto: !name }));
export const saveAd = (id, ad) => patchCard(id, c => ({ ad, ...(!c.name || c.auto ? { name: ad.title || c.name || '', auto: true } : {}) }));
export const titleOf = c => c.name || 'Article sans nom';
export const setPublished = (id, on) => patchCard(id, () => ({ pub: on ? Date.now() : 0 }));
export const setOff = (id, off) => patchCard(id, () => ({ off })); // photos décochées la dernière fois
// série relue depuis une sauvegarde
export async function putBack(rec, { name, auto, ad, pub }) { gone.delete(rec.id); await series.put(rec); await card(rec); await patchCard(rec.id, () => ({ name: name || '', auto: !!auto, ad, pub: pub || 0 })); }
// Toutes les écritures d'une même série passent l'une après l'autre
const gone = new Set(), writing = (id, f) => turnOf('s' + id, f);
// Range des photos dans une série, créée au besoin. put : [{ pid, blob, crop }], crop : capture d'origine et son cadre ; del : [pid]
export const patchSeries = (id, { put = [], del = [] }) => writing(id, async () => {
  if (gone.has(id)) return false;
  try {
    const rec = await series.get(id) || { id, date: id, blobs: [] }, ids = [...idsOf(rec)], blobs = [...rec.blobs], crops = { ...rec.crops }; let srcs = rec.srcs && [...rec.srcs];
    for (const { pid, blob, crop } of put) { const i = ids.indexOf(pid); if (i < 0) { ids.push(pid); blobs.push(blob); } else blobs[i] = blob; if (crop) crops[pid] = crop; else delete crops[pid]; }
    for (const pid of del) { const i = ids.indexOf(pid); if (i < 0) continue; if (srcs && srcs.length === blobs.length) srcs.splice(i, 1); ids.splice(i, 1); blobs.splice(i, 1); delete crops[pid]; }
    if (!blobs.length) { const c = await index.get(id); if (c && c.ad && (c.ad.last || c.ad.info || c.ad.mes)) return false; await series.del(id); await turnOf(id, () => index.del(id)); return true; }
    const now = { ...rec, blobs, ids, crops, srcs }; await series.put(now); await card(now); return true;
  } catch { toast('Plus de place sur le téléphone : supprime un article', 5000); return false; }
});
// perm : anciennes places dans le nouvel ordre
export const reorder = (id, perm) => writing(id, async () => {
  const rec = await series.get(id), move = a => a && a.length === perm.length ? perm.map(i => a[i]) : a; if (!rec || rec.blobs.length !== perm.length || !rec.blobs.every(Boolean)) throw new Error('Photos illisibles');
  rec.ids = move(idsOf(rec)); rec.blobs = move(rec.blobs); rec.srcs = move(rec.srcs); await series.put(rec); await card(rec);
});
export const dropSeries = id => { gone.add(id); tell('drop', id); return writing(id, async () => { await series.del(id); await turnOf(id, () => index.del(id)); }); };
// ancien onglet Décor : les photos qui y restaient sont rangées dans une série avant d'être retirées de l'onglet
export async function leaveDecor() {
  const K = 'remonte_serie_decor', old = (await kept('decor')).filter(r => r.jpg || r.f); if (old.length) {
    const blobs = old.map(r => r.jpg || r.f), was = await series.get(+localStorage.getItem(K) || 0).catch(() => null), done = was && blobs.every(b => was.blobs.some(x => x && x.size === b.size));
    if (!done) { const id = newId(), rec = { id, date: id, name: 'Photos de l\'onglet Décor', blobs, srcs: old.every(r => r.f) ? old.map(r => r.f) : undefined }; await series.put(rec); await card(rec); }
    for (const r of old) await drop(r.id);
  } localStorage.removeItem(K); return old.length;
}
export async function createSeries(photos) { const id = newId(); return await patchSeries(id, { put: photos.map(p => ({ pid: newPid(), ...p })) }) ? id : 0; }
const ears = {};
export const tell = (k, v) => (ears[k] || []).forEach(f => f(v))
export const hear = (k, f) => { (ears[k] = ears[k] || []).push(f); };
// Travail en cours, gardé sur le téléphone jusqu'à ce qu'on le retire
const desk = store('remonte_travail', 't'); let full = false;
// une écriture et un retrait de la même photo se font dans l'ordre demandé : sans cela, une photo retirée pendant son enregistrement reviendrait à la réouverture
const line = {}, after = (id, f) => { const p = (line[id] || Promise.resolve()).then(f), end = () => { if (line[id] === q) delete line[id]; }, q = p.then(end, end); line[id] = q; return p; };
export const keep = async rec => { try { await after(rec.id, () => desk.put(rec)); } catch { if (!full) { full = true; toast('Plus de place : ce travail ne sera pas gardé à la fermeture', 5000); } } };
export const drop = id => after(id, () => desk.del(id)).catch(() => {});
export const kept = async kind => (await desk.all(kind).catch(() => [])).filter(r => r.kind === kind).sort((a, b) => a.ord - b.ord);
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
