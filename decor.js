import { $, $$, el, icon, toast, share, stamp, saveSeries, pick, go, store, canvas, toCanvas, toBlob } from './lib.js';
// L'article est découpé puis posé sur le décor : ses pixels viennent toujours de la photo d'origine.
const N = 1024, mine = store('remonte_decors', 'd');
const DEF = { size: 1, dx: 0, dy: 0, light: 8, warm: 25, shadow: 60 };
let items = [], n = 0, scene = 'auto', customs = [], worker = null, jobs = {}, jid = 0, busy = false;
const imgs = {};
const image = src => imgs[src] = imgs[src] || new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete imgs[src]; ko(new Error('Décor introuvable')); }; i.src = src; });

// --- détourage
function ask(px) {
  if (!worker) {
    worker = new Worker('detoureur.js');
    worker.onmessage = ({ data }) => {
      if (data.progress) { status('Première fois : je prépare le détourage', data.progress); return; }
      const j = jobs[data.id]; delete jobs[data.id]; data.error ? j.ko(new Error(data.error)) : j.ok(data.a);
    };
    worker.onerror = e => { Object.values(jobs).forEach(j => j.ko(new Error(e.message || 'Détourage interrompu'))); stop(); };
  }
  return new Promise((ok, ko) => { const id = ++jid; jobs[id] = { ok, ko }; worker.postMessage({ id, px: px.buffer }, [px.buffer]); });
}
const stop = () => { worker && worker.terminate(); worker = null; jobs = {}; };
const grab = fn => { const c = canvas(N, N), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; fn(x); return x.getImageData(0, 0, N, N).data; };
const gray = a => { const c = canvas(N, N), d = new ImageData(N, N); for (let i = 0; i < a.length; i++) { d.data[i * 4 + 3] = a[i]; } c.getContext('2d').putImageData(d, 0, 0); return c; };
// La photo est analysée avec une marge couleur mur : sans elle, les gros plans perdent des morceaux.
async function look(src, wall, PY) {
  const PX = 2 * PY, SX = 1 / (1 + 2 * PX), SY = 1 / (1 + 2 * PY);
  const a = await ask(new Uint8ClampedArray(grab(x => { x.fillStyle = `rgb(${wall.map(Math.round)})`; x.fillRect(0, 0, N, N); x.drawImage(src, PX * SX * N, PY * SY * N, SX * N, SY * N); })));
  const d = grab(x => x.drawImage(gray(a), PX * SX * N, PY * SY * N, SX * N, SY * N, 0, 0, N, N));
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return a;
}
// couleur la plus fréquente sur les bords de la photo
function edgeColor(px) {
  const bins = new Map();
  for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) if (x < 24 || x > N - 25 || y < 24 || y > N - 25) {
    const i = (y * N + x) * 4, k = (px[i] >> 4) * 256 + (px[i + 1] >> 4) * 16 + (px[i + 2] >> 4), b = bins.get(k) || [0, 0, 0, 0];
    b[0]++; b[1] += px[i]; b[2] += px[i + 1]; b[3] += px[i + 2]; bins.set(k, b);
  }
  const b = [...bins.values()].sort((p, q) => q[0] - p[0])[0]; return [b[1] / b[0], b[2] / b[0], b[3] / b[0]];
}
async function cut(src) {
  const px = grab(x => x.drawImage(src, 0, 0, N, N)), a = await look(src, edgeColor(px), .18);
  let unsure = 0; for (let i = 0; i < a.length; i++) if (a[i] > 30 && a[i] < 225) unsure++;
  let lo = .2, hi = .55;
  if (unsure > a.length * .03) { // gros plan : second passage avec la vraie couleur du mur
    const ch = [[], [], []]; for (let i = 0; i < a.length; i += 37) if (a[i] < 8) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k]);
    if (ch[0].length > 200) { const b = await look(src, ch.map(c => c.sort((p, q) => p - q)[c.length >> 1]), .1); for (let i = 0; i < a.length; i++) a[i] = b[i]; lo = .4; hi = .65; }
  }
  for (let i = 0; i < a.length; i++) { const t = Math.min(1, Math.max(0, (a[i] / 255 - lo) / (hi - lo))); a[i] = 255 * t * t * (3 - 2 * t); }
  clean(a);
  let area = 0, top = N, bot = 0, left = N, right = 0, bT = 0, bB = 0, side = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128) {
    area++; if (y < top) top = y; if (y > bot) bot = y; if (x < left) left = x; if (x > right) right = x;
    if (y < 6) bT++; if (y > N - 7) bB++; if ((x < 6 || x > N - 7) && y < N * .35) side++;
  }
  if (area < N * N * .01) throw new Error('Article non trouvé sur la photo');
  // haut de l'article au centre (crochet du cintre)
  let hx = 0, hc = 0; for (let y = top; y < top + 12; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128) { hx += x; hc++; }
  const full = canvas(src.width, src.height), fx = full.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(gray(a), 0, 0, full.width, full.height);
  return { mask: full, box: { t: top / N, b: bot / N, l: left / N, r: right / N, hx: hc ? hx / hc / N : .5 }, close: bT > 6 * N * .22 || bB > 6 * N * .22, hung: side > 6 * 12 };
}
// retire les petites taches isolées
function clean(a) {
  const seen = new Uint8Array(N * N), stack = new Int32Array(N * N);
  for (let s = 0; s < a.length; s++) {
    if (seen[s] || a[s] < 40) continue;
    let sp = 0, q = 0; stack[q++] = s; seen[s] = 1;
    while (sp < q) { const p = stack[sp++], x = p % N; for (const v of [x ? p - 1 : -1, x < N - 1 ? p + 1 : -1, p - N, p + N]) if (v >= 0 && v < a.length && !seen[v] && a[v] >= 40) { seen[v] = 1; stack[q++] = v; } }
    if (q < 1500) for (let i = 0; i < q; i++) a[stack[i]] = 0;
  }
}

