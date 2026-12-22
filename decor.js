import { $, $$, el, icon, toast, share, stamp, saveSeries, pick, go, store, canvas, toCanvas, toBlob } from './lib.js';
import { fuse } from './fusion.js';
import { wall } from './mur.js';
// L'article est découpé puis posé sur le décor : ses pixels viennent toujours de la photo d'origine.
const N = 1024, mine = store('remonte_decors', 'd');
const DEF = { size: 1, dx: 0, dy: 0, light: 0, warm: 25, shadow: 60 };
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
const flat = (v, { w, h }) => { const c = canvas(w, h), d = new ImageData(w, h); v.forEach((a, i) => { d.data[i * 4 + 3] = a * 255; }); c.getContext('2d').putImageData(d, 0, 0); return c; };
async function cut(src) {
  const px = grab(x => x.drawImage(src, 0, 0, N, N)), a = await look(src, edgeColor(px), .18);
  let unsure = 0; for (let i = 0; i < a.length; i++) if (a[i] > 30 && a[i] < 225) unsure++;
  let lo = .2, hi = .55, vague = false; const one = a.slice(); let two = one;
  if (unsure > a.length * .03) { // gros plan : second passage avec la vraie couleur du mur
    const ch = [[], [], []]; for (let i = 0; i < a.length; i += 37) if (a[i] < 8) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k]);
    if (ch[0].length > 200) { const b = await look(src, ch.map(c => c.sort((p, q) => p - q)[c.length >> 1]), .1); two = b.slice(); const wob = b.reduce((n, v) => n + (v > 60 && v < 195), 0); if (wob < b.length * .075) { a.set(b); lo = .4; hi = .65; } else { vague = true; for (let i = 0; i < a.length; i++) if (b[i] > 190) a[i] = Math.max(a[i], b[i]); } } // second avis hésitant : on garde le premier, complété par ce dont le second est sûr
  }
  const mur = wall(src, one, two);
  const sure = gray(mur ? new Uint8ClampedArray(a.length).fill(255) : a), body = vague && solid(a), raw = a.slice();
  for (let i = 0; i < a.length; i++) { const t = Math.min(1, Math.max(0, (a[i] / 255 - lo) / (hi - lo))); a[i] = Math.max(255 * t * t * (3 - 2 * t), body ? body[i] : 0); }
  clean(a); plug(a, raw);
  if (mur) { // mur reconnu : tout le reste de la photo est gardé tel quel
    const g = grab(x => x.drawImage(flat(mur.keep, mur), 0, 0, N, N)); for (let i = 0; i < a.length; i++) a[i] = g[i * 4 + 3];
  }
  let area = 0, top = N, bot = 0, left = N, right = 0, bT = 0, bB = 0, side = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128) {
    area++; if (y < top) top = y; if (y > bot) bot = y; if (x < left) left = x; if (x > right) right = x;
    if (y < 6) bT++; if (y > N - 7) bB++; if ((x < 6 || x > N - 7) && y < N * .35) side++;
  }
  if (area < N * N * .01) throw new Error('Article non trouvé sur la photo');
  // haut de l'article au centre (crochet du cintre)
  let hx = 0, hc = 0; for (let y = top; y < top + 12; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128) { hx += x; hc++; }
  const full = canvas(src.width, src.height), fx = full.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(gray(a), 0, 0, full.width, full.height);
  return { ...fuse(src, full, sure, mur && mur.wire && flat(mur.thin, mur)), flat: !!mur, box: { t: top / N, b: bot / N, l: left / N, r: right / N, hx: hc ? hx / hc / N : .5 }, close: bT > 6 * N * .22 || bB > 6 * N * .22, hung: side > 6 * 12 };
}
// zones où l'analyse hésite d'une maille à l'autre (carreaux, tissu de la couleur du mur) : l'intérieur de l'article est rebouché
function solid(a) {
  const mean = (v, r) => { let s = v; for (const st of [1, N]) { const o = new Float32Array(N * N); for (let l = 0; l < N; l++) { const b = l * (st === 1 ? N : 1); let t = 0; for (let i = -r; i < N; i++) { if (i + r < N) t += s[b + (i + r) * st]; if (i - r - 1 >= 0) t -= s[b + (i - r - 1) * st]; if (i >= 0) o[b + i * st] = t / (Math.min(N - 1, i + r) - Math.max(0, i - r) + 1); } } s = o; } return s; };
  const m = mean(a, 7), on = mean(Float32Array.from(m, v => v > 90 ? 255 : 0), 5); // moyenne locale, puis bord rentré de 5 points
  return on.map(v => Math.max(0, Math.min(255, (v - 200) * 5)));
}
// rebouche les trous fermés où l'analyse voyait quand même un peu l'article (un vrai jour entre manche et corps vaut 0)
function plug(a, raw) {
  const seen = new Uint8Array(N * N), stack = new Int32Array(N * N);
  for (let s = 0; s < a.length; s++) {
    if (seen[s] || a[s] > 200) continue;
    let sp = 0, q = 0, edge = false, t = 0; stack[q++] = s; seen[s] = 1;
    while (sp < q) { const p = stack[sp++], x = p % N; t += raw[p]; if (!x || x === N - 1 || p < N || p >= N * (N - 1)) edge = true; for (const v of [p - 1, p + 1, p - N, p + N]) if (v >= 0 && v < a.length && Math.abs(v % N - x) < 2 && !seen[v] && a[v] <= 200) { seen[v] = 1; stack[q++] = v; } }
    if (!edge && t / q > 30) for (let i = 0; i < q; i++) a[stack[i]] = 255;
  }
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
// pas de mur uni derrière l'article (fourrure, main, étiquette) : en mode Auto on garde le fond et on embellit
const bare = it => scene === 'photo' || (scene === 'auto' && it.mask && !it.flat);
function place(it, mode) {
  const b = it.box, r = Math.max(1, it.src.width / it.src.height * 16 / 9), top = .135 * r - .01; it.mode = mode; // top : hauteur de la branche du décor
  if (mode === 'origine') Object.assign(it.o, { size: 1, dx: 0, dy: 0 });
  else {
    const s = Math.min(1.6, mode === 'pend' ? Math.min(.66, .94 - top) / (b.b - b.t) : .62 / (b.b - b.t), .82 / (b.r - b.l));
    it.o.size = s; it.o.dx = .5 - (.5 + ((mode === 'pend' ? b.hx : (b.l + b.r) / 2) - .5) * s);
    it.o.dy = mode === 'pend' ? top - (.5 + (b.t - .5) * s) : .955 - (.5 + (b.b - .5) * s);
  }
}
// réglage doux calculé sur la photo entière : exposition, dominante, relief
function tone(src) {
  const S = 160, c = canvas(S, S), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data, lum = [], m = [0, 0, 0]; let grey = 0;
  for (let i = 0; i < d.length; i += 4) { lum.push(.3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]); const x = Math.max(d[i], d[i + 1], d[i + 2]); if (x - Math.min(d[i], d[i + 1], d[i + 2]) < x * .3) { grey++; for (let k = 0; k < 3; k++) m[k] += Math.pow(d[i + k] / 255, 5); } } // dominante lue sur les seules zones presque grises : un tissu rouge ne bleuit plus la photo
  lum.sort((a, b) => a - b); const q = f => lum[Math.floor(f * (lum.length - 1))], cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const e = m.map(v => Math.pow(v + 1e-6, 1 / 5)), avg = (e[0] + e[1] + e[2]) / 3, cast = e.map(v => avg / v - 1), big = Math.max(...cast.map(Math.abs)), fix = grey > S * S * .08 && big > .07 ? (big - .07) / big * .5 : 0, top = cl(q(.985), 135, 255); // petite dominante : c'est la couleur de l'article, on n'y touche pas
  return { hi: top + (255 - top) * cl((top - 135) / 90, .15, .8), lo: 0, gamma: cl(Math.log(.5) / Math.log(cl(q(.5) / 255, .05, .95)), .88, 1), wb: cast.map(c => cl(1 + c * fix, .8, 1.3)) };
}
// photo réglée ; warm et light viennent des curseurs
function develop(it) {
  const { src, o } = it, t = it.tone = it.tone || tone(src), W = src.width, H = src.height, c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(it.fg || src, 0, 0);
  const bw = Math.round(W / 5), bh = Math.round(H / 5), sm = canvas(bw, bh), sx = sm.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(it.fg || src, 0, 0, bw, bh);
  const bl = canvas(W, H), bx = bl.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingQuality = 'high'; bx.drawImage(sm, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H), p = d.data, b = bx.getImageData(0, 0, W, H).data, w = o.warm / 100, g = t.gamma * (1 - o.light / 100 * .55), K = it.mask ? -.22 : 0, vif = it.col ? Math.min(1, Math.max(0, ((Math.max(...it.col) - Math.min(...it.col)) / (Math.max(...it.col) + 1) - .25) / .3)) : 0, hi = t.hi + (250 - t.hi) * vif * .85, gm = g + (1 - t.gamma) * vif;
  const L = [0, 1, 2].map(k => { const a = new Float32Array(256), m = (k === 0 ? 1 + .035 * w : k === 2 ? 1 - .1 * w : 1 + .004 * w) * (it.mask ? 1 : t.wb[k]); for (let i = 0; i < 256; i++) a[i] = 248 * Math.pow(Math.min(1.02, Math.max(0, (i - t.lo) / (hi - t.lo))), gm) * m; return a; });
  for (let i = 0; i < p.length; i += 4) {
    const v = K * (.3 * (p[i] - b[i]) + .59 * (p[i + 1] - b[i + 1]) + .11 * (p[i + 2] - b[i + 2]));
    p[i] = L[0][p[i]] + v; p[i + 1] = L[1][p[i + 1]] + v; p[i + 2] = L[2][p[i + 2]] + v;
  }
  x.putImageData(d, 0, 0); return c;
}
function article(it) {
  const c = develop(it), x = c.getContext('2d'); x.globalCompositeOperation = 'destination-in'; x.drawImage(it.mask, 0, 0); return c;
}
// chaleur propre à chaque article : un beige se réchauffe, un blanc ou un bleu reste lui-même ; les photos d'un même article s'accordent
const yellow = c => { const l = (c[0] * .3 + c[1] * .59 + c[2] * .11) + 12; return (c[0] * .4 + c[1] * .6 - c[2]) / l; };
function harmonize(cur) {
  const on = items.filter(i => (i.done || i === cur) && i.col), same = (a, b) => [0, 1, 2].every(k => Math.abs(a.col[k] / (a.col[1] + 12) - b.col[k] / (b.col[1] + 12)) < .07) && Math.abs(Math.log((a.col[1] + 12) / (b.col[1] + 12))) < .45, out = [];
  for (const it of on) {
    if (it.hand) continue;
    const g = on.filter(o => same(it, o)), y = yellow(it.col), avg = g.reduce((t, o) => t + yellow(o.col), 0) / g.length, dark = Math.min(1, it.col[1] / 90);
    const lift = 6 + 22 * dark * Math.min(1, Math.max(0, (avg - .02) / .06)) * (avg > .3 ? .5 : 1), w = Math.round(Math.max(-15, Math.min(50, lift + (avg - y) * 100 / .13 * .8)));
    if (w !== it.o.warm) { it.o.warm = w; it.art = null; out.push(it); }
  }
  return out;
}
// sens de la lumière du décor : pente de luminosité sur le haut de l'image (le mur)
function sun(bg) {
  if (bg.sun) return bg.sun;
  const A = 24, B = 40, c = canvas(A, B), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bg, 0, 0, A, B);
  const d = x.getImageData(0, 0, A, B).data, R = Math.round(B * .7); let sx = 0, sy = 0, xx = 0, yy = 0, all = 0;
  const l = i => Math.log(20 + .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]); for (let i = 0; i < A * R; i++) all += l(i) / (A * R);
  for (let i = 0; i < A * R; i++) { const u = (i % A) / (A - 1) - .5, v = (i / A | 0) / (R - 1) - .5, e = Math.max(-.35, Math.min(.35, l(i) - all)); sx += u * e; sy += v * e; xx += u * u; yy += v * v; }
  const cl = v => Math.max(-1, Math.min(1, v)); return bg.sun = { x: cl(sx / xx / .22), y: cl(sy / yy / .22) }; // x < 0 : lumière à gauche
}
async function compose(it) {
  if (bare(it)) return it.plain = it.plain || develop({ src: it.src, o: { ...it.o, warm: it.hand ? it.o.warm - DEF.warm : 0 }, tone: it.tone });
  const W = it.src.width, H = it.src.height, bg = await image(sceneOf(it)), c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  const k = Math.max(W / bg.naturalWidth, H / bg.naturalHeight), bw = bg.naturalWidth * k, bh = bg.naturalHeight * k;
  x.drawImage(bg, (W - bw) / 2, sceneOf(it) === 'decor-branche.jpg' ? 0 : H - bh, bw, bh); // cadré par le bas pour garder le sol, sauf avec la branche
  it.art = it.art || article(it);
  const o = it.o, w = W * o.size, h = H * o.size, px = W * (.5 + o.dx) - w / 2, py = H * (.5 + o.dy) - h / 2, s = sun(bg), side = s.x <= 0 ? 1 : -1, far = side * (.35 + .65 * Math.abs(s.x));
  if (o.shadow) {
    const f = o.shadow / 60, real = it.calm || 0; // vraie ombre de la photo d'abord, ombre calculée en complément
    if (it.shade) { const t = canvas(it.shade.width, it.shade.height), y = t.getContext('2d'); y.drawImage(it.shade, 0, 0); if (o.size !== 1 || o.dx || o.dy) { y.globalCompositeOperation = 'destination-in'; const u = y.createLinearGradient(0, it.box.t * t.height, 0, (it.box.t + .1) * t.height); u.addColorStop(0, 'rgba(0,0,0,0)'); u.addColorStop(1, '#000'); y.fillStyle = u; y.fillRect(0, 0, t.width, t.height); for (const v of [y.createLinearGradient(0, 0, t.width, 0), y.createLinearGradient(0, 0, 0, t.height)]) { v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(.08, '#000'); v.addColorStop(.92, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = v; y.fillRect(0, 0, t.width, t.height); } }
      x.globalAlpha = Math.min(1, f); x.drawImage(t, px, py, w, h); x.globalAlpha = 1; }
    for (const [ox, oy, blur, al] of [[.055, .05, .075, .42 - .27 * real], [.02, .02, .026, .3 - .16 * real], [.004, .006, .009, .26 - .08 * real]]) {
      x.save(); x.globalCompositeOperation = 'multiply'; x.shadowColor = `rgba(92,60,36,${al * f * .8})`; x.shadowBlur = W * blur; x.shadowOffsetX = 4 * W + W * ox * far; x.shadowOffsetY = W * oy;
      x.drawImage(it.art, px - 4 * W, py, w, h); x.restore();
    }
  }
  // l'article prend la lumière du décor : plus clair côté lumière, plus sombre à l'opposé, sans toucher à la matière
  const t = canvas(W, H), y = t.getContext('2d'), b = it.box, l = px + b.l * w, r = px + b.r * w, tp = py + b.t * h, bt = py + b.b * h, G = Math.min(1, Math.abs(s.x)) * .2 + .06;
  y.imageSmoothingQuality = 'high'; y.drawImage(it.art, px, py, w, h); y.globalCompositeOperation = 'soft-light';
  const g = side > 0 ? y.createLinearGradient(l, tp, r, tp + (bt - tp) * .45) : y.createLinearGradient(r, tp, l, tp + (bt - tp) * .45);
  g.addColorStop(0, `rgba(255,246,228,${G})`); g.addColorStop(.45, 'rgba(128,122,112,0)'); g.addColorStop(1, `rgba(58,36,18,${G})`);
  y.fillStyle = g; y.fillRect(0, 0, W, H); y.globalCompositeOperation = 'destination-in'; y.drawImage(it.art, px, py, w, h);
  x.drawImage(t, 0, 0); return c;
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
      it.src = it.src || await toCanvas(it.f, 1600);
      if (scene !== 'photo' && !it.mask) { Object.assign(it, await cut(it.src)); place(it, it.close || it.hung ? 'origine' : 'pend'); }
      harmonize(it); await refresh(it); it.done = true;
    } catch (e) { it.err = e.message; it.done = false; }
    draw();
  }
  for (const it of harmonize()) await refresh(it);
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
  const chip = (v, src, label, ic = 'wand') => el('button', { class: 'scene', 'aria-pressed': String(scene === v), 'aria-label': label, onclick: () => choose(v) }, src ? el('img', { src, alt: '' }) : icon(ic), el('span', {}, label));
  box.append(chip('auto', null, 'Auto'), chip('photo', null, 'Embellir', 'spark'), chip('decor-mur.jpg', 'decor-mur.jpg', 'Mur'), chip('decor-branche.jpg', 'decor-branche.jpg', 'Branche'), chip('decor-gros.jpg', 'decor-gros.jpg', 'Gros plan'));
  customs.forEach((c, i) => { c.url = c.url || URL.createObjectURL(c.blob); const b = chip(c.url, c.url, 'Décor ' + (i + 1)); box.append(b); c.id2 = c.id; });
  box.append(el('button', { class: 'scene plus', 'aria-label': 'Ajouter un décor', onclick: () => pick(false, async ([f]) => {
    try { const id = Date.now(); await mine.put({ id, blob: await toBlob(await toCanvas(f, 1920), .88) }); await scenes(); const c = customs.find(c => c.id === id); await choose(c.url); toast('Décor ajouté'); } catch (e) { toast('Image illisible'); }
  }) }, icon('plus'), el('span', {}, 'Ajouter')));
  $('#sceneDel').hidden = !customs.some(c => c.url === scene);
}
async function choose(v) {
  scene = v; $$('#scenes .scene').forEach(b => b.setAttribute('aria-pressed', 'false')); await redrawChips();
  for (const it of items) if (it.done) { if (v !== 'photo' && !it.mask) { it.done = false; it.view = null; } else await refresh(it); }
  if (items.some(i => !i.done && !i.err)) load([]);
}
async function redrawChips() {
  const vals = ['auto', 'photo', 'decor-mur.jpg', 'decor-branche.jpg', 'decor-gros.jpg', ...customs.map(c => c.url)];
  $$('#scenes .scene:not(.plus)').forEach((b, i) => b.setAttribute('aria-pressed', String(vals[i] === scene))); $('#sceneDel').hidden = !customs.some(c => c.url === scene);
}
const results = () => Promise.all(items.filter(i => i.done).map(i => toBlob(i.out)));

