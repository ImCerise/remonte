import { $, $$, el, icon, toast, share, stamp, saveSeries, newSeries, linkSeries, seriesOf, mark as note, safe, rescue, keep, drop, kept, copyOf, onShow, pick, go, store, canvas, toCanvas, toBlob } from './lib.js';
import * as vue from './vue.js';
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
async function look(src, wall, PY, PX = 2 * PY) {
  const SX = 1 / (1 + 2 * PX), SY = 1 / (1 + 2 * PY);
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
// nets : les deux analyses déjà faites, gardées pour rouvrir la photo sans tout recalculer
// part du pourtour de la photo prise pour l'article : presque tout = l'analyse a confondu la photo entière avec un objet
function rim(a) { let t = 0, n = 0; const e = N * .05 | 0; for (let y = e; y < N - e; y += 2) for (let x = e; x < N - e; x += 2) if (x < 2 * e || x > N - 2 * e || y < 2 * e || y > N - 2 * e) { n++; t += a[y * N + x] > 100; } return t / n; }
// vêtement entier devant un mur : l'analyse est nette, le mur fait presque tout le tour et les deux avis concordent
function around(src, c) {
  let vague = 0; for (let i = 0; i < c.length; i++) vague += c[i] > 40 && c[i] < 215; const m = wall(src, c, c); if (!m) return false;
  const { w, h, keep, limb } = m; let art = 0, miss = 0, more = 0, edge = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, k = keep[i] && !(limb && limb[i]), v = c[Math.min(N - 1, y * N / h | 0) * N + Math.min(N - 1, x * N / w | 0)]; if (k) art++; if (v > 200 && !keep[i]) miss++; if (v < 40 && k) more++; if (y > h * .3 && (x < w * .04 || x > w * .96 || y > h * .96)) { n++; edge += k; } }
  return vague < c.length * .1 && edge < n * .15 && miss < art * .05 && more < art * .15;
}
async function cut(src, nets, how) {
  const px = grab(x => x.drawImage(src, 0, 0, N, N)), a = nets ? nets[0].slice() : await look(src, edgeColor(px), .18);
  let again = false; if ((!nets || how) && rim(a) > .9) { // on recommence sans marge ; gardé seulement si un vrai mur apparaît derrière (un gros plan de tissu reste entier)
    const c = await look(src, edgeColor(px), 0, Math.max(0, (src.height / src.width - 1) / 2)); if (around(src, c)) { a.set(c); nets = null; again = true; }
  }
  let unsure = 0; for (let i = 0; i < a.length; i++) if (a[i] > 30 && a[i] < 225) unsure++;
  let lo = .2, hi = .55, vague = false; const one = a.slice(); let two = one;
  if (!again && unsure > a.length * .03) { // gros plan : second passage avec la vraie couleur du mur
    const ch = [[], [], []]; for (let i = 0; i < a.length; i += 37) if (a[i] < 8) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k]);
    if (ch[0].length > 200) { const b = nets ? nets[1].slice() : await look(src, ch.map(c => c.sort((p, q) => p - q)[c.length >> 1]), .1); two = b.slice(); const wob = b.reduce((n, v) => n + (v > 60 && v < 195), 0); if (wob < b.length * .075) { a.set(b); lo = .4; hi = .65; } else { vague = true; for (let i = 0; i < a.length; i++) if (b[i] > 190) a[i] = Math.max(a[i], b[i]); } } // second avis hésitant : on garde le premier, complété par ce dont le second est sûr
  }
  const mur = wall(src, one, two, how);
  const sure = gray(mur ? new Uint8ClampedArray(a.length).fill(255) : a), body = vague && solid(a), raw = a.slice();
  for (let i = 0; i < a.length; i++) { const t = Math.min(1, Math.max(0, (a[i] / 255 - lo) / (hi - lo))); a[i] = Math.max(255 * t * t * (3 - 2 * t), body ? body[i] : 0); }
  clean(a); plug(a, raw);
  let lone = !mur && how === 2; if (lone) { let t = 0, lost = 0; for (let i = 0; i < a.length; i += 7) { const m = Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]); if ((m - Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])) / (m + 20) > .42) { t++; if (a[i] < 128) lost++; } } if (lost > t * .1) lone = false; } // article détouré sans mur reconnu : refusé s'il perd une partie colorée
  if (mur) { // mur reconnu : tout le reste de la photo est gardé tel quel
    const g = grab(x => x.drawImage(flat(mur.keep, mur), 0, 0, N, N)); for (let i = 0; i < a.length; i++) a[i] = g[i * 4 + 3];
  }
  const lb = mur && mur.limb && grab(x => x.drawImage(flat(mur.limb, mur), 0, 0, N, N)); // une branche qui touche le haut n'est pas un gros plan
  const crumb = specks(a); // miettes isolées : elles ne comptent pas pour placer l'article
  let area = 0, top = N, bot = 0, left = N, right = 0, bT = 0, bB = 0, side = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128 && !crumb[(y >> 2) * 256 + (x >> 2)]) {
    if ((x < 6 || x > N - 7) && y < N * .35) side++; if (lb && lb[(y * N + x) * 4 + 3] > 60) continue;
    area++; if (y < top) top = y; if (y > bot) bot = y; if (x < left) left = x; if (x > right) right = x;
    if (y < 6) bT++; if (y > N - 7) bB++;
  }
  if (area < N * N * .01) throw new Error('Article non trouvé sur la photo');
  // haut de l'article au centre (crochet du cintre)
  let hx = 0, hc = 0; for (let y = top; y < Math.min(N, top + 12); y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128 && !crumb[(y >> 2) * 256 + (x >> 2)] && !(lb && lb[(y * N + x) * 4 + 3] > 60)) { hx += x; hc++; }
  const full = canvas(src.width, src.height), fx = full.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(gray(a), 0, 0, full.width, full.height);
  return { nets: nets || [one, two], ...fuse(src, full, sure, mur && mur.wire && flat(mur.thin, mur)), flat: !!mur || lone, limb: mur && mur.limb && flat(mur.limb, mur), box: { t: top / N, b: bot / N, l: left / N, r: right / N, hx: hc ? hx / hc / N : .5 }, close: bT > 6 * N * .22 || bB > 6 * N * .22, hung: side > 6 * 12 };
}
function specks(a) {
  const S = 256, on = new Uint8Array(S * S), id = new Int32Array(S * S), out = new Uint8Array(S * S), q = new Int32Array(S * S), size = [0]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128) on[(y >> 2) * S + (x >> 2)] = 1;
  for (let s = 0; s < on.length; s++) { if (!on[s] || id[s]) continue; const k = size.length; let i = 0, b = 0; q[b++] = s; id[s] = k; while (i < b) { const p = q[i++], x = p % S; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const v = p + dy * S + dx; if (x + dx >= 0 && x + dx < S && v >= 0 && v < on.length && on[v] && !id[v]) { id[v] = k; q[b++] = v; } } } size.push(b); }
  const max = Math.max(...size); for (let i = 0; i < out.length; i++) if (id[i] && size[id[i]] < max * .006) out[i] = 1; return out;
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
// une seule branche à l'image : celle du décor ne sert que si la photo n'en montre pas ; jamais derrière un gros plan
const loose = it => it.o.size !== 1 || it.o.dx !== 0 || it.o.dy !== 0; // article déplacé : sa branche ne le suit pas
const sceneOf = it => scene !== 'auto' && scene !== 'decor-branche.jpg' ? scene : it.close ? 'decor-gros.jpg' : it.hung && !(it.limb && loose(it)) ? 'decor-mur.jpg' : 'decor-branche.jpg';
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
  lum.sort((a, b) => a - b); const lit = lum[Math.floor(.985 * (lum.length - 1))]; m.fill(0); grey = 0; // dominante : lue sur le clair seulement, un tissu foncé garde sa teinte
  for (let i = 0; i < d.length; i += 4) { const x = Math.max(d[i], d[i + 1], d[i + 2]); if (x > lit * .6 && x - Math.min(d[i], d[i + 1], d[i + 2]) < x * .3) { grey++; for (let k = 0; k < 3; k++) m[k] += Math.pow(d[i + k] / 255, 5); } }
  const q = f => lum[Math.floor(f * (lum.length - 1))], cl = (v, a, b) => Math.min(b, Math.max(a, v));
  const e = m.map(v => Math.pow(v + 1e-6, 1 / 5)), avg = (e[0] + e[1] + e[2]) / 3, cast = e.map(v => avg / v - 1), big = Math.max(...cast.map(Math.abs)), fix = grey > S * S * .08 && big > .07 ? (big - .07) / big * .5 : 0, top = cl(q(.985), 135, 255); // petite dominante : c'est la couleur de l'article, on n'y touche pas
  return { hi: top + (255 - top) * cl((top - 135) / 90, .15, .8), lo: 0, gamma: 1 - (1 - cl(Math.log(.5) / Math.log(cl(q(.5) / 255, .05, .95)), .88, 1)) * cl((205 - top) / 40, 0, 1), wb: cast.map(c => cl(1 + c * fix, .8, 1.3)) };
}
// relief de la photo, de 0 (déjà douce : on n'adoucit pas) à 1 (très accentuée par le téléphone)
function crisp(p, b) { let t = 0, n = 0; for (let i = 0; i < p.length; i += 52) if (p[i + 3] > 200) { t += (p[i + 1] - b[i + 1]) ** 2; n++; } return Math.min(1, Math.max(0, (Math.sqrt(t / (n || 1)) - 7) / 6)); }
// photo réglée ; warm et light viennent des curseurs
function develop(it) {
  const { src, o } = it, t = it.tone = it.tone || tone(src), W = src.width, H = src.height, c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(it.fg || src, 0, 0);
  const bw = Math.round(W / 5), bh = Math.round(H / 5), sm = canvas(bw, bh), sx = sm.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(it.fg || src, 0, 0, bw, bh);
  const bl = canvas(W, H), bx = bl.getContext('2d', { willReadFrequently: true }); bx.imageSmoothingQuality = 'high'; bx.drawImage(sm, 0, 0, W, H);
  const d = x.getImageData(0, 0, W, H), p = d.data, b = bx.getImageData(0, 0, W, H).data, w = o.warm / 100, g = t.gamma * (1 - o.light / 100 * .55), K = it.mask ? -.22 * crisp(p, b) : 0, vif = it.col ? Math.min(1, Math.max(0, ((Math.max(...it.col) - Math.min(...it.col)) / (Math.max(...it.col) + 1) - .25) / .3)) : 0, hi = t.hi + (250 - t.hi) * vif * .85, gm = g + (1 - t.gamma) * vif;
  const L = [0, 1, 2].map(k => { const a = new Float32Array(256), m = (k === 0 ? 1 + .035 * w : k === 2 ? 1 - .1 * w : 1 + .004 * w) * (it.mask ? 1 : t.wb[k]); for (let i = 0; i < 256; i++) a[i] = 248 * Math.pow(Math.min(1.02, Math.max(0, (i - t.lo) / (hi - t.lo))), gm) * m; return a; });
  for (let i = 0; i < p.length; i += 4) {
    const v = K * (.3 * (p[i] - b[i]) + .59 * (p[i + 1] - b[i + 1]) + .11 * (p[i + 2] - b[i + 2]));
    p[i] = L[0][p[i]] + v; p[i + 1] = L[1][p[i + 1]] + v; p[i + 2] = L[2][p[i + 2]] + v;
  }
  x.putImageData(d, 0, 0); return c;
}
// bois du décor : teinte moyenne pour chaque clarté (30, 50 … 210), relevée sur decor-branche.jpg
const WOOD = [[1.62, .8, .4], [1.591, .806, .428], [1.42, .876, .519], [1.326, .908, .605], [1.274, .925, .657], [1.239, .936, .694], [1.211, .944, .727], [1.193, .948, .749], [1.174, .954, .774], [1.147, .961, .809]];
// la branche grise de la photo prend le brun de celle du décor : sa forme, ses veines et le crochet ne bougent pas
function wood(c, limb) {
  const W = c.width, H = c.height, x = c.getContext('2d', { willReadFrequently: true }), m = canvas(W, H), y = m.getContext('2d', { willReadFrequently: true }); y.imageSmoothingQuality = 'high'; y.drawImage(limb, 0, 0, W, H);
  const a = y.getImageData(0, 0, W, H).data; let y1 = 0; for (let i = 3; i < a.length; i += 4) if (a[i]) y1 = i; y1 = Math.min(H, Math.ceil((y1 + 1) / 4 / W)); if (!y1) return;
  const d = x.getImageData(0, 0, W, y1), p = d.data, lum = i => .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]; let n = 0, s = 0, q = 0;
  for (let i = 0; i < p.length; i += 28) if (a[i + 3] > 200) { const l = lum(i); n++; s += l; q += l * l; } if (!n) return;
  const avg = s / n, k = Math.min(1.25, Math.max(.7, 29 / Math.sqrt(q / n - avg * avg + 1)));
  for (let i = 0; i < p.length; i += 4) {
    const t = a[i + 3] / 255; if (!t) continue; const l = lum(i); let v = 137 + (l - avg) * k; if (v > 178) v = 178 + (v - 178) * .45; if (v < 22) v = Math.max(6, l * .9);
    const f = Math.min(8.999, Math.max(0, (v - 30) / 20)), j = f | 0, e = f - j; for (let c = 0; c < 3; c++) { const g = WOOD[j][c] * (1 - e) + WOOD[j + 1][c] * e; p[i + c] += (Math.min(255, v * (g * .8 + .2 * p[i + c] / (l + 1))) - p[i + c]) * t; }
  }
  x.putImageData(d, 0, 0);
}
function article(it) {
  const c = develop(it), x = c.getContext('2d'); if (it.limb) wood(c, it.limb);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(it.mask, 0, 0);
  if (it.limb && loose(it)) { x.globalCompositeOperation = 'destination-out'; x.imageSmoothingQuality = 'high'; x.drawImage(it.limb, 0, 0, c.width, c.height); }
  it.cutOff = loose(it); return c;
}
// chaleur propre à chaque article : un beige se réchauffe, un blanc ou un bleu reste lui-même ; les photos d'un même article s'accordent
const yellow = c => { const l = (c[0] * .3 + c[1] * .59 + c[2] * .11) + 12; return (c[0] * .4 + c[1] * .6 - c[2]) / l; };
function harmonize(cur) {
  const on = items.filter(i => (i.done || i === cur) && i.col), same = (a, b) => [0, 1, 2].every(k => Math.abs(a.col[k] / (a.col[1] + 12) - b.col[k] / (b.col[1] + 12)) < .07) && Math.abs(Math.log((a.col[1] + 12) / (b.col[1] + 12))) < .45, out = [];
  for (const it of on) {
    if (it.hand) continue;
    const g = on.filter(o => same(it, o)), y = yellow(it.col), avg = g.reduce((t, o) => t + yellow(o.col), 0) / g.length, dark = Math.min(1, it.col[1] / 90);
    const lift = 6 + 22 * dark * Math.min(1, Math.max(0, (avg - .02) / .06)) * (avg > .3 ? .5 : 1), w = Math.round(Math.max(-15, Math.min(50, lift + (avg - y) * 100 / .13 * .8)));
    if (w !== it.o.warm) { it.o.warm = w; it.art = null; it.stale = true; out.push(it); }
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
  if (it.raw) return it.src;
  if (bare(it)) { if (!it.plain) { it.plain = develop({ src: it.src, o: { ...it.o, warm: it.hand ? it.o.warm - DEF.warm : 0 }, tone: it.tone }); if (it.limb) wood(it.plain, it.limb); } return it.plain; }
  const W = it.src.width, H = it.src.height, bg = await image(sceneOf(it)), c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  const k = Math.max(W / bg.naturalWidth, H / bg.naturalHeight), bw = bg.naturalWidth * k, bh = bg.naturalHeight * k;
  x.drawImage(bg, (W - bw) / 2, sceneOf(it) === 'decor-branche.jpg' ? 0 : H - bh, bw, bh); // cadré par le bas pour garder le sol, sauf avec la branche
  if (!it.art || (it.limb && it.cutOff !== loose(it))) it.art = article(it);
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
  g.addColorStop(0, `rgba(255,246,228,${G})`); g.addColorStop(.45, 'rgba(128,122,112,0)'); g.addColorStop(1, `rgba(58,36,18,${G * (it.col ? Math.min(1, Math.max(.15, (Math.max(...it.col) - 60) / 90)) : 1)})`); // article foncé : pas d'ombre en plus
  y.fillStyle = g; y.fillRect(0, 0, W, H); y.globalCompositeOperation = 'destination-in'; y.drawImage(it.art, px, py, w, h);
  x.drawImage(t, 0, 0); return c;
}
const thumb = it => { const v = it.view = it.view || canvas(1, 1), o = it.out; v.width = o.width / 2; v.height = o.height / 2; v.getContext('2d').drawImage(o, 0, 0, v.width, v.height); };
async function refresh(it) { await ensure(it); it.stale = false; it.out = await compose(it); it.jpg = null; if (it.view) thumb(it); }

// --- mémoire : tout est gardé sur le téléphone ; en mémoire vive, seules les dernières photos touchées restent ouvertes
const HOT = 5; let hot = [];
const pack = a => new Promise((ok, ko) => gray(a).toBlob(b => b ? ok(b) : ko(new Error('Image trop lourde')), 'image/png'));
const unpack = async b => { const i = await createImageBitmap(b), d = grab(x => x.drawImage(i, 0, 0)), a = new Uint8ClampedArray(N * N); for (let k = 0; k < a.length; k++) a[k] = d[k * 4 + 3]; i.close && i.close(); return a; };
// liseré clair laissé sur les côtés par l'affichage de Vinted : quelques colonnes très différentes de leurs voisines
function trimEdges(c) {
  const w = c.width, h = c.height, x = c.getContext('2d', { willReadFrequently: true }), S = 10;
  const cut = left => { const d = x.getImageData(left ? 0 : w - 3 * S, 0, 3 * S, h).data, at = (y, k) => (y * 3 * S + (left ? k : 3 * S - 1 - k)) * 4, gap = (p, q) => { let t = 0, n = 0; for (let y = 0; y < h; y += 3) { const a = at(y, p), b = at(y, q); t += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]); n += 3; } return t / n; }; return gap(0, S) > 14 && gap(0, S) > 2.2 * gap(S, 2 * S) ? S : 0; };
  const l = cut(true), r = cut(false); if (!l && !r) return c; const o = canvas(w - l - r, h); o.getContext('2d').drawImage(c, -l, 0); return o;
}
async function ensure(it) {
  hot = [it, ...hot.filter(i => i !== it && items.includes(i))];
  if (!it.src) { it.src = await toCanvas(it.f, 1600); if (it.trim || !it.png) { it.src = trimEdges(it.src); it.trim = true; } }
  if (!it.mask) {
    const nets = it.png && await Promise.all(it.png.map(unpack)), res = await cut(it.src, nets && (nets[1] ? nets : [nets[0], nets[0]]), it.how).catch(e => { if (scene !== 'photo') throw e; }); if (!res) return; // « Embellir » marche aussi sans réseau
    const { nets: got, ...r } = res; Object.assign(it, r); it.plain = null; it.base = it.mask; it.art = null;
    if (!it.png) it.png = await Promise.all((got[1] === got[0] ? [got[0]] : got).map(pack));
    if (!it.mode) place(it, it.close || it.hung ? 'origine' : 'pend');
    paintMask(it);
  }
}
async function trim() { for (const it of hot.slice(HOT)) if (it.done && !vue.opened()) { await save(it); it.src = it.mask = it.base = it.fg = it.shade = it.limb = it.art = it.plain = it.out = null; } hot = hot.slice(0, HOT); }
const state = it => ({ o: { ...it.o }, mode: it.mode, raw: !!it.raw, hand: !!it.hand, touch: !!it.touch, strokes: it.strokes.slice() });
async function save(it) {
  if (!items.includes(it)) return; if (it.done && !it.jpg && it.out) it.jpg = await toBlob(it.out);
  if (items.includes(it)) await keep({ id: 'decor' + it.id, kind: 'decor', ord: it.id, f: it.f, png: it.png, jpg: it.done ? it.jpg : null, st: state(it), info: { how: it.how, trim: it.trim, col: it.col, close: it.close, hung: it.hung, flat: it.flat, box: it.box } });
}
const picture = async it => it.out || toCanvas(it.jpg, 1600);
async function restore() {
  for (const r of await kept('decor')) { const it = { id: r.ord, f: r.f || r.jpg, png: r.f && r.png && r.png.every(Boolean) ? r.png : null, jpg: r.jpg, ...r.info, ...r.st, hist: [] }; n = Math.max(n, r.ord); if (!it.f) { drop(r.id); continue; } if (r.jpg) try { it.out = await toCanvas(r.jpg, 1600); thumb(it); it.out = null; it.done = true; } catch {} items.push(it); }
  items.sort((a, b) => a.id - b.id); draw();
}

