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
// how : 1 seconde passe plus stricte sur les contours (bouton Régénérer)
export const wall = (src, a, b, how = 0) => { const m = find(src, a, b, false, how === 1) || find(src, a, b, true, how === 1); if (m && !astray(m)) return m; const c = corners(src); return !c ? m :  find(src, c, c, false, how === 1, true) || m; };
// un vrai mur touche presque toujours le haut ou les côtés de la photo ; sinon c'est sans doute une doublure ou un tissu uni
function astray({ keep, w, h }) { let n = 0, t = 0; const see = i => { t++; if (keep[i] < .5) n++; }; for (let y = 0; y < 8; y++) for (let x = 0; x < w; x++) see(y * w + x); return n < t * .05; }
// Gros plan que l'analyse ne comprend pas : le mur est la surface claire, lisse et neutre qui part du haut de l'image et s'arrête net contre l'article
function corners(src) {
  const w = 320, h = Math.round(src.height * w / src.width), n = w * h, d = pixels(src, w, h).data, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; };
  const I = [0, 1, 2].map(k => blur(map(i => d[i * 4 + k]), w, h, 1)), L = map(i => .3 * I[0][i] + .59 * I[1][i] + .11 * I[2][i]), l = map(i => Math.log(L[i] + 12)), m = blur(l, w, h, 3), q = blur(map(i => l[i] * l[i]), w, h, 3);
  const sat = i => { const x = Math.max(I[0][i], I[1][i], I[2][i]); return (x - Math.min(I[0][i], I[1][i], I[2][i])) / (x + 20); }, calm = map(i => Math.sqrt(Math.max(0, q[i] - m[i] * m[i]))), top = Math.round(h * .03);
  const ok = map(i => calm[i] < .045 && sat(i) < .2 && L[i] > 95 ? 1 : 0), on = new Float32Array(n); let area = 0;
  for (const r of regions(ok, w, h).list) if (r.top <= top && r.n > n * .004) { for (const p of r.px) on[p] = 1; area += r.n; }
  if (area < n * .008 || area > n * .5) return null;
  // jusqu'au bord de l'article : même clarté et même teinte que le mur tout proche
  for (let t = 0; t < 9; t++) { const e = blur(on, w, h, 2), B = fill([...I, l], on, w, h, [3, 8, 24]); let more = 0; for (let i = 0; i < n; i++) if (!on[i] && e[i] > .02 && Math.abs(l[i] - B[3][i]) < .16 && [0, 1, 2].every(k => Math.abs(I[k][i] / (L[i] + 8) - B[k][i] / (Math.exp(B[3][i]) - 4)) < .05)) { on[i] = 1; more++; } if (!more) break; }
  const s = blur(on, w, h, 1); let edge = 0, sharp = 0, low = 0; for (let i = 0; i < n; i++) on[i] = s[i] > .5 ? 1 : 0;
  // le bord doit être franc presque partout, et le mur rester en haut : sinon c'est peut-être un tissu clair
  for (let i = 0; i < n; i++) { if (!on[i]) continue; const x = i % w, y = i / w | 0; low = Math.max(low, y); if (x < 8 || x > w - 9 || y < 8 || y > h - 9) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) if (!on[i + dx + dy * w]) { edge++; const o = i + (dx + dy * w) * 6, c = i - (dx + dy * w) * 3; let t = Math.abs(m[o] - m[c]); for (let k = 0; k < 3; k++) t += Math.abs(I[k][o] / (L[o] + 8) - I[k][c] / (L[c] + 8)); if (t > .22) sharp++; } }
  if (window.__c) console.log('SEEDS coins', (area / n).toFixed(3), 'bas', (low / h).toFixed(2), 'net', (sharp / edge).toFixed(2), edge);
  if (edge < 40 || sharp < edge * .85 || low > h * .7) return null;
  const out = new Uint8ClampedArray(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) out[y * N + x] = on[Math.min(h - 1, y * h / N | 0) * w + (x * w / N | 0)] ? 0 : 255; return out;
}
function find(src, a, b, tint, deep, given) { // given : mur déjà trouvé par ses coins
  const w = 640, h = Math.round(src.height * 640 / src.width), n = w * h, d = pixels(src, w, h).data, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; };
  const I = [0, 1, 2].map(k => map(i => d[i * 4 + k])), lum = c => map(i => .3 * c[0][i] + .59 * c[1][i] + .11 * c[2][i]), L = lum(I), l = map(i => Math.log(L[i] + 12));
  const near = v => map(i => v[Math.min(N - 1, ((i / w | 0) + .5) * N / h | 0) * N + Math.min(N - 1, (i % w + .5) * N / w | 0)] / 255), A = near(a), C = near(b);
  if (tint) { // article très coloré devant un mur gris : la couleur les sépare sans l'analyse
    let t = 0; for (let i = 0; i < n; i++) { const x = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), s = (x - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) / (x + 20); A[i] = C[i] = s > .42 ? 1 : .25; t += s > .42; } if (t < n * .3 || t > n * .93) return null;
  }
  const lo = map(i => Math.min(A[i], C[i])), hi = map(i => Math.max(A[i], C[i]));
  const l3 = blur(l, w, h, 3), ll = blur(map(i => l[i] * l[i]), w, h, 3), tx = map(i => Math.sqrt(Math.max(0, ll[i] - l3[i] * l3[i]))), l2 = blur(l, w, h, 2), l6 = blur(l, w, h, 6), mid = blur(map(i => (l2[i] - l6[i]) ** 2), w, h, 6); // grain fin et relief moyen
  const Is = I.map(c => blur(c, w, h, 2)), Ls = lum(Is), sat = i => { const x = Math.max(Is[0][i], Is[1][i], Is[2][i]); return (x - Math.min(Is[0][i], Is[1][i], Is[2][i])) / (x + 20); };
  const st = blur(map(i => mid[i] < (tint ? .0009 : .00024) && tx[i] < .085 && lo[i] < .6 && L[i] > 30 && sat(i) < .26 ? 1 : 0), w, h, 2), seeds = regions(given ? lo.map(v => v < .1 ? 1 : 0) : st.map(v => v > .75 ? 1 : 0), w, h).list.filter(r => r.n > 60).sort((p, q) => (tint ? q.edge - p.edge : 0) || q.n - p.n);
  if (!seeds.length || (tint && !seeds[0].edge)) return null;
  const roof = p => { for (let k = 3, v = p - 3 * w; k < 70 && v >= 0; k++, v -= w) if (!W[v]) return true; return false; }; // quelque chose de gardé juste au-dessus
  const W = new Float32Array(n), paint = (px, v) => { for (const p of px) W[p] = v; }; paint(seeds[0].px, 1);
  // écart de teinte et de clarté avec le mur connu le plus proche
  const gap = (S, LS, rs) => { const B = fill(I, W, w, h, rs), LB = lum(B); return { dc: i => { let t = 0; for (let k = 0; k < 3; k++) t += (S[k][i] / (LS[i] + 8) - B[k][i] / (LB[i] + 8)) ** 2; return Math.sqrt(t); }, dl: i => Math.log((LS[i] + 8) / (LB[i] + 8)) }; };
  let todo = seeds.slice(1); if (given) { for (const r of todo) paint(r.px, 1); todo = []; }
  for (let t = 0; t < 3 && todo.length; t++) {
    const g = gap(Is, Ls, [10, 40, 120, 400]), rest = [];
    for (const r of todo) { const m = median(r.px, g.dl); if (median(r.px, g.dc) < .1 && m > -.6 && m < .45 && median(r.px, i => hi[i]) < .75) paint(r.px, 1); else rest.push(r); }
    if (rest.length === todo.length) break; todo = rest;
  }
  let cover = 0; for (let i = 0; i < n; i++) cover += W[i]; cover /= n; if (!given && cover < (tint ? .015 : .06)) {
    // gros plan : un petit coin de mur suffit si la seconde analyse est nette et tombe d'accord avec lui
    if (tint || cover < .008) return null; let out = 0, both = 0, bad = 0, vague = 0; for (let i = 0; i < n; i++) { const v = C[i]; if (v < .15) { out++; both += W[i]; } else if (v > .8) bad += W[i]; else vague++; }
    if (vague > n * .03 || both < out * .7 || bad > cover * n * .05) return null;
  }
  // on avance jusqu'au bord des objets : d'abord là où le grain est celui du mur, puis sur les derniers pixels
  const I1 = I.map(c => blur(c, w, h, 1)), L1 = lum(I1), grain = median(seeds[0].px, i => tx[i]) * 1.7 + .012;
  for (let t = 0; t < 4; t++) {
    const g = gap(I1, L1, [3, 8, 24, 80, 400]), ok = map(i => !W[i] && hi[i] < .55 && tx[i] < (t < 2 ? grain : .16) && g.dc(i) < (t < 2 ? .075 : .05) && Math.abs(g.dl(i)) < (t < 2 ? .17 : .11) ? 1 : 0);
    for (let s = 0; s < (t < 2 ? 3 : 1); s++) { const e = blur(W, w, h, 2); for (let i = 0; i < n; i++) if (ok[i] && e[i] > .02) W[i] = 1; }
  }
  // petits jours fermés (sous un cintre, entre deux anses) : même teinte que le mur, et l'analyse n'y voit pas d'article
  { const g = gap(I1, L1, [8, 24, 80, 400]); for (const r of regions(map(i => !W[i] && tx[i] < .13 && (hi[i] < .35 || (tx[i] < grain && hi[i] < .97 && i < n * .75)) && g.dc(i) < .05 && Math.abs(g.dl(i)) < .32 ? 1 : 0), w, h).list) if (r.n > 120 && median(r.px, i => tx[i]) < .16 && (r.px.some(p => W[p - 1] || W[p + 1] || W[p - w] || W[p + w]) || median(r.px, g.dl) < .05)) { let top = r.px[0]; for (const p of r.px) if (p < top) top = p; if (roof(top) || median(r.px, i => mid[i]) < .0004) paint(r.px, 1); } }
  // petit coin de mur très éclairé resté sous un bras de cintre
  for (const r of regions(map(i => !W[i] && sat(i) < .12 && L[i] > 140 && tx[i] < grain && mid[i] < .0006 ? 1 : 0), w, h).list) if (r.n > 40 && r.n < n * .003 && r.px.some(p => W[p - 1] || W[p + 1] || W[p - w] || W[p + w])) { let t = 0, u = 0; const on = new Set(r.px); for (const p of r.px) if (!on.has(p - w)) { t++; for (let k = 2; k < 14; k++) { const v = p - k * w; if (v >= 0 && !W[v] && !on.has(v) && (sat(v) > .4 || L[v] < 45)) { u++; break; } } } if (u > t * .5) paint(r.px, 1); }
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
  const keep = W.map(v => 1 - v), limb = branch(keep, w, h, L, sat, mid, i => Is[0][i] - Is[2][i]);
  if (limb && limb.loose) { neat({ keep, limb, W, thin, st, w, h, L, I1, sat, side }); best = null; }
  else if (limb) { best = redo({ keep, limb, thin, w, h, L, I1, side, had: !!best }); if (deep) best = redo({ keep, limb, thin, w, h, L, I1, side, had: !!best, strict: true }); }
  return { w, h, cover, wire: !!best, thin, keep, limb };
}
// Branche de la photo : bloc séparé de l'article, clair et peu coloré, en haut, qui sort du cadre sur un côté. Sert à lui donner la teinte du bois du décor.
// En cas de doute on rend null : teindre un bout d'article serait pire que laisser une branche grise.
function branch(keep, w, h, L, sat, mid, warm) {
  const n = w * h, bare = keep.map((v, i) => v && sat(i) < .43 && L[i] > 38 && warm(i) > -20 ? 1 : 0); let cy = 0, all = 0; // cintre coloré, barre noire : exclus d'office
  for (let i = 0; i < n; i++) if (keep[i]) { cy += i / w | 0; all++; } cy /= all || 1;
  let red = 0, seen = 0; for (let i = 0; i < n; i++) if (keep[i] && i > n * .4) { seen++; if (sat(i) > .42) red++; } const vivid = red > seen * .7 && red > n * .2; // article très coloré : aucun risque de le prendre pour du bois
  const soft = vivid && blur(L, w, h, 6), wood = vivid && bare.map((v, i) => v && soft[i] > 78 ? 1 : 0);
  for (const [R, loose] of [[4], [8], [12], [18], ...(vivid ? [[18, true], [13, true]] : [])]) { // derniers essais : branche collée au cintre, on se limite à sa partie épaisse et claire
    const bois = loose ? wood : bare; // de plus en plus fort, si un reste de mur relie la branche au cintre
    const list = regions(blur(bois, w, h, R).map(v => v > .93 ? 1 : 0), w, h).list.filter(r => r.n > n * .0008).sort((p, q) => q.n - p.n), own = new Uint8Array(n), far = new Uint8Array(n), q = new Int32Array(n), out = new Float32Array(n); let b = 0, hit = false;
    list.slice(0, 250).forEach((r, k) => { for (const p of r.px) { own[p] = k + 1; q[b++] = p; } }); // chaque point gardé va au bloc le plus proche
    for (let a = 0; a < b; a++) { const p = q[a], x = p % w; for (const v of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && bois[v] && !own[v] && (!loose || far[p] < R * 1.3)) { own[v] = own[p]; far[v] = far[p] + 1; q[b++] = v; } }
    list.slice(0, 250).forEach((r, k) => {
      const hiY = new Int32Array(w).fill(h), loY = new Int32Array(w).fill(-1); let l = w, rr = -1, y = 0, c = 0, over = 0, under = 0, cols = 0;
      for (let i = 0; i < b; i++) { const p = q[i]; if (own[p] !== k + 1) continue; const X = p % w, Y = p / w | 0; if (Y < hiY[X]) hiY[X] = Y; if (Y > loY[X]) loY[X] = Y; l = Math.min(l, X); rr = Math.max(rr, X); y += Y; c++; }
      for (let x = 0; x < w; x++) if (loY[x] >= 0) { cols++; const u = hiY[x] - 3, d = loY[x] + 3; if (u < 0 || !keep[u * w + x]) over++; if (d >= h || !keep[d * w + x]) under++; }
      const bot = Math.max(...loY), top = Math.min(...hiY), m = [median(r.px, i => L[i]), median(r.px, sat), median(r.px, i => mid[i])];
      const ok = c < all * .6 && y / c < cy && y / c < h * .45 && bot < h * .62 && (l < 4 || rr > w - 5) && m[0] > 45 && m[1] < .45 && m[2] > .00012 && median(r.px, warm) > -14 && over > cols * .7 && (loose ? m[0] > 80 && c > n * .012 : under > cols * .5) && (rr - l > w * .2 || top < 4);
      if (ok) { hit = true; for (let i = 0; i < b; i++) if (own[q[i]] === k + 1) out[q[i]] = 1; }
    });
    if (!hit) continue;
    // liserés autour du cintre : retirés ; morsures dans le bois très éclairé : refermées en suivant le contour, dessus et dessous
    if (loose) { // colonne par colonne : une pince qui dépasse dessous est retirée, l'ombre et les bouts de la branche sont ajoutés
      const T = new Int32Array(w).fill(-1), B = new Int32Array(w).fill(-1), V = 48, bark = p => keep[p] && sat(p) < .43, res = new Float32Array(n);
      for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (out[y * w + x]) { if (T[x] < 0) T[x] = y; else if (y - B[x] > 6) break; B[x] = y; }
      const slide = (v, f) => v.map((q, x) => { if (q < 0) return q; let m = q; for (let k = Math.max(0, x - V); k <= Math.min(w - 1, x + V); k++) if (v[k] >= 0) m = f(m, v[k]); return m; }), D = slide(slide(B, Math.min), Math.max);
      const grow = (x, t, b) => { let u = t, d = b; while (u > 0 && t - u < 30 && bark((u - 1) * w + x)) u--; if (t - u >= 30) u = t; while (d < h - 1 && d - b < 34 && bark((d + 1) * w + x)) d++; if (d - b >= 34) d = b; return [u, d]; };
      for (let x = 0; x < w; x++) if (T[x] >= 0) [T[x], B[x]] = grow(x, T[x], Math.max(T[x], Math.min(B[x], D[x])));
      for (const s of [1, -1]) for (let x = s > 0 ? 1 : w - 2; x >= 0 && x < w; x += s) { // bouts et creux : toute l'épaisseur du bois, tant qu'elle ressemble à celle de la colonne voisine
        const o = x - s; if (T[o] < 0) continue; let u = -1, d = -2;
        for (let y = T[o]; y <= B[o]; y++) if (bark(y * w + x)) { let a = y, b = y; while (a > 0 && bark((a - 1) * w + x)) a--; while (b < h - 1 && bark((b + 1) * w + x)) b++; if (b - a > d - u) { u = a; d = b; } y = b; }
        if (u < 0 || d - u < 3) continue; const thick = B[o] - T[o];
        if (d - u <= thick + 8 || Math.abs(u - T[o]) < 8 && Math.abs(d - B[o]) < 8) { if (T[x] < 0 || d - u > B[x] - T[x]) { T[x] = u; B[x] = d; } }
        else if (T[x] < 0) { T[x] = Math.max(u, T[o] - 2); B[x] = Math.min(d, B[o] + 2); }
      }
      for (let x = 0; x < w; x++) if (T[x] >= 0) for (let y = T[x]; y <= B[x]; y++) if (keep[y * w + x]) res[y * w + x] = 1;
      res.loose = true; return res;
    }
    const fat = blur(blur(out, w, h, 3).map(v => v > .9 ? 1 : 0), w, h, 5); for (let i = 0; i < n; i++) if (fat[i] < .01) out[i] = 0;
    let area = 0, wide = 0; for (let x = 0; x < w; x++) { let t = 0; for (let y = 0; y < h; y++) t += out[y * w + x]; if (t) { area += t; wide++; } }
    const S = Math.round(Math.max(16, Math.min(50, area / (wide || 1) * .5))), run = (v, f) => v.map((_, x) => { let m = v[x]; for (let k = Math.max(0, x - S); k <= Math.min(w - 1, x + S); k++) m = f(m, v[k]); return m; }), up = [], dn = [];
    for (let x = 0; x < w; x++) { let a = h, b = -1; for (let y = 0; y < h; y++) if (out[y * w + x]) { if (y < a) a = y; b = y; } up.push(a); dn.push(b); }
    const U = run(run(up, Math.min), Math.max), D = run(run(dn, Math.max), Math.min);
    for (let x = 0; x < w; x++) if (dn[x] >= 0) { for (let y = U[x]; y < up[x]; y++) if (!keep[y * w + x]) keep[y * w + x] = out[y * w + x] = 1; for (let y = dn[x] + 1; y <= D[x]; y++) { if (keep[y * w + x]) break; keep[y * w + x] = out[y * w + x] = 1; } }
    return out;
  }
  return null;
}
// Contours propres : on part des zones sûres (mur, bois, métal ou article) et chacune s'étend jusqu'aux vrais bords visibles dans la photo.
// Réservé à un article très coloré : tout ce qui est gris et lisse y est du mur, tout ce qui est coloré y est l'article.
function neat({ keep, limb, W, thin, st, w, h, L, I1, sat, side }) {
  const n = w * h, near = blur(L, w, h, 6), smooth = blur(L, w, h, 2), M = new Uint8Array(n);
  const erode = (v, r) => { let s = v; for (const d of [1, w]) { const o = new Float32Array(n); for (let i = 0; i < n; i++) { let ok = 1; const x = i % w, y = i / w | 0; for (let k = -r; k <= r && ok; k++) { const q = d === 1 ? x + k : y + k; if (q >= 0 && q < (d === 1 ? w : h) && !s[i + k * d]) ok = 0; } o[i] = ok; } s = o; } return s; };
  const wallL = median(Float32Array.from({ length: n }, (_, i) => i).filter(i => W[i]), i => L[i]), dark = i => smooth[i] < wallL * .55;
  // bois sûr ; une mince bande collée en haut de l'image n'en est pas
  const wood = erode(limb, 5), tall = new Uint8Array(n); for (let x = 0; x < w; x++) for (let y = 0; y < h;) { if (!limb[y * w + x]) { y++; continue; } let b = y; while (b < h && limb[b * w + x]) b++; if (b - y > 16) for (let k = y; k < b; k++) tall[k * w + x] = 1; y = b; }
  for (let i = 0; i < n; i++) if (wood[i] && tall[i]) M[i] = 2;
  const byWood = blur(limb, w, h, 5), Ib = I1.map(c => blur(c, w, h, 1)), hue = i => (Ib[0][i] - Ib[2][i]) / (smooth[i] + 15) * 100, wallH = median(Float32Array.from({ length: n }, (_, i) => i).filter(i => W[i] && byWood[i] < .02), hue);
  const g = new Uint8Array(n); for (let i = 0; i < n; i++) { let m = 0; for (const c of I1) { const x = i % w, a = Math.abs((x < w - 1 ? c[i + 1] : c[i]) - (x ? c[i - 1] : c[i])), b = Math.abs((i + w < n ? c[i + w] : c[i]) - (i >= w ? c[i - w] : c[i])); m = Math.max(m, a, b); } g[i] = Math.min(255, m * 1.5); }
  const red = new Float32Array(n); for (let i = 0; i < n; i++) if (sat(i) > .5) { red[i] = 1; M[i] = 3; } const byRed = blur(red, w, h, 3), aura = blur(red, w, h, 13); // pinces : toujours près de l'article
  // barre du cintre : sombre et froide
  const bar = new Float32Array(n); for (const r of regions(red.map((_, i) => !M[i] && dark(i) && hue(i) < wallH + 3 && byRed[i] < .3 ? 1 : 0), w, h).list) if (r.n > n * .004) for (const p of r.px) { bar[p] = 1; M[p] = 3; }
  const byBar = blur(bar, w, h, 3);
  for (const r of regions(red.map((_, i) => limb[i] && M[i] !== 3 && g[i] < 12 && Math.abs(hue(i) - wallH) < 5 && smooth[i] < wallL * 1.08 && smooth[i] > wallL * .5 ? 1 : 0), w, h).list) if (r.n > 40 && r.top < 2 && median(r.px, i => g[i]) < 5) for (const p of r.px) M[p] = 1; // mur lisse compté par erreur avec le bois
  // mur déjà reconnu, sauf ce qui a la teinte ou l'éclat du bois tout contre la branche ; zones bien lisses dans la bande du haut
  const slim = erode(W, 1), rough = blur(g, w, h, 3); for (let i = 0; i < n; i++) if (!M[i] && slim[i] && !dark(i) && (byWood[i] < .03 || (hue(i) < wallH + 5 && L[i] < wallL * 1.2 && rough[i] < 26))) M[i] = 1;
  for (const r of regions(red.map((_, i) => !M[i] && !tall[i] && rough[i] < 14 && hue(i) < wallH + 7 && !dark(i) && smooth[i] < wallL * 1.2 && byRed[i] < .1 ? 1 : 0), w, h).list) if (r.n > 20) for (const p of r.px) M[p] = 1;
  // bois : teinte chaude au contact de la branche, même dans l'ombre
  for (const r of regions(red.map((_, i) => !M[i] && hue(i) > wallH + 5 && byRed[i] < .01 && !bar[i] ? 1 : 0), w, h).list) if (r.n > 30 && r.px.some(p => byWood[p] > .25)) for (const p of r.px) if (g[p] < 60) M[p] = 2;
  // clair ou contrasté : métal s'il touche le cintre ou l'article, sinon bout de branche
  for (const r of regions(red.map((_, i) => !M[i] && !limb[i] && keep[i] && (L[i] - near[i] > 12 || L[i] > wallL * 1.28 || side[i] > 9 || (side[i] < -9 && (aura[i] > .01 || L[i] < wallL * .7))) ? 1 : 0), w, h, true).list) { if (r.n < 12) continue; const metal = r.px.some(p => byRed[p] > .12 || aura[p] > .002 || byBar[p] > .12) || !r.px.some(p => limb[p - 1] || limb[p + 1] || limb[p - w] || limb[p + w]); for (const p of r.px) if (metal || g[p] < 60) M[p] = metal ? 3 : 2; }
  // mur : lisse, teinte et clarté du mur ; la mince bande en haut comprise
  for (const r of regions(red.map((_, i) => !M[i] && (!limb[i] || !tall[i]) && Math.abs(hue(i) - wallH) < 6 && smooth[i] > wallL * .5 && smooth[i] < wallL * 1.3 && g[i] < 24 && byRed[i] < .6 && (rough[i] < 24 || aura[i] < .01) ? 1 : 0), w, h).list) if (r.n > 14) for (const p of r.px) M[p] = 1;
  // extension par contraste croissant
  const Q = Array.from({ length: 256 }, () => []);
  const push = (i, lv) => { const x = i % w; for (const v of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (v >= 0 && v < n && !M[v]) Q[Math.max(lv, g[v])].push(v, M[i]); };
  for (let i = 0; i < n; i++) if (M[i]) push(i, 0);
  for (let lv = 0; lv < 256; lv++) for (let k = 0; k < Q[lv].length; k += 2) { const v = Q[lv][k]; if (M[v]) continue; M[v] = Q[lv][k + 1]; push(v, lv); }
  for (const [me, min] of [[3, 60], [2, 400], [1, 60]]) for (const r of regions(M.map(v => v === me ? 1 : 0), w, h, true).list) if (r.n < min) { const c = [0, 0, 0, 0]; for (const p of r.px) for (const v of [p - 1, p + 1, p - w, p + w]) if (M[v] && M[v] !== me) c[M[v]]++; const to = c.indexOf(Math.max(...c)); if (to) for (const p of r.px) M[p] = to; }
  // crochet : il passe devant la branche, on le suit vers le haut pour qu'il garde sa couleur de métal
  for (let x = 0; x < w; x++) for (let y = 1; y < h * .5; y++) if (M[y * w + x] === 1 && M[(y - 1) * w + x] === 2) { let b = y; while (b < h - 1 && M[b * w + x] === 1) b++; if (b - y < 15 && M[b * w + x] === 2) for (let k = y; k < b; k++) M[k * w + x] = 2; y = b; } // fine encoche dans le bois
  hook: for (let y = 6; y < h * .5; y++) for (let x = 6; x < w - 6; x++) {
    const i = y * w + x; if (M[i] !== 3 || M[i - 1] === 3) continue; let b = x; while (b < w - 1 && M[y * w + b + 1] === 3) b++; const c = (x + b) >> 1, q = y * w + c; x = b;
    if ([5, 8, 11, 14].some(k => { let a = q + k * w, z = a; while (M[a - 1] === 3 && z - a < 12) a--; while (M[z + 1] === 3 && z - a < 12) z++; return M[q + k * w] !== 3 || z - a > 11; }) || side[q + 8 * w] < 8) continue; let up = false; for (let k = 1; k < 9; k++) if (M[q - k * w] === 2) up = true; if (!up) continue;
    let X = c, weak = 0, end = y; const path = []; for (let Y = y + 1; Y >= 0 && weak < 9; Y--) { let m = X; for (let k = -2; k < 3; k++) if (X + k > 5 && X + k < w - 6 && side[Y * w + X + k] - Math.abs(k) > side[Y * w + m] - Math.abs(m - X)) m = X + k; X = m; weak = side[Y * w + X] < 6 ? weak + 1 : 0; path.push(Y * w + X); if (!weak) end = path.length; }
    if (path.slice(0, end).reduce((t, p) => t + side[p], 0) < end * 25 || end < 8) continue;
    for (const p of path.slice(0, end)) for (let k = -3; k < 4; k++) if (Math.abs(k) < 3 || L[p + k] > L[p] * .8) M[p + k] = 4; break hook;
  }
  for (let i = 0; i < n; i++) { keep[i] = M[i] === 1 ? 0 : 1; limb[i] = M[i] === 2 ? 1 : 0; thin[i] = 0; }
}

// Chaque point autour de la branche est comparé au mur juste à côté (clarté et teinte), puis le contour bois / mur est retracé
function redo({ keep, limb, thin, w, h, L, I1, side, had, strict }) {
  const n = w * h, was = Float32Array.from(limb), S = I1.map(c => blur(c, w, h, 2)), T = blur(L, w, h, 2), hue = i => (S[0][i] - S[2][i]) / (T[i] + 15) * 100;
  let near = blur(limb, w, h, 8), pure, part; const wall = () => { pure = Float32Array.from(keep, (v, i) => !v && near[i] < .01 ? 1 : 0); part = blur(pure, w, h, 45); }, local = f => { const b = blur(pure.map((v, i) => v ? f(i) : 0), w, h, 45); return i => b[i] / part[i]; };
  wall();
  // bois très éclairé oublié avec le mur : bien plus clair que lui et collé à la branche
  let wl = local(i => T[i]); const touch = blur(limb, w, h, 10), sure = new Uint8Array(n), mean = median(Float32Array.from({ length: n }, (_, i) => i).filter(i => pure[i]), i => T[i] / wl(i));
  for (const r of regions(T.map((v, i) => !keep[i] && part[i] > .02 && v > wl(i) * mean * 1.1 ? 1 : 0), w, h).list) if (r.n > 300 && r.n < n * .05 && r.px.filter(p => touch[p] > .1).length > Math.sqrt(r.n) * 1.5) for (const p of r.px) sure[p] = 1;
  // et la bande entre cette zone et la branche
  for (let x = 0; x < w; x++) for (let y = 1; y < h; y++) { const a = (y - 1) * w + x; if (keep[a + w] || sure[a + w] || !(sure[a] || limb[a])) continue; let b = y; while (b < h && !keep[b * w + x] && !sure[b * w + x]) b++; const e = b * w + x; if (b < h && b - y < 50 && (sure[a] || sure[e]) && (sure[e] || limb[e])) for (let k = y; k < b; k++) sure[k * w + x] = 1; y = b; }
  for (let i = 0; i < n; i++) if (sure[i]) { limb[i] = 1; keep[i] = 1; }
  near = blur(limb, w, h, 8); wall(); wl = local(i => T[i]);
  const wh = local(hue), M = new Uint8Array(n), solid = blur(limb, w, h, 5);
  for (let i = 0; i < n; i++) {
    if (keep[i] && !limb[i]) { M[i] = 3; continue; }
    if (sure[i]) { M[i] = 2; continue; }
    if (near[i] < .01) { M[i] = 1; continue; }
    if (part[i] < .02) { M[i] = limb[i] ? 2 : 1; continue; }
    const k = T[i] / wl(i), c = hue(i) - wh(i);
    if (solid[i] > .4 && (k > (strict ? 1.15 : 1.22) || c > (strict ? 5 : 7))) M[i] = 2; else if (k < 1.1 && k > .55 && c < (strict ? 3.5 : 2.5) && solid[i] < .97) M[i] = 1;
  }
  const g = new Uint8Array(n); for (let i = 0; i < n; i++) { const x = i % w; let m = 0; for (const c of S) m = Math.max(m, Math.abs((x < w - 1 ? c[i + 1] : c[i]) - (x ? c[i - 1] : c[i])), Math.abs((i + w < n ? c[i + w] : c[i]) - (i >= w ? c[i - w] : c[i]))); g[i] = Math.min(255, m * 3); }
  // petits îlots de mur ou de bois : à redécider
  for (const [me, min] of [[1, 150], [2, 150]]) for (const r of regions(M.map(v => v === me ? 1 : 0), w, h).list) if (r.n < min) for (const p of r.px) M[p] = 0;
  const Q = Array.from({ length: 256 }, () => []), push = (i, lv) => { const x = i % w; for (const v of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (v >= 0 && v < n && !M[v]) Q[Math.max(lv, g[v])].push(v, M[i]); };
  for (let i = 0; i < n; i++) if (M[i] === 1 || M[i] === 2) push(i, 0);
  for (let lv = 0; lv < 256; lv++) for (let k = 0; k < Q[lv].length; k += 2) { const v = Q[lv][k]; if (M[v]) continue; M[v] = Q[lv][k + 1]; push(v, lv); }
  for (const [me, to, min] of [[2, 1, 500], [1, 2, 300]]) for (const r of regions(M.map(v => v === me ? 1 : 0), w, h).list) if (r.n < min && r.px.some(p => M[p - 1] === to || M[p + 1] === to || M[p - w] === to || M[p + w] === to)) for (const p of r.px) M[p] = to;
  // encoche étroite dans la branche (passage du crochet) : refermée
  const R = 7, full = blur(M.map(v => v === 2 ? 1 : 0), w, h, 1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (M[i] !== 1 || !was[i]) continue; let a = 0, b = 0; for (let k = 1; k <= R * 2; k++) { if (!a && x - k >= 0 && full[i - k] > .9) a = k; if (!b && x + k < w && full[i + k] > .9) b = k; } if (a && b && a + b <= R * 2) M[i] = 2; }
  // crochet : du sommet du cintre à la branche puis devant elle, le long de la ligne la plus contrastée ; il garde sa couleur de métal
  const tone = L.map((v, i) => i < w || i >= n - w ? v : (v + L[i - w] + L[i + w]) / 3), ridge = (i, sg) => Math.min((tone[i] - tone[i - 3]) * sg, (tone[i] - tone[i + 3]) * sg); // plus clair, ou plus sombre, que ses deux côtés à la fois
  let hit = null, peak = h; const line = had ? thin.slice() : new Float32Array(n);
  for (const pass of [0, 1])  for (let x = 8; x < w - 8; x++) for (let y = 1; y < h * .6; y++) {
    if (M[y * w + x] !== 1 || M[(y - 1) * w + x] !== 2) continue; let b = y; while (b < h - 1 && M[b * w + x] === 1) b++; const e = b * w + x, len = b - y; y = b;
    if (M[e] !== 3 || M[e + 6 * w] !== 3 || len > 70 || len < 4) continue; if (!pass) { peak = Math.min(peak, b); continue; } if (b > peak + 5) continue;
    for (const sg of [1, -1]) { let X = x, ok = 0; const path = [], all = []; for (let Y = b + 1; Y > b - len; Y--) { let m = X; for (let k = -1; k < 2; k++) if (ridge(Y * w + X + k, sg) > ridge(Y * w + m, sg) + (m === X ? 1 : 0)) m = X + k; X = Math.min(w - 8, Math.max(8, m)); const q = ridge(Y * w + X, sg); if (Y < b - 1) { all.push(Math.min(30, q)); if (q > 3) ok++; } path.push(Y * w + X); } const v = all.reduce((t, q) => t + q, 0) / (all.length || 1) * (ok / (all.length || 1)); if (v > 4 && (!hit || v > hit.v)) hit = { v, path, sg, X, base: path.length }; }
  }
  if (hit) { let { X, path, sg } = hit, Y = (path[path.length - 1] / w | 0) - 1, end = path.length; for (let weak = 0; Y >= 0 && weak < 5; Y--) { let m = X; for (let k = -2; k < 3; k++) if (side[Y * w + X + k] * sg - Math.abs(k) > side[Y * w + m] * sg - Math.abs(m - X)) m = X + k; X = Math.min(w - 8, Math.max(8, m)); weak = side[Y * w + X] * sg < 8 || hue(Y * w + X) - wh(Y * w + X) > 7 ? weak + 1 : 0; path.push(Y * w + X); if (!weak) end = path.length; } const base = hit.base, front = path.slice(base, end), v = front.reduce((t, p) => t + side[p] * sg, 0) / (front.length || 1);
    for (const p of path.slice(0, base)) for (let k = -1; k < 2; k++) line[p + k] = 1; const tip = front[front.length - 1]; if (v > 22 && front.length > 8 && [2, 4, 6, 8, 10].some(k => tip - k * w < 0 || M[tip - k * w] !== 2)) for (const p of front) for (let k = -2; k < 3; k++) if (M[p + k] === 2) M[p + k] = 4; }
  for (let i = 0; i < n; i++) if (line[i] && M[i] === 1) M[i] = 4;
  for (let i = 0; i < n; i++) { keep[i] = M[i] === 1 ? 0 : 1; limb[i] = M[i] === 2 ? 1 : 0; thin[i] = line[i] && !limb[i] ? 1 : 0; }
  return hit || had;
}
