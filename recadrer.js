import { $, el, icon, toast, share, stamp, keep, drop, kept, copyOf, pick, go, canvas, toBlob, newId, newPid, openSeries, seriesCard, patchSeries, setOff, hear, tell, fit, isGone, frameOf } from './lib.js';
import { choose } from './choisir.js';
import { detectViewerRect } from './crop.js';
const KEY = 'remonte_serie_crop';
let items = [], n = 0, sid = +localStorage.getItem(KEY) || 0, turn = 0; // sid : série où se rangent les photos de l'onglet
const setSid = id => { sid = id; id ? localStorage.setItem(KEY, id) : localStorage.removeItem(KEY); };
const detect = (bmp, w, h) => {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0); const r = detectViewerRect(x.getImageData(0, 0, w, h).data, w, h); c.width = 0; return r;
};
// une photo n'est décodée que le temps de s'en servir : toutes ouvertes à la fois, elles saturent la mémoire de l'iPhone
const using = async (it, f) => { const b = await createImageBitmap(it.f); try { return await f(b); } finally { b.close && b.close(); } };
const cut = async (it, bmp) => { const r = it.rect, c = canvas(r.w, r.h); c.getContext('2d').drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); try { return await toBlob(c); } finally { c.width = 0; } };
// `out` : photo recadrée prête d'avance, l'iPhone refuse un partage qui démarre trop tard après le toucher
const ready1 = async (it, bmp) => { const r = it.rect, o = it.check ? null : await cut(it, bmp); if (it.rect === r) it.out = o; };
const mini = (it, bmp) => { const r = it.rect, k = Math.min(1, 520 / Math.max(r.w, r.h)), c = canvas(r.w * k, r.h * k); c.getContext('2d').drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height); if (it.mini) it.mini.width = 0; it.mini = c; };
const render = async it => it.out || using(it, b => cut(it, b));
// --- enregistrement automatique : chaque photo ajoutée ou recadrée va d'elle-même dans la série
const sig = it => JSON.stringify(it.rect) + !!it.check, whole = it => !it.check && !it.rect.x && !it.rect.y && it.rect.w === it.w && it.rect.h === it.h;
const save = it => keep({ id: 'crop' + it.id, kind: 'crop', ord: it.id, f: it.f, rect: it.rect, check: it.check, out: it.out || null, pid: it.pid, own: it.own, saved: it.saved });
const push = async (list, id) => { const put = [], was = list.map(sig); for (const it of list) put.push({ pid: it.pid, blob: await render(it).catch(() => it.f), crop: whole(it) ? null : { f: it.f, rect: it.rect, check: it.check } }); if (!await patchSeries(id, { put })) return false; list.forEach((it, i) => { it.saved = was[i]; if (items.includes(it)) save(it); }); return true; };
let timer, chain = Promise.resolve();
export const flush = () => { clearTimeout(timer); return chain = chain.then(async () => { const list = items.filter(i => i.saved !== sig(i)); if (list.length && sid) await push(list, sid); state(); }).catch(() => {}); };
const later = () => { state(); clearTimeout(timer); timer = setTimeout(flush, loading ? 3000 : 400); }; // pendant un ajout en nombre, chaque photo est déjà gardée à part : l'article n'est pas réécrit à chacune
const state = () => { const b = $('#cropSaved'), wait = items.some(i => i.saved !== sig(i)); $('#cropLine').hidden = !items.length; b.replaceChildren(...(wait ? ['Enregistrement…'] : [icon('check'), 'Enregistré dans Articles'])); b.classList.toggle('ok', !wait); };
// ajoutée ici : elle quitte aussi la série, avec un bouton pour revenir en arrière. Venue de la série : elle y reste.
function remove(it) {
  const at = items.indexOf(it), id = sid; items = items.filter(i => i !== it); drop('crop' + it.id); if (!items.length) setSid(0); draw();
  if (!it.own) return toast('Retirée de l\'onglet. Elle reste dans l\'article.');
  let was = {}; chain = chain.then(async () => { was = (await patchSeries(id, { del: [it.pid] }) || [])[0] || {}; }).catch(() => {});
  toast('Photo supprimée', 5000, async () => {
    await chain; if (sid === id || !sid) { setSid(isGone(id) ? newId() : id); if (was.blob) await patchSeries(sid, { put: [was] }); it.saved = was.blob ? sig(it) : ''; items.splice(at, 0, it); save(it); draw(); later(); }
    else chain = chain.then(() => was.blob ? patchSeries(id, { put: [was] }) : push([it], id)).catch(() => {});
  });
}
async function restore() {
  const rows = await kept('crop'); let ids = null;
  if (rows.length && rows.some(r => !r.pid) && sid) { const c = await seriesCard(sid), r = c && await openSeries(sid).catch(() => null); if (r && r.ids.length === rows.length) ids = c.order && c.order.length === rows.length ? rows.map((_, i) => r.ids[c.order.indexOf(i)]) : r.ids; } // onglet enregistré avec la version d'avant
  if (rows.length && (!sid || rows.some(r => !r.pid) && !ids)) setSid(newId());
  for (const [i, r] of rows.entries()) try { const it = { id: r.ord, f: r.f, rect: r.rect, check: r.check, out: r.out || null, pid: r.pid || ids && ids[i] || newPid(), own: r.own !== false, saved: r.saved || '' }; await using(it, async b => { it.w = b.width; it.h = b.height; mini(it, b); if (!it.out) await ready1(it, b); }); n = Math.max(n, r.ord); items.push(it); } catch { if (!r.f) drop(r.id); }
  items.sort((a, b) => a.id - b.id); if (!items.length) setSid(0); draw(); if (items.some(i => i.saved !== sig(i))) { items.forEach(save); await flush(); }
}
export const add = () => pick(true, f => load(f));
// vide l'onglet ; tout est déjà dans la série
let back = Promise.resolve(); // travail retrouvé à l'ouverture de l'app
let clearing = Promise.resolve(), loading = 0; export const busy = () => loading > 0;
const empty = () => { const me = ++turn, p = clearing.then(async () => {
  await back; await flush(); if (me !== turn) return false;
  if (items.some(i => i.saved !== sig(i))) { await flush(); if (me !== turn) return false; if (items.some(i => i.saved !== sig(i))) { toast('Photos pas encore enregistrées : fais de la place en supprimant un article', 5000); return false; } }
  items.forEach(i => drop('crop' + i.id)); items = []; setSid(0); draw(); return true;
}); clearing = p.catch(() => {}); return p; };
export async function load(files) {
  go('crop'); await back; await clearing; if (!sid) setSid(newId()); const me = turn, id = sid; loading++;
  for (const f of files) try {
    const it = { id: n = Math.max(n + 1, Date.now()), f: await fit(await copyOf(f)), pid: newPid(), own: true, saved: '' };
    await using(it, async b => { it.w = b.width; it.h = b.height; const r = detect(b, it.w, it.h); it.rect = r || { x: 0, y: 0, w: it.w, h: it.h }; it.check = !r; mini(it, b); await ready1(it, b); });
    if (me !== turn) { await push([it], id); continue; } // on est passé à une autre série : la photo rejoint quand même la sienne
    await save(it); if (me !== turn) { drop('crop' + it.id); await push([it], id); continue; } items.push(it); draw(); later(); // gardée avant d'être montrée : l'app peut se fermer à tout moment
  } catch { toast('Image illisible'); }
  loading--; if (!items.length && me === turn && !loading) setSid(0); if (!loading && items.length) later();
}
// photos choisies d'une série ; leur capture d'origine et leur cadre reviennent avec
export async function open(id, r, at) {
  if (!await empty()) return; const me = turn; setSid(id); go('crop');
  for (const i of at) try {
    const k = r.crops[r.ids[i]], f = k && await frameOf(id, r.ids[i], k), c = f ? { ...k, f } : null, it = { id: n = Math.max(n + 1, Date.now()), f: c ? c.f : r.blobs[i], pid: r.ids[i], own: false, out: c && c.check ? null : r.blobs[i] };
    await using(it, b => { it.w = b.width; it.h = b.height; it.rect = c ? c.rect : { x: 0, y: 0, w: it.w, h: it.h }; it.check = !!(c && c.check); mini(it, b); }); if (me !== turn) return;
    it.saved = sig(it); items.push(it); draw(); save(it);
  } catch { toast('Image illisible'); }
  if (!items.length && me === turn) setSid(0);
}
function draw() {
  $('#cropEmpty').hidden = items.length > 0; $('#cropFull').hidden = !items.length;
  // chaque photo garde sa case : seules celles qui changent sont touchées
  const g = $('#cropGrid'), want = items.filter(i => !i.check).map(it => {
    if (!it.box) { it.open = el('button', { class: 'open', 'aria-label': 'Ajuster le cadre', onclick: () => edit(it) }); it.box = el('div', { class: 'pic' }, it.open, el('button', { class: 'x', 'aria-label': 'Retirer', onclick: () => remove(it) }, icon('x'))); }
    if (it.open.firstChild !== it.mini) it.open.replaceChildren(it.mini); return it.box;
  });
  want.forEach((b, i) => { if (g.children[i] !== b) g.insertBefore(b, g.children[i] || null); }); while (g.children.length > want.length) g.lastChild.remove();
  const t = todo().length; $('#cropTodo').hidden = !t; $('#cropTodoN').textContent = t + (t > 1 ? ' photos à cadrer' : ' photo à cadrer');
  $('#cropCount').textContent = items.length || ''; state();
}
const todo = () => items.filter(i => i.check);
const next = () => { const t = todo()[0]; t ? edit(t) : close(); };
// photos choisies, si elles sont toutes cadrées
async function chosen(title, action, max) {
  const all = [...items], id = sid, c = await seriesCard(id), off = new Set(c && c.off || []), at = all.length > 1 ? await choose({ title, action, max, blobs: all.map(i => i.out || i.f), mini: i => all[i].check ? null : all[i].mini, on: i => !off.has(all[i].pid) }) : [0]; if (!at) return null;
  if (all.length > 1) { const mine = new Set(all.map(i => i.pid)); at.forEach(i => mine.delete(all[i].pid)); const list = [...[...off].filter(p => !all.some(i => i.pid === p)), ...mine]; flush().then(() => setOff(id, list)); // sans attendre : l'iPhone n'ouvre le partage que juste après le toucher
  }
  const got = at.map(i => all[i]), t = got.find(i => i.check); if (t) { edit(t); toast('Cadre d\'abord cette photo'); return null; } return got;
}
// photos supprimées depuis la page de la série
export const forget = pids => { const bad = items.filter(i => pids.includes(i.pid)); if (!bad.length) return; bad.forEach(i => drop('crop' + i.id)); items = items.filter(i => !bad.includes(i)); if (!items.length) setSid(0); draw(); };
export function init({ toAd }) {
  $('#cropAdd').onclick = $('#cropMore').onclick = add;
  $('#cropNew').onclick = async () => { if (await empty()) toast('Article gardé. Tu peux en commencer un autre.'); };
  $('#cropFrame').onclick = next; $('#cropSaved').onclick = async () => { await flush(); if (sid) tell('open', sid); };
  $('#cropShare').onclick = async () => { const g = await chosen('Partager', 'Partager', Infinity); if (g) { const b = []; for (const i of g) b.push(await render(i)); share(b, 'remonte_' + stamp()); } };
  $('#cropAd').onclick = async () => { const g = await chosen('Vers Annonce', 'Envoyer', 12); if (!g) return; const id = sid, b = []; for (const i of g) b.push(await render(i)); await flush(); toAd(id, b, g.map(i => i.pid)); };
  hear('drop', id => { if (id !== sid) return; turn++; items.forEach(i => drop('crop' + i.id)); items = []; setSid(0); draw(); });
  $('#edCancel').onclick = close;
  $('#edDrop').onclick = () => { if (!E.it) return; const w = E.it.check; remove(E.it); w ? next() : close(); };
  $('#edAuto').onclick = () => { if (!E.bmp) return; const r = detect(E.bmp, E.it.w, E.it.h); r ? (E.r = r, paint()) : toast('Aucun cadre trouvé sur cette image'); };
  $('#edDone').onclick = async () => {
    const b = $('#edDone'); if (b.disabled || !E.it) return; b.disabled = true; try { await framed(); } catch { toast('Cadre non enregistré, réessaie'); } b.disabled = false;
  };
  const framed = async () => {
    const { it, r } = E, was = it.check, same = it.check ? items.filter(i => i !== it && i.check && i.w === it.w && i.h === it.h) : [];
    it.rect = r; it.check = false; it.out = null;
    if (same.length && confirm(`Appliquer ce cadre aux ${same.length} autres photos à ajuster ?`)) for (const i of same) { i.rect = { ...r }; i.check = false; i.out = null; await using(i, async b => { mini(i, b); await ready1(i, b); }); save(i); }
    await using(it, async b => { mini(it, b); await ready1(it, b); }); save(it);
    draw(); later(); if (E.it === it) was ? next() : close();
  };
  const cv = $('#edCanvas');
  cv.onpointerdown = e => {
    if (!E.it) return; const p = pt(e), r = E.r, m = 30 / E.s, near = (a, b) => Math.abs(a - b) < m;
    const ix = p.x > r.x - m && p.x < r.x + r.w + m, iy = p.y > r.y - m && p.y < r.y + r.h + m;
    const l = iy && near(p.x, r.x), R = !l && iy && near(p.x, r.x + r.w), t = ix && near(p.y, r.y), b = !t && ix && near(p.y, r.y + r.h);
    if (l || R || t || b || (ix && iy)) { E.drag = { l, R, t, b, move: !(l || R || t || b), p, r: { ...r } }; cv.setPointerCapture(e.pointerId); }
  };
  cv.onpointermove = e => {
    const d = E.drag; if (!d || !E.it) return;
    const p = pt(e), dx = p.x - d.p.x, dy = p.y - d.p.y, { w, h } = E.it, cl = (v, a, b) => Math.min(Math.max(v, a), b), min = Math.min(60, d.r.w, d.r.h);
    let x0 = d.r.x, y0 = d.r.y, x1 = x0 + d.r.w, y1 = y0 + d.r.h;
    if (d.move) { const nx = cl(x0 + dx, 0, w - d.r.w), ny = cl(y0 + dy, 0, h - d.r.h); x1 += nx - x0; y1 += ny - y0; x0 = nx; y0 = ny; }
    if (d.l) x0 = cl(x0 + dx, 0, x1 - min); if (d.R) x1 = cl(x1 + dx, x0 + min, w);
    if (d.t) y0 = cl(y0 + dy, 0, y1 - min); if (d.b) y1 = cl(y1 + dy, y0 + min, h);
    E.r = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) }; soon();
  };
  cv.onpointerup = cv.onpointercancel = () => { E.drag = null; };
  return back = restore().catch(() => {});
}
// --- cadre à la main
const E = {};
const pt = e => { const b = $('#edCanvas').getBoundingClientRect(); return { x: (e.clientX - b.left) / E.s, y: (e.clientY - b.top) / E.s }; };
const shut = () => { if (E.bmp) { E.bmp.close && E.bmp.close(); E.bmp = null; } if (E.base) { E.base.width = 0; E.base = null; } }, close = () => { E.it = E.drag = null; $('#cropEditor').hidden = true; shut(); };
function room() {
  const { it } = E, c = $('#edCanvas'); E.s = Math.min((innerWidth - 32) / it.w, Math.max(120, innerHeight - 230) / it.h); E.d = Math.min(devicePixelRatio || 1, 3);
  c.width = it.w * E.s * E.d; c.height = it.h * E.s * E.d; c.style.width = it.w * E.s + 'px'; c.style.height = it.h * E.s + 'px';
}
addEventListener('resize', () => { if (E.it) { E.drag = null; room(); paint(); } }); // téléphone tourné
async function edit(it) {
  shut(); $('#cropEditor').hidden = false; const left = it.check ? todo().length : 0; $('#edLeft').textContent = left > 1 ? 'encore ' + left : '';
  E.it = it; E.drag = null; E.r = { ...it.rect }; room();
  let bmp; try { bmp = await createImageBitmap(it.f); } catch { if (E.it === it) { close(); toast('Image illisible'); } return; }
  if (E.it !== it) return bmp.close && bmp.close(); shut(); E.bmp = bmp; paint();
}
// la photo est mise une seule fois à la taille de l'écran ; ensuite chaque mouvement ne fait que la recopier, au rythme de l'écran
let due = 0; const soon = () => { due = due || requestAnimationFrame(() => { due = 0; paint(); }); };
function paint() {
  if (!E.bmp || !E.it) return;
  const c = $('#edCanvas'), x = c.getContext('2d'), k = E.s * E.d, r = E.r, W = c.width, H = c.height;
  if (!E.base || E.base.width !== W || E.base.height !== H) { if (E.base) E.base.width = 0; E.base = canvas(W, H); const b = E.base.getContext('2d'); b.imageSmoothingQuality = 'high'; b.drawImage(E.bmp, 0, 0, W, H); const s = getComputedStyle(document.documentElement); E.pop = s.getPropertyValue('--pop').trim() || '#ffb3d3'; E.dark = s.getPropertyValue('--deep').trim() || '#4b2a55'; }
  const X = Math.round(r.x * k), Y = Math.round(r.y * k), w = Math.max(1, Math.min(W - X, Math.round(r.w * k))), h = Math.max(1, Math.min(H - Y, Math.round(r.h * k)));
  x.drawImage(E.base, 0, 0); x.globalAlpha = .72; x.fillStyle = E.dark; x.fillRect(0, 0, W, H); x.globalAlpha = 1; x.drawImage(E.base, X, Y, w, h, X, Y, w, h);
  x.strokeStyle = x.fillStyle = E.pop; x.lineWidth = 3 * E.d; x.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
  for (const [a, b] of [[0, 0], [.5, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]]) { x.beginPath(); x.arc((r.x + r.w * a) * k, (r.y + r.h * b) * k, 9 * E.d, 0, 7); x.fill(); }
}