// --- écran
export const add = () => pick(true, f => load(f));
// ce que la personne a changé sur chaque photo : sert à savoir si le travail est déjà dans une série
const sigs = () => items.map(i => [i.id, i.how || 0, +!!i.raw, +!!i.hand, +!!i.touch, i.strokes.length, i.o.light, i.o.shadow, i.touch ? [i.mode, i.o.dx, i.o.dy, i.o.size] : '', i.hand ? i.o.warm : '', scene].join());
let taking = false;
// from : les photos arrivent d'un autre onglet et remplacent celles-ci ; link : série à mettre à jour par « Enregistrer »
export async function load(files, from, link) {
  if (from) {
    if (taking || moving) return toast('Encore un instant, les photos se terminent');
    taking = true; if (!from.startsWith('crop')) go('decor'); // depuis Recadrer, l'onglet est déjà ouvert
    try {
      if (items.length && !await safe('decor', sigs(), from)) { const list = items.slice(), b = []; for (const i of list) b.push(i.done ? i.jpg || await toBlob(i.out) : i.f); if (!await rescue(b, list.map(i => i.f))) return; }
      items.forEach(i => drop('decor' + i.id)); items = []; hot = []; newSeries('decor'); if (link) linkSeries('decor', link);
    } finally { taking = false; }
  }
  if (!from) go('decor'); for (const f of files) { const it = { id: n = Math.max(n + 1, Date.now()), f, o: { ...DEF }, strokes: [], hist: [] }; items.push(it); copyOf(f).then(b => { it.f = b; if (!it.done) save(it); }); } if (from) note('decor', sigs(), from); draw(); return run();
}
async function run() {
  if (busy) return; busy = true;
  for (let it; it = items.find(i => !i.done && !i.err);) {
    const todo = items.filter(i => !i.done && !i.err).length; status(todo > 1 ? `Encore ${todo} photos` : 'Dernière photo');
    try { await ensure(it); harmonize(it); await refresh(it); it.done = true; await save(it); await trim(); }
    catch (e) { it.err = e.message || 'Photo illisible'; it.done = false; }
    draw();
  }
  harmonize(); for (const it of items.filter(i => i.done && i.stale)) { await refresh(it); await save(it); await trim(); }
  busy = false; status(''); stop(); draw();
}
// Régénérer une seule photo : chaque appui essaie une autre façon de reconnaître le mur, puis revient à la première
const WAYS = ['Version de départ', 'Contours repris plus strictement', 'Article détouré'];
async function again(it) {
  if (scene === 'photo') return toast('Mode Embellir : le fond d\'origine est gardé. Pour le changer, touche Auto en haut de la page Décor', 6000);
  if (moving || busy) return toast('Encore un instant, les photos se terminent');
  if ((it.strokes.length || it.touch || it.hand || it.o.light) && !confirm('Régénérer efface tes retouches sur cette photo. Continuer ?')) return;
  busy = true; const box = it.view && it.view.closest('.pic'); box && box.classList.add('redo'); $('#vStage').classList.add('redo'); status('Nouvel essai');
  try {
    await ensure(it); const shot = c => { const t = canvas(240, 320), x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 240, 320); return x.getImageData(0, 0, 240, 320).data; }, old = it.out || await picture(it), was = shot(old); let diff = 0, spot = ''; if (E === it && orig) { mark(false); vue.redraw(old); }
    for (let k = 0; k < 3 && diff < 40; k++) { // on saute les essais qui donnent la même image
      it.how = ((it.how || 0) + 1) % 3; Object.assign(it, { mask: null, base: null, art: null, plain: null, limb: null, mode: null, strokes: [], hist: [], raw: false, hand: false, touch: false, o: { ...DEF } });
      if (!it.trim) { it.src = null; it.png = null; } await ensure(it); harmonize(); await refresh(it); const now = shot(it.out); diff = 0; const cell = new Array(9).fill(0); for (let i = 0; i < now.length; i += 4) if (Math.max(Math.abs(now[i] - was[i]), Math.abs(now[i + 1] - was[i + 1]), Math.abs(now[i + 2] - was[i + 2])) > 22) { diff++; const p = i / 4; cell[Math.min(2, p / 240 / 107 | 0) * 3 + (p % 240 / 80 | 0)]++; }
      spot = ['en haut à gauche', 'en haut au milieu', 'en haut à droite', 'à gauche', 'au centre', 'à droite', 'en bas à gauche', 'en bas au milieu', 'en bas à droite'][cell.indexOf(Math.max(...cell))]; // où l'image a le plus changé
    }
    for (const o of items.filter(i => i.done && i.stale)) { await refresh(o); await save(o); } await save(it); toast(!it.flat && scene === 'auto' ? 'Je ne reconnais pas de mur sur cette photo : le fond reste d\'origine' : diff < 40 ? 'Je ne trouve rien d\'autre à corriger. S\'il reste un défaut, efface-le avec la Gomme' : `${WAYS[it.how]} : changé surtout ${spot}`, 4500);
  } catch (e) { toast('Échec : ' + e.message, 5000); }
  busy = false; status(''); stop(); $('#vStage').classList.remove('redo'); draw(); if (E === it) { mark(false); vue.redraw(it.out); sync(); }
}
function status(t, p) { $('#decStatus').hidden = !t; $('#decStatusText').textContent = t; $('#decBar').style.width = (p ? p * 100 : 0) + '%'; $('#decBar').parentNode.hidden = !p; }
function draw() {
  $('#decEmpty').hidden = items.length > 0; $('#decFull').hidden = !items.length; $('#decCount').textContent = items.length || '';
  const g = $('#decGrid'); g.textContent = '';
  for (const it of items) {
    if (it.done && !it.view) thumb(it);
    if (!it.done && !it.thumb) it.thumb = el('img', { alt: '', src: URL.createObjectURL(it.f) });
    g.append(el('div', { class: 'pic' + (it.done || it.err ? '' : ' wait') + (it.err ? ' check' : '') },
      el('button', { class: 'open', 'aria-label': it.err ? 'Réessayer' : 'Ajuster', onclick: () => it.done ? edit(it) : it.err && (delete it.err, delete it.told, run()) }, it.done ? it.view : it.thumb),
      el('button', { class: 'x', 'aria-label': 'Retirer', onclick: () => { items = items.filter(i => i !== it); drop('decor' + it.id); draw(); } }, icon('x')),
      it.err ? el('span', { class: 'flag' }, 'Réessayer') : it.done ? el('button', { class: 'again', 'aria-label': 'Régénérer cette photo', onclick: () => again(it) }, icon('redo')) : null));
    if (it.err && !it.told) { it.told = true; toast('Échec : ' + it.err, 5000); }
  }
  $$('#decFull .bar button').forEach(b => { b.disabled = b.id !== 'decMore' && !items.some(i => i.done); });
}
async function scenes() {
  const first = !customs.length; customs = await mine.all().catch(() => []); customs.forEach(c => { c.url = c.url || URL.createObjectURL(c.blob); });
  if (first && scene === 'auto') { const v = localStorage.getItem('remonte_scene') || 'auto', c = customs.find(c => 'c' + c.id === v); scene = c ? c.url : /^(photo|decor-(mur|branche|gros)\.jpg)$/.test(v) ? v : 'auto'; }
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
  const c = customs.find(c => c.url === v); localStorage.setItem('remonte_scene', c ? 'c' + c.id : v);
  moving = true; const me = ++turn, list = items.filter(i => i.done); let k = 0;
  for (const it of list) { if (list.length > 2) status(`Décor : photo ${++k} sur ${list.length}`); if (me !== turn) return; try { await refresh(it); await save(it); await trim(); } catch (e) { toast('Échec : ' + e.message); } }
  if (me !== turn) return; moving = false; if (!busy) { status(''); stop(); }
  if (items.some(i => !i.done && !i.err)) run();
}
let turn = 0, moving = false; // décor en train de changer : on n'enregistre pas un mélange de deux décors
export const working = () => moving || busy;
const early = () => (moving || busy) && (toast('Encore un instant, les photos se terminent'), true);
async function redrawChips() {
  const vals = ['auto', 'photo', 'decor-mur.jpg', 'decor-branche.jpg', 'decor-gros.jpg', ...customs.map(c => c.url)];
  $$('#scenes .scene:not(.plus)').forEach((b, i) => b.setAttribute('aria-pressed', String(vals[i] === scene))); $('#sceneDel').hidden = !customs.some(c => c.url === scene);
}
const results = async () => { const out = []; for (const i of items) if (i.done) out.push(i.jpg = i.jpg || await toBlob(i.out)); return out; };