// --- composition
const sceneOf = it => scene === 'auto' ? it.close ? 'decor-gros.jpg' : it.hung ? 'decor-mur.jpg' : 'decor-branche.jpg' : scene;
function place(it, mode) {
  const b = it.box; it.mode = mode;
  if (mode === 'origine') Object.assign(it.o, { size: 1, dx: 0, dy: 0 });
  else {
    const s = Math.min(1.6, mode === 'pend' ? .66 / (b.b - b.t) : .62 / (b.b - b.t), .82 / (b.r - b.l));
    it.o.size = s; it.o.dx = .5 - (.5 + ((mode === 'pend' ? b.hx : (b.l + b.r) / 2) - .5) * s);
    it.o.dy = mode === 'pend' ? .125 - (.5 + (b.t - .5) * s) : .955 - (.5 + (b.b - .5) * s);
  }
}
function article(it) {
  const { src, mask, o } = it, c = canvas(src.width, src.height), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src, 0, 0);
  if (o.light || o.warm) {
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, g = 1 - o.light / 100 * .55, w = o.warm / 100, L = [0, 1, 2].map(k => {
      const t = new Uint8ClampedArray(256), m = k === 0 ? 1 + .035 * w : k === 2 ? 1 - .1 * w : 1 + .004 * w;
      for (let i = 0; i < 256; i++) t[i] = 255 * Math.pow(i / 255, g) * m; return t;
    });
    for (let i = 0; i < p.length; i += 4) { p[i] = L[0][p[i]]; p[i + 1] = L[1][p[i + 1]]; p[i + 2] = L[2][p[i + 2]]; }
    x.putImageData(d, 0, 0);
  }
  x.globalCompositeOperation = 'destination-in'; x.drawImage(mask, 0, 0); return c;
}
async function compose(it) {
  const W = it.src.width, H = it.src.height, bg = await image(sceneOf(it)), c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  const k = Math.max(W / bg.naturalWidth, H / bg.naturalHeight), bw = bg.naturalWidth * k, bh = bg.naturalHeight * k;
  x.drawImage(bg, (W - bw) / 2, H - bh, bw, bh); // cadre par le bas : le sol reste visible
  it.art = it.art || article(it);
  const o = it.o, w = W * o.size, h = H * o.size, px = W * (.5 + o.dx) - w / 2, py = H * (.5 + o.dy) - h / 2;
  if (o.shadow) { // seule l'ombre est dessinée : l'article est hors champ
    for (const [ox, oy, blur, al] of [[-.05, .03, .05, .5], [-.012, .008, .014, .34]]) {
      x.save(); x.globalCompositeOperation = 'multiply'; x.shadowColor = `rgba(104,66,38,${al * o.shadow / 100})`; x.shadowBlur = W * blur; x.shadowOffsetX = 4 * W + W * ox; x.shadowOffsetY = W * oy;
      x.drawImage(it.art, px - 4 * W, py, w, h); x.restore();
    }
  }
  x.drawImage(it.art, px, py, w, h); return c;
}
async function refresh(it) { it.out = await compose(it); if (it.view) { const v = it.view; v.width = it.out.width / 2; v.height = it.out.height / 2; v.getContext('2d').drawImage(it.out, 0, 0, v.width, v.height); } }

