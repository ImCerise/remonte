// Choix des photos à envoyer d'un onglet à l'autre
import { $, el, icon, sheet, shrink } from './lib.js';
const SMALL = new WeakMap(); let turn = 0;
// rend les places choisies, ou null si on ferme. `on(i)` : cochée au départ ; `max` : nombre permis
export function choose({ title, action, blobs, on = () => true, max = Infinity, danger }) {
  return new Promise(done => {
    const me = ++turn, d = $('#chooser'), ok = $('#chGo'), all = $('#chAll'), urls = [], put = new Set(); blobs.forEach((_, i) => { if (on(i) && put.size < max) put.add(i); });
    const cells = blobs.map((b, i) => el('button', { class: 'cell', type: 'button', 'aria-label': 'Photo ' + (i + 1), onclick: () => { if (put.has(i)) put.delete(i); else { if (put.size >= max) { $('#chNote').textContent = max + ' photos au plus.'; return; } put.add(i); } paint(); } }, el('img', { alt: '' }), el('i', {}, icon('check'))));
    const paint = () => { cells.forEach((c, i) => c.setAttribute('aria-pressed', String(put.has(i)))); const n = put.size; ok.disabled = !n; ok.textContent = n ? `${action} ${n} ${n > 1 ? 'photos' : 'photo'}` : 'Choisis une photo'; all.textContent = n >= Math.min(max, blobs.length) ? 'Aucune' : 'Toutes'; };
    $('#chTitle').textContent = title; $('#chNote').textContent = 'Touche une photo pour la retirer ou la remettre.'; if (danger) $('#chNote').textContent = 'Touche les photos à supprimer.'; ok.classList.toggle('red', !!danger); $('#chGrid').replaceChildren(...cells); paint();
    let out = null; ok.onclick = () => { out = [...put].sort((a, b) => a - b); d.close(); };
    all.onclick = () => { if (put.size >= Math.min(max, blobs.length)) put.clear(); else blobs.forEach((_, i) => { if (put.size < max) put.add(i); }); paint(); };
    d.addEventListener('close', () => { turn++; urls.forEach(u => URL.revokeObjectURL(u)); done(out); }, { once: true }); sheet('#chooser', true);
    (async () => { for (let i = 0; i < blobs.length && me === turn; i++) try { if (!SMALL.has(blobs[i])) SMALL.set(blobs[i], await shrink(blobs[i], 300, .8)); if (me !== turn) return; const u = URL.createObjectURL(SMALL.get(blobs[i])); urls.push(u); cells[i].firstChild.src = u; } catch { /* photo illisible */ } })();
  });
}
