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
export function store(dbName, table) {
  const open = () => new Promise((ok, ko) => {
    const q = indexedDB.open(dbName, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(table, { keyPath: 'id' });
    q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    try {
      return await new Promise((ok, ko) => {
        const t = db.transaction(table, mode), r = fn(t.objectStore(table));
        t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => ko(t.error);
      });
    } finally { db.close(); }
  };
  return {
    all: () => run('readonly', s => s.getAll()),
    put: v => run('readwrite', s => s.put(v)),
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
// Même travail enregistré deux fois : la série est mise à jour au lieu d'être doublée. `srcs` : photos avant décor.
export async function saveSeries(blobs, from, srcs) {
  const K = 'remonte_serie_' + from, id = +localStorage.getItem(K) || Date.now();
  try {
    const old = (await series.all()).find(s => s.id === id); await series.put({ id, date: old ? old.date : Date.now(), name: old && old.name, blobs, srcs });
    localStorage.setItem(K, id); return true;
  } catch { toast('Plus de place sur le téléphone : supprime une série', 5000); return false; }
}
export const newSeries = from => localStorage.removeItem('remonte_serie_' + from);
// Travail en cours, gardé sur le téléphone jusqu'à ce qu'on le retire
const desk = store('remonte_travail', 't'); let full = false;
export const keep = async rec => { try { await desk.put(rec); } catch { if (!full) { full = true; toast('Plus de place : ce travail ne sera pas gardé à la fermeture', 5000); } } };
export const drop = id => desk.del(id).catch(() => {});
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
  $$('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.go === tab ? 'page' : 'false'));
  scrollTo(0, 0); hooks[tab] && hooks[tab]();
}
export function sheet(id, open) {
  const d = $(id);
  if (open) { d.showModal(); document.documentElement.classList.add('lock'); }
  else d.close();
}