// --- écran
export const add = () => pick(true, load);
export async function load(files) {
  go('decor'); for (const f of files) items.push({ id: ++n, f, o: { ...DEF } }); draw(); if (busy) return;
  busy = true;
  for (let it; it = items.find(i => !i.done && !i.err);) {
    const todo = items.filter(i => !i.done && !i.err).length; status(todo > 1 ? `Encore ${todo} photos` : 'Dernière photo');
    try {
      it.src = await toCanvas(it.f, 1600); Object.assign(it, await cut(it.src));
      place(it, it.close || it.hung ? 'origine' : 'pend'); await refresh(it); it.done = true;
    } catch (e) { it.err = e.message; it.done = false; }
    draw();
  }
  busy = false; status(''); stop(); draw();
}
function status(t, p) { $('#decStatus').hidden = !t; $('#decStatusText').textContent = t; $('#decBar').style.width = (p ? p * 100 : 0) + '%'; $('#decBar').parentNode.hidden = !p; }
function draw() {
  $('#decEmpty').hidden = items.length > 0; $('#decFull').hidden = !items.length; $('#decCount').textContent = items.length || '';
  const g = $('#decGrid'); g.textContent = '';
  for (const it of items) {
    if (it.done && !it.view) { it.view = canvas(it.out.width / 2, it.out.height / 2); it.view.getContext('2d').drawImage(it.out, 0, 0, it.view.width, it.view.height); }
    if (!it.done && !it.thumb) it.thumb = el('img', { alt: '', src: URL.createObjectURL(it.f) });
    g.append(el('div', { class: 'pic' + (it.done || it.err ? '' : ' wait') + (it.err ? ' check' : '') },
      el('button', { class: 'open', 'aria-label': it.err ? 'Réessayer' : 'Ajuster', onclick: () => it.done ? edit(it) : it.err && (delete it.err, load([])) }, it.done ? it.view : it.thumb),
      el('button', { class: 'x', 'aria-label': 'Retirer', onclick: () => { items = items.filter(i => i !== it); draw(); } }, icon('x')),
      it.err ? el('span', { class: 'flag' }, 'Réessayer') : null));
    if (it.err && !it.told) { it.told = true; toast('Échec : ' + it.err, 5000); }
  }
  $$('#decFull .bar button').forEach(b => { b.disabled = b.id !== 'decMore' && !items.some(i => i.done); });
}
async function scenes() {
  customs = await mine.all().catch(() => []);
  const box = $('#scenes'); box.textContent = '';
  const chip = (v, src, label) => el('button', { class: 'scene', 'aria-pressed': String(scene === v), 'aria-label': label, onclick: () => choose(v) }, src ? el('img', { src, alt: '' }) : icon('wand'), el('span', {}, label));
  box.append(chip('auto', null, 'Auto'), chip('decor-mur.jpg', 'decor-mur.jpg', 'Mur'), chip('decor-branche.jpg', 'decor-branche.jpg', 'Branche'), chip('decor-gros.jpg', 'decor-gros.jpg', 'Gros plan'));
  customs.forEach((c, i) => { c.url = c.url || URL.createObjectURL(c.blob); const b = chip(c.url, c.url, 'Décor ' + (i + 1)); box.append(b); c.id2 = c.id; });
  box.append(el('button', { class: 'scene plus', 'aria-label': 'Ajouter un décor', onclick: () => pick(false, async ([f]) => {
    try { const id = Date.now(); await mine.put({ id, blob: await toBlob(await toCanvas(f, 1920), .88) }); await scenes(); const c = customs.find(c => c.id === id); await choose(c.url); toast('Décor ajouté'); } catch (e) { toast('Image illisible'); }
  }) }, icon('plus'), el('span', {}, 'Ajouter')));
  $('#sceneDel').hidden = !customs.some(c => c.url === scene);
}
async function choose(v) {
  scene = v; $$('#scenes .scene').forEach(b => b.setAttribute('aria-pressed', 'false')); await redrawChips();
  for (const it of items) if (it.done) await refresh(it);
}
async function redrawChips() {
  const vals = ['auto', 'decor-mur.jpg', 'decor-branche.jpg', 'decor-gros.jpg', ...customs.map(c => c.url)];
  $$('#scenes .scene:not(.plus)').forEach((b, i) => b.setAttribute('aria-pressed', String(vals[i] === scene))); $('#sceneDel').hidden = !customs.some(c => c.url === scene);
}
const results = () => Promise.all(items.filter(i => i.done).map(i => toBlob(i.out)));

