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
// undo : ajoute un bouton au message, Annuler si `label` manque
export function toast(m, ms = 2800, undo, label = 'Annuler') {
  const t = $('#toast'), top = $('dialog[open]') || document.body; if (t.parentNode !== top) { top.append(t); t.offsetWidth; } // visible au-dessus d'un panneau ouvert
  t.replaceChildren(m); t.classList.toggle('act', !!undo); if (undo) t.append(el('button', { type: 'button', onclick: () => { t.classList.remove('show', 'act'); undo(); } }, label)); t.classList.add('show');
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
// l'iPhone rend une image noire au-delà d'environ 16 millions de pixels : une photo plus grande est réduite juste en dessous
const AREA = 16e6;
// taille lue dans l'en-tête du fichier : ouvrir la photo entière pour la connaître doublait le travail
async function sizeOf(blob) {
  const d = new DataView(await blob.slice(0, 262144).arrayBuffer()), n = d.byteLength; if (n < 26) return 0;
  if (d.getUint32(0) === 0x89504e47) return d.getUint32(16) * d.getUint32(20); if (d.getUint16(0) !== 0xffd8) return 0;
  for (let p = 2; p + 9 < n && d.getUint8(p) === 255;) { const m = d.getUint8(p + 1); if (m === 255) { p++; continue; } if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return d.getUint16(p + 5) * d.getUint16(p + 7); p += 2 + d.getUint16(p + 2); } return 0;
}
export async function fit(blob) {
  const a = await sizeOf(blob); if (a && a <= AREA) return blob; const b = await createImageBitmap(blob), w = b.width, h = b.height; b.close && b.close();
  return w * h <= AREA ? blob : shrink(blob, Math.floor(Math.max(w, h) * Math.sqrt(AREA / (w * h))), .95);
}
// Chrome sur Android refuse plus de 10 fichiers ou 50 Mo à la fois : les photos partent alors en plusieurs envois
const ANDROID = /Android/i.test(navigator.userAgent), MANY = 10, HEAVY = 48e6;
async function shareLots(files, at = 0) {
  let n = at, size = 0; while (n < files.length && n - at < MANY && (n === at || size + files[n].size <= HEAVY)) size += files[n++].size;
  try { await navigator.share({ files: files.slice(at, n) }); } catch (e) { if (e.name !== 'AbortError') toast('Partage refusé par le téléphone', 60000, () => shareLots(files, at), 'Réessayer'); return false; }
  if (n < files.length) toast(`${n} photos sur ${files.length}`, 120000, () => shareLots(files, n), 'La suite'); return true;
}
// Android n'a pas de « Enregistrer les images » dans son partage : le bouton écrit les photos sur le téléphone, et le partage reste proposé juste après
export const OUT = ANDROID ? 'Enregistrer' : 'Partager', OUTICON = ANDROID ? 'down' : 'share';
let saving = false;
async function saveAll(files) {
  if (saving) return false; saving = true; const n = files.length;
  try {
    for (const [i, f] of files.entries()) {
      toast(n > 1 ? `Enregistrement ${i + 1} sur ${n}` : 'Enregistrement', 5000);
      const a = el('a', { download: f.name }); a.href = URL.createObjectURL(f); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 600000); // Chrome demande son accord au premier envoi : l'image doit rester prête jusqu'à la réponse
      await new Promise(ok => setTimeout(ok, 400));
    }
  } finally { saving = false; }
  toast(n > 1 ? `${n} photos envoyées vers la galerie, album Download` : 'Photo envoyée vers la galerie, album Download', 9000, () => shareLots(files), 'Partager'); return true;
}
export async function share(blobs, name) {
  if (ANDROID) return saveAll(blobs.map((b, i) => new File([b], `${name}_${stamp().slice(8)}_${String(i + 1).padStart(2, '0')}.jpg`, { type: 'image/jpeg' }))); // heure dans le nom : un second enregistrement n'est pas pris pour un doublon
  const files = blobs.map((b, i) => new File([b], `${name}_${i + 1}.jpg`, { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; if (e.name === 'NotAllowedError') { toast('Touche Partager encore une fois', 4500); return false; } }
  }
  files.forEach((f, i) => setTimeout(() => {
    const a = el('a', { download: f.name }); a.href = URL.createObjectURL(f); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 400 * i));
  return true;
}
export const stamp = () => new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
export const series = store('remonte', 'series');
// captures d'origine des photos recadrées, une par une : rangées avec l'article, elles le rendaient trop lourd pour être écrit au-delà de 35 photos
const frames = store('remonte_cadres', 'c'), slot = (id, pid) => id + '/' + pid;
export const frameOf = async (id, pid, crop) => crop.f || ((await frames.get(slot(id, pid)).catch(() => null)) || {}).f || null;
// fiches gardées en mémoire : relire toutes les vignettes à chaque retour à l'accueil prenait une demi-seconde avec 150 articles
const index = (db => {
  let mem = null, wait = null, ver = 0; const copy = c => c && { ...c, ...(c.ad ? { ad: JSON.parse(JSON.stringify(c.ad)) } : {}) };
  const load = async () => { for (;;) { const v = ver, all = await db.all(); if (v === ver) return mem = new Map(all.map(c => [c.id, c])); } }; // une fiche écrite pendant la lecture : on relit
  const ready = () => mem ? Promise.resolve(mem) : wait = wait || load().finally(() => { wait = null; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { mem = null; ver++; } });
  return {
    all: async () => [...(await ready()).values()].map(copy), get: async id => copy(mem ? mem.get(id) : await db.get(id)),
    put: async c => { await db.put(c); ver++; if (mem) mem.set(c.id, copy(c)); }, del: async id => { await db.del(id); ver++; if (mem) mem.delete(id); }
  };
})(store('remonte_index', 'i')); // fiche légère de chaque série (nom, date, 3 vignettes) : les photos ne sont lues qu'au besoin
async function card(rec, same) { // same : les trois premières photos n'ont pas changé, leurs vignettes non plus
  const old = same && await index.get(rec.id), mini = [...(old && old.mini || [])]; if (mini.length !== Math.min(3, rec.blobs.filter(Boolean).length)) mini.length = 0; if (!mini.length) for (const b of rec.blobs.filter(Boolean).slice(0, 3)) try { mini.push(await shrink(b, 420, .85)); } catch {}
  return turnOf(rec.id, async () => { const c = { name: rec.name, ...await index.get(rec.id), id: rec.id, date: rec.date, n: rec.blobs.filter(Boolean).length, todo: Object.values(rec.crops || {}).filter(c => c.check).length, mini }; await index.put(c); return c; }); // le nom et l'annonce déjà rangés restent
}
// une écriture commencée est notée : si l'app est fermée au milieu, la fiche est refaite à la réouverture
const DUE = 'remonte_a_refaire', due = () => { try { const a = JSON.parse(localStorage.getItem(DUE) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }, mark = (id, on) => { const a = due().filter(i => i !== id); if (on) a.push(id); try { a.length ? localStorage.setItem(DUE, JSON.stringify(a)) : localStorage.removeItem(DUE); } catch { /* rien */ } };
const write = async (rec, same) => { mark(rec.id, true); await series.put(rec); await card(rec, same); mark(rec.id); };
let healed;
const heal = () => healed = healed || (async () => { for (const id of start) await writing(id, async () => { const rec = await series.get(id); rec ? await card(rec) : await wipe(id); mark(id); }).catch(() => {}); })(), start = due();
export async function listSeries() {
  await heal();
  const have = new Map((await index.all()).map(c => [c.id, c])), out = [];
  for (const id of await series.keys()) { const c = have.get(id); if (c) { out.push(c); continue; } try { const c = await writing(id, async () => { const now = await index.get(id); if (now) return now; const rec = await series.get(id); if (!rec) return null; await series.put(rec); return card(rec); }); if (c) out.push(c); } catch {} } // à son tour : jamais pendant qu'une photo s'y ajoute
  // anciennes séries converties une fois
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
export const saveAd = (id, ad) => patchCard(id, c => !c.ad && !ad.last && !ad.info && !ad.mes ? {} : ({ ad, ...(!c.name || c.auto ? { name: ad.title || c.name || '', auto: true } : {}) }));
export const titleOf = c => c.name || 'Article sans nom';
export const setPublished = (id, on) => patchCard(id, () => ({ pub: on ? Date.now() : 0 }));
export const setOff = (id, off) => patchCard(id, () => ({ off })); // photos décochées la dernière fois
// série relue depuis une sauvegarde
export async function putBack(rec, { name, auto, ad, pub }) { gone.delete(rec.id); await writing(rec.id, () => write(rec)); await patchCard(rec.id, () => ({ name: name || '', auto: !!auto, ad, pub: pub || 0 })); }
// Toutes les écritures d'une même série passent l'une après l'autre
const gone = new Set(), writing = (id, f) => turnOf('s' + id, f);
export const isGone = id => gone.has(id);
// Range des photos dans une série, créée au besoin. Rend ce qui a été retiré, pour pouvoir l'y remettre ; false si rien n'a pu être écrit. put : [{ pid, blob, crop }], crop : capture d'origine et son cadre ; del : [pid]
export const patchSeries = (id, { put = [], del = [], date = id }) => writing(id, async () => {
  if (gone.has(id)) return false;
  try {
    const rec = await series.get(id) || { id, date, blobs: [] }, ids = [...idsOf(rec)], blobs = [...rec.blobs], crops = { ...rec.crops }, first = ids.slice(0, 3).join(); let srcs = rec.srcs && [...rec.srcs];
    for (const { pid, blob, crop, at = ids.length } of put) { const i = ids.indexOf(pid); if (i < 0) { ids.splice(at, 0, pid); blobs.splice(at, 0, blob); } else blobs[i] = blob; if (crop) crops[pid] = crop; else if (crops[pid]) { delete crops[pid]; await frames.del(slot(id, pid)); } }
    const out = [], cut = []; for (const pid of del) { const i = ids.indexOf(pid); if (i < 0) continue; const c = crops[pid], f = c && await frameOf(id, pid, c); out.push({ pid, blob: blobs[i], crop: f ? { ...c, f } : undefined, at: i }); if (c) cut.push(pid); if (srcs && srcs.length === blobs.length) srcs.splice(i, 1); ids.splice(i, 1); blobs.splice(i, 1); delete crops[pid]; }
    if (!blobs.length) { const c = await index.get(id); if (c && c.ad && (c.ad.last || c.ad.info || c.ad.mes)) return false; await wipe(id); return out; }
    for (const pid in crops) if (crops[pid].f) { const { f, ...c } = crops[pid]; await frames.put({ id: slot(id, pid), f }); crops[pid] = c; }
    const now = { ...rec, blobs, ids, crops, srcs }; await write(now, blobs.every(Boolean) && first === ids.slice(0, 3).join() && !put.some(p => ids.indexOf(p.pid) < 3)); for (const pid of cut) await frames.del(slot(id, pid)); return out;
  } catch { toast('Plus de place sur le téléphone : supprime un article', 5000); return false; }
});
// perm : anciennes places dans le nouvel ordre
export const reorder = (id, perm) => writing(id, async () => {
  const rec = await series.get(id), move = a => a && a.length === perm.length ? perm.map(i => a[i]) : a; if (!rec || rec.blobs.length !== perm.length || !rec.blobs.every(Boolean)) throw new Error('Photos illisibles');
  rec.ids = move(idsOf(rec)); rec.blobs = move(rec.blobs); rec.srcs = move(rec.srcs); await write(rec);
});
export const dropSeries = id => { gone.add(id); tell('drop', id); return writing(id, () => wipe(id)); };
const wipe = async id => { mark(id, true); await series.del(id); await turnOf(id, () => index.del(id)); for (const k of await frames.keys()) if (String(k).startsWith(id + '/')) await frames.del(k); mark(id); };
// ancien onglet Décor : les photos qui y restaient sont rangées dans une série avant d'être retirées de l'onglet
export async function leaveDecor() {
  const K = 'remonte_serie_decor', old = (await kept('decor')).filter(r => r.jpg || r.f); if (old.length) {
    const blobs = old.map(r => r.jpg || r.f), was = await series.get(+localStorage.getItem(K) || 0).catch(() => null), done = was && blobs.every(b => was.blobs.some(x => x && x.size === b.size));
    if (!done) { const id = newId(), rec = { id, date: id, name: 'Photos de l\'onglet Décor', blobs, srcs: old.every(r => r.f) ? old.map(r => r.f) : undefined }; await series.put(rec); await card(rec); }
    for (const r of old) await drop(r.id);
  } localStorage.removeItem(K); return old.length;
}
export async function createSeries(photos, date) { const id = newId(); return await patchSeries(id, { date, put: photos.map(p => ({ pid: newPid(), ...p })) }) ? id : 0; }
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
  document.body.dataset.tab = tab; $('#toast').classList.remove('show', 'act');
  $$('.screen').forEach(s => { s.hidden = s.id !== 's-' + tab; });
  $$('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.go === (tab === 'serie' ? 'series' : tab) ? 'page' : 'false'));
  scrollTo(0, 0); hooks[tab] && hooks[tab]();
}
// second toucher d'un double toucher : il tombait sur la fenêtre qui vient de s'ouvrir, et la refermait ou décochait une photo
let tap = { t: 0, x: 0, y: 0 };
document.addEventListener('click', e => {
  if (!e.isTrusted) return; const d = e.target.closest && e.target.closest('dialog'), near = Math.abs(e.clientX - tap.x) < 30 && Math.abs(e.clientY - tap.y) < 30;
  if (d && near && e.timeStamp - tap.t < 450 && tap.d !== d) { e.preventDefault(); e.stopPropagation(); return; } tap = { t: e.timeStamp, x: e.clientX, y: e.clientY, d };
}, true);
export function sheet(id, open) {
  const d = $(id);
  if (open) { d.showModal(); document.documentElement.classList.add('lock'); }
  else d.close();
}
