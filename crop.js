// Détection du cadre de la photo dans un screenshot du visualiseur plein écran Vinted
// (photo centrée verticalement, bandes noires unies en haut et en bas).
// Renvoie {x,y,w,h} en pixels, ou null si le screenshot n'a pas cette structure.

const TOL = 5;          // écart max par canal pour qu'un pixel compte comme « bande »
const FRAC = 0.98;      // part de pixels « bande » requise pour qu'une ligne soit une bande

export function detectViewerRect(d, w, h) {
  const idx = (x, y) => (y * w + x) * 4;
  // Zones sans élément d'interface : haut = entre l'heure et « Fermer », bas = à gauche des points de pagination.
  const A = [Math.round(0.28 * w), Math.round(0.75 * w)];
  const B = [Math.round(0.05 * w), Math.round(0.35 * w)];
  const yT0 = Math.round(0.06 * h);
  const yB0 = Math.round(0.93 * h);
  const cy = h >> 1;

  const median = (x0, x1, y0, y1) => {
    const c = [[], [], []];
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = idx(x, y);
      c[0].push(d[i]); c[1].push(d[i + 1]); c[2].push(d[i + 2]);
    }
    return c.map(a => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
  };
  const bar = median(A[0], A[1], yT0, yT0 + Math.round(0.03 * h));
  if (0.299 * bar[0] + 0.587 * bar[1] + 0.114 * bar[2] > 60) return null;

  const near = i => Math.abs(d[i] - bar[0]) <= TOL && Math.abs(d[i + 1] - bar[1]) <= TOL && Math.abs(d[i + 2] - bar[2]) <= TOL;
  const rowBar = (y, [x0, x1]) => {
    let n = 0, t = 0;
    for (let x = x0; x < x1; x += 2) { t++; if (near(idx(x, y))) n++; }
    return n / t >= FRAC;
  };
  if (!rowBar(yT0, A) || !rowBar(yB0, B)) return null;

  let top = -1;
  for (let y = yT0; y < cy; y++) if (!rowBar(y, A) && !rowBar(y + 1, A)) { top = y; break; }
  let bottom = -1; // exclusif
  for (let y = yB0; y > cy; y--) if (!rowBar(y, B) && !rowBar(y - 1, B)) { bottom = y + 1; break; }
  if (top < 0 || bottom < 0 || bottom - top < 0.15 * h) return null;

  const colBar = x => {
    let n = 0, t = 0;
    for (let y = top; y < bottom; y += 2) { t++; if (near(idx(x, y))) n++; }
    return n / t >= FRAC;
  };
  let left = 0, right = w;
  while (left < w / 3 && colBar(left)) left++;
  while (right > (2 * w) / 3 && colBar(right - 1)) right--;

  const k = Math.max(1, Math.round(w / 580)); // marge de sécurité contre les pixels de bord mélangés
  const kl = left > 0 ? k : 0, kr = right < w ? k : 0; // pas de marge latérale si la photo occupe toute la largeur
  const r = { x: left + kl, y: top + k, w: right - left - kl - kr, h: bottom - top - 2 * k };
  return r.w > 50 && r.h > 50 ? r : null;
}