// --- photo en grand et retouches
let panel = 'erase', E = null, tool = null, act = null, raf = 0, wait = 0, touched = false;
// un appui montre l'original, le suivant revient au résultat ; toute retouche ou changement de photo revient au résultat
let orig = false; const mark = on => { orig = on; const b = $('#vOrig'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Voir le résultat' : 'Voir l\'original'; };
const redo = () => { E.art = E.plain = null; };
function later() { if (!raf) raf = requestAnimationFrame(async () => { raf = 0; const it = E; if (!it) return; await refresh(it); if (E === it) { mark(false); vue.redraw(it.out); } clearTimeout(wait); wait = setTimeout(() => save(it), 900); }); }
const dirty = () => { E.hist.push(state(E)); if (E.hist.length > 40) E.hist.shift(); E.raw = false; sync(); };
function back(st) { Object.assign(E, st, { o: { ...st.o }, strokes: st.strokes.slice() }); paintMask(E); redo(); sync(); later(); }
function paintMask(it) {
  if (!it.base) return; if (!it.strokes.length) { it.mask = it.base; return; }
  const m = canvas(it.base.width, it.base.height); m.getContext('2d').drawImage(it.base, 0, 0); it.mask = m; for (const s of it.strokes) for (let i = 0; i < s.p.length; i++) line(m, s, s.p[Math.max(0, i - 1)], s.p[i]);
}
function line(m, s, a, b) {
  const x = m.getContext('2d'); x.save(); x.globalCompositeOperation = s.t === 'erase' ? 'destination-out' : 'source-over'; x.lineCap = 'round'; x.lineWidth = m.width * s.w;
  x.beginPath(); x.moveTo(a[0] * m.width, a[1] * m.height); x.lineTo(b[0] * m.width + .01, b[1] * m.height); x.stroke(); x.restore();
}
const where = p => [(p.x - .5 - E.o.dx) / E.o.size + .5, (p.y - .5 - E.o.dy) / E.o.size + .5];
const hand = {
  on: () => !!tool && !$('#vTray').hidden && !bare(E),
  down(p, z) { act = { p, z, dx: E.o.dx, dy: E.o.dy, on: false }; if (tool !== 'move') this.move(p); },
  move(p) {
    if (!act) return;
    if (!act.on) { act.on = true; dirty(); if (tool !== 'move') { act.s = { t: tool, w: .05 / E.o.size / act.z, p: [] }; E.strokes = [...E.strokes, act.s]; if (E.mask === E.base) paintMask(E); } }
    if (tool === 'move') { E.o.dx = act.dx + p.x - act.p.x; E.o.dy = act.dy + p.y - act.p.y; }
    else { const q = where(p), l = act.s.p; l.push(q); line(E.mask, act.s, l[Math.max(0, l.length - 2)], q); E.art = null; }
    later();
  },
  up() { act = null; sync(); },
  cancel() { if (act && act.on) back(E.hist.pop()); act = null; } // deuxième doigt posé : c'était un zoom
};
function edit(it) { vue.view({ edit: true, tool: hand, at: items.filter(i => i.done).indexOf(it), count: () => items.filter(i => i.done).length, get: i => picture(items.filter(i => i.done)[i]), onAt(i) { mark(false); if (E) save(E); E = items.filter(i => i.done)[i]; tool = null; if (!$('#vTray').hidden) openTray(true); }, onClose() { mark(false); const it = E; clearTimeout(wait); E = null; tool = null; if (it) save(it).then(trim); } }); }
async function openTray(on) {
  const it = E; $('#vEdit').setAttribute('aria-expanded', String(on)); $('#vEdit span').textContent = on ? 'Terminer' : 'Retoucher'; tool = null; $('#vTray').hidden = !on; vue.fit(); if (!on) return;
  $('#vTray').classList.add('wait'); try { await ensure(it); } catch { toast('Photo illisible'); } $('#vTray').classList.remove('wait'); if (E === it) sync();
}
function sync() {
  if (!E) return; const b = bare(E); $('#deTabs').hidden = b; $('#vTray [data-k=shadow]').parentNode.hidden = b; const on = b ? 'light' : panel;
  $$('#deTabs button').forEach(t => t.setAttribute('aria-pressed', String(t.dataset.tab === on))); $$('#vTray .panel').forEach(d => { d.hidden = d.dataset.panel !== on; });
  $$('#vTray input[type=range]').forEach(i => { i.value = i.dataset.k === 'size' ? E.o.size * 100 : E.o[i.dataset.k]; });
  $$('#vTray [data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
  $$('#dePlace button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === E.mode)));
  $('#deUndo').disabled = !E.hist.length; $('#deRaw').setAttribute('aria-pressed', String(!!E.raw)); $('#deAuto').setAttribute('aria-pressed', String(!E.raw && !E.hand && !E.strokes.length && !changed(E)));
}
const changed = it => it.o.light !== 0 || it.o.shadow !== DEF.shadow || it.touch;
// version embellie : exactement ce que l'app avait proposé
function auto() { E.raw = false; E.hand = false; E.strokes = []; E.touch = false; Object.assign(E.o, DEF); if (E.box) place(E, E.close || E.hung ? 'origine' : 'pend'); harmonize(); paintMask(E); redo(); sync(); later(); }
export function init({ toAd }) {
  $('#decAdd').onclick = $('#decMore').onclick = add;
  $('#decClear').onclick = () => { if (!confirm('Retirer toutes ces photos ? Tes séries enregistrées restent.')) return; items.forEach(i => drop('decor' + i.id)); items = []; hot = []; newSeries('decor'); draw(); };
  $('#decSave').onclick = async () => { if (early()) return; const b = await results(), s = saveSeries(b, 'decor', items.filter(i => i.done).map(i => i.f)); await share(b, 'decor_' + stamp()); if (await s) { note('decor', sigs(), seriesOf('decor')); toast('Gardé dans Séries'); } };
  $('#decAd').onclick = async () => { if (!early()) toAd(await results(), true); };
  $('#sceneDel').onclick = async () => { const c = customs.find(c => c.url === scene); if (c && confirm('Supprimer ce décor ?')) { await mine.del(c.id); await choose('auto'); await scenes(); } };
  $('#vAgain').onclick = () => E && again(E);
  $$('#deTabs button').forEach(t => { t.onclick = () => { panel = t.dataset.tab; tool = null; sync(); }; });
  $('#vEdit').onclick = () => openTray($('#vTray').hidden);
  $$('#vTray input[type=range]').forEach(i => {
    i.oninput = () => { const k = i.dataset.k; if (!touched) { touched = true; const v = i.value; dirty(); i.value = v; } E.o[k] = k === 'size' ? i.value / 100 : +i.value; if (k === 'size') E.touch = true; if (k === 'warm') E.hand = true; if (k === 'light' || k === 'warm') redo(); later(); };
    i.onchange = () => { touched = false; sync(); };
  });
  $$('#vTray [data-tool]').forEach(b => { b.onclick = () => { tool = tool === b.dataset.tool ? null : b.dataset.tool; sync(); }; });
  $$('#dePlace button').forEach(b => { b.onclick = () => { dirty(); E.touch = true; place(E, b.dataset.mode); sync(); later(); }; });
  $('#deUndo').onclick = () => { if (E.hist.length) back(E.hist.pop()); };
  $('#deRaw').onclick = () => { if (E.raw) return; dirty(); E.raw = true; sync(); later(); };
  $('#deAuto').onclick = () => { dirty(); auto(); };
  $('#vOrig').onclick = async () => { const it = E, on = !orig; if (!it || $('#vStage').classList.contains('redo')) return; mark(on); try { if (on) await ensure(it); const img = on ? it.src : await picture(it); if (E === it && orig === on) vue.redraw(img); } catch { if (E === it) mark(false); toast('Photo illisible'); } };
  onShow('decor', () => { if (items.some(i => !i.done && !i.err)) run(); });
  scenes().then(restore);
}
window.__decor = { get items() { return items; }, compose, choose };
