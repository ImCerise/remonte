// Apparences : couleurs dans app.css, ici le nom et les dessins de chacune. L'accueil et les écrans gardent la même disposition.
import { $, $$, el, icon, sheet } from './lib.js';
const ROOT = document.documentElement, KEY = 'remonte_theme';
// fly : petit dessin posé près des titres ; twig : décor des coins ; wear : vêtement du cadre, puis les trois du portant
const look = (id, name, file, bar, fly, twig, wear, corner = twig) => ({ id, name, file, bar, fly, twig, corner, wear: wear.split(' ').map(w => 'b-' + w) });
const LOOKS = [
  look('monstera', 'Monstera', 'plante', '#ffffff', 'b-fly', 'b-twig', 'robe robe robe haut'),
  look('galet', 'Galet', 'galet', '#eff0ee', 'b-none', 'b-twig', 'chemise tee jean haut'),
  look('denim', 'Denim', 'denim', '#edf1f7', 'b-rivet', 'b-stitch', 'veste tee jean chemise'),
  look('soleil', 'Années 70', '70', '#fcf3df', 'b-daisy', 'b-arcs', 'chemise tee jean veste'),
  look('minuit', 'Minuit', 'minuit', '#12172f', 'b-star', 'b-sky', 'veste chemise tee veste'),
  look('cosmos', 'Cosmos', 'cosmos', '#0e0d26', 'b-astro', 'b-planete', 'combi tee combi veste'),
  look('feu', 'Feu', 'feu', '#1d0b10', 'b-flamme', 'b-feux', 'veste tee jean chemise', 'b-braises'),
  look('eau', 'Eau', 'eau', '#eaf8f8', 'b-poisson', 'b-corail', 'marin tee jean marin', 'b-bulles'),
  look('terre', 'Terre', 'terre', '#f0f1e2', 'b-champi', 'b-twig', 'salop chemise tee salop'),
  look('air', 'Air', 'air', '#f0f8fe', 'b-ballon', 'b-nuage', 'veste tee haut chemise'),
];
const now = () => LOOKS.find(l => l.id === ROOT.dataset.theme) || LOOKS[0];
const point = (u, id) => u.setAttribute('href', '#' + id);
function dress() {
  const l = now(); $$('.fly use').forEach(u => point(u, l.fly)); $$('.twig use').forEach(u => point(u, l.twig)); $$('.deco > svg use').forEach(u => point(u, l.corner)); $$('[data-w]').forEach(u => point(u, l.wear[u.dataset.w]));
  $('meta[name=theme-color]').content = l.bar; $$('.look').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === l.id)));
}
export function init() {
  $('#lookList').append(...LOOKS.map(l => {
    const mini = el('span', { class: 'mini', 'data-theme': l.id, 'data-file': l.file }, el('i', {}), el('i', {}), el('i', {}), el('b', {}));
    return el('button', { class: 'look', type: 'button', 'data-id': l.id, onclick: () => { ROOT.dataset.theme = l.id; try { localStorage.setItem(KEY, l.id); } catch { /* choix gardé jusqu'à la fermeture */ } dress(); } }, el('span', { class: 'frame' }, mini, icon('check')), el('span', {}, l.name));
  }));
  $('#look').onclick = open; dress();
}
// aperçus légers, chargés à la première ouverture ; puis les grands fonds sont gardés un par un pour changer de style sans réseau
const hold = async l => { const f = `fond-${l.file}.jpg`; if (!await (await caches.open('remonte-fonds')).match(f, { ignoreSearch: true })) await (await fetch(f)).blob(); };
export const keepBack = () => hold(now()).catch(() => {}); // fond du style choisi, pour l'ouvrir sans réseau
let kept = false;
async function open() {
  sheet('#looks', true); $$('.mini').forEach(m => { m.style.backgroundImage = `url(mini-${m.dataset.file}.jpg)`; });
  const on = $('.look[aria-pressed=true]'); if (on) on.scrollIntoView({ block: 'nearest' });
  if (kept) return; kept = true;
  try { for (const l of LOOKS) await hold(l); } catch { kept = false; }
}