// --- réglages d'une photo
let E = null, tool = 'move', drag = null, raf = 0;
function later() { if (!raf) raf = requestAnimationFrame(async () => { raf = 0; if (E) { await refresh(E); show(); } }); }
function show() { const c = $('#deCanvas'), o = $('#deBefore').classList.contains('on') ? E.src : E.out; c.width = o.width; c.height = o.height; c.getContext('2d').drawImage(o, 0, 0); }
function edit(it) {
  E = it; tool = 'move'; sync(); $('#decEditor').hidden = false; show();
}
function sync() {
  $$('#decEditor input[type=range]').forEach(i => { i.value = i.dataset.k === 'size' ? E.o.size * 100 : E.o[i.dataset.k]; });
  $$('#deTools button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  $$('#dePlace button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === E.mode)));
}
export function init({ toAd }) {
  $('#decAdd').onclick = $('#decMore').onclick = add;
  $('#decClear').onclick = () => { items = []; draw(); };
  $('#decSave').onclick = async () => { const b = await results(); if (await share(b, 'decor_' + stamp()) && await saveSeries(b)) toast('Enregistré'); };
  $('#decAd').onclick = async () => toAd(await results());
  $('#sceneDel').onclick = async () => { const c = customs.find(c => c.url === scene); if (c && confirm('Supprimer ce décor ?')) { await mine.del(c.id); await choose('auto'); await scenes(); } };
  $('#deDone').onclick = () => { $('#decEditor').hidden = true; E = null; };
  $$('#decEditor input[type=range]').forEach(i => { i.oninput = () => { const k = i.dataset.k; E.o[k] = k === 'size' ? i.value / 100 : +i.value; if (k === 'light' || k === 'warm') E.art = null; later(); }; });
  $$('#deTools button').forEach(b => { b.onclick = () => { tool = b.dataset.tool; sync(); }; });
  $$('#dePlace button').forEach(b => { b.onclick = () => { place(E, b.dataset.mode); sync(); later(); }; });
  const bf = $('#deBefore'), hold = on => { bf.classList.toggle('on', on); E && show(); };
  bf.onpointerdown = () => hold(true); bf.onpointerup = bf.onpointerleave = bf.onpointercancel = () => hold(false); bf.oncontextmenu = e => e.preventDefault();
  const cv = $('#deCanvas'), pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  cv.onpointerdown = e => { drag = { p: pos(e), dx: E.o.dx, dy: E.o.dy }; cv.setPointerCapture(e.pointerId); if (tool !== 'move') brush(pos(e), pos(e)); };
  cv.onpointermove = e => { if (!drag) return; const p = pos(e); if (tool === 'move') { E.o.dx = drag.dx + p.x - drag.p.x; E.o.dy = drag.dy + p.y - drag.p.y; later(); } else { brush(drag.p, p); drag.p = p; } };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };
  scenes();
}
function brush(a, b) {
  const m = E.mask, x = m.getContext('2d'), o = E.o, map = p => [((p.x - .5 - o.dx) / o.size + .5) * m.width, ((p.y - .5 - o.dy) / o.size + .5) * m.height];
  x.save(); x.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over'; x.lineCap = 'round'; x.lineWidth = m.width * .05 / o.size; x.beginPath(); x.moveTo(...map(a)); const q = map(b); x.lineTo(q[0] + .01, q[1]); x.stroke(); x.restore();
  E.art = null; later();
}
window.__decor = { get items() { return items; }, compose };
