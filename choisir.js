// Choix des photos à envoyer d'un onglet à l'autre
import { $, el, icon, sheet, shrink, toBlob } from './lib.js';
const SMALL = new WeakMap(); let turn = 0;
// mini(i) : vignette déjà prête, s'il y en a une
// rend les places choisies, ou null si on ferme. `on(i)` : cochée au départ ; `max` : nombre permis
export function choose({ title, action, blobs, on = () => true, max = Infinity, danger, mini = () => null }) {
  return new Promise(done => {
    const me = ++turn, d = $('#chooser'), ok = $('#chGo'), all = $('#chAll'), urls = [], put = new Set(); blobs.forEach((_, i) => { if (on(i) && put.size < max) put.add(i); });
    const cells = blobs.map((b, i) => el('button', { class: 'cell', type: 'button', 'aria-label': 'Photo ' + (i + 1), onclick: () => { if (put.has(i)) put.delete(i); else { if (put.size >= max) { $('#chNote').textContent = max + ' photos au plus.'; return; } put.add(i); } paint(); } }, el('img', { alt: '' }), el('i', {}, icon('check'))));
    const paint = () => { cells.forEach((c, i) => c.setAttribute('aria-pressed', String(put.has(i)))); const n = put.size; ok.disabled = !n; ok.textContent = n ? `${action} ${n} ${n > 1 ? 'photos' : 'photo'}` : 'Choisis une photo'; all.textContent = n >= Math.min(max, blobs.length) ? 'Aucune' : 'Toutes'; };
    $('#chTitle').textContent = title; $('#chNote').textContent = 'Touche une photo pour la retirer ou la remettre.'; if (danger) $('#chNote').textContent = 'Touche les photos à supprimer.'; ok.classList.toggle('red', !!danger); $('#chGrid').replaceChildren(...cells); paint();
    let out = null; ok.onclick = () => { out = [...put].sort((a, b) => a - b); d.close(); };
    all.onclick = () => { if (put.size >= Math.min(max, blobs.length)) put.clear(); else blobs.forEach((_, i) => { if (put.size < max) put.add(i); }); paint(); };
    d.addEventListener('close', () => { turn++; urls.forEach(u => URL.revokeObjectURL(u)); done(out); }, { once: true }); sheet('#chooser', true);
    (async () => { for (let i = 0; i < blobs.length && me === turn; i++) try { if (!SMALL.has(blobs[i])) { const c = mini(i); SMALL.set(blobs[i], c && c.width ? await toBlob(c, .85) : await shrink(blobs[i], 300, .8)); } if (me !== turn) return; const u = URL.createObjectURL(SMALL.get(blobs[i])); urls.push(u); cells[i].firstChild.src = u; } catch { /* photo illisible */ } })();
  });
}

// Plusieurs photos ajoutées d'un coup : un seul article, ou plusieurs. Rend des listes de places, ou null si on ferme.
// Les photos restent dans l'ordre d'arrivée ; seul un toucher sépare deux articles, rien n'est deviné.
export function split(files) {
  return new Promise(done => {
    const me = ++turn, d = $('#splitter'), go = $('#spGo'), urls = []; let of = files.map(() => 0), aim = -1, out = null;
    const count = () => Math.max(...of) + 1;
    // numéros refaits dans l'ordre où les articles apparaissent ; l'article choisi le reste
    const tidy = () => { const m = new Map(); of.forEach(g => m.has(g) || m.set(g, m.size)); of = of.map(g => m.get(g)); aim = m.has(aim) ? m.get(aim) : -1; };
    const touch = i => {
      if (aim >= 0) of[i] = aim;
      else if (of.indexOf(of[i]) !== i) { const g = of[i], n = count(); of = of.map((v, k) => k >= i && v === g ? n : v); }
      else if (i) { const g = of[i], to = of[i - 1]; of = of.map(v => v === g ? to : v); }
      tidy(); paint();
    };
    const cells = files.map((_, i) => el('button', { class: 'cell', type: 'button', onclick: () => touch(i) }, el('img', { alt: '' }), el('b', {})));
    const paint = () => {
      const n = count(); cells.forEach((c, i) => { c.dataset.c = of[i] % 4; c.classList.toggle('first', of.indexOf(of[i]) === i); c.lastChild.textContent = of[i] + 1; c.setAttribute('aria-label', `Photo ${i + 1}, article ${of[i] + 1}`); });
      go.disabled = n < 2; go.textContent = n < 2 ? 'Touche le début du 2e article' : `Créer ${n} articles`; $('#spMove').hidden = n < 2;
      $('#spNums').replaceChildren(...Array.from({ length: n }, (_, g) => el('button', { class: 'chip', type: 'button', 'data-c': g % 4, 'aria-pressed': String(g === aim), 'aria-label': 'Ranger dans l\'article ' + (g + 1), onclick: () => { aim = aim === g ? -1 : g; paint(); } }, String(g + 1))));
      $('#spNote').textContent = aim < 0 ? 'Touche la première photo de chaque article. Touche-la encore pour annuler.' : `Touche les photos à mettre dans l'article ${aim + 1}. Touche encore le ${aim + 1} pour finir.`;
    };
    const step = sort => { $('#spAsk').hidden = sort; $('#spSort').hidden = !sort; };
    $('#spTitle').textContent = files.length + ' photos'; $('#spGrid').replaceChildren(...cells); step(false); paint();
    $('#spOne').onclick = () => { out = [files.map((_, i) => i)]; d.close(); }; $('#spMany').onclick = () => step(true);
    go.onclick = () => { out = Array.from({ length: count() }, (_, g) => of.flatMap((v, i) => v === g ? [i] : [])); d.close(); };
    $('#spShut').onclick = () => { if (count() < 2 || confirm('Abandonner ce tri ? Aucun article ne sera créé.')) d.close(); };
    d.oncancel = e => { e.preventDefault(); $('#spShut').click(); };
    d.addEventListener('close', () => { turn++; urls.forEach(u => URL.revokeObjectURL(u)); $('#spGrid').replaceChildren(); done(out); }, { once: true }); sheet('#splitter', true);
    (async () => { for (let i = 0; i < files.length && me === turn; i++) try { const b = await shrink(files[i], 300, .8); if (me !== turn) return; const u = URL.createObjectURL(b); urls.push(u); cells[i].firstChild.src = u; } catch { cells[i].classList.add('bad'); } })();
  });
}
