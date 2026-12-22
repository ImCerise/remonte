import { $, el, icon, toast, share, stamp, saveSeries, newSeries, linkSeries, seriesOf, mark, safe, rescue, keep, drop, kept, copyOf, pick, go, canvas, toBlob } from './lib.js';
import { detectViewerRect } from './crop.js';
let items = [], n = 0;
const detect = it => {
  const c = canvas(it.w, it.h), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(it.bmp, 0, 0); return detectViewerRect(x.getImageData(0, 0, it.w, it.h).data, it.w, it.h);
};
const render = it => {
  const r = it.rect, c = canvas(r.w, r.h);
  c.getContext('2d').drawImage(it.bmp, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return toBlob(c);
};
const save = it => keep({ id: 'crop' + it.id, kind: 'crop', ord: it.id, f: it.f, rect: it.rect, check: it.check });
const remove = it => { items = items.filter(i => i !== it); drop('crop' + it.id); draw(); };
async function restore() {
  for (const r of await kept('crop')) try { const bmp = await createImageBitmap(r.f); n = Math.max(n, r.ord); items.push({ id: r.ord, f: r.f, bmp, w: bmp.width, h: bmp.height, rect: r.rect, check: r.check }); } catch { drop(r.id); }
  items.sort((a, b) => a.id - b.id); draw();
}
export const add = () => pick(true, f => load(f));
const sigs = () => items.map(i => i.id + ':' + Object.values(i.rect));
let turn = 0;
// from : les photos arrivent d'une série et remplacent celles de l'onglet
export async function load(files, from, link) {
  const me = from ? ++turn : turn; go('crop');
  if (from) {
    if (items.length && !await safe('crop', sigs(), from) && !await rescue(await Promise.all(items.map(render)))) return;
    if (me !== turn) return; const old = items; items = []; old.forEach(i => { drop('crop' + i.id); i.bmp.close && i.bmp.close(); }); newSeries('crop'); if (link) linkSeries('crop', link); draw();
  }
  for (const f of files) {
    if (me !== turn) return;
    try {
      const bmp = await createImageBitmap(f), it = { id: n = Math.max(n + 1, Date.now()), bmp, w: bmp.width, h: bmp.height };
      const r = detect(it); it.rect = r || { x: 0, y: 0, w: it.w, h: it.h }; it.check = !r && !from; if (me !== turn) return;
      items.push(it); draw(); copyOf(f).then(b => { it.f = b; if (items.includes(it)) save(it); });
    } catch { toast('Image illisible'); }
  }
  if (from) mark('crop', sigs(), from);
}
function draw() {
  $('#cropEmpty').hidden = items.length > 0; $('#cropFull').hidden = !items.length;
  const g = $('#cropGrid'); g.textContent = '';
  for (const it of items.filter(i => !i.check)) {
    const k = Math.min(1, 520 / Math.max(it.rect.w, it.rect.h)), c = canvas(it.rect.w * k, it.rect.h * k);
    c.getContext('2d').drawImage(it.bmp, it.rect.x, it.rect.y, it.rect.w, it.rect.h, 0, 0, c.width, c.height);
    g.append(el('div', { class: 'pic' },
      el('button', { class: 'open', 'aria-label': 'Ajuster le cadre', onclick: () => edit(it) }, c),
      el('button', { class: 'x', 'aria-label': 'Retirer', onclick: () => remove(it) }, icon('x'))));
  }
  const t = todo().length; $('#cropTodo').hidden = !t; $('#cropTodoN').textContent = t + (t > 1 ? ' photos à cadrer' : ' photo à cadrer');
  $('#cropCount').textContent = items.length || '';
}
const todo = () => items.filter(i => i.check);
const next = () => { const t = todo()[0]; t ? edit(t) : close(); };
// rien ne part tant qu'une capture n'est pas cadrée
const ready = (f, tab) => async () => { if (todo().length) { next(); toast('Cadre d\'abord cette photo'); return; } if (tab) { go(tab); toast('Transfert des photos'); } await f(await Promise.all(items.map(render))); };
export function init({ toDecor, toAd }) {
  $('#cropAdd').onclick = $('#cropMore').onclick = add;
  $('#cropClear').onclick = () => { if (!confirm('Retirer toutes ces photos ? Tes séries enregistrées restent.')) return; items.forEach(i => drop('crop' + i.id)); items = []; newSeries('crop'); draw(); };
  $('#cropFrame').onclick = next;
  $('#cropSave').onclick = ready(async b => { const s = saveSeries(b, 'crop'); await share(b, 'remonte_' + stamp()); if (await s) { mark('crop', sigs(), seriesOf('crop')); toast('Gardé dans Séries'); } });
  $('#cropDecor').onclick = ready(b => toDecor(b, 'crop' + items.map(i => i.id)), 'decor');
  $('#cropAd').onclick = ready(b => toAd(b, 'crop'), 'annonce');
  $('#edCancel').onclick = close;
  $('#edDrop').onclick = () => { const w = E.it.check; remove(E.it); w ? next() : close(); };
  $('#edAuto').onclick = () => { const r = detect(E.it); r ? (E.r = r, paint()) : toast('Aucun cadre trouvé sur cette image'); };
  $('#edDone').onclick = () => {
    const { it, r } = E, was = it.check, same = it.check ? items.filter(i => i !== it && i.check && i.w === it.w && i.h === it.h) : [];
    it.rect = r; it.check = false;
    if (same.length && confirm(`Appliquer ce cadre aux ${same.length} autres photos à ajuster ?`)) same.forEach(i => { i.rect = { ...r }; i.check = false; save(i); });
    save(it);
    draw(); was ? next() : close();
  };
  const cv = $('#edCanvas');
  cv.onpointerdown = e => {
    const p = pt(e), r = E.r, m = 30 / E.s, near = (a, b) => Math.abs(a - b) < m;
    const ix = p.x > r.x - m && p.x < r.x + r.w + m, iy = p.y > r.y - m && p.y < r.y + r.h + m;
    const l = iy && near(p.x, r.x), R = !l && iy && near(p.x, r.x + r.w), t = ix && near(p.y, r.y), b = !t && ix && near(p.y, r.y + r.h);
    if (l || R || t || b || (ix && iy)) { E.drag = { l, R, t, b, move: !(l || R || t || b), p, r: { ...r } }; cv.setPointerCapture(e.pointerId); }
  };
  cv.onpointermove = e => {
    const d = E.drag; if (!d) return;
    const p = pt(e), dx = p.x - d.p.x, dy = p.y - d.p.y, { w, h } = E.it, cl = (v, a, b) => Math.min(Math.max(v, a), b);
    let x0 = d.r.x, y0 = d.r.y, x1 = x0 + d.r.w, y1 = y0 + d.r.h;
    if (d.move) { const nx = cl(x0 + dx, 0, w - d.r.w), ny = cl(y0 + dy, 0, h - d.r.h); x1 += nx - x0; y1 += ny - y0; x0 = nx; y0 = ny; }
    if (d.l) x0 = cl(x0 + dx, 0, x1 - 60); if (d.R) x1 = cl(x1 + dx, x0 + 60, w);
    if (d.t) y0 = cl(y0 + dy, 0, y1 - 60); if (d.b) y1 = cl(y1 + dy, y0 + 60, h);
    E.r = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) }; paint();
  };
  cv.onpointerup = cv.onpointercancel = () => { E.drag = null; };
  restore();
}
// --- cadre à la main
const E = {};
const pt = e => { const b = $('#edCanvas').getBoundingClientRect(); return { x: (e.clientX - b.left) / E.s, y: (e.clientY - b.top) / E.s }; };
const close = () => { $('#cropEditor').hidden = true; };
function edit(it) {
  $('#cropEditor').hidden = false; const left = it.check ? todo().length : 0; $('#edLeft').textContent = left > 1 ? 'encore ' + left : '';
  E.it = it; E.r = { ...it.rect }; E.s = Math.min((innerWidth - 32) / it.w, (innerHeight - 230) / it.h); E.d = Math.min(devicePixelRatio || 1, 3);
  const c = $('#edCanvas'); c.width = it.w * E.s * E.d; c.height = it.h * E.s * E.d; c.style.width = it.w * E.s + 'px'; c.style.height = it.h * E.s + 'px'; paint();
}
function paint() {
  const c = $('#edCanvas'), x = c.getContext('2d'), k = E.s * E.d, r = E.r;
  x.drawImage(E.it.bmp, 0, 0, c.width, c.height); x.fillStyle = 'rgba(23,80,59,.72)'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(E.it.bmp, r.x, r.y, r.w, r.h, r.x * k, r.y * k, r.w * k, r.h * k);
  x.strokeStyle = x.fillStyle = '#8fe0b6'; x.lineWidth = 3 * E.d; x.strokeRect(r.x * k, r.y * k, r.w * k, r.h * k);
  for (const [a, b] of [[0, 0], [.5, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]]) { x.beginPath(); x.arc((r.x + r.w * a) * k, (r.y + r.h * b) * k, 9 * E.d, 0, 7); x.fill(); }
}
