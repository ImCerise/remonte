// Reconnaît le mur (uni, crépi compris) : lui seul sera remplacé. Branche, crochet, cintre, article restent ceux de la photo.
import { blur, fill, pixels } from './fusion.js';
const N = 1024;
// régions d'un seul tenant : numéro par pixel + mesures
function regions(on, w, h, diag) {
  const id = new Int32Array(w * h), q = new Int32Array(w * h), list = [null];
  for (let s = 0; s < id.length; s++) {
    if (!on[s] || id[s]) continue;
    const r = { n: 0, top: h, edge: false, from: s }, k = list.length; let a = 0, b = 0; q[b++] = s; id[s] = k;
    while (a < b) {
      const p = q[a++], x = p % w, y = (p - x) / w; if (y < r.top) r.top = y; if (!y || ((!x || x === w - 1) && y < h * .6)) r.edge = true;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { if (!diag && dx && dy) continue; const X = x + dx, Y = y + dy, v = Y * w + X; if (X >= 0 && X < w && Y >= 0 && Y < h && on[v] && !id[v]) { id[v] = k; q[b++] = v; } }
    }
    r.n = b; r.px = q.slice(0, b); list.push(r);
  }
  return { id, list: list.slice(1) };
}
const median = (px, f) => { const t = []; for (let i = 0, s = Math.max(1, px.length >> 9); i < px.length; i += s) t.push(f(px[i])); return t.sort((a, b) => a - b)[t.length >> 1]; };
// a, b : les deux analyses de l'article (0 à 255, 1024 × 1024). Rend null si la photo n'a pas de mur uni.
export function wall(src, a, b) {
  const w = 640, h = Math.round(src.height * 640 / src.width), n = w * h, d = pixels(src, w, h).data, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; };
  const I = [0, 1, 2].map(k => map(i => d[i * 4 + k])), lum = c => map(i => .3 * c[0][i] + .59 * c[1][i] + .11 * c[2][i]), L = lum(I), l = map(i => Math.log(L[i] + 12));
  const near = v => map(i => v[Math.min(N - 1, ((i / w | 0) + .5) * N / h | 0) * N + Math.min(N - 1, (i % w + .5) * N / w | 0)] / 255), A = near(a), C = near(b), lo = map(i => Math.min(A[i], C[i])), hi = map(i => Math.max(A[i], C[i]));
  const l3 = blur(l, w, h, 3), ll = blur(map(i => l[i] * l[i]), w, h, 3), tx = map(i => Math.sqrt(Math.max(0, ll[i] - l3[i] * l3[i]))), l2 = blur(l, w, h, 2), l6 = blur(l, w, h, 6), mid = blur(map(i => (l2[i] - l6[i]) ** 2), w, h, 6); // grain fin et relief moyen
  const Is = I.map(c => blur(c, w, h, 2)), Ls = lum(Is), sat = i => { const x = Math.max(Is[0][i], Is[1][i], Is[2][i]); return (x - Math.min(Is[0][i], Is[1][i], Is[2][i])) / (x + 20); };
  const st = blur(map(i => mid[i] < .00024 && tx[i] < .085 && lo[i] < .6 && L[i] > 30 && sat(i) < .26 ? 1 : 0), w, h, 2), seeds = regions(st.map(v => v > .75 ? 1 : 0), w, h).list.filter(r => r.n > 60).sort((p, q) => q.n - p.n);
  if (!seeds.length) return null;
  const roof = p => { for (let k = 3, v = p - 3 * w; k < 70 && v >= 0; k++, v -= w) if (!W[v]) return true; return false; }; // quelque chose de gardé juste au-dessus
  const W = new Float32Array(n), paint = (px, v) => { for (const p of px) W[p] = v; }; paint(seeds[0].px, 1);
  // écart de teinte et de clarté avec le mur connu le plus proche
  const gap = (S, LS, rs) => { const B = fill(I, W, w, h, rs), LB = lum(B); return { dc: i => { let t = 0; for (let k = 0; k < 3; k++) t += (S[k][i] / (LS[i] + 8) - B[k][i] / (LB[i] + 8)) ** 2; return Math.sqrt(t); }, dl: i => Math.log((LS[i] + 8) / (LB[i] + 8)) }; };
  let todo = seeds.slice(1);
  for (let t = 0; t < 3 && todo.length; t++) {
    const g = gap(Is, Ls, [10, 40, 120, 400]), rest = [];
    for (const r of todo) { const m = median(r.px, g.dl); if (median(r.px, g.dc) < .1 && m > -.6 && m < .45 && median(r.px, i => hi[i]) < .75) paint(r.px, 1); else rest.push(r); }
    if (rest.length === todo.length) break; todo = rest;
  }
  let cover = 0; for (let i = 0; i < n; i++) cover += W[i]; cover /= n; if (cover < .06) return null;
  // on avance jusqu'au bord des objets : d'abord là où le grain est celui du mur, puis sur les derniers pixels
  const I1 = I.map(c => blur(c, w, h, 1)), L1 = lum(I1), grain = median(seeds[0].px, i => tx[i]) * 1.7 + .012;
  for (let t = 0; t < 4; t++) {
    const g = gap(I1, L1, [3, 8, 24, 80, 400]), ok = map(i => !W[i] && hi[i] < .55 && tx[i] < (t < 2 ? grain : .16) && g.dc(i) < (t < 2 ? .075 : .05) && Math.abs(g.dl(i)) < (t < 2 ? .17 : .11) ? 1 : 0);
    for (let s = 0; s < (t < 2 ? 3 : 1); s++) { const e = blur(W, w, h, 2); for (let i = 0; i < n; i++) if (ok[i] && e[i] > .02) W[i] = 1; }
  }
  // petits jours fermés (sous un cintre, entre deux anses) : même teinte que le mur, et l'analyse n'y voit pas d'article
  { const g = gap(I1, L1, [8, 24, 80, 400]); for (const r of regions(map(i => !W[i] && tx[i] < .13 && (hi[i] < .35 || (tx[i] < grain && hi[i] < .97 && i < n * .75)) && g.dc(i) < .05 && Math.abs(g.dl(i)) < .32 ? 1 : 0), w, h).list) if (r.n > 120 && median(r.px, i => tx[i]) < .16 && (r.px.some(p => W[p - 1] || W[p + 1] || W[p - w] || W[p + w]) || median(r.px, g.dl) < .05)) { let top = r.px[0]; for (const p of r.px) if (p < top) top = p; if (roof(top) || median(r.px, i => mid[i]) < .0004) paint(r.px, 1); } }
  // dessus de la branche très éclairé : on referme les morsures
  { const K = W.map(v => 1 - v), big = blur(K, w, h, 7), D = big.map(v => v > .04 ? 1 : 0), E = blur(D, w, h, 7); for (let i = 0; i < n * .5; i++) if (W[i] && E[i] > .97 && mid[i] > .0004 && !roof(i)) K[i] = 2; for (let i = 0; i < n * .5; i++) if (K[i] === 2) W[i] = 0; }
  const sm = blur(W, w, h, 1); for (let i = 0; i < n; i++) W[i] = sm[i] > .5 ? 1 : 0;
  // poussières sur le mur : retirées ; trous dans l'article : rebouchés
  const mean = r => { let t = 0; for (const p of r.px) t += hi[p]; return t / r.n; };
  const objs = regions(W.map(v => 1 - v), w, h, true).list.sort((p, q) => q.n - p.n);
  objs.forEach((r, k) => { if (k && (r.n < n * .0006 || (r.n < n * .02 && mean(r) < .3 && (!(r.edge && r.top < h * .5) || median(r.px, i => mid[i]) < .0009 && median(r.px, sat) < .09)))) paint(r.px, 1); });
  for (const r of regions(W, w, h).list) if (r.n < n * .00025 || mean(r) > .55) paint(r.px, 0);
  // crochet : fil fin et presque vertical entre la branche et le cintre, plus clair ou plus sombre que le mur
  const side = map(i => { const x = i % w, y = i - x, at = k => L[y + Math.min(w - 1, Math.max(0, x + k))]; return L[i] - (at(-5) + at(-4) + at(4) + at(5)) / 4; }), up = map(i => { let t = 0, c = 0; for (let k = -5; k <= 5; k++) { const v = i + k * w; if (v >= 0 && v < n) { t += side[v]; c++; } } return t / c; });
  let sd = 0, sn = 0; for (let i = 0; i < n; i += 5) if (W[i]) { sd += Math.min(100, up[i] * up[i]); sn++; } sd = Math.sqrt(sd / (sn || 1));
  const thin = new Float32Array(n); let best = null;
  for (const sg of [1]) for (const r of regions(map(i => W[i] && i < n * .6 && up[i] * sg > Math.max(2.5, sd * 1.3) ? 1 : 0), w, h, true).list) {
    let lo = n, hiP = 0, l = w, rr = 0, sum = 0; for (const p of r.px) { lo = Math.min(lo, p); hiP = Math.max(hiP, p); l = Math.min(l, p % w); rr = Math.max(rr, p % w); sum += up[p] * sg; }
    const tall = (hiP / w | 0) - (lo / w | 0) + 1; if (tall < 8 || rr - l > Math.max(10, tall * .7)) continue;
    const touch = (p, d) => { for (let k = 1; k < 9; k++) for (let x = -3; x < 4; x++) { const v = p + d * k * w + x; if (v >= 0 && v < n && !W[v]) return true; } return false; };
    const mid0 = p => { // le crochet tombe au milieu de la barre ou au sommet du cintre ; un angle de mur, non
      for (let k = 1; k < 10; k++) for (const q of [0, -1, 1, -2, 2]) { const v = p + k * w + q; if (v >= n || W[v]) continue; const b = Math.min(n - 1, v + 3 * w), y = b - b % w; if (W[b]) continue; let l = b, r = b; while (l > y && !W[l - 1]) l--; while (r < y + w - 1 && !W[r + 1]) r++; const f = (b - l) / (r - l + 1); return r - l > 12 && f > .32 && f < .68; }
      return false; };
    // un vrai crochet déjà gardé à côté : on n'ajoute pas un second fil
    const my = ((lo + hiP) / 2 / w | 0) * w, mx = (l + rr) >> 1; let twin = false; for (let x = Math.max(0, mx - 45); x < Math.min(w, mx + 45); x++) if (!W[my + x]) twin = true; if (twin) continue;
    const both = tall < h * .25 && touch(lo, -1) && touch(hiP, 1) && mid0(hiP), s = sum / r.n * Math.min(tall, 60) * (both ? 1 : 0); if (s && (!best || s > best.s)) best = { s, r, sg, lo, hiP };
  }
  if (best) { // on suit la crête ligne par ligne
    const y0 = best.lo / w | 0, y1 = best.hiP / w | 0; let x = best.lo % w; const row = {}; for (const p of best.r.px) { const y = p / w | 0, v = up[p] * best.sg; if (!row[y] || v > row[y][0]) row[y] = [v, p % w]; }
    for (let y = Math.max(0, y0 - 7); y <= Math.min(h - 1, y1 + 7); y++) { if (row[y]) x = row[y][1]; for (let k = -1; k < 2; k++) if (x + k >= 0 && x + k < w) thin[y * w + x + k] = 1; }
  }
  return { w, h, cover, wire: !!best, thin, keep: W.map((v, i) => 1 - v) };
}
