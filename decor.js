import { $, $$, el, icon, toast, share, stamp, saveSeries, newSeries, linkSeries, seriesOf, mark as note, safe, rescue, keep, drop, kept, copyOf, onShow, pick, go, store, canvas, toCanvas, toBlob, sheet } from './lib.js';
import * as vue from './vue.js';
import { fuse } from './fusion.js';
import { wall, corner } from './mur.js';
import { call, imageOf } from './gemini.js';
import { chat } from './chat.js';
import { recipe, paint } from './atelier.js';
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
// second avis sur l'emplacement du mur : 255 = à garder, 0 = mur. Rien si le modèle est indisponible (hors réseau)
let jury = null, rest = 0;
async function judge(src) {
  const w = 384, h = 512, c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); clearTimeout(rest);
  const m = await new Promise(ok => { try { jury = jury || new Worker('juge.js'); const t = setTimeout(() => ok(null), 45000), end = v => { clearTimeout(t); ok(v); }; jury.onmessage = e => end(e.data.m || null); jury.onerror = () => end(null); jury.postMessage({ px: x.getImageData(0, 0, w, h).data }); } catch { ok(null); } });
  if (!m) { jury && jury.terminate(); jury = null; return null; } rest = setTimeout(() => { jury && jury.terminate(); jury = null; }, 20000);
  const d = x.createImageData(w, h); for (let i = 0; i < m.length; i++) d.data[i * 4 + 3] = 255 * (1 - m[i]); x.putImageData(d, 0, 0);
  const g = grab(y => { y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, N, N); }), o = new Uint8ClampedArray(N * N); for (let i = 0; i < o.length; i++) o[i] = g[i * 4 + 3]; return o;
}
// part de la photo où un résultat contredit le second avis, là où celui-ci est sûr de lui
function clash(m, j) {
  let bad = 0; if (!m) { for (let i = 0; i < j.length; i += 5) bad += j[i] < 25; return bad * 5 / j.length; } const { w, h, keep } = m;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = j[Math.min(N - 1, (y + .5) * N / h | 0) * N + Math.min(N - 1, (x + .5) * N / w | 0)]; if (v < 25 ? keep[y * w + x] > .5 : v > 230 && keep[y * w + x] <= .5) bad++; } return bad / (w * h);
}
// restes de vieux mur : une petite zone claire et sans couleur, d'un seul tenant, que le second avis voit comme du mur et qui tranche avec ce qui l'entoure
function leftover(src, m, j) {
  const { w, h, keep, limb } = m, n = w * h, c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data;
  const J = new Uint8Array(n), L = new Float32Array(n), S = new Float32Array(n), done = new Uint8Array(n), mid = v => v.sort((a, b) => a - b)[v.length >> 1]; let any = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, t = 0; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const k = (v * w + u) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; t++; } r /= t; g /= t; b /= t;
    const i = y * w + x, M = Math.max(r, g, b); L[i] = .3 * r + .59 * g + .11 * b; S[i] = (M - Math.min(r, g, b)) / (M + 20); J[i] = j[Math.min(N - 1, (y + .5) * N / h | 0) * N + Math.min(N - 1, (x + .5) * N / w | 0)];
  }
  const near = (i, f) => { const X = i % w; if (X) f(i - 1); if (X < w - 1) f(i + 1); if (i >= w) f(i - w); if (i + w < n) f(i + w); };
  for (let s = 0; s < n; s++) if (!done[s] && keep[s] > .5 && !(limb && limb[s] > .3) && J[s] < 90 && S[s] < .12 && L[s] > 110) {
    const px = [s]; done[s] = 1; let sum = 0; for (let q = 0; q < px.length; q++) { const p = px[q]; sum += L[p]; const mean = sum / (q + 1); near(p, k => { if (!done[k] && keep[k] > .3 && !(limb && limb[k] > .3) && S[k] < .15 && Math.abs(L[k] - L[p]) < 14 && Math.abs(L[k] - mean) < 34) { done[k] = 1; px.push(k); } }); }
    if (px.length < 60 || px.length > n * .0045) continue; /* une doublure claire est plus grande */ let wall = 0; for (const p of px) wall += J[p] < 128; if (wall < px.length * .5) continue;
    const on = new Set(px), ring = new Set(); let edge = px; for (let t = 0; t < 5; t++) { const next = []; for (const p of edge) near(p, k => { if (!on.has(k) && !ring.has(k) && keep[k] > .3) { ring.add(k); next.push(k); } }); edge = next; }
    const far = [...ring]; if (!far.length) continue; const l = mid(px.map(p => L[p])), sd = mid(far.map(p => S[p])) - mid(px.map(p => S[p])), ld = l - mid(far.map(p => L[p])); if (ld < 110 && sd < .28) continue;
    let skin = px; for (const p of px) keep[p] = 0; for (let t = 0; t < 2; t++) { const next = []; for (const p of skin) near(p, k => { if (keep[k] > 0 && !on.has(k) && L[k] > l - 60 && S[k] < .3) { keep[k] = 0; on.add(k); next.push(k); } }); skin = next; } any++;
  }
  // morceau de mur pris avec la branche : lisse, alors que le bois a du grain
  if (limb) { const seen = new Uint8Array(n); for (let s = 0; s < n; s++) if (!seen[s] && limb[s] > .5 && J[s] < 40 && S[s] < .2) {
    const px = [s]; seen[s] = 1; let lum = 0; for (let q = 0; q < px.length; q++) { const p = px[q]; near(p, k => { if (!seen[k] && limb[k] > .1 && J[k] < 60 && S[k] < .22 && Math.abs(L[k] - L[p]) < 5) { seen[k] = 1; px.push(k); } }); }
    if (px.length < 700) continue; let rough = 0; for (const p of px) if (p >= w && p + w < n) rough += Math.abs(2 * L[p] - L[p - w] - L[p + w]); rough /= px.length; if (rough > 1.6) continue;
    for (const p of px) { keep[p] = limb[p] = 0; near(p, k => { if (J[k] < 60) keep[k] = limb[k] = 0; }); } any++;
  } }
  return any;
}
async function cut(src, nets, how, had) { // had : un mur avait été trouvé la dernière fois
  const px = grab(x => x.drawImage(src, 0, 0, N, N)), a = nets ? nets[0].slice() : await look(src, edgeColor(px), .18);
  let again = false; if ((!nets || how) && rim(a) > .9) { // on recommence sans marge ; gardé seulement si un vrai mur apparaît derrière (un gros plan de tissu reste entier)
    const c = await look(src, edgeColor(px), 0, Math.max(0, (src.height / src.width - 1) / 2)); if (around(src, c)) { a.set(c); nets = null; again = true; }
    else { // le vêtement touche les bords : une troisième analyse, faite avec la couleur du mur trouvé, tranche. Deux avis nets et identiques l'emportent sur le premier
      let wide = 0, vague = 0; for (let i = 0; i < c.length; i++) if (c[i] < 60) wide++; else if (c[i] < 195) vague++;
      if (wide > c.length * .12 && wide < c.length * .9 && vague < c.length * .1) for (const from of [a, c]) {
        const ch = [[], [], []]; for (let i = 0; i < c.length; i += 37) if (from[i] < 8) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k]); if (ch[0].length < 200) continue;
        const d = await look(src, ch.map(v => v.sort((p, q) => p - q)[v.length >> 1]), .1); let differ = 0; for (let i = 0; i < c.length; i++) differ += c[i] > 128 !== d[i] > 128;
        if (differ < c.length * .04 && wall(src, d, d)) { a.set(d); nets = null; again = true; break; }
      }
    }
  }
  let unsure = 0; for (let i = 0; i < a.length; i++) if (a[i] > 30 && a[i] < 225) unsure++;
  let lo = .2, hi = .55, vague = false; const one = a.slice(); let two = one;
  if (!again && unsure > a.length * .03) { // gros plan : second passage avec la vraie couleur du mur
    const ch = [[], [], []]; for (let i = 0; i < a.length; i += 37) if (a[i] < 8) for (let k = 0; k < 3; k++) ch[k].push(px[i * 4 + k]);
    if (ch[0].length > 200) { const b = nets ? nets[1].slice() : await look(src, ch.map(c => c.sort((p, q) => p - q)[c.length >> 1]), .1); two = b.slice(); const wob = b.reduce((n, v) => n + (v > 60 && v < 195), 0); if (wob < b.length * .075) { a.set(b); lo = .4; hi = .65; } else { vague = true; for (let i = 0; i < a.length; i++) if (b[i] > 190) a[i] = Math.max(a[i], b[i]); } } // second avis hésitant : on garde le premier, complété par ce dont le second est sûr
  }
  let mur = wall(src, one, two, how) || (nets && !how && had ? corner(src, one) : null), pair = null; const j = nets && !how ? null : await judge(src);
  if (j) { // le mur a été franchement mal vu, ou pas vu du tout : on repart du second avis. Un petit coin doit être vu par les deux, sauf si on a demandé un nouvel essai
    const e = clash(mur, j), big = e > .08; if (mur ? big : e > .004) {
      let m = big ? wall(src, j, j, how) : null; if (!m && !mur) { let t = 0, yes = 0; for (let i = 0; i < j.length; i += 3) if (j[i] < 25) { t++; yes += Math.min(one[i], two[i]) < 90; } if (how || yes > t * .7) m = corner(src, j); }
      const f = m ? clash(m, j) : 1; if (f < e * .6) { mur = m; a.set(j); pair = [j, j]; vague = false; }
    }
  }
  if (mur && j) leftover(src, mur, j);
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
  // côté où l'on voit le plus de mur : gros plan du côté gauche ou du côté droit de l'article
  let free = 0, tilt = 0; for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x += 4) if (a[y * N + x] < 128 || (lb && lb[(y * N + x) * 4 + 3] > 60)) { free++; tilt += x < N / 2 ? -1 : 1; } tilt /= free || 1;
  // haut de l'article au centre (crochet du cintre)
  let hx = 0, hc = 0; for (let y = top; y < Math.min(N, top + 12); y++) for (let x = 0; x < N; x++) if (a[y * N + x] > 128 && !crumb[(y >> 2) * 256 + (x >> 2)] && !(lb && lb[(y * N + x) * 4 + 3] > 60)) { hx += x; hc++; }
  const full = canvas(src.width, src.height), fx = full.getContext('2d'); fx.imageSmoothingQuality = 'high'; fx.drawImage(gray(a), 0, 0, full.width, full.height);
  return { nets: pair || nets || [one, two], ...fuse(src, full, sure, mur && mur.wire && flat(mur.thin, mur)), flat: !!mur || lone, limb: mur && mur.limb && flat(mur.limb, mur), front: mur && mur.front ? flat(mur.front, mur) : null, box: { t: top / N, b: bot / N, l: left / N, r: right / N, hx: hc ? hx / hc / N : .5 }, close: bT > 6 * N * .22 || bB > 6 * N * .22, hung: side > 6 * 12, side: tilt < -.22 ? 'gauche' : tilt > .22 ? 'droite' : '' };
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
// décor principal : le mur de la vendeuse
// en Auto, un gros plan montre le même mur de plus près : sa partie gauche, sa partie droite avec l'angle, ou le milieu quand l'article est centré
const loose = it => it.o.size !== 1 || it.o.dx !== 0 || it.o.dy !== 0; // article déplacé : sa branche ne le suit pas
const WALL = 'decor-mur.jpg', TREE = 'decor-branche.jpg', wide = it => scene === 'auto' || scene === 'photo' || (scene === TREE && (it.close || (it.hung && !(it.limb && loose(it))))), // la branche du décor ne s'ajoute jamais à celle de la photo
  sceneOf = it => !wide(it) ? scene : it.close && it.side ? `decor-${it.side}.jpg` : WALL;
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
// bois du décor : teinte moyenne pour chaque clarté (30, 50 … 210), relevée sur la branche des photos
const WOOD = [[1.62, .8, .4], [1.591, .806, .428], [1.42, .876, .519], [1.326, .908, .605], [1.274, .925, .657], [1.239, .936, .694], [1.211, .944, .727], [1.193, .948, .749], [1.174, .954, .774], [1.147, .961, .809]];
// la branche grise de la photo prend le brun de celle du décor : sa forme, ses veines et le crochet ne bougent pas
function wood(c, limb) {
  const W = c.width, H = c.height, x = c.getContext('2d', { willReadFrequently: true }), m = canvas(W, H), y = m.getContext('2d', { willReadFrequently: true }); y.imageSmoothingQuality = 'high'; y.drawImage(limb, 0, 0, W, H);
  const a = y.getImageData(0, 0, W, H).data; let y1 = 0; for (let i = 3; i < a.length; i += 4) if (a[i]) y1 = i; y1 = Math.min(H, Math.ceil((y1 + 1) / 4 / W)); if (!y1) return;
  const d = x.getImageData(0, 0, W, y1), p = d.data, lum = i => .3 * p[i] + .59 * p[i + 1] + .11 * p[i + 2]; let n = 0, s = 0, q = 0;
  for (let i = 0; i < p.length; i += 28) if (a[i + 3] > 200) { const l = lum(i); n++; s += l; q += l * l; } if (!n) return;
  const avg = s / n, k = Math.min(1.25, Math.max(.7, 29 / Math.sqrt(q / n - avg * avg + 1)));
  for (let i = 0; i < p.length; i += 4) {
    const t = a[i + 3] / 255; if (!t) continue; const l = lum(i); let v = 137 + (l - avg) * k; if (v > 190) v = 190 + (v - 190) * .7; if (v < 22) v = Math.max(6, l * .9);
    const f = Math.min(8.999, Math.max(0, (v - 30) / 20)), j = f | 0, e = f - j; for (let c = 0; c < 3; c++) { const g = WOOD[j][c] * (1 - e) + WOOD[j + 1][c] * e; p[i + c] += (Math.min(255, v * (g * .8 + .2 * p[i + c] / (l + 1))) - p[i + c]) * t; }
  }
  x.putImageData(d, 0, 0);
}
// ombre du crochet sur le bois : décalée du côté opposé à la lumière, jamais sur le mur ni sur le fil
function cast(c, limb, front) {
  const W = c.width, H = c.height, k = W / 1100, m = canvas(W, H), x = m.getContext('2d'), put = (dx, dy, a) => { x.globalAlpha = a; x.drawImage(front, dx * k, dy * k, W, H); };
  for (const [d, a] of [[2.5, .3], [4, .3], [5.5, .22], [7, .14]]) put(d, d * .8, a); x.globalAlpha = 1; x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgb(48,28,16)'; x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(limb, 0, 0, W, H); const y = c.getContext('2d'); y.save(); y.globalAlpha = .55; y.drawImage(m, 0, 0); y.restore();
}
function article(it) {
  const c = develop(it), x = c.getContext('2d'); if (it.limb) { wood(c, it.limb); if (it.front) cast(c, it.limb, it.front); }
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
  const z = wide(it) && it.close && !it.side ? .76 : 1, iw = bg.naturalWidth * z, ih = bg.naturalHeight * z, k = Math.max(W / iw, H / ih), cw = W / k, ch = H / k;
  x.drawImage(bg, (iw - cw) / 2, sceneOf(it) === TREE ? 0 : ih - ch, cw, ch, 0, 0, W, H); // cadré par le bas pour garder le sol, sauf avec la branche
  if (!it.art || (it.limb && it.cutOff !== loose(it))) it.art = article(it);
  const o = it.o, w = W * o.size, h = H * o.size, px = W * (.5 + o.dx) - w / 2, py = H * (.5 + o.dy) - h / 2, s = sun(wide(it) ? await image(WALL) : bg), side = s.x <= 0 ? 1 : -1, far = side * (.35 + .65 * Math.abs(s.x));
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
    const nets = it.png && await Promise.all(it.png.map(unpack)), res = await cut(it.src, nets && (nets[1] ? nets : [nets[0], nets[0]]), it.how, it.flat).catch(e => { if (scene !== 'photo') throw e; }); if (!res) return; // « Embellir » marche aussi sans réseau
    const { nets: got, ...r } = res; Object.assign(it, r); it.plain = null; it.base = it.mask; it.art = null;
    if (!it.png) it.png = await Promise.all((got[1] === got[0] ? [got[0]] : got).map(pack));
    if (!it.mode) place(it, it.close || it.hung ? 'origine' : 'pend');
    paintMask(it);
  }
}
async function trim() { for (const it of hot.slice(HOT)) if (it.done && !vue.opened()) { await save(it); it.src = it.mask = it.base = it.fg = it.shade = it.limb = it.front = it.art = it.plain = it.out = null; } hot = hot.slice(0, HOT); }
const state = it => ({ o: { ...it.o }, mode: it.mode, raw: !!it.raw, hand: !!it.hand, touch: !!it.touch, strokes: it.strokes.slice() });
async function save(it) {
  if (!items.includes(it)) return; if (it.done && !it.jpg && it.out) it.jpg = await toBlob(it.out);
  if (items.includes(it)) await keep({ id: 'decor' + it.id, kind: 'decor', ord: it.id, f: it.f, png: it.png, jpg: it.done ? it.jpg : null, st: state(it), info: { how: it.how, trim: it.trim, col: it.col, close: it.close, hung: it.hung, flat: it.flat, box: it.box, side: it.side } });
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
      items.forEach(i => drop('decor' + i.id)); items = []; hot = []; talk.clear(); newSeries('decor'); if (link) linkSeries('decor', link);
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
async function again(it, quiet) {
  if (scene === 'photo') return quiet ? 0 : toast('Mode Embellir : le fond d\'origine est gardé. Pour le changer, touche Auto en haut de la page Décor', 6000);
  if (moving || busy) return quiet ? 0 : toast('Encore un instant, les photos se terminent');
  if (!quiet && (it.strokes.length || it.touch || it.hand || it.o.light) && !confirm('Régénérer efface tes retouches sur cette photo. Continuer ?')) return;
  let moved = false; busy = true; const box = it.view && it.view.closest('.pic'); box && box.classList.add('redo'); $('#vStage').classList.add('redo'); status('Nouvel essai');
  try {
    await ensure(it); const shot = c => { const t = canvas(240, 320), x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 240, 320); return x.getImageData(0, 0, 240, 320).data; }, old = it.out || await picture(it), was = shot(old); let diff = 0, spot = ''; if (E === it && orig) { mark(false); vue.redraw(old); }
    for (let k = 0; k < 3 && diff < 40; k++) { // on saute les essais qui donnent la même image
      it.how = ((it.how || 0) + 1) % 3; Object.assign(it, { mask: null, base: null, art: null, plain: null, limb: null, front: null, mode: null, strokes: [], hist: [], raw: false, hand: false, touch: false, o: { ...DEF } });
      if (!it.trim) { it.src = null; it.png = null; } await ensure(it); harmonize(); await refresh(it); const now = shot(it.out); diff = 0; const cell = new Array(9).fill(0); for (let i = 0; i < now.length; i += 4) if (Math.max(Math.abs(now[i] - was[i]), Math.abs(now[i + 1] - was[i + 1]), Math.abs(now[i + 2] - was[i + 2])) > 22) { diff++; const p = i / 4; cell[Math.min(2, p / 240 / 107 | 0) * 3 + (p % 240 / 80 | 0)]++; }
      spot = ['en haut à gauche', 'en haut au milieu', 'en haut à droite', 'à gauche', 'au centre', 'à droite', 'en bas à gauche', 'en bas au milieu', 'en bas à droite'][cell.indexOf(Math.max(...cell))]; // où l'image a le plus changé
    }
    for (const o of items.filter(i => i.done && i.stale)) { await refresh(o); await save(o); } await save(it); moved = diff >= 40 && (it.flat || scene !== 'auto'); if (!quiet) toast(!it.flat && scene === 'auto' ? 'Je ne reconnais pas de mur sur cette photo : le fond reste d\'origine' : diff < 40 ? 'Je ne trouve rien d\'autre à corriger. S\'il reste un défaut, efface-le avec la Gomme' : `${WAYS[it.how]} : changé surtout ${spot}`, 4500);
  } catch (e) { toast('Échec : ' + e.message, 5000); }
  busy = false; status(''); stop(); $('#vStage').classList.remove('redo'); draw(); if (E === it) { mark(false); vue.redraw(it.out); sync(); }
  return moved;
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
  $('#decChat').hidden = !items.some(i => i.done);
  $$('#decFull .bar button').forEach(b => { b.disabled = b.id !== 'decMore' && !items.some(i => i.done); });
}
const BASE = [[WALL, 'Mur'], [TREE, 'Branche'], ['decor-gros.jpg', 'Gros plan']];
const links = {}; // adresse stable de chaque décor ajouté tant que son image ne change pas
const gone = () => { try { return JSON.parse(localStorage.getItem('remonte_scenes_off')) || []; } catch { return []; } };
const label = (c, i) => c.name || 'Décor ' + (i + 1);
async function scenes() {
  const first = !customs.length; customs = await mine.all().catch(() => []); customs.forEach(c => { c.url = links[c.id] = links[c.id] || URL.createObjectURL(c.blob); });
  if (first && scene === 'auto') { const v = localStorage.getItem('remonte_scene') || 'auto', c = customs.find(c => 'c' + c.id === v); scene = c ? c.url : /^(photo|decor-(mur|branche|gros)\.jpg)$/.test(v) ? v : 'auto'; }
  const box = $('#scenes'), at = box.scrollLeft; box.textContent = '';
  const chip = (v, src, label, ic = 'wand') => el('div', { class: 'slot' }, el('button', { class: 'scene', 'data-v': v, 'aria-pressed': String(scene === v), 'aria-label': label, onclick: () => choose(v) }, src ? el('img', { src, alt: '' }) : icon(ic), el('span', {}, label)),
    src ? el('button', { class: 'x', 'aria-label': 'Supprimer le décor ' + label, hidden: scene !== v, onclick: () => remove(v, label) }, icon('x')) : null);
  box.append(chip('auto', null, 'Auto'), chip('photo', null, 'Embellir', 'spark'), ...BASE.filter(b => !gone().includes(b[0])).map(([v, t]) => chip(v, v, t)), ...customs.map((c, i) => chip(c.url, c.url, label(c, i))));
  box.append(el('button', { class: 'scene plus', 'aria-label': 'Ajouter un décor', onclick: () => { $('#sceneBack').hidden = !gone().length; sheet('#sceneSheet', true); } }, icon('plus'), el('span', {}, 'Ajouter')));
  box.scrollLeft = at;
}
async function remove(v, label) {
  const c = customs.find(c => c.url === v); if (!confirm(c ? `Supprimer le décor « ${label} » ?` : `Retirer « ${label} » de la liste ?${v === WALL ? ' Auto continue de s\'en servir.' : ''} Tu pourras le remettre depuis Ajouter.`)) return;
  if (c) await mine.del(c.id); else localStorage.setItem('remonte_scenes_off', JSON.stringify([...gone(), v]));
  const p = choose('auto'); await scenes(); await p; if (c) { delete imgs[v]; URL.revokeObjectURL(v); }
}
// range un décor dans la liste et l'applique
async function addScene(blob, more = {}, id = Date.now()) {
  await mine.put({ id, blob, ...more }); await scenes(); const c = customs.find(c => c.id === id); $(`#scenes [data-v="${c.url}"]`).scrollIntoView({ inline: 'center', block: 'nearest' }); return choose(c.url);
}
// --- chat « Générer » : l'image est créée à partir de ce que la vendeuse imagine
const still = () => { if (moving) throw new Error('Encore un instant, les photos se terminent'); };
// revient au décor d'avant et retire celui qu'on vient d'ajouter
const unscene = (id, was) => async () => { still(); await mine.del(id); const p = choose(was === 'auto' || was === 'photo' || BASE.some(b => b[0] === was) || customs.some(c => c.url === was) ? was : 'auto'); await scenes(); await p; };
const short = t => { const w = t.replace(/[.,;:!?].*$/s, '').trim().split(/\s+/).slice(0, 2).join(' ').slice(0, 18) || 'Décor'; return w[0].toUpperCase() + w.slice(1); };
const BACKDROP = `Crée une photo réaliste en format vertical 9:16 qui servira de fond pour présenter un vêtement à vendre.
Suis fidèlement ce que la vendeuse imagine : lieu, objets, couleurs, matières, lumière.
Contraintes : aucune personne, aucun vêtement, aucun cintre, aucun texte, aucun logo ni marque. Vue de face, à hauteur de buste, perspective naturelle. Garde le centre et le haut de l'image dégagés et peu chargés, car le vêtement sera placé devant ; mets les objets sur les côtés et en bas. Lumière douce venant de la gauche, arrière-plan légèrement flou s'il est lointain.`;
async function imagine(text, past) {
  still(); if (!localStorage.getItem('remonte_image_ok')) {
    if (!confirm('Créer une image est un service payant de Google : environ 3 centimes par image, facturés sur ton compte Google. Si la facturation n\'est pas activée sur ce compte, rien n\'est facturé, mais Google peut refuser. Continuer ?')) throw Object.assign(new Error('Pas d\'image créée.'), { other: free }); localStorage.setItem('remonte_image_ok', '1');
  }
  const cur = customs.find(c => c.url === scene && c.demande), was = scene, parts = []; if (cur) { const s = await toCanvas(cur.blob, 1344); parts.push({ inlineData: { mimeType: 'image/jpeg', data: s.toDataURL('image/jpeg', .9).split(',')[1] } }); s.width = 0; }
  parts.push({ text: BACKDROP + (cur ? `\nL'image jointe est le décor actuel, créé pour : « ${cur.demande} ». Si la demande le retouche, modifie cette image en gardant tout le reste identique. Si elle décrit un autre endroit, ignore l'image et crée un nouveau décor.` : '') + `\nCe que la vendeuse imagine : ${text}` });
  let got; try { got = await imageOf(parts); } catch (e) { if (e.closed) e.other = free; throw e; }
  const blob = await toBlob(await toCanvas(got, 1920), .92), id = Date.now(); still();
  addScene(blob, { name: cur ? cur.name : short(text), demande: cur ? cur.demande + ' ; puis : ' + text : text }, id).catch(e => toast('Échec : ' + e.message));
  return { text: 'Voilà ton décor, ajouté à la liste. Dis-moi ce que tu veux changer.', undo: unscene(id, was) };
}
// --- voie gratuite : le mur de l'app est repeint selon la demande
const free = { label: 'Repeindre mon mur, gratuit', run: async (text, past) => {
  still(); const cur = customs.find(c => c.url === scene && c.recette), was = scene, { reponse, nom, possible, modifie, ...recette } = await recipe(text, past, cur && { ...cur.recette, nom: cur.name });
  const c = await paint(recette), blob = await toBlob(c, .9), id = Date.now(); c.width = 0; still();
  addScene(blob, { name: nom, recette }, id).catch(e => toast('Échec : ' + e.message)); return { text: reponse, undo: unscene(id, was) };
} };
// --- chat sous les photos : Gemini regarde les résultats et règle les commandes de l'app, il ne repeint jamais l'article
const FIXER = `Tu aides une vendeuse à corriger des photos de vêtements dont l'app a remplacé le fond. Tu reçois pour chaque photo le résultat, puis l'original. Tu ne modifies pas l'image toi-même : tu choisis des réglages.
Pour chaque photo à corriger, donne un élément dans "photos" avec son numero et UNIQUEMENT les réglages à changer (valeurs absolues, l'état actuel est fourni) :
- lumiere -30 à 60 ; chaleur -60 à 100 (0 = neutre) ; ombre 0 à 100.
- taille 30 à 180 (100 = taille d'origine) ; droite et bas : déplacement en pourcentage de l'image, négatif pour gauche et haut.
- place : "origine", "pend" (accroché en haut du mur), "pose" (posé au sol).
- version : "embellie" remet les réglages de départ, "originale" montre la photo sans changement.
- regenerer : true si le contour est mauvais, si un morceau de l'article, du cintre ou de la branche manque, ou si du vieux mur reste autour. Ne le combine pas avec d'autres réglages.
- gomme : petites zones où il reste une tache ou un bout de vieux mur À CÔTÉ de l'article, box_2d = [haut, gauche, bas, droite] de 0 à 1000 sur l'image résultat. Jamais sur l'article, le cintre, le crochet ou la branche.
- rendre : zones où un morceau de l'article a disparu, a été troué ou a pris la couleur du décor, même format. L'app y remet les vrais pixels de l'original : c'est ainsi qu'on retrouve l'article réel. N'y mets pas les ouvertures où le décor est normal : sous les bras du cintre, entre une manche et le corps.
L'app se trompe parfois : elle prend une partie claire de l'article (doublure, étiquette, col, motif) pour le mur et la remplace par le décor. Compare TOUJOURS le résultat à l'original avant de répondre. Si la vendeuse dit qu'une partie a changé de couleur, a disparu ou n'est pas comme sur l'original, crois-la : entoure chaque partie concernée, en entier, dans "rendre". Ne refuse jamais de rendre l'aspect d'origine.
Ne refuse que si on te demande de donner au vêtement une couleur, une forme ou un état qu'il n'a PAS sur l'original : l'acheteur doit voir l'article réel.
Si un essai précédent n'a pas suffi, n'essaie pas deux fois la même chose : passe de regenerer à rendre, ou l'inverse, et reconnais l'erreur de l'app.
Le décor se change en haut de la page, pas ici. Si aucun réglage ne peut répondre, laisse "photos" vide et dis-le franchement.
reponse : une ou deux phrases simples en français, en tutoyant, sans promettre que le résultat est parfait.`;
const small = (img, max) => { const k = Math.min(1, max / Math.max(img.width, img.height)), c = canvas(img.width * k, img.height * k), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', .8).split(',')[1]; c.width = 0; return { inlineData: { mimeType: 'image/jpeg', data: d } }; };
const lim = (v, a, b) => Math.min(b, Math.max(a, v)), has = v => typeof v === 'number' && Number.isFinite(v);
async function correct(text, past) {
  for (let t = 0; (moving || busy || items.some(i => !i.done && !i.err)) && t < 600; t++) await new Promise(r => setTimeout(r, 500)); // les photos se terminent : le chat patiente
  if (moving || busy) throw new Error('Les photos ne sont pas encore prêtes, redemande dans un instant.');
  const list = items.filter(i => i.done), sent = list.slice(0, 8), parts = []; if (!list.length) throw new Error('Ajoute d\'abord une photo.');
  for (const [i, it] of sent.entries()) { parts.push({ text: `Photo ${i + 1}, résultat :` }, small(await picture(it), 900)); const s = await toCanvas(it.f, 800); parts.push({ text: `Photo ${i + 1}, original :` }, small(s, 800)); s.width = 0; }
  const I = { type: 'INTEGER' }, zone = { type: 'ARRAY', items: { type: 'OBJECT', properties: { box_2d: { type: 'ARRAY', items: I } }, required: ['box_2d'] } };
  parts.push({ text: `Décor : ${scene === 'auto' ? 'automatique' : scene === 'photo' ? 'fond d\'origine gardé (seuls lumiere, chaleur et version agissent)' : 'choisi par la vendeuse'}\nÉtat actuel : ${JSON.stringify(sent.map((it, i) => ({ numero: i + 1, lumiere: it.o.light, chaleur: it.o.warm, ombre: it.o.shadow, taille: Math.round(it.o.size * 100), place: it.mode, version: it.raw ? 'originale' : 'embellie' })))}\nÉchanges précédents : ${JSON.stringify(past)}\nDemande : ${text}` });
  const o = await call({ system: FIXER, temperature: .2, max: 3000, parts, required: ['reponse', 'photos'], props: { reponse: { type: 'STRING' }, photos: { type: 'ARRAY', items: { type: 'OBJECT', required: ['numero'], properties: { numero: I, lumiere: I, chaleur: I, ombre: I, taille: I, droite: I, bas: I, place: { type: 'STRING', enum: ['origine', 'pend', 'pose'] }, version: { type: 'STRING', enum: ['embellie', 'originale'] }, regenerer: { type: 'BOOLEAN' }, gomme: zone, rendre: zone } } } } });
  if (moving || busy) throw new Error('Les photos changent en ce moment, redemande dans un instant.');
  const jobs = (Array.isArray(o.photos) ? o.photos : []).map(p => [sent[p.numero - 1], p]).filter(([it]) => it && items.includes(it)), old = [], failed = []; let skipped = 0; const same = []; // photos que le nouvel essai n'a pas améliorées
  for (const [it, p] of jobs) {
    if (old.some(q => q[0] === it)) continue; old.push([it, { ...state(it), how: it.how }]);
    try {
      if (p.regenerer && scene !== 'photo') { if (!await again(it, true)) same.push(sent.indexOf(it) + 1); continue; }
      busy = true; await ensure(it); it.hist.push(state(it)); it.raw = p.version === 'originale';
      if (p.version === 'embellie') { Object.assign(it, { hand: false, touch: false, strokes: [] }); Object.assign(it.o, DEF); if (it.box) place(it, it.close || it.hung ? 'origine' : 'pend'); harmonize(); }
      if (has(p.lumiere)) it.o.light = lim(p.lumiere, -30, 60); if (has(p.chaleur)) { it.o.warm = lim(p.chaleur, -60, 100); it.hand = true; } if (has(p.ombre)) it.o.shadow = lim(p.ombre, 0, 100);
      if (it.box && !bare(it)) {
        if (['origine', 'pend', 'pose'].includes(p.place)) { it.touch = true; place(it, p.place); } if (has(p.taille)) { it.touch = true; it.o.size = lim(p.taille, 30, 180) / 100; }
        for (const [k, v] of [['dx', p.droite], ['dy', p.bas]]) if (has(v) && v) { it.touch = true; it.o[k] = lim(it.o[k] + v / 100, -1, 1); }
        for (const [t, a] of [['erase', p.gomme], ['restore', p.rendre]]) for (const z of (Array.isArray(a) ? a : []).slice(0, 12)) { const g = t === 'restore' && giveBack(it, old[old.length - 1][1].o, z.box_2d); if (g) { it.strokes = [...it.strokes, ...g]; continue; } const s = zoneStroke(it, old[old.length - 1][1].o, z.box_2d, t); s ? it.strokes = [...it.strokes, s] : skipped++; }
      }
      paintMask(it); it.art = it.plain = null; await refresh(it); await save(it); await trim();
    } catch (e) { failed.push(e.message); } finally { if (busy) { busy = false; status(''); } }
  }
  draw(); let say = o.reponse || 'C\'est fait.'; if (skipped) say += ' Une zone était trop grande pour être corrigée sans risque : fais-la au doigt avec Retoucher.'; if (same.length) say += ` Mais le nouvel essai n'a rien changé sur ${same.length > 1 ? 'les photos ' + same.join(', ') : 'la photo ' + same[0]} : l'app ne sait pas la corriger seule.`.replace(same.length > 1 ? 'la corriger' : '', same.length > 1 ? 'les corriger' : ''); if (failed.length) say += ' Échec : ' + failed[0];
  return { text: say, undo: old.length ? async () => {
    if (moving || busy) throw new Error('Encore un instant, les photos se terminent'); busy = true;
    try { for (const [it, { how, ...st }] of old) { if (!items.includes(it)) continue; if ((it.how || 0) !== (how || 0)) Object.assign(it, { how, mask: null, base: null, limb: null, front: null }); Object.assign(it, st, { o: { ...st.o }, strokes: st.strokes.slice(), art: null, plain: null }); await ensure(it); it.mode = st.mode; Object.assign(it.o, st.o); paintMask(it); await refresh(it); await save(it); await trim(); } }
    finally { busy = false; status(''); draw(); }
  } : null };
}
// morceau de l'article remplacé par le décor : on rend le trou en entier, à sa forme exacte, sans ramener le vieux mur autour
function giveBack(it, o, b) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(has) || !it.mask) return null;
  const w = 256, h = Math.round(w * it.src.height / it.src.width), n = w * h, c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(it.mask, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data; c.width = 0;
  const X = v => ((lim(v, 0, 1000) / 1000 - .5 - o.dx) / o.size + .5) * w, Y = v => ((lim(v, 0, 1000) / 1000 - .5 - o.dy) / o.size + .5) * h, m = w * .03, [y0, x0, y1, x1] = [Y(b[0]) - m, X(b[1]) - m, Y(b[2]) + m, X(b[3]) + m];
  const seen = new Uint8Array(n), out = []; for (let s = 0; s < n; s++) {
    if (seen[s] || d[s * 4 + 3] > 150) continue; const q = [s]; seen[s] = 1; let inside = 0, top = false;
    for (let a = 0; a < q.length; a++) { const p = q[a], X = p % w, Y = p / w | 0; if (X >= x0 && X <= x1 && Y >= y0 && Y <= y1) inside++; if (!Y || !X || X === w - 1) top = true; for (const v of [X ? p - 1 : -1, X < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && !seen[v] && d[v * 4 + 3] <= 150) { seen[v] = 1; q.push(v); } }
    if (top || q.length < 6 || q.length > n * .12 || inside < q.length * .7) continue; // le mur autour de l'article n'est pas un trou
    const rows = new Map(); for (const p of q) { const Y = p / w | 0; if (!rows.has(Y)) rows.set(Y, []); rows.get(Y).push(p % w); }
    for (const [Y, l] of rows) { l.sort((a, b) => a - b); let a = l[0]; for (let i = 1; i <= l.length; i++) if (l[i] !== l[i - 1] + 1) { out.push({ t: 'restore', w: 2.4 / w, p: [[(a - .5) / w, (Y + .5) / h], [(l[i - 1] + 1.5) / w, (Y + .5) / h]] }); a = l[i]; } }
  }
  return out.length ? out : null;
}
// zone donnée sur le résultat → trait de gomme dans le repère de la photo ; refusée au-delà de 6 % de l'image
function zoneStroke(it, o, b, t) {
  if (!Array.isArray(b) || b.length !== 4 || !b.every(has)) return null; const [y0, x0, y1, x1] = b.map(v => lim(v, 0, 1000) / 1000), w = (x1 - x0) / o.size, h = (y1 - y0) / o.size; if (w <= 0 || h <= 0 || w * h > .06) return null;
  const H = it.src.height / it.src.width, X = ((x0 + x1) / 2 - .5 - o.dx) / o.size + .5, Y = ((y0 + y1) / 2 - .5 - o.dy) / o.size + .5, W = Math.min(w, h * H), a = Math.max(0, (w - W) / 2), c = Math.max(0, (h - W / H) / 2);
  return { t, w: Math.max(.006, W), p: [[X - a, Y - c], [X + a, Y + c]] };
}
async function choose(v) {
  scene = v; $$('#scenes .scene').forEach(b => b.setAttribute('aria-pressed', 'false')); await redrawChips();
  const c = customs.find(c => c.url === v); localStorage.setItem('remonte_scene', c ? 'c' + c.id : v);
  moving = true; const me = ++turn, list = items.filter(i => i.done); let k = 0;
  for (const it of list) { if (list.length > 2) status(`Décor : photo ${++k} sur ${list.length}`); if (me !== turn) return; try { await refresh(it); await save(it); await trim(); } catch (e) { toast('Échec : ' + e.message); } }
  if (me !== turn) return; moving = false; if (!busy) { status(''); stop(); }
  if (items.some(i => !i.done && !i.err)) run();
}
let talk = null, turn = 0, moving = false; // décor en train de changer : on n'enregistre pas un mélange de deux décors
export const working = () => moving || busy;
const early = () => (moving || busy) && (toast('Encore un instant, les photos se terminent'), true);
async function redrawChips() {
  $$('#scenes .slot').forEach(d => { const on = d.firstChild.dataset.v === scene; d.firstChild.setAttribute('aria-pressed', String(on)); if (d.children[1]) d.children[1].hidden = !on; });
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
  $('#decClear').onclick = () => { if (!confirm('Retirer toutes ces photos ? Tes séries enregistrées restent.')) return; items.forEach(i => drop('decor' + i.id)); items = []; hot = []; newSeries('decor'); talk.clear(); draw(); };
  $('#decSave').onclick = async () => { if (early()) return; const b = await results(), s = saveSeries(b, 'decor', items.filter(i => i.done).map(i => i.f)); await share(b, 'decor_' + stamp()); if (await s) { note('decor', sigs(), seriesOf('decor')); toast('Gardé dans Séries'); } };
  $('#decAd').onclick = async () => { if (!early()) toAd(await results(), 'decor'); };
  $('#scenePhoto').onclick = () => { sheet('#sceneSheet', false); pick(false, async ([f]) => { try { await addScene(await toBlob(await toCanvas(f, 1920), .88)); toast('Décor ajouté'); } catch { toast('Image illisible : choisis une photo ou une image'); } }); };
  const box = $('#sceneChat'), close = () => { box.hidden = true; }, gen = chat(box, { title: 'Générer un décor', hint: 'Décris le décor que tu imagines', waiting: 'Je crée ton décor…', send: imagine, close });
  $('#sceneGen').onclick = () => { sheet('#sceneSheet', false); box.hidden = false; gen.focus(); };
  $('#sceneBack').onclick = () => { localStorage.removeItem('remonte_scenes_off'); sheet('#sceneSheet', false); scenes(); toast('Décors d\'origine remis'); };
  talk = chat($('#decChat'), { title: 'Corriger mes photos', hint: 'Photo 2 trop sombre…', send: correct });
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
