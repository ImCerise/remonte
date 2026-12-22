// Visionneuse plein écran : zoomer à deux doigts, glisser d'une photo à l'autre. Les retouches se branchent dessus par `tool`.
import { $ } from './lib.js';
let V = null, v = { s: 1, x: 0, y: 0 }, pts = new Map(), g = null, tap = null, seq = 0;
const cv = () => $('#vCanvas'), clamp = (a, lo, hi) => Math.min(hi, Math.max(lo, a));
const paint = (dx = 0, soft) => { const c = cv(); c.style.transition = soft ? 'transform .22s ease-out' : 'none'; c.style.transform = `translate(${v.x + dx}px,${v.y}px) scale(${v.s})`; $('#viewer').classList.toggle('zoomed', v.s > 1.01); };
function limit() { const c = cv(), st = $('#vStage'), mx = Math.max(0, (c.offsetWidth * v.s - st.clientWidth) / 2), my = Math.max(0, (c.offsetHeight * v.s - st.clientHeight) / 2); v.x = clamp(v.x, -mx, mx); v.y = clamp(v.y, -my, my); }
export const fit = () => { v = { s: 1, x: 0, y: 0 }; paint(0, true); };
// zoom qui garde sous le doigt le point touché
function zoom(s, X, Y) { const r = $('#vStage').getBoundingClientRect(), cx = X - r.left - r.width / 2, cy = Y - r.top - r.height / 2; s = clamp(s, 1, 6); v.x = cx - (cx - v.x) * s / v.s; v.y = cy - (cy - v.y) * s / v.s; v.s = s; }
export function redraw(img) { const c = cv(); if (c.width !== img.width || c.height !== img.height) { c.width = img.width; c.height = img.height; } const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); }
async function show(i, dir = 0) {
  const n = V.count(), me = ++seq; V.at = i; $('#vCount').textContent = `${i + 1} / ${n}`; $('#vPrev').disabled = i <= 0; $('#vNext').disabled = i >= n - 1; V.onAt && V.onAt(i);
  const img = await V.get(i); if (me !== seq || !V) return; redraw(img); v = { s: 1, x: 0, y: 0 };
  if (dir) { paint(dir * innerWidth * .35); cv().offsetWidth; } paint(0, !!dir);
}
export const step = d => { if (V && V.at + d >= 0 && V.at + d < V.count()) show(V.at + d, d); else paint(0, true); };
export const opened = () => !!V;
// get(i) : image à montrer ; onAt(i) : photo affichée ; tool : { on(), down(p), move(p), up(), cancel() } ; edit : affiche le volet Retoucher
export function view(o) { V = o; $('#viewer').hidden = false; $('#vEdit').hidden = $('#vOrig').hidden = $('#vAgain').hidden = !o.edit; $('#vTray').hidden = true; document.documentElement.classList.add('lock'); return show(o.at || 0); }
export function close() { const o = V; V = null; seq++; pts.clear(); g = null; $('#viewer').hidden = true; document.documentElement.classList.remove('lock'); o && o.onClose && o.onClose(); }
const spot = e => { const r = cv().getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
export function init() {
  const st = $('#vStage'), two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }, tooling = () => V && V.tool && V.tool.on();
  st.onpointerdown = e => {
    if (!V) return; try { st.setPointerCapture(e.pointerId); } catch {} pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { if (g && g.k === 'tool') V.tool.cancel(); g = { k: 'pinch', ...two(), s: v.s }; tap = null; }
    else if (pts.size === 1) { g = tooling() ? { k: 'tool' } : { k: 'pan', x: e.clientX, y: e.clientY, vx: v.x, vy: v.y, moved: 0 }; if (g.k === 'tool') V.tool.down(spot(e), v.s); }
  };
  st.onpointermove = e => {
    if (!V || !pts.has(e.pointerId) || !g) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.k === 'pinch' && pts.size === 2) { const t = two(); zoom(g.s * t.d / g.d, t.x, t.y); v.x += t.x - g.x; v.y += t.y - g.y; g.x = t.x; g.y = t.y; limit(); paint(); }
    else if (g.k === 'tool') V.tool.move(spot(e));
    else if (g.k === 'pan') { const dx = e.clientX - g.x, dy = e.clientY - g.y; g.moved = Math.max(g.moved, Math.hypot(dx, dy)); g.dx = dx; if (v.s > 1.01) { v.x = g.vx + dx; v.y = g.vy + dy; limit(); paint(); } else paint(dx); }
  };
  const up = e => {
    if (!pts.delete(e.pointerId) || !V || !g) return;
    if (g.k === 'pinch') { if (v.s < 1.04) fit(); g = null; return; }
    if (g.k === 'tool') { V.tool.up(); g = null; return; }
    const { moved, dx = 0 } = g; g = null; if (e.type === 'pointercancel') { paint(0, true); return; }
    if (moved < 9) { const now = Date.now(); if (tap && now - tap.t < 320 && Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 40) { tap = null; if (v.s > 1.01) fit(); else { zoom(2.6, e.clientX, e.clientY); limit(); paint(0, true); } } else tap = { t: now, x: e.clientX, y: e.clientY }; return; }
    if (v.s <= 1.01) Math.abs(dx) > 55 ? step(dx < 0 ? 1 : -1) : paint(0, true);
  };
  st.onpointerup = st.onpointercancel = up;
  $('#vClose').onclick = close; $('#vPrev').onclick = () => step(-1); $('#vNext').onclick = () => step(1);
  addEventListener('keydown', e => { if (!V) return; if (e.key === 'Escape') close(); if (e.target.type !== 'range') { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); } });
}