// --- réglages d'une photo
let E = null, tool = 'move', drag = null, raf = 0;
function later() { if (!raf) raf = requestAnimationFrame(async () => { raf = 0; if (E) { await refresh(E); show(); } }); }
function show() { const c = $('#deCanvas'), o = $('#deBefore').classList.contains('on') ? E.src : E.out; c.width = o.width; c.height = o.height; c.getContext('2d').drawImage(o, 0, 0); }
function edit(it) {
  E = it; tool = 'move'; $('#deTools').hidden = $('#dePlace').hidden = bare(it); $$('#decEditor [data-k=size],#decEditor [data-k=shadow]').forEach(i => { i.parentNode.hidden = bare(it); }); sync(); $('#decEditor').hidden = false; show();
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
  $$('#decEditor input[type=range]').forEach(i => { i.oninput = () => { const k = i.dataset.k; E.o[k] = k === 'size' ? i.value / 100 : +i.value; if (k === 'warm') E.hand = true; if (k === 'light' || k === 'warm') E.art = E.plain = null; later(); }; });
  $$('#deTools button').forEach(b => { b.onclick = () => { tool = b.dataset.tool; sync(); }; });
  $$('#dePlace button').forEach(b => { b.onclick = () => { place(E, b.dataset.mode); sync(); later(); }; });
  const bf = $('#deBefore'), hold = on => { bf.classList.toggle('on', on); E && show(); };
  bf.onpointerdown = () => hold(true); bf.onpointerup = bf.onpointerleave = bf.onpointercancel = () => hold(false); bf.oncontextmenu = e => e.preventDefault();
  const cv = $('#deCanvas'), pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  cv.onpointerdown = e => { drag = { p: pos(e), dx: E.o.dx, dy: E.o.dy }; cv.setPointerCapture(e.pointerId); if (scene === 'photo') { drag = null; return; } if (tool !== 'move') brush(pos(e), pos(e)); };
  cv.onpointermove = e => { if (!drag) return; const p = pos(e); if (tool === 'move') { E.o.dx = drag.dx + p.x - drag.p.x; E.o.dy = drag.dy + p.y - drag.p.y; later(); } else { brush(drag.p, p); drag.p = p; } };
  cv.onpointerup = cv.onpointercancel = () => { drag = null; };
  scenes();
}
function brush(a, b) {
  const m = E.mask, x = m.getContext('2d'), o = E.o, map = p => [((p.x - .5 - o.dx) / o.size + .5) * m.width, ((p.y - .5 - o.dy) / o.size + .5) * m.height];
  x.save(); x.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over'; x.lineCap = 'round'; x.lineWidth = m.width * .05 / o.size; x.beginPath(); x.moveTo(...map(a)); const q = map(b); x.lineTo(q[0] + .01, q[1]); x.stroke(); x.restore();
  E.art = null; later();
}
window.__decor = { get items() { return items; }, compose, choose };
