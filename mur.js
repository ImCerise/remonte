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
export const corner = (src, j) => find(src, j, j, false, false, true); // petits coins de mur déjà localisés par deux avis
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
  const done = limb && limb.loose, first = limb && { keep: keep.slice(), limb: limb.slice(), thin: thin.slice(), best };
  if (limb && limb.loose) { neat({ keep, limb, W, thin, st, w, h, L, I1, sat, side }); best = null; }
  else if (limb) { best = redo({ keep, limb, thin, w, h, L, I1, side, had: !!best }); if (deep) best = redo({ keep, limb, thin, w, h, L, I1, side, had: !!best, strict: true }); }
  if (first) { // la branche ne peut pas disparaître pendant qu'on affine ses bords
    let a = 0, b = 0; for (let i = 0; i < n; i++) { a += first.limb[i]; b += limb[i] && first.limb[i]; }
    if (b < a * .6) { keep.set(first.keep); limb.set(first.limb); thin.set(first.thin); best = first.best; }
  }
  if (limb && !done) bark({ keep, limb, thin, w, h, I, I1, tx, grain });
  if (!done) tidy({ keep, limb, thin, w, h, I, I1, tx, grain, lo, hi });
  if (!limb && crook({ keep, thin, w, h, I1 })) best = best || true;
  const rim = limb && !done && trunk({ keep, limb, thin, w, h, I1 }), front = rim && wireOver({ keep, limb, thin, w, h, I1, ...rim }); if (front) { groom({ keep, limb, thin, w, h, I1 }); for (let i = 0; i < n; i++) if (front[i] > 0) { limb[i] = Math.min(limb[i], 1 - front[i]); keep[i] = 1; } return { w, h, cover, wire: true, thin, keep, limb, front }; }
  if (limb && hook({ keep, limb, thin, was: first.keep, w, h, side })) best = best || true;
  if (limb && !done && stem({ keep, limb, thin, w, h })) best = best || true;
  if (limb && !done && steel({ keep, limb, thin, w, h, I1 })) best = best || true;
  if (limb && !done) groom({ keep, limb, thin, w, h, I1 });
  if (limb && !done && bridge({ keep, limb, thin, w, h, I1 })) best = best || true;
  return { w, h, cover, wire: !!best, thin, keep, limb };
}
// Le crochet ne disparaît jamais : si le cintre ne touche plus la branche, on reprend dans la photo ce qui les relie. Rend vrai si `thin` a changé
function hook({ keep, limb, thin, was, w, h, side }) {
  const n = w * h, art = Float32Array.from(keep, (v, i) => v && !limb[i] ? 1 : 0), list = regions(art, w, h, true).list.sort((p, q) => q.n - p.n), big = list[0]; if (!big) return false;
  const body = new Uint8Array(n); for (const p of big.px) body[p] = 1;
  const near = (p, on, r) => { const x = p % w; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const v = p + dy * w + dx; if (x + dx >= 0 && x + dx < w && v >= 0 && v < n && on[v]) return true; } return false; };
  const tied = () => { for (const p of big.px) if (near(p, limb, 2)) return true; return false; };
  if (tied()) return false;
  // morceaux gardés au départ puis retirés, qui relient les deux
  const lost = regions(Float32Array.from(was, (v, i) => v && !keep[i] ? 1 : 0), w, h, true).list.filter(r => r.n < n * .004 && r.px.some(p => near(p, limb, 2)) && r.px.some(p => near(p, body, 2)));
  // sommet du cintre : le point le plus haut de l'article, sous la branche
  let top = big.px[0]; for (const p of big.px) if (p < top) top = p; const y = top / w | 0; let l = top % w, r = l; while (l > 0 && body[Math.min(h - 1, y + 2) * w + l - 1]) l--; while (r < w - 1 && body[Math.min(h - 1, y + 2) * w + r + 1]) r++;
  let x = (l + r) >> 1, up = y - 1; while (up >= 0 && !limb[up * w + x]) up--; if (up < 0 || y - up > 110) return false;
  if (lost.length) { for (const q of lost) { const xs = q.px.filter(p => Math.abs(p % w - x) < 14); for (const p of xs) { keep[p] = 1; body[p] = 1; } } }
  // fil : la ligne la plus marquée entre les deux, les pixels sont ceux de la photo
  let best = null; for (const sg of [1, -1]) for (let s = Math.max(6, x - 8); s <= Math.min(w - 7, x + 8); s++) { let X = s, t = 0; const path = []; for (let Y = y + 1; Y >= up; Y--) { let m = X; for (const k of [-1, 1]) if (side[Y * w + X + k] * sg > side[Y * w + m] * sg + 1) m = X + k; X = Math.min(w - 6, Math.max(5, m)); t += Math.max(-5, Math.min(40, side[Y * w + X] * sg)); path.push(Y * w + X); } t = t / path.length - Math.abs(s - x) * .3; if (!best || t > best.t) best = { t, path }; }
  for (const p of best.path) for (let k = -1; k < 2; k++) if (!limb[p + k]) { keep[p + k] = 1; thin[p + k] = 1; }
  return true;
}
// Crochet sans branche reconnue (clou, porte, mur nu) : on suit le fil depuis le sommet du cintre, pixels de la photo
function crook({ keep, thin, w, h, I1 }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; };
  // corps de l'article sans ses parties fines : un crochet déjà gardé doit lui aussi être traité comme un fil
  const er = blur(keep, w, h, 4), di = blur(map(i => er[i] > .98 ? 1 : 0), w, h, 5), solid = map(i => keep[i] && di[i] > .001 ? 1 : 0), big = regions(solid, w, h, true).list.sort((p, q) => q.n - p.n)[0]; if (!big) return false;
  let top = big.px[0]; for (const p of big.px) if (p < top) top = p; const y = top / w | 0; if (y < 12) return false;
  const body = new Uint8Array(n); for (const p of big.px) body[p] = 1; let r = top % w; const l = r; while (r < w - 1 && body[top - l + r + 1]) r++; const cx = (l + r) >> 1;
  const L = i => .3 * I1[0][i] + .59 * I1[1][i] + .11 * I1[2][i], y0 = Math.max(6, y - 150), x0 = Math.max(6, cx - 75), x1 = Math.min(w - 7, cx + 75);
  // un fil : plus clair (ou plus sombre) que ce qui l'entoure des deux côtés, dans au moins une direction
  const D = [[1, 0], [0, 1], [1, 1], [1, -1]], ridge = (i, sg) => { let b = 0; for (const [dx, dy] of D) for (const k of dx && dy ? [3, 5] : [4, 6]) { const d = (dy * w + dx) * k; if (i - Math.abs(d) < 0 || i + Math.abs(d) >= n || solid[i - d] || solid[i + d]) continue; b = Math.max(b, Math.min((L(i) - L(i - d)) * sg, (L(i) - L(i + d)) * sg)); } return b; };
  let best = null;
  for (const [jump, min] of [[7, 6], [7, 11], [7, 17], [7, 24], [2, 6]]) { for (const sg of [1, -1]) {
    const open = []; for (let x = cx - 14; x <= cx + 14; x++) for (let Y = y - 1; Y > y - 9; Y--) { const i = Y * w + x; if (x >= x0 && x <= x1 && ridge(i, sg) > Math.min(min, 11)) open.push(i); }
    const seen = new Set(open); let hi = y; for (let a = 0; a < open.length; a++) { const p = open[a], X = p % w, Y = p / w | 0; if (Y < hi) hi = Y; for (let dy = -jump; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const u = X + dx, v = Y + dy, q = v * w + u; if (u < x0 || u > x1 || v < y0 || v >= y || seen.has(q) || ridge(q, sg) <= min) continue; seen.add(q); open.push(q); } }
    if (y - hi < 14 || open.length > (y - hi) * 16 + 200) continue; let t = 0; for (const p of open) t += ridge(p, sg); t /= open.length; if (!best || (y - hi) * t > best.t) best = { t: (y - hi) * t, open, sg };
  } if (best) break; }
  // parties fines gardées au-dessus du cintre, même si la ligne n'est pas nette
  let some = false; for (const g of regions(map(i => keep[i] && !solid[i] && i < y * w && Math.abs(i % w - cx) < 75 ? 1 : 0), w, h, true).list) { let a = h, b = 0; for (const p of g.px) { const Y = p / w | 0; a = Math.min(a, Y); b = Math.max(b, Y); } if (b - a < 12) continue; some = true; if (!best) for (const p of g.px) thin[p] = 1; }
  if (!best) return some;
  // transparence propre au fil : part de sa teinte par rapport à ce qui l'entoure
  const on = new Map(); for (const p of best.open) { const top = ridge(p, best.sg); for (const [d, k] of [[0, 1], [1, 1], [-1, 1], [w, 1], [-w, 1]]) { const v = d ? Math.min(1, Math.max(0, 1 - (L(p) - L(p + d)) * best.sg / (top + 1))) : 1; on.set(p + d, Math.max(on.get(p + d) || 0, v * k)); } }
  for (const [p, v] of on) if (v > .25 && !solid[p]) { thin[p] = Math.max(thin[p], v); if (v > .5) keep[p] = 1; }
  // attache entre le bas du fil et le cintre
  let low = null; for (const p of best.open) if (!low || p > low) low = p; for (let q = low + w, k = 0; k < 9 && q < n && !body[q]; k++, q += w) { keep[q] = 1; thin[q] = 1; }
  return true;
}
// Branche : mur resté au-dessus quand elle touche le haut de la photo, encoches du bord, éclats détachés
function groom({ keep, limb, thin, w, h, I1 }) {
  const n = w * h, L0 = new Float32Array(n); for (let i = 0; i < n; i++) L0[i] = .3 * I1[0][i] + .59 * I1[1][i] + .11 * I1[2][i]; const L = blur(L0, w, h, 3);
  let on = 0; for (let x = 0; x < w; x++) if (limb[3 * w + x] > .5) on++;
  if (on > w * .35) {
    const med = a => a.sort((p, q) => p - q)[a.length >> 1], top = x => (L[4 * w + x] + L[8 * w + x] + L[12 * w + x]) / 3, mu = new Float32Array(w), dev = []; for (let x = 0; x < w; x++) { const a = []; for (let u = Math.max(0, x - 110); u <= Math.min(w - 1, x + 110); u += 5) a.push(top(u)); mu[x] = med(a); dev.push(Math.abs(top(x) - mu[x])); }
    const tau = Math.min(20, Math.max(9, med(dev) * 3)), H = Math.min(h - 8, h * .45 | 0), S = new Float32Array(w * H).fill(-1e9), from = new Int16Array(w * H);
    const gain = x => { const g = new Float32Array(H); let c = 0, seen = 0; for (let y = 0; y < H; y++) { const i = y * w + x, inn = limb[i] > .5, d = inn ? L[i] - mu[x] : 0; if (inn) seen++; const end = !inn && seen > 25 && !keep[i]; g[y] = c + (y > 4 ? Math.min(30, Math.abs(L[i - 4 * w] - L[i + 4 * w])) * 6 : 0); if (end) { for (let k = y + 1; k < H; k++) g[k] = -1e9; break; } c += tau * tau - Math.min(d * d, 9 * tau * tau); } return g; };
    for (let x = 0; x < w; x++) { const g = gain(x); for (let y = 0; y < H; y++) { let b = 0, f = y; if (x) { b = -1e9; for (let k = Math.max(0, y - 4); k <= Math.min(H - 1, y + 4); k++) { const v = S[(x - 1) * H + k] - Math.abs(k - y) * 30; if (v > b) { b = v; f = k; } } } S[x * H + y] = b + g[y]; from[x * H + y] = f; } }
    let y = 0; for (let k = 0; k < H; k++) if (S[(w - 1) * H + k] > S[(w - 1) * H + y]) y = k; const cut = new Int16Array(w); for (let x = w - 1; x >= 0; x--) { cut[x] = y; y = from[x * H + y]; }
    let area = 0, edge = 0, c = 0; const left = []; for (let x = 0; x < w; x++) { if (cut[x] < 6) continue; area += cut[x]; edge += Math.abs(L[(cut[x] - 4) * w + x] - L[(cut[x] + 4) * w + x]); c++; let t = 0; for (let Y = cut[x]; Y < h * .6 && limb[Y * w + x] > .5; Y++) t++; left.push(t); }
    if (window.__c) console.log('SEEDS contrôle haut', c, (area / (c || 1)).toFixed(0), (edge / (c || 1)).toFixed(1), left.length && med(left));
    // un mur est bien plus lisse que le bois juste dessous : sinon, c'est la branche elle-même
    const tex = blur(L0.map((v, i) => Math.abs(v - L[i])), w, h, 2), A = [], B = []; for (let x = 0; x < w; x += 3) if (cut[x] > 8) { for (let Y = 2; Y < cut[x] + 40; Y += 2) { const i = Y * w + x; if (limb[i] > .5 && (Y < cut[x] - 3 || Y > cut[x] + 3)) (Y < cut[x] ? A : B).push(tex[i]); } }
    if (A.length && B.length && med(A) < med(B) * .5 && c > w * .25 && area / c > 8 && edge / c > 5 && med(left) > 22) for (let x = 0; x < w; x++) for (let Y = 0; Y < cut[x] - (cut[x] > 5 ? 0 : 9); Y++) { const i = Y * w + x; if (limb[i] && !thin[i]) { limb[i] = 0; keep[i] = 0; } }
  }
  // éclats de bois restés hors de la branche
  const rest = regions(Float32Array.from(keep, (v, i) => v && !limb[i] && !thin[i] ? 1 : 0), w, h, true).list.sort((p, q) => q.n - p.n), big = rest[0]; if (!big) return; let head = big.px[0]; for (const p of big.px) if (p < head) head = p; const cx = head % w, hy = head / w | 0;
  for (const g of rest.slice(1)) if (g.n < 3000 && g.px.every(p => p < (hy + (g.n < 220 ? 40 : 0)) * w && Math.abs(p % w - cx) > 26) && g.px.some(p => limb[p - 1] || limb[p + 1] || limb[p - w] || limb[p + w])) for (const p of g.px) limb[p] = 1;
  // fentes : un jour de quelques pixels entre deux morceaux de bois, dans la même colonne, est du bois
  for (let x = 0; x < w; x++) { if (Math.abs(x - cx) < 26) continue; let last = -99; for (let y = 0; y < hy; y++) if (limb[y * w + x] > .5) { if (y - last > 1 && y - last < 15) for (let k = last + 1; k < y; k++) { const i = k * w + x; if (!(thin[i] > .5)) { limb[i] = 1; keep[i] = 1; } } last = y; } }
  // encoches : le bord d'une branche est continu
  const main = regions(Float32Array.from(limb, v => v > .5 ? 1 : 0), w, h).list.sort((p, q) => q.n - p.n)[0]; if (!main) return; const T = new Int16Array(w).fill(-1), Q = new Int16Array(w).fill(-1); for (const p of main.px) { const x = p % w, y = p / w | 0; if (T[x] < 0 || y < T[x]) T[x] = y; if (y > Q[x]) Q[x] = y; }
  const roll = (a, f, R = 18) => a.map((v, x) => { if (v < 0) return v; let m = v; for (let u = Math.max(0, x - R); u <= Math.min(w - 1, x + R); u++) if (a[u] >= 0) m = f(m, a[u]); return m; }), lowE = roll(roll(Q, Math.max), Math.min), topE = roll(roll(T, Math.min), Math.max), slit = roll(roll(T, Math.min, 9), Math.max, 9), slot = roll(roll(Q, Math.max, 9), Math.min, 9);
  for (let x = 0; x < w; x++) { if (T[x] < 0 || Math.abs(x - cx) < 26) continue; const put = y => { const i = y * w + x; if (!keep[i]) { keep[i] = 1; limb[i] = 1; } }; if (lowE[x] - Q[x] <= 16) for (let y = Q[x] + 1; y <= lowE[x]; y++) put(y); if (T[x] - topE[x] <= 12) for (let y = topE[x]; y < T[x]; y++) put(y); if (T[x] - slit[x] < 60) for (let y = slit[x]; y < T[x]; y++) put(y); if (slot[x] - Q[x] < 60) for (let y = Q[x] + 1; y <= slot[x]; y++) put(y); }
}
// Garantie finale : entre le sommet du cintre et la branche, la tige est pleine sur toute sa hauteur
function bridge({ keep, limb, thin, w, h, I1 }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, er = blur(map(i => keep[i] && !limb[i] ? 1 : 0), w, h, 4), di = blur(map(i => er[i] > .98 ? 1 : 0), w, h, 5), solid = map(i => keep[i] && !limb[i] && di[i] > .001 ? 1 : 0), big = regions(solid, w, h, true).list.sort((p, q) => q.n - p.n)[0]; if (!big) return false;
  const rows = new Map(); for (const p of big.px) { const y = p / w | 0, x = p % w, e = rows.get(y); if (!e) rows.set(y, [x, x, 1]); else { e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); e[2]++; } }
  const y = Math.min(...[...rows].filter(e => e[1][2] > 11).map(e => e[0])); if (!(y > 14 && y < h * .6)) return false; const T = rows.get(Math.min(y + 2, h - 1)) || rows.get(y); if (T[1] - T[0] > w * .34) return false;
  const cx = (T[0] + T[1]) >> 1, z = Math.min(2.4, Math.max(1, (T[1] - T[0]) / 60)), R = 40 * z | 0, x0 = Math.max(10, cx - R), x1 = Math.min(w - 11, cx + R);
  let up = -1; for (let Y = y - 1; Y > Math.max(0, y - 120 * z) && up < 0; Y--) for (let x = cx - 3; x <= cx + 3; x++) if (limb[Y * w + x] > .5) up = Y; if (up < 0 || y - up < 5) return false;
  const L = i => .3 * I1[0][i] + .59 * I1[1][i] + .11 * I1[2][i]; let full = 0; for (let Y = up + 1; Y < y; Y++) for (let x = x0; x <= x1; x++) { const i = Y * w + x; if (thin[i] > .5 && !limb[i]) { full++; break; } }
  if (full >= y - up - 1) return false;
  // chemin le plus marqué, clair ou sombre, ligne par ligne
  const W = x1 - x0 + 1, H = y - up, sc = (Y, x) => { const i = Y * w + x; let b = 0; for (const k of z > 1.4 ? [4, 6, 8] : [3, 4, 5]) { const p = L(i) - L(i - k), q = L(i) - L(i + k); if (p * q > 0) b = Math.max(b, Math.min(Math.abs(p), Math.abs(q))); } return Math.min(b, 40) + (thin[i] > .5 ? 8 : keep[i] && !limb[i] ? 4 : 0); };
  let prev = new Float64Array(W); const from = []; for (let k = 0; k < W; k++) prev[k] = -Math.abs(k + x0 - cx) * 1.2;
  for (let j = 1; j <= H; j++) { const Y = y - j, cur = new Float64Array(W).fill(-1e9), f = new Int32Array(W); for (let k = 0; k < W; k++) { for (let q = Math.max(0, k - 2); q <= Math.min(W - 1, k + 2); q++) { const v = prev[q] - Math.abs(q - k) * 1.5; if (v > cur[k]) { cur[k] = v; f[k] = q; } } cur[k] += sc(Y, k + x0); } from.push(f); prev = cur; }
  let k = 0; for (let q = 0; q < W; q++) if (prev[q] > prev[k]) k = q; if (prev[k] / H < 4) return false; // aucun fil visible sur la photo
  const path = []; for (let j = H; j >= 1; j--) { path.push([y - j, k + x0]); k = from[j - 1][k]; }
  const side = z > 1.4 ? 9 : 6, half = z > 1.4 ? 4 : 2;
  for (const [Y, x] of path) { const i = Y * w + x; let has = false; for (let d = -5; d < 6; d++) if (thin[i + d] > .5 && !limb[i + d]) has = true; if (has) continue; const wl = (L(i - side) + L(i + side)) / 2, top = Math.max(6, Math.abs(L(i) - wl)); for (let d = -half; d <= half; d++) { const p = i + d; if (limb[p] > .5 || solid[p]) continue; const v = d === 0 ? 1 : Math.min(1, Math.abs(L(p) - wl) / top * 1.3); if (v > .3) { thin[p] = Math.max(thin[p], Math.abs(d) < 2 ? Math.max(v, .6) : v); keep[p] = 1; } } }
  const foot = path[path.length - 1][1]; for (let Y = y - 2; Y < y + 8; Y++) for (let d = -1; d < 2; d++) { const p = Y * w + foot + d; keep[p] = 1; thin[p] = 1; } // le pied entre dans le bois du cintre
  return true;
}
// Fil tracé à côté de la vraie tige (elle-même reconnue par morceaux) : le faux disparaît, la vraie est recollée sur toute sa hauteur
function stem({ keep, limb, thin, w, h }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, er = blur(map(i => keep[i] && !limb[i] ? 1 : 0), w, h, 4), di = blur(map(i => er[i] > .98 ? 1 : 0), w, h, 5); let done = false;
  const bit = i => keep[i] && !limb[i] && !thin[i] && di[i] <= .001;
  for (const t of regions(map(i => thin[i] && !limb[i] ? 1 : 0), w, h, true).list) {
    const row = new Map(); let hang = false; for (const p of t.px) { const Y = p / w | 0; row.set(Y, [...(row.get(Y) || []), p % w]); for (let k = 1; k < 4; k++) if (p >= k * w && limb[p - k * w]) hang = true; }
    if (hang || row.size < 14) continue; const mid = new Map();
    for (const [Y, xs] of row) { const x = xs[xs.length >> 1]; let a = 0, c = 0; for (let k = 3; k < 14; k++) for (const u of [x - k, x + k]) if (u >= 0 && u < w && bit(Y * w + u)) { a += u; c++; } if (c && c < 9) mid.set(Y, a / c); }
    if (mid.size < row.size * .5) continue; const ys = [...mid.keys()].sort((a, b) => a - b), m = [...mid.values()].sort((a, b) => a - b)[mid.size >> 1]; if ([...mid.values()].filter(v => Math.abs(v - m) < 6).length < mid.size * .8) continue;
    for (const p of t.px) { thin[p] = 0; keep[p] = 0; }
    const solid = i => keep[i] && di[i] > .001, foot = Math.round(mid.get(ys[ys.length - 1])); let end = Math.max(...row.keys()); for (let k = 0; k < 14 && end < h - 1 && !solid(end * w + foot); k++) end++; for (let Y = ys[0]; Y <= end; Y++) { let a = ys[0], b = ys[ys.length - 1]; for (const v of ys) { if (v <= Y) a = v; if (v >= Y) { b = v; break; } } if (Y > b) a = b; const q = b > a ? (Y - a) / (b - a) : 0, x = Math.round(mid.get(a) * (1 - q) + mid.get(b) * q); for (let k = -2; k < 3; k++) { const i = Y * w + x + k; if (!solid(i)) { keep[i] = 1; thin[i] = 1; } } }
    done = true;
  }
  return done;
}
// Crochet devant la branche : il garde les couleurs de la photo au lieu de prendre la teinte du bois ; un faux fil à côté du cintre disparaît
function steel({ keep, limb, thin, w, h, I1 }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, big = regions(map(i => keep[i] && !limb[i] && !thin[i] ? 1 : 0), w, h, true).list.sort((p, q) => q.n - p.n)[0]; if (!big) return false;
  let top = big.px[0]; for (const p of big.px) if (p < top) top = p; const y = top / w | 0; if (y < 12) return;
  const body = new Uint8Array(n); for (const p of big.px) body[p] = 1; const row = Math.min(h - 1, y + 2) * w; let l = top % w, r = l; while (l > 0 && body[row + l - 1]) l--; while (r < w - 1 && body[row + r + 1]) r++; if (r - l > w * .34) return false; const cx = (l + r) >> 1, z = Math.min(2.2, Math.max(1, (r - l) / 60)); // sommet très large : pas un cintre ; z : gros plan
  const wires = regions(map(i => thin[i] && !limb[i] ? 1 : 0), w, h, true).list, held = x0 => { for (let k = 1; k < 5; k++) for (let x = -4; x < 5; x++) { const i = (y - k) * w + x0 + x; if (keep[i]) return true; } return false; };
  if (held(cx)) for (const g of wires) if (g.px.every(p => Math.abs(p % w - cx) > 9)) for (const p of g.px) { thin[p] = 0; keep[p] = 0; }
  const c3 = i => [I1[0][i], I1[1][i], I1[2][i]], L = i => .3 * I1[0][i] + .59 * I1[1][i] + .11 * I1[2][i], tint = i => { const [a, , c] = c3(i); return (a - c) / (L(i) + 10); };
  const D = [[1, 0], [0, 1], [1, 1], [1, -1]], ridge = i => { let b = 0; for (const [dx, dy] of D) for (const k of dx && dy ? (z > 1.4 ? [3, 6] : [3]) : (z > 1.4 ? [4, 8] : [3, 4])) { const d = (dy * w + dx) * k; if (i - Math.abs(d) < 0 || i + Math.abs(d) >= n) continue; b = Math.max(b, Math.min(L(i) - L(i - d), L(i) - L(i + d))); } return b; };
  const x0 = Math.max(9, cx - 45 * z | 0), x1 = Math.min(w - 10, cx + 45 * z | 0), y0 = Math.max(9, y - 130 * z | 0); let got = null;
  let gain = 0; for (const min of [4, 7, 11, 16, 22]) {
    const ok = (i, m = min) => { const b = ridge(i); if (b <= m) return false; const ref = (tint(i - 5) + tint(i + 5)) / 2; return ref < .12 || tint(i) < ref - .02 || b > min * 2; };
    const open = [], seen = new Set(); for (let Y = y - 1; Y > y - 36 && Y > y0; Y--) for (let x = cx - 7; x <= cx + 7; x++) { const i = Y * w + x; if (ok(i, Math.max(min, 7))) { open.push(i); seen.add(i); } }
    let hi = y; for (let a = 0; a < open.length; a++) { const p = open[a], X = p % w, Y = p / w | 0; hi = Math.min(hi, Y); for (let dy = -5; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const u = X + dx, v = Y + dy, q = v * w + u; if (u < x0 || u > x1 || v < y0 || v >= y || seen.has(q) || !ok(q)) continue; seen.add(q); open.push(q); } }
    if (y - hi >= 14 && open.length < (y - hi) * 7 * z + 60 && y - hi > gain * 1.15) { got = open; gain = y - hi; }
  }
  if (!got) return false;
  // un seul chemin, du cintre au point le plus haut : les veines du bois n'en font pas partie
  const N = got.length, cost = new Float64Array(N).fill(1e9), back = new Int32Array(N).fill(-1), fin = new Uint8Array(N), low = Math.max(...got.map(p => p / w | 0)); let goal = 0;
  got.forEach((p, k) => { if ((p / w | 0) > low - 3) cost[k] = Math.abs(p % w - cx) * .5; if (p < got[goal]) goal = k; });
  for (;;) { let k = -1; for (let q = 0; q < N; q++) if (!fin[q] && (k < 0 || cost[q] < cost[k])) k = q; if (k < 0 || cost[k] >= 1e9 || k === goal) break; fin[k] = 1; const X = got[k] % w, Y = got[k] / w | 0;
    for (let q = 0; q < N; q++) { if (fin[q]) continue; const dx = got[q] % w - X, dy = (got[q] / w | 0) - Y; if (Math.abs(dx) > 5 || Math.abs(dy) > 5) continue; const c = cost[k] + (dx * dx + dy * dy) * (1 + 40 / (ridge(got[q]) + 2)); if (c < cost[q]) { cost[q] = c; back[q] = k; } } }
  if (cost[goal] >= 1e9) return false; const line = new Set(); for (let k = goal; k >= 0; k = back[k]) { const p = got[k], q = back[k] < 0 ? p : got[back[k]], dx = q % w - p % w, dy = (q / w | 0) - (p / w | 0), m = Math.max(1, Math.abs(dx), Math.abs(dy)); for (let t = 0; t <= m; t++) line.add(((p / w | 0) + Math.round(dy * t / m)) * w + p % w + Math.round(dx * t / m)); }
  // le reste du crochet (boucle) seulement s'il est franchement moins coloré que le bois
  for (const p of got) { const ref = (tint(p - 5) + tint(p + 5)) / 2; if (limb[p] && ref >= .14 && tint(p) < ref * .6) line.add(p); }
  // bois gris et métal gris : rien à corriger sur la branche, le crochet s'y voit déjà
  const cold = median([...line].filter(p => limb[p]), p => (tint(p - 6) + tint(p + 6)) / 2 - tint(p)) < .03;
  const on = new Map(); for (const p of line) { const R = Math.max(4, ridge(p)); for (const [d, v] of [[0, 1], [1, .6], [-1, .6], [w, .4], [-w, .4]]) if (d === 0 || L(p + d) > L(p) - R * .6) on.set(p + d, Math.max(on.get(p + d) || 0, v)); }
  for (const [p, v] of on) { if (limb[p]) { if (!cold) limb[p] = Math.min(limb[p], 1 - v); } else if (!body[p]) { thin[p] = Math.max(thin[p], v); if (v > .5) keep[p] = 1; } }
  return true;
}
// Bord de la branche : une bande lisse qui prolonge le mur, sans veines ni contour, n'est pas du bois
function bark({ keep, limb, thin, w, h, I, I1, tx, grain }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, lum = (c, i) => .3 * c[0][i] + .59 * c[1][i] + .11 * c[2][i];
  const far = blur(keep, w, h, 3), B = fill(I, map(i => !keep[i] && far[i] < .02 ? 1 : 0), w, h, [5, 14, 40, 120, 400]), L1 = map(i => lum(I1, i));
  const like = map(i => { if (!limb[i] || thin[i] || tx[i] > grain * 1.5 + .02) return 0; const a = L1[i] + 10, b = lum(B, i) + 10; let c = 0; for (let k = 0; k < 3; k++) c += (I1[k][i] / a - B[k][i] / b) ** 2; return Math.sqrt(c) < .035 && Math.abs(Math.log(a / b)) < .13 ? 1 : 0; });
  const on = new Uint8Array(n), q = new Int32Array(n); let e = 0, all = 0; for (let i = 0; i < n; i++) { all += limb[i]; if (!keep[i]) { on[i] = 1; q[e++] = i; } } const e0 = e;
  for (let a = 0; a < e; a++) { const p = q[a], x = p % w; for (const v of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && !on[v] && like[v] && Math.abs(L1[v] - L1[p]) < 8) { on[v] = 1; q[e++] = v; } }
  if (e - e0 > all * .07) return; // bois presque lisse et de la couleur du mur : on n'y touche pas
  const was = limb.slice(); for (let a = e0; a < e; a++) { keep[q[a]] = 0; limb[q[a]] = 0; }
  // le bord entre les deux et les miettes détachées
  const s = blur(keep, w, h, 2); for (let i = 0; i < n; i++) if (was[i] && limb[i] && s[i] < .3) { keep[i] = 0; limb[i] = 0; }
}
// Dernier contrôle, sans se fier à l'analyse : ce qui a la couleur du mur au bord de l'article (liseré) ou dans un jour fermé (sous le cintre, entre manche et corps) redevient du mur
function tidy({ keep, limb, thin, w, h, I, I1, tx, grain, lo, hi }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, lum = (c, i) => .3 * c[0][i] + .59 * c[1][i] + .11 * c[2][i];
  const art = map(i => keep[i] && !(limb && limb[i]) && !thin[i] ? 1 : 0), far = blur(keep, w, h, 3), bg = map(i => !keep[i] && far[i] < .02 ? 1 : 0); let size = 0, back = 0; for (let i = 0; i < n; i++) { size += art[i]; back += bg[i]; } if (back < n * .004 || !size) return;
  const B = fill(I, bg, w, h, [5, 14, 40, 120, 400]), dist = (p, i, q, j) => { const a = lum(p, i) + 10, b = lum(q, j) + 10; let c = 0; for (let k = 0; k < 3; k++) c += (p[k][i] / a - q[k][j] / b) ** 2; return [Math.sqrt(c), Math.log(a / b)]; };
  const like = map(i => { if (!art[i]) return 0; const [c, l] = dist(I1, i, B, i); return c < .07 && l > -.42 && l < .3 && tx[i] < .3 ? 1 : 0; });
  // fil ou tige de métal : une ligne plus claire ou plus sombre que le mur visible de ses deux côtés
  const L1 = map(i => lum(I1, i)), see = v => v >= 0 && v < n && (!keep[v] || like[v]), line = map(i => { if (!like[i]) return 0; const x = i % w; for (const d of [1, w]) { if (d === 1 && (x < 5 || x > w - 6)) continue; const a = i - 5 * d, b = i + 5 * d; if (!see(a) || !see(b)) continue; const p = L1[i] - L1[a], q = L1[i] - L1[b]; if (p * q > 0 && Math.min(Math.abs(p), Math.abs(q)) > 7) return 1; const o = d === 1 ? w : 1; if (i < 5 * w || i >= n - 5 * w || x < 5 || x > w - 6) continue; let P = 0, Q = 0; for (let k = -4; k <= 4; k++) { const m = L1[i + k * o]; P += m - L1[i + k * o - 4 * d]; Q += m - L1[i + k * o + 4 * d]; } if (P * Q > 0 && Math.min(Math.abs(P), Math.abs(Q)) > 9 * 3.5) return 1; } return 0; });
  // une tige est longue et fine ; le grain du mur donne des taches courtes
  for (const g of regions(line, w, h, true).list) { let a = w, b = 0, c = h, d = 0; for (const p of g.px) { const x = p % w, y = p / w | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } const len = Math.max(b - a, d - c) + 1; if (len < 14 || g.n > len * 5) for (const p of g.px) line[p] = 0; }
  const wire = blur(line, w, h, 1);
  // on part du mur et on avance tant qu'il n'y a pas de contour : un liseré prolonge le mur, une pince a un bord net
  const soft = new Uint8Array(n), go = new Int32Array(n); let e = 0; for (let i = 0; i < n; i++) if (!keep[i]) { soft[i] = 1; go[e++] = i; }
  for (let a = 0; a < e; a++) { const p = go[a], x = p % w; for (const v of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && !soft[v] && like[v] && wire[v] < .2 && Math.abs(L1[v] - L1[p]) < 9) { soft[v] = 1; go[e++] = v; } }
  const calm = blur(map(i => soft[i]), w, h, 1);
  // cœur de l'article sans ces zones : sa vraie couleur
  const deep = blur(map(i => art[i] && !like[i] ? 1 : 0), w, h, 3), core = map(i => deep[i] > .97 ? 1 : 0), by = blur(core, w, h, 16), F = fill(I, core, w, h, [6, 16, 50, 200]);
  const apart = i => { const [c, l] = dist(F, i, B, i); return c * 3 + Math.abs(l); };

  // article vif : tout ce qui est gris à côté d'une pièce grise est du métal (pince, tige), on n'y touche pas
  const vif = (c, i) => { const m = Math.max(c[0][i], c[1][i], c[2][i]); return (m - Math.min(c[0][i], c[1][i], c[2][i])) / (m + 20); }; let sm = 0, sc = 0; for (let i = 0; i < n; i += 3) if (core[i]) { sc++; sm += vif(I1, i) > .55; }
  const even = new Uint8Array(n); if (sm > sc * .6) for (const r of regions(map(i => like[i] && wire[i] < .2 && tx[i] < grain * 3 + .05 ? 1 : 0), w, h).list) if (r.n > 160) for (const p of r.px) even[p] = 1; // grande zone au grain du mur : du mur, même enfermée
  const bright = sm > sc * .6, bar = bright && blur(map(i => L1[i] < 45 ? 1 : 0), w, h, 4), metal = bright ? blur(map(i => bar[i] < .25 && art[i] && !bg[i] && vif(I1, i) < .35 && L1[i] > 75 && !even[i] && (!like[i] || !soft[i] || wire[i] > .2) ? 1 : 0), w, h, 4) : null, spare = i => metal && metal[i] > (even[i] ? .4 : .12);
  const list = regions(like, w, h).list, out = [], rimd = blur(bg, w, h, 12); let inside = 0; const low = (() => { let c = 0, i = 0; while (i < n && c < size * .15) c += art[i++]; return i; })(); // le haut (branche, cintre) ne dit rien du tissu
  // jour entre une manche et le corps : haut et étroit, sur le côté de l'article, exactement la teinte du mur, tissu très différent autour
  const gaps = [], bodyTop = low / w | 0, span = new Map(), sideOf = y => { if (!span.has(y)) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (art[y * w + x]) { if (a < 0) a = x; b = x; } span.set(y, [a, b]); } return span.get(y); };
  const gapLike = r => {
    let a = w, b = 0, c = h, d = 0, e = 0; for (const p of r.px) { const x = p % w, y = p / w | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } const tall = d - c + 1, thick = r.n / tall; if (tall < 9 || tall < thick * 1.8 || c < bodyTop) return false;
    const [l0, r0] = sideOf((c + d) >> 1), f = ((a + b) / 2 - l0) / (r0 - l0 + 1); if (f > .36 && f < .64) return false; // au milieu : boutonnière, bande, étiquette
    const [ch, li] = [median(r.px, i => dist(I1, i, B, i)[0]), median(r.px, i => dist(I1, i, B, i)[1])]; if (ch > .055 || li < -.38 || li > .24) return false;
    return median(r.px, i => { const [C, D] = dist(I1, i, F, i); return C * 3 + Math.abs(D); }) > .75; };
  // l'analyse y voit l'article : ce n'est du mur que sous les bras inclinés d'un cintre. Sous un col ou sous sa barre, plus clair que le mur, c'est la doublure
  const gapUnder = r => {
    const top = new Map(); for (const p of r.px) { const x = p % w, y = p / w | 0; if (!top.has(x) || y < top.get(x)) top.set(x, y); }
    let wood = 0, hi = h, lw = 0; for (const [x, y] of top) { hi = Math.min(hi, y); lw = Math.max(lw, y); let v = -1; for (let k = 4; k < 9 && v < 0; k++) { const q = (y - k) * w + x; if (q >= 0 && I1[0][q] > I1[2][q] * 1.35 + 12) v = q; } if (v >= 0) wood++; }
    const l = median(r.px, i => dist(I1, i, B, i)[1]);
    return hi < h * .35 && wood > top.size * .5 && lw - hi > top.size * .18 && l < .22; };
  for (const r of list) {
    if (r.n < 6) continue; let open = 0, up = [], dn = [], net = 0; const on = new Set(r.px);
    for (const p of r.px) { const x = p % w; if ((x && !keep[p - 1]) || (x < w - 1 && !keep[p + 1]) || (p >= w && !keep[p - w]) || (p + w < n && !keep[p + w])) open++; if (lo[p] < .5) net++; if (!on.has(p - w) && p >= 7 * w) up.push(p - 6 * w); if (!on.has(p + w) && p + 7 * w < n) dn.push(p + 6 * w); }
    net /= r.n; r.net = net;
    if (open) { out.push(r); for (const p of r.px) if (p > low && rimd[p] < .002 && lo[p] > .5) inside++; continue; }
    // jour fermé : le dessus et le dessous sont deux objets différents (cintre puis article), et le grain est celui du mur
    const mid = (l, f) => l.map(f).sort((a, b) => a - b)[l.length >> 1], tone = l => [0, 1, 2].map(k => mid(l, p => I1[k][p])), L = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
    let two = false; if (up.length > 5 && dn.length > 5) { const a = tone(up), b = tone(dn), c = tone([...r.px]), d = (p, q) => Math.hypot(...[0, 1, 2].map(k => p[k] / (L(p) + 10) - q[k] / (L(q) + 10))) * 3 + Math.abs(Math.log((L(p) + 10) / (L(q) + 10))); two = d(a, b) > .35 && d(a, c) > .3 && d(b, c) > .3; }
    r.two = two; const flat = median(r.px, i => tx[i]) < grain * 1.6 + .02; if (r.n > 60 && r.n < n * .03 && flat && ((net > .6 && median(r.px, i => hi[i]) < .5) || (r.under = gapUnder(r)))) { r.hole = true; out.push(r); }
 else for (const p of r.px) if (p > low) inside++;
  }
  // tissu à motifs : ses couleurs varient beaucoup d'un point à l'autre, un motif clair ressemble au mur
  let mot = 0, mc = 0; { const G = fill(I1, core, w, h, [30, 90]); for (let i = low; i < n; i += 5) if (core[i]) { const [c, l] = dist(I1, i, G, i); mot += c * 3 + Math.abs(l); mc++; } mot /= mc || 1; } const print = mot > .62;
  const mimic = print || inside > size * .008; // l'article a lui-même des parties couleur du mur (rayures, motifs) : on n'y touche presque pas
  if (window.__c) console.log('SEEDS contrôle', out.filter(r => r.hole).map(r => r.n + '/' + r.net.toFixed(2)).join(' '), 'motif', mot.toFixed(3), 'dedans', (inside / size).toFixed(4), 'bord', out.filter(r => !r.hole).reduce((t, r) => t + r.n, 0));
  const cut = new Float32Array(n);
  // ombre portée de l'article sur le mur : la teinte du mur, en plus sombre, au contact du mur, là où l'analyse ne voit pas de tissu
  const shade = () => {
    const sure = blur(map(i => art[i] && keep[i] && lo[i] > .97 ? 1 : 0), w, h, 3), good = map(i => sure[i] > .97 ? 1 : 0); let sum = 0; for (let i = 0; i < n; i++) sum += good[i]; if (sum < size * .3) return; // analyse trop hésitante
    const G = fill(I, good, w, h, [6, 16, 50, 200]), q = map(i => {
      if (!art[i] || !keep[i] || i < low || lo[i] > .985 || wire[i] > .2 || spare(i)) return 0; const [c, l] = dist(I1, i, B, i); if (c > .13 || l < -1.7 || l > .3) return 0; if (l > -.25 && lo[i] > .2) return 0; /* aussi clair que le mur : une ombre ne l'est jamais */ const [C] = dist(I1, i, G, i);
      return C > .05 && c < C * (lo[i] < .5 ? .95 : .75) && lo[i] < (mimic ? .5 : .94) || !mimic && C > .09 && c < C * .62 && l < -.3 || lo[i] < .1 && hi[i] < .3 && c < .06 ? 1 : 0; });
    const st = [], got = new Uint8Array(n); for (let i = 0; i < n; i++) if (!keep[i]) { got[i] = 1; st.push(i); }
    let c = 0; while (st.length) { const p = st.pop(), x = p % w; for (const v of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && !got[v] && q[v] && !(lo[v] > .3 && L1[v] - L1[p] > 5)) { /* de l'ombre vers plus clair : on entre dans le tissu */ got[v] = 1; st.push(v); cut[v] = 1; keep[v] = 0; c++; } }
    // bord franc : les encoches de deux ou trois pixels sont rendues au tissu
    for (let t = 0; t < 2; t++) { const m = blur(keep, w, h, 2), add = []; for (let i = low; i < n; i++) if (cut[i] && !keep[i] && art[i] && got[i] && m[i] > .6 && lo[i] > .5) add.push(i); for (const i of add) { keep[i] = 1; cut[i] = 0; } }
    // objet du décor d'origine, séparé de l'article et que l'analyse ne reconnaît pas
    let away = 0; regions(map(i => keep[i] && !(limb && limb[i]) && !thin[i] ? 1 : 0), w, h, true).list.sort((p, q) => q.n - p.n).forEach((r, k) => { if (!k || r.n > size * .06 || r.px.some(p => p < low) || median(r.px, i => lo[i]) > .6) return; away += r.n; for (const p of r.px) { cut[p] = 1; keep[p] = 0; } });
    if (window.__c) console.log('SEEDS contrôle ombre', c, 'objets', away);
  };
  if (!mimic) { // bords ombrés compris ; plus de cinq bandes claires : des rayures, on n'y touche pas
    const pale = map(i => { if (!art[i] || i < low) return 0; const [c, l] = dist(I1, i, B, i); if (c > .1 || l < -.55 || l > .3) return 0; const [C, D] = dist(I1, i, F, i); return c * 3 + Math.abs(l) < (C * 3 + Math.abs(D)) * .5 ? 1 : 0; });
    for (const r of regions(pale, w, h, true).list) if (r.n > 24 && r.n < n * .012 && gapLike(r)) gaps.push(r);
    if (gaps.length < 6) for (const r of gaps) for (const p of r.px) cut[p] = 1;
    if (window.__c) console.log('SEEDS contrôle jours', gaps.map(r => r.n).join(' '));
  }
  for (const r of out) {
    if (r.hole) { // on part du milieu du jour et on s'arrête au premier contour
      if (mimic && !print && r.net < .6 && !r.under) continue; const loose = r.under && !r.two, on = new Uint8Array(n), got = new Uint8Array(n), st = []; for (const p of r.px) on[p] = 1;
      // juste sous le cintre, c'est forcément du mur : ce haut donne la teinte exacte à suivre
      const rows = [...r.px].sort((p, q) => p - q), head = rows.slice(0, Math.max(30, rows.length * .3 | 0)), ref = [0, 1, 2].map(k => [median(head, i => I1[k][i])]), near = i => { const [c, l] = dist(I1, i, ref, 0); return c < (print && !loose ? .028 : .06) && Math.abs(l) < (print && !loose ? .11 : .35); };
      for (const p of loose ? r.px : head) if (loose || near(p)) { got[p] = 1; st.push(p); }
      while (st.length) { const p = st.pop(); for (const v of [p - 1, p + 1, p - w, p + w]) if (on[v] && !got[v] && near(v) && Math.abs(L1[v] - L1[p]) < (print && !loose ? 6 : 14)) { got[v] = 1; st.push(v); } }
      for (const p of r.px) if (got[p]) cut[p] = 1; continue;
    }
    // zone ouverte : fine comme un liseré ou un interstice ; large, il faut que l'analyse soit d'accord
    const on = new Float32Array(n); for (const p of r.px) on[p] = 1; const full = r.n > 400 ? blur(on, w, h, 5) : null; let wide = 0; if (full) for (const p of r.px) if (full[p] > .97) wide++;
    if (wide > r.n * .02 && r.net < .5) continue; if (mimic) continue;
    if (median(r.px, apart) < .55) continue; // tissu proche du mur (gris, écru) : trop risqué
    for (const p of r.px) if (!spare(p) && (calm[p] > .45 || even[p]) && wire[p] < .2 && by[p] > .004 && apart(p) > .5) cut[p] = 1;
  }
  // morceaux isolés couleur du mur
  if (!mimic) regions(art, w, h, true).list.sort((p, q) => q.n - p.n).forEach((r, k) => { if (!k || r.n > size * .1) return; let t = 0; for (const p of r.px) t += like[p]; if (t > r.n * .4 && !(limb && r.px.some(p => limb[p - 1] || limb[p + 1] || limb[p - w] || limb[p + w]))) for (const p of r.px) cut[p] = 1; });
  // coins et pointes : au contact d'une zone retirée, ce qui est nettement plus proche du mur que du tissu
  if (!mimic) for (let t = 0; t < 7; t++) { const add = []; for (let i = w; i < n - w; i++) { if (!art[i] || cut[i] || spare(i) || wire[i] > .2 || apart(i) < .5 || !(cut[i - 1] || cut[i + 1] || cut[i - w] || cut[i + w]) || by[i] < .004) continue; const q = [i - 1, i + 1, i - w, i + w].find(v => cut[v]); if (Math.abs(L1[i] - L1[q]) > 22) continue; const [c, l] = dist(I1, i, B, i), [C, D] = dist(I1, i, F, i); if (c < .11 && Math.abs(l) < .6 && c * 3 + Math.abs(l) < (C * 3 + Math.abs(D)) * .55) add.push(i); } if (!add.length) break; for (const i of add) cut[i] = 1; }
  for (let i = 0; i < n; i++) if (cut[i]) keep[i] = 0;
  shade();
  // sous les bras du cintre, le mur va jusqu'aux bords francs : bois au-dessus, courbe du col au-dessous. Courbe douteuse : on n'étend pas
  const sureUnder = new Uint8Array(n);
  // coin de mur entre un bras du cintre et le bord haut de la photo, resté parce que l'analyse y voyait l'article
  const oak = v => I1[0][v] / (I1[2][v] + 8) > 1.45 && L1[v] > 90;
  for (const r of regions(map(i => { if (!art[i] || !keep[i] || i > n * .35 || tx[i] > grain * 1.3 + .02 || oak(i)) return 0; const [c, l] = dist(I1, i, B, i); return c < .14 && l > -.9 && l < .14 ? 1 : 0; }), w, h).list) {
    if (r.n < 150 || r.n > n * .03 || r.top > 1) continue; const rows = new Set(), wood = new Set(); for (const p of r.px) { const x = p % w, y = p / w | 0; rows.add(y); for (const k of [-9, -7, -5, 5, 7, 9]) if (x + k >= 0 && x + k < w && oak(p + k)) wood.add(y); }
 if (wood.size > 12 && wood.size > rows.size * .35) for (const p of r.px) { keep[p] = 0; cut[p] = 1; sureUnder[p] = 1; }
  }
  for (let pass = 0; pass < 3; pass++) for (const r of regions(map(i => keep[i] ? 0 : 1), w, h).list) {
    if (r.n < 200 || r.n > n * .03 || !gapUnder(r)) continue;const on = new Uint8Array(n), more = [], st = [...r.px], mL = median(r.px, i => L1[i]), tone = v => I1[0][v] / (I1[2][v] + 8), wood = Math.max(1.4, median(r.px, tone) * 1.3), dark = (v, f = .5) => L1[v] < mL * f || tone(v) > wood;
    const top = new Map(); for (const p of r.px) { on[p] = 1; const x = p % w, y = p / w | 0; if (!top.has(x) || y < top.get(x)) top.set(x, y); } const wd = top.size, mx = [...top.keys()].reduce((t, x) => t + x, 0) / wd;
    let pts = []; for (const [x, y] of top) for (let k = 2; k < wd * .8 && y + k < h; k++) if (dark((y + k) * w + x, .62)) { pts.push([(x - mx) / wd, y + k]); break; }
    // courbe qui passe par le plus de points ; une étiquette donne des points plus bas, jamais plus hauts
    let f = null, hit = 0, over = 0; const S = []; for (let k = 0; k < 14; k++) S.push(pts[Math.round(k * (pts.length - 1) / 13)]);
    if (pts.length > 25) for (let i = 0; i < 12; i++) for (let j = i + 1; j < 13; j++) for (let k = j + 1; k < 14; k++) {
      const [A, C, D] = [S[i], S[j], S[k]].map(v => v); if (Math.abs(D[0] - A[0]) < .45) continue; const p = (C[1] - A[1]) / (C[0] - A[0]), q = ((D[1] - A[1]) / (D[0] - A[0]) - p) / (D[0] - C[0]), g = u => A[1] + p * (u - A[0]) + q * (u - A[0]) * (u - C[0]); if (!Number.isFinite(q)) continue;
      let c = 0, o = 0; for (const [u, y] of pts) { const e = y - g(u); if (Math.abs(e) < 3) c++; else if (e < 0) o++; } if (c - o > hit - over) { f = g; hit = c; over = o; } }
 if (!f || hit < wd * .42 || over > wd * .1) continue; const ref = [0, 1, 2].map(k => [median(r.px, i => I1[k][i])]);
    const clear = median(r.px, i => hi[i]) < .3, good = new Set(pts.filter(([u, y]) => Math.abs(y - f(u)) < 3).map(([u]) => Math.round(u * wd + mx))), deep = new Map(), floor = x => deep.has(x) ? deep.get(x) : f((x - mx) / wd) + (good.has(x) ? .5 : -1.5), arm = v => { for (let k = 0, q = v; k < wd && q >= 0; k++, q -= w) if (tone(q) > wood) return true; else if (L1[q] < mL * .5) { for (let j = 1; j < 9 && q - j * w >= 0; j++) if (tone(q - j * w) > wood) return true; return false; } return false; }; // le bras du cintre doit être juste au-dessus
    // vers un bout du cintre, le col peut descendre plus que la courbe : on le suit s'il est continu jusqu'à ce bout
    { const cols = pts.map(([u, y]) => [Math.round(u * wd + mx), y]).sort((a, b) => a[0] - b[0]); for (const q of [cols, [...cols].reverse()]) { const run = []; for (const c of q) { if (run.length && (Math.abs(c[1] - run[run.length - 1][1]) > 3 || Math.abs(c[0] - run[run.length - 1][0]) > 3)) break; run.push(c); } if (run.length >= 12 && run.length < q.length * .7) for (const [x, y] of run) if (y > f((x - mx) / wd) + 1) deep.set(x, y); } }
    while (st.length) { const p = st.pop(), x = p % w; for (const v of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (v >= 0 && v < n && !on[v] && keep[v] && !(limb && limb[v]) && !thin[v] && (v / w | 0) < floor(v % w) && !dark(v) && !(clear && lo[v] > .5) && arm(v) && Math.abs(L1[v] - L1[p]) < 18 && dist(I1, v, I1, p)[0] < .06 && dist(I1, v, ref, 0)[0] < (L1[v] < mL * .92 ? .15 : L1[v] < mL * 1.12 ? .06 : .03)) { on[v] = 1; more.push(v); st.push(v); } }
    if (more.length < r.n * 2.5) { for (const v of more) { keep[v] = 0; cut[v] = 1; } for (const p of [...r.px, ...more]) sureUnder[p] = 1; }
  }
  for (const r of regions(map(i => keep[i] ? 1 : 0), w, h, true).list) if (r.n < 60) { let t = 0; for (const p of r.px) t += sureUnder[p - 1] || sureUnder[p + 1] || sureUnder[p - w] || sureUnder[p + w] ? 1 : 0; if (t) for (const p of r.px) { keep[p] = 0; cut[p] = 1; } }
  for (const r of out) if (r.under && !r.two && !r.px.some(p => sureUnder[p])) for (const p of r.px) if (cut[p]) { cut[p] = 0; keep[p] = 1; }
  // bouton clair pris pour un trou : petit, rond, le même tissu tout autour
  for (const r of regions(map(i => keep[i] ? 0 : 1), w, h).list) {
    if (r.n < 12 || r.n > 900) continue; let a = w, b = 0, c = h, d = 0; for (const p of r.px) { const x = p % w, y = p / w | 0; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
    const W = b - a + 1, H = d - c + 1; if (W > H * 1.7 || H > W * 1.7 || r.n < W * H * .62 || a < 8 || b > w - 9 || c < 8 || d > h - 9) continue;
    const X = (a + b) >> 1, Y = (c + d) >> 1, tone = (x, y) => { const t = [0, 0, 0]; for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) for (let k = 0; k < 3; k++) t[k] += I1[k][(y + j) * w + x + i] / 25; return t; }, L = t => .3 * t[0] + .59 * t[1] + .11 * t[2], gap = (p, q) => Math.hypot(...[0, 1, 2].map(k => p[k] / (L(p) + 10) - q[k] / (L(q) + 10))) * 3 + Math.abs(Math.log((L(p) + 10) / (L(q) + 10)));
    const ring = [[X, c - 5], [X, d + 5], [a - 5, Y], [b + 5, Y]].map(([x, y]) => tone(Math.max(2, Math.min(w - 3, x)), Math.max(2, Math.min(h - 3, y)))), far = Math.max(...ring.map((p, i) => Math.max(...ring.slice(i).map(q => gap(p, q))))), kept = [[X, c - 5], [X, d + 5], [a - 5, Y], [b + 5, Y]].every(([x, y]) => keep[y * w + x]);

    if (kept && far < .75 && L(tone(X, Y)) > Math.max(...ring.map(L)) * 1.15) for (const p of r.px) for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) { keep[p + j * w + i] = 1; cut[p + j * w + i] = 0; }
  }
  // pointes et miettes laissées par la coupe
  const s = blur(keep, w, h, 1), c = blur(cut, w, h, 1); for (let i = 0; i < n; i++) if (c[i] > .05 && art[i] && s[i] < .4) keep[i] = 0;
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
// Bords de la branche : deux lignes continues, le plus haut contraste d'une colonne à l'autre. Comble les morsures et prolonge jusqu'au cadre une branche coupée trop tôt.
function trunk({ keep, limb, thin, w, h, I1 }) {
  const n = w * h, main = regions(Float32Array.from(limb, v => v > .5 ? 1 : 0), w, h, true).list.sort((p, q) => q.n - p.n)[0]; if (!main) return null;
  const T0 = new Int16Array(w).fill(-1), Q0 = new Int16Array(w).fill(-1); for (const p of main.px) { const x = p % w, y = p / w | 0; if (T0[x] < 0 || y < T0[x]) T0[x] = y; if (y > Q0[x]) Q0[x] = y; }
  let a = 0, b = w - 1; while (a < w && T0[a] < 0) a++; while (b > a && T0[b] < 0) b--; if (b - a < w * .4) return null; for (let x = a; x <= b; x++) if (T0[x] < 0) { T0[x] = T0[x - 1]; Q0[x] = Q0[x - 1]; }
  const med = l => l.slice().sort((p, q) => p - q)[l.length >> 1], thick = med(Array.from({ length: b - a + 1 }, (_, k) => Q0[a + k] - T0[a + k])); if (thick < 12 || thick > h * .16) return null;
  const S = I1.map(c => blur(c, w, h, 1)), edge = (x, y) => { if (y < 3 || y > h - 4) return 0; let t = 0; for (const c of S) t += Math.abs(c[(y - 2) * w + x] - c[(y + 2) * w + x]); return Math.min(60, t / 3); };
  // couleur du mur alentour : l'extérieur du bord doit lui ressembler, l'intérieur non
  const far = blur(keep, w, h, 4), B = fill(I1, far.map(v => v < .02 ? 1 : 0), w, h, [8, 24, 80, 300]), off = new Float32Array(n); for (let i = 0; i < n; i++) { let t = 0; for (let k = 0; k < 3; k++) t += Math.abs(S[k][i] - B[k][i]); off[i] = Math.min(40, t / 3); }
  const cum = new Float32Array(n + w); for (let i = 0; i < n; i++) cum[i + w] = cum[i] + off[i]; const mean = (x, p, q) => { p = Math.max(0, p); q = Math.min(h, q); return q > p ? (cum[q * w + x] - cum[p * w + x]) / (q - p) : 0; };
  const busy = x => { for (let y = Math.max(0, T0[x] - 6); y < Math.min(h, Q0[x] + 14); y++) if (keep[y * w + x] && limb[y * w + x] < .5) return true; return false; };
  // up : 1 bord du haut, -1 bord du bas
  const score = (x, y, up) => up > 0 ? edge(x, y) + mean(x, y + 1, y + 9) * .5 - mean(x, y - 11, y - 2) * .9 : edge(x, y) + mean(x, y - 9, y) * .5 - mean(x, y + 3, y + 12) * .9;
  const follow = (xs, prior, win, up, free, was) => { // programmation dynamique le long des colonnes xs
    const R = Math.max(...xs.map(win)), N = 2 * R + 1; let prev = new Float64Array(N); const from = []; let pc = 0;
    xs.forEach((x, j) => { const c = Math.round(prior(x)), W = win(x), cur = new Float64Array(N).fill(-1e9), f = new Int16Array(N); for (let k = R - W; k <= R + W; k++) { const y = c + k - R; if (y < -4 || y > h - 5) continue; let v = -1e9, g = k; if (!j) v = -Math.abs(k - R) * .8; else for (let d = -4; d <= 4; d++) { const q = y + d - pc + R; if (q < 0 || q >= N) continue; const t = prev[q] - Math.abs(was ? d : d + c - pc) * 3.2; if (t > v) { v = t; g = q; } } cur[k] = v + (free && free(x) ? -Math.abs(y - was[x]) * 2 : score(x, Math.max(0, y), up)) - (was ? 0 : Math.abs(k - R) * .12); f[k] = g; } from.push([f, c]); prev = cur; pc = c; });
    let k = 0; for (let q = 0; q < N; q++) if (prev[q] > prev[k]) k = q; const out = []; for (let j = xs.length - 1; j >= 0; j--) { out[j] = from[j][1] + k - R; k = from[j][0][k]; } return out;
  };
  // enveloppe : la ligne droite qui saute par-dessus un creux, en suivant la pente de la branche
  const hull = (v, up) => Float32Array.from(v, (_, x) => { if (x < a || x > b) return -1; let m = v[x]; for (let d = 6; d <= 108; d += 6) for (const [p, q] of [[d, d], [d, 114 - d]]) { const u = x - p, z = x + q; if (u < a || z > b) continue; const t = (v[u] * q + v[z] * p) / (p + q); m = up > 0 ? Math.min(m, t) : Math.max(m, t); } return m; });
  const hi = hull(T0, 1), lo = hull(Q0, -1), xs = Array.from({ length: b - a + 1 }, (_, k) => a + k), hold = xs.map(busy), free = x => x >= a && x <= b && hold[x - a];
  const sup = follow(xs, x => (hi[x] - 4 + T0[x] + 5) / 2, x => Math.ceil((T0[x] - hi[x] + 9) / 2), 1, free, T0), inf = follow(xs, x => (lo[x] + 4 + Q0[x] - 5) / 2, x => Math.ceil((lo[x] - Q0[x] + 9) / 2), -1, free, Q0);
  const T = new Float32Array(w).fill(-1), Q = new Float32Array(w).fill(-1); xs.forEach((x, k) => { T[x] = T0[x] < 9 ? 0 : sup[k]; Q[x] = inf[k]; }); // branche qui touche le haut de l'image : son bord est hors champ
  const a0 = a, b0 = b;
  // les deux bords ensemble : l'épaisseur change peu, ce qui évite de suivre une veine ou une ombre du mur
  const both = (list, line, d0) => {
    const cs = S.map(c => { const o = new Float32Array(n + w); for (let i = 0; i < n; i++) o[i + w] = o[i] + c[i]; return o; }), seg = (o, x, p, q) => { p = Math.max(0, p); q = Math.min(h, q); return q > p ? (o[q * w + x] - o[p * w + x]) / (q - p) : o[Math.min(h, p + 1) * w + x] - o[Math.min(h - 1, p) * w + x]; };
    const step = (x, y) => { let t = 0; for (const o of cs) for (const u of [-2, 0, 2]) { const X = Math.min(w - 1, Math.max(0, x + u)); t += (seg(o, X, y - 9, y - 1) - seg(o, X, y + 2, y + 10)) * (u ? 1 : 2) / 4; } let v = 0; for (const o of cs) v = Math.max(v, Math.abs(seg(o, x, y - 9, y - 1) - seg(o, x, y + 2, y + 10))); return Math.min(30, (Math.abs(t) / 3 + v) / 2) * 1.6; }; // marche de couleur : une veine, pareille des deux côtés, ne compte pas
    const R = 34, NT = 2 * R + 1, lowD = Math.round(d0 * .9), ND = Math.max(4, Math.round(d0 * 1.4) - lowD + 1), size = NT * ND; let prev = new Float64Array(size).fill(-1e9), pc = 0; const from = [];
    list.forEach((x, j) => { const c = Math.round(line(x)), cur = new Float64Array(size).fill(-1e9), f = new Int32Array(size), up = new Float32Array(NT), dn = new Float32Array(NT + ND);
      for (let k = 0; k < NT; k++) { const y = c + k - R; up[k] = y < 3 ? 6 : step(x, y); } for (let k = 0; k < NT + ND; k++) { const y = c + k - R + lowD; dn[k] = y < 3 || y > h - 5 ? 0 : step(x, y); }
      for (let k = 0; k < NT; k++) for (let e = 0; e < ND; e++) { let v = -1e9, g = 0; if (!j) v = -(Math.max(0, k - R) + Math.max(0, Math.abs(k - R) - 8) + Math.max(0, d0 - e - lowD)) * 4; else for (let dt = -1; dt <= 1; dt++) { const q = k + dt; if (q < 0 || q >= NT) continue; for (let dd = -1; dd <= 1; dd++) { const ee = e + dd; if (ee < 0 || ee >= ND) continue; const z = prev[q * ND + ee] - Math.abs(dt) * 12 - Math.abs(dd) * 12; if (z > v) { v = z; g = q * ND + ee; } } } const Y = c + k - R, has = x >= a0 && x <= b0, lack = has ? Math.max(0, Y - T0[x] - 1) + Math.max(0, Q0[x] - 1 - Y - e - lowD) : 0; cur[k * ND + e] = v + up[k] + dn[k + e] - lack * 9 - Math.abs(e + lowD - d0 * 1.1) * .3; f[k * ND + e] = g; }
      from.push([f, c]); prev = cur; pc = c; });
    let i = 0; for (let k = 0; k < size; k++) if (prev[k] > prev[i]) i = k; const t = [], q = []; for (let j = list.length - 1; j >= 0; j--) { t[j] = from[j][1] + (i / ND | 0) - R; q[j] = t[j] + lowD + i % ND; i = from[j][0][i]; } return [t, q, step];
  };
  // prolongement : la même branche, plus loin, tant que ses deux bords se voient jusqu'au cadre
  let grown = 0; for (const dir of [-1, 1]) {
    const end = dir < 0 ? a : b, room = dir < 0 ? a : w - 1 - b; if (room < 3 || room > w * .3) continue; const s = end - dir * 62, r = end - dir * 106, list = []; for (let x = s; x >= 0 && x < w; x += dir) list.push(x);
    const st = (T[s] - T[r]) / 44, [t, q, step] = both(list, x => T[s] + st * Math.abs(x - s), Q[s] - T[s]);
    const ext = list.map((x, k) => [x, t[k], q[k]]).slice(62), avg = f => ext.reduce((m, e) => m + f(e), 0) / (ext.length || 1), up = avg(([x, y]) => y < 4 ? 14 : step(x, y)), dn = avg(([x, , y]) => step(x, y)), ok = Math.min(up, dn) > 5 && up + dn > 16 ? 1 : 0; if (window.__c) console.log('SEEDS contrôle marche', up.toFixed(1), dn.toFixed(1));
    if (window.__c) console.log('SEEDS contrôle prolonge', dir, room, ok.toFixed(2)); if (ok < .45) continue; list.forEach((x, k) => { T[x] = t[k]; Q[x] = q[k]; }); if (dir < 0) a = 0; else b = w - 1; grown += room;
  }
  // garde-fou : si la nouvelle forme s'éloigne trop de l'ancienne, on ne touche à rien
  let plus = 0, less = 0; const at = new Uint8Array(n); for (let x = a; x <= b; x++) for (let y = Math.max(0, Math.round(T[x])); y <= Q[x]; y++) at[y * w + x] = 1;
  // un ajout qui a exactement la couleur du mur n'est pas du bois
  const old = Array.from({ length: w }, (_, x) => x >= a0 + (a < a0 ? 62 : 0) && x <= b0 - (b > b0 ? 62 : 0)); for (const g of regions(Float32Array.from(at, (v, i) => v && !keep[i] && old[i % w] ? 1 : 0), w, h, true).list) { const m = median(g.px, i => off[i]); if (window.__c && g.n > 40) console.log('SEEDS contrôle ajout', g.n, m.toFixed(1), g.px[0] % w, g.px[0] / w | 0); if (g.n > 25 && m < (g.n < 200 ? 4.6 : 2)) for (const p of g.px) at[p] = 0; }
  for (let i = 0; i < n; i++) { if (at[i] && !keep[i]) plus++; if (!at[i] && limb[i] > .5) less++; } if (window.__c) console.log('SEEDS contrôle branche', main.n, '+' + plus, '-' + less, 'prolongée', grown); if (plus > main.n * .45 || less > main.n * .25) return null;
  for (let i = 0; i < n; i++) { if (at[i]) { if (!keep[i] || thin[i]) { keep[i] = 1; if (!(limb[i] > .5)) limb[i] = 1; thin[i] = 0; } } else if (limb[i] > .5) { let near = 0; const x = i % w, y = i / w | 0; if (T[x] >= 0) near = Math.min(Math.abs(y - T[x]), Math.abs(y - Q[x])); if (near < 9) { limb[i] = 0; keep[i] = 0; } } }
  return { T, Q, a, b };
}
// Crochet de métal : le chemin le moins coloré et le plus net, du cintre jusqu'au-dessus de la branche. Rend faux si la photo n'en montre pas.
function wireOver({ keep, limb, thin, w, h, I1, T, Q }) {
  const n = w * h, map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; }, er = blur(map(i => keep[i] && !(limb[i] > .5) ? 1 : 0), w, h, 4), di = blur(map(i => er[i] > .98 ? 1 : 0), w, h, 5), big = regions(map(i => keep[i] && !(limb[i] > .5) && di[i] > .001 ? 1 : 0), w, h, true).list.sort((p, q) => q.n - p.n)[0]; if (!big) return null;
  const rows = new Map(); for (const p of big.px) { const y = p / w | 0, x = p % w, e = rows.get(y); if (!e) rows.set(y, [x, x]); else { e[0] = Math.min(e[0], x); e[1] = Math.max(e[1], x); } }
  const y = Math.min(...[...rows].filter(e => e[1][1] - e[1][0] > 11).map(e => e[0])), r = rows.get(y + 3) || rows.get(y); if (!r || r[1] - r[0] > w * .34) return null; const cx = (r[0] + r[1]) >> 1, z = Math.min(2.2, Math.max(1, (r[1] - r[0]) / 60));
  if (cx < 30 || cx > w - 30 || !(T[cx] >= 0) || Q[cx] > y || y - Q[cx] > 110 * z) return null;
  const L = map(i => .3 * I1[0][i] + .59 * I1[1][i] + .11 * I1[2][i]), tint = map(i => (I1[0][i] - I1[2][i]) / (L[i] + 10)), R = 62 * z | 0, x0 = Math.max(9, cx - R), x1 = Math.min(w - 10, cx + R), top = Math.max(2, Math.min(...Array.from(T.slice(x0, x1 + 1)).filter(v => v >= 0)) - 3 | 0), W = x1 - x0 + 1, H = y - top + 1;
  let sg = 1, sv = 0; for (const s of [1, -1]) for (let x = cx - 9; x <= cx + 9; x++) { let t = 0, c = 0; for (let Y = Math.round(Q[cx]) + 3; Y < y - 1; Y++) { const i = Y * w + x; let m = -99; for (let k = -1; k < 2; k++) m = Math.max(m, Math.min((L[i + k] - L[i + k - 3]) * s, (L[i + k] - L[i + k + 3]) * s)); t += Math.min(30, m); c++; } if (c && t / c > sv) { sv = t / c; sg = s; } } // tige plus claire ou plus sombre que le mur
  const D = [[1, 0], [0, 1], [1, 1], [1, -1]], G = z > 1.4 ? [4, 6] : [3, 4]; const pow = (X, Y) => { const i = Y * w + X; let m = 0; for (const [dx, dy] of D) for (const k of G) { const d = (dy * w + dx) * k; if (i - Math.abs(d) < 0 || i + Math.abs(d) >= n) continue; const c = Math.min(tint[i - d], tint[i + d]) - tint[i], b = Math.min(L[i] - L[i - d], L[i] - L[i + d]), n2 = Math.min(L[i - d] - L[i], L[i + d] - L[i]); const wood = limb[i] > .5; m = Math.max(m, wood ? Math.max(0, c) * 260 + Math.max(0, b) * .45 : Math.max(0, i > Q[X] * w && Y > Q[X] ? (sg > 0 ? b : n2) : Math.max(b, n2)) + Math.max(0, c) * 60); } return Math.min(40, m); };
  const P = new Float32Array(W * H); for (let j = 0; j < H; j++) for (let k = 0; k < W; k++) P[j * W + k] = pow(x0 + k, top + j);
  if (window.__c) window.__pow = { P, W, H, x0, top };
  // plus court chemin, pas à pas
  const cost = new Float64Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), Bk = Array.from({ length: 4096 }, () => []); const put = (i, c, f) => { if (c < cost[i] - 1e-9) { cost[i] = c; from[i] = f; Bk[Math.min(4095, c * 8 | 0)].push(i); } };
  for (let k = 0; k < W; k++) { const d = Math.abs(x0 + k - cx); if (d < 11 * z) put((H - 1) * W + k, d * .25, -1); }
  for (let lv = 0; lv < 4096; lv++) for (let m = 0; m < Bk[lv].length; m++) { const i = Bk[lv][m]; if ((Math.min(4095, cost[i] * 8 | 0)) !== lv) continue; const X = i % W, Y = i / W | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = X + dx, v = Y + dy; if (!(dx || dy) || u < 0 || v < 0 || u >= W || v >= H) continue; const j = v * W + u; put(j, cost[i] + Math.hypot(dx, dy) * ((limb[(v + top) * w + x0 + u] > .5 ? .35 : .9) + 5 / (P[j] + 1.6)) * (dy < 0 ? 1 : 1.6), i); } }
  let goal = -1, best = 1e9; for (let k = 0; k < W; k++) { const X = x0 + k; if (!(T[X] >= 0)) continue; const j = Math.max(0, Math.round(T[X]) + 1 - top), i = j * W + k; if (cost[i] < best) { best = cost[i]; goal = i; } } if (goal < 0) return null;
  const path = []; for (let i = goal; i >= 0; i = from[i]) path.push(i); const wood = path.filter(i => limb[(top + (i / W | 0)) * w + x0 + i % W] > .5), pw = wood.map(i => P[i]).sort((p, q) => p - q), good = pw.filter(v => v > 6).length / (pw.length || 1);
  if (window.__c) console.log('SEEDS contrôle fil', path.length, 'bois', wood.length, 'moitié', (pw[pw.length >> 1] || 0).toFixed(1), 'net', good.toFixed(2)); if (wood.length < 8 || good < .72 || pw[pw.length >> 1] < 9) return null;
  // le fil, seul : ce qui avait été ajouté autour est retiré
  const front = new Float32Array(n), line = path.map(i => (top + (i / W | 0)) * w + x0 + i % W), set = new Map(), half = z > 1.4 ? 3 : 2; for (let Y = top; Y < y; Y++) for (let X = x0; X <= x1; X++) { const i = Y * w + X; if (keep[i] && !(limb[i] > .5) && di[i] <= .001) { if (Y >= T[X] && Y <= Q[X]) limb[i] = 1; else { keep[i] = 0; } thin[i] = 0; } else if (limb[i] > 0 && limb[i] < 1) limb[i] = 1; }
  for (const p of line) for (let dy = -half; dy <= half; dy++) for (let dx = -half; dx <= half; dx++) { const d = Math.hypot(dx, dy), v = Math.max(0, Math.min(1, half + .1 - d)); if (v > 0) set.set(p + dy * w + dx, Math.max(set.get(p + dy * w + dx) || 0, v)); }
  // bout du crochet, posé sur le dessus : franchement moins coloré que le bois, relié au fil
  const seen = new Set(line), open = line.filter(p => (p / w | 0) < T[p % w] + 14); for (let a = 0; a < open.length && open.length < 400; a++) { const p = open[a]; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const q = p + dy * w + dx, X = q % w, Y = q / w | 0; if (seen.has(q) || X < x0 || X > x1 || Y < 2 || Y > T[X] + 14 || Y < T[X] - 16 || Math.abs(X - goal % W - x0) > 26 * z) continue; seen.add(q); if (pow(X, Y) > (Y < T[X] ? 9 : 11)) { open.push(q); set.set(q, Math.max(set.get(q) || 0, 1)); } } }
  for (const [p, v] of set) { if (p < 0 || p >= n || di[p] > .001 && !(limb[p] > .5)) continue; if (limb[p] > .5) { limb[p] = 1 - v; front[p] = v; if (v > .5) thin[p] = 0; } else { thin[p] = Math.max(thin[p], v); if (v > .5) keep[p] = 1; } }
  const foot = line[line.length - 1]; for (let k = 0; k < 9; k++) for (let d = -1; d < 2; d++) { const p = foot + k * w + d; if (p < n) { keep[p] = 1; if (!(limb[p] > 0)) thin[p] = 1; } }
  return front;
}
