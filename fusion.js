// Fond l'article dans le décor : bords calculés sur la photo, restes de mur retirés, vraie ombre de la photo récupérée.
import { canvas } from './lib.js';
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// flou rapide (deux passes de moyenne glissante)
export function blur(src, w, h, r) {
  let a = src, b = new Float32Array(w * h); const k = 1 / (2 * r + 1), t = new Float32Array(w * h);
  for (let n = 0; n < 2; n++) {
    for (let y = 0; y < h; y++) { const o = y * w; let s = a[o] * (r + 1); for (let i = 1; i <= r; i++) s += a[o + Math.min(i, w - 1)]; for (let x = 0; x < w; x++) { t[o + x] = s * k; s += a[o + Math.min(x + r + 1, w - 1)] - a[o + Math.max(x - r, 0)]; } }
    for (let x = 0; x < w; x++) { let s = t[x] * (r + 1); for (let i = 1; i <= r; i++) s += t[Math.min(i, h - 1) * w + x]; for (let y = 0; y < h; y++) { b[y * w + x] = s * k; s += t[Math.min(y + r + 1, h - 1) * w + x] - t[Math.max(y - r, 0) * w + x]; } }
    a = b;
  }
  return b;
}
// prolonge une valeur connue (poids > 0) vers les zones inconnues, du plus proche au plus lointain
export function fill(chs, wt, w, h, rs) {
  let out = null;
  for (const r of [...rs].reverse()) {
    const W = blur(wt, w, h, r), N = chs.map(c => { const v = new Float32Array(w * h); for (let i = 0; i < v.length; i++) v[i] = c[i] * wt[i]; return blur(v, w, h, r); });
    if (!out) { out = N.map(n => { for (let i = 0; i < n.length; i++) n[i] /= W[i] + 1e-5; return n; }); continue; }
    for (let i = 0; i < W.length; i++) { const k = Math.min(1, W[i] * 6), q = 1 / (W[i] + 1e-5); for (let c = 0; c < N.length; c++) out[c][i] = N[c][i] * q * k + out[c][i] * (1 - k); }
  }
  return out;
}
export const pixels = (img, w, h) => { const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); return x.getImageData(0, 0, w, h); };
export function fuse(src, mask, sure, thin) {
  const W = src.width, H = src.height, w = Math.round(W / 2), h = Math.round(H / 2), n = w * h, R = v => Math.max(1, Math.round(v * W / 1800)); // R : rayon pour 900 px, à demi-taille
  const s = pixels(src, w, h).data, md = pixels(mask, w, h).data, I = [0, 1, 2].map(k => { const c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = s[i * 4 + k]; return c; });
  let m = new Float32Array(n); const L = new Float32Array(n), map = f => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = f(i); return o; };
  for (let i = 0; i < n; i++) { m[i] = md[i * 4 + 3] / 255; L[i] = .3 * I[0][i] + .59 * I[1][i] + .11 * I[2][i]; }
  // 1. restes de mur, seulement là où le détourage hésite : lisses, de la teinte du mur voisin, reliés au fond
  let e = blur(m, w, h, R(5)), core = map(i => e[i] > .985 ? 1 : 0), bg = map(i => e[i] < .01 ? 1 : 0), wide = blur(m, w, h, R(26));
  let B = fill(I, bg, w, h, [R(5), R(16), R(60), R(200)]), F = fill(I, core, w, h, [R(40), R(120)]);
  const Is = I.map(c => blur(c, w, h, R(3))), L1 = blur(L, w, h, R(3)), L2 = blur(map(i => L[i] * L[i]), w, h, R(3)), lum = (a, i) => .3 * a[0][i] + .59 * a[1][i] + .11 * a[2][i];
  const sd = pixels(sure, w, h).data, cert = blur(map(i => sd[i * 4 + 3] / 255), w, h, R(2));
  const dist = (a, b, i) => { const p = lum(a, i) + 12, q = lum(b, i) + 12; let d = 0; for (let k = 0; k < 3; k++) d += (a[k][i] / p - b[k][i] / q) ** 2; return [Math.sqrt(d) * 6, Math.abs(Math.log(p / q))]; };
  const seen = new Uint8Array(n), q = new Int32Array(n); let qn = 0;
  for (let i = 0; i < n; i++) if (bg[i]) { seen[i] = 1; q[qn++] = i; }
  const wall = i => { if (cert[i] > .93 || Math.sqrt(Math.max(0, L2[i] - L1[i] * L1[i])) / (L1[i] + 20) > .06) return false; const [c, l] = dist(Is, B, i), [C, D] = dist(Is, F, i); return c + .5 * l < (C + .5 * D) * .62 && c < C * .7 && l < .5; };
  for (let j = 0; j < qn; j++) { const i = q[j], x = i % w; for (const v of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (v >= 0 && v < n && !seen[v] && wall(v)) { seen[v] = 1; q[qn++] = v; } }
  const wl = blur(map(i => seen[i]), w, h, R(3)), cleaned = map(i => m[i] * (1 - ss(.45, .75, wl[i])));
  let had = 0, lost = 0; for (let i = 0; i < n; i++) { had += m[i]; lost += m[i] - cleaned[i]; }
  if (lost < had * .025) m = cleaned; // au-delà, c'est du tissu de la couleur du mur : on ne retire rien
  // 2. couleurs du tissu et du mur de part et d'autre du bord
  e = blur(m, w, h, R(3)); core = map(i => e[i] > .97 ? 1 : 0); bg = map(i => e[i] < .02 ? 1 : 0);
  // bretelle, lien, barre de cintre : trop minces pour avoir un cœur, ils fournissent eux-mêmes leur couleur
  const slim = blur(m, w, h, 1), by = blur(core, w, h, R(6)); core = map(i => core[i] || (by[i] < .002 && slim[i] > .93) ? 1 : 0);
  F = fill(I, core, w, h, [R(3), R(8), R(30), R(200)]); B = fill(I, bg, w, h, [R(3), R(8), R(40), R(200)]); const soft = blur(m, w, h, R(1.6));
  // tissu chiné : ses fils sombres ou clairs ressemblent au fond, le contour de la découpe est alors plus fiable que la couleur d'un pixel
  const rough = fill([map(i => Math.sqrt(Math.max(0, L2[i] - L1[i] * L1[i])))], blur(core, w, h, R(5)).map((v, i) => core[i] && v > .97 ? 1 : 0), w, h, [R(8), R(30), R(200)])[0];
  // 3. vraie ombre : clarté du mur près de l'article comparée au mur alentour
  const open = map(i => (1 - soft[i]) ** 2 + 1e-4), near = fill([L], open, w, h, [R(2), R(6), R(24), R(80)])[0], bright = map(i => bg[i] * L[i] * L[i] / 65025 + 1e-6), far = fill([L], bright, w, h, [R(90), R(240)])[0];
  let dev = 0, dn = 0; for (let i = 0; i < n; i += 7) if (bg[i] && wide[i] < .001) { const d = Math.log((near[i] + 8) / (far[i] + 8)); dev += Math.max(d, -d * .5) ** 2; dn++; }
  const plain = 1 - ss(.16, .34, Math.sqrt(dev / (dn || 1))); // fond encombré : on n'en garde rien
  const reach = blur(m, w, h, R(60)), sh = new ImageData(w, h);
  for (let i = 0; i < n; i++) { const S = Math.min(1, (near[i] + 4) / (far[i] * .94 + 4)), k = ss(.02, .28, reach[i]); sh.data[i * 4] = 46; sh.data[i * 4 + 1] = 28; sh.data[i * 4 + 2] = 16; sh.data[i * 4 + 3] = 255 * plain * k * Math.min(.94, 1 - S + .6 * (1 - S) ** 3); }
  const shade = canvas(w, h); shade.getContext('2d').putImageData(sh, 0, 0);
  // 4. transparence de chaque pixel du bord, et couleur du tissu débarrassée du mur
  const full = pixels(src, W, H), p = full.data, al = new ImageData(W, H), wire = thin && pixels(thin, W, H).data, lab = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1.001, (y + .5) * h / H - .5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1.001, (x + .5) * w / W - .5)), x0 = fx | 0, tx = fx - x0, j = y0 * w + x0, a = (1 - tx) * (1 - ty), b = tx * (1 - ty), c = (1 - tx) * ty, d = tx * ty, g = f => f[j] * a + f[j + 1] * b + f[j + w] * c + f[j + w + 1] * d, i = (y * W + x) * 4;
      const cr = g(core); if (cr > .999) { al.data[i + 3] = 255; if (!(x & 7 | y & 7)) { lab[0] += p[i]; lab[1] += p[i + 1]; lab[2] += p[i + 2]; lab[3]++; } continue; }
      const wi = wire ? wire[i + 3] / 255 : 0, sf = g(soft); if (wi > .5) { al.data[i + 3] = 255; continue; } if (sf < .004) { al.data[i + 3] = 255 * wi; continue; }
      let dd = 0, num = 0; const Bv = [0, 0, 0], Fv = [0, 0, 0]; for (let k = 0; k < 3; k++) { Bv[k] = g(B[k]); Fv[k] = g(F[k]); const D = Fv[k] - Bv[k]; dd += D * D; num += (p[i + k] - Bv[k]) * D; }
      const conf = Math.min(1, Math.max(0, (Math.sqrt(dd) - 25) / 40)) * Math.min(1, Math.max(0, (Math.sqrt(dd) / (g(rough) * 1.7 + 4) - 2) / 2.5)), A = Math.max(cr, sf * (1 - conf) + conf * Math.min(ss(.06, .8, num / (dd + 60)), sf * 2.2, 1));
      al.data[i + 3] = 255 * Math.max(A, wi); if (A < .02) continue;
      const t = Math.min(1, A * 1.4), Q = Math.max(A, .25); for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, Math.max(0, (p[i + k] - (1 - A) * Bv[k]) / Q)) * t + Fv[k] * (1 - t);
    }
  }
  const one = d => { const c = canvas(W, H); c.getContext('2d').putImageData(d, 0, 0); return c; };
  return { mask: one(al), fg: one(full), shade, lost: lost / had, calm: plain, col: lab.slice(0, 3).map(v => v / (lab[3] || 1)) };
}
