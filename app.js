import { $, $$, el, icon, go, onShow, series, share, toast, toCanvas } from './lib.js';
import * as vue from './vue.js';
import * as crop from './recadrer.js';
import * as decor from './decor.js';
import * as ad from './annonce.js';

vue.init();
crop.init({ toDecor: decor.load, toAd: ad.load });
decor.init({ toAd: ad.load });
ad.init();
$$('[data-go]').forEach(b => { b.addEventListener('click', () => go(b.dataset.go)); });
$('#gear').onclick = ad.openSettings;
$$('dialog').forEach(d => {
  d.addEventListener('close', () => document.documentElement.classList.remove('lock'));
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('.shut')) d.close(); });
});

// --- séries enregistrées
let urls = [];
const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
async function drawSeries() {
  const all = (await series.all().catch(() => [])).sort((a, b) => b.date - a.date);
  urls.forEach(URL.revokeObjectURL); urls = [];
  $('#serEmpty').hidden = all.length > 0;
  $('#serList').replaceChildren(...all.map(s => el('article', { class: 'serie' },
    el('button', { class: 'fan', 'aria-label': 'Voir les photos', onclick: () => vue.view({ count: () => s.blobs.length, get: i => toCanvas(s.blobs[i], 2400) }) }, ...s.blobs.slice(0, 3).map(b => el('img', { src: url(b), alt: '' }))),
    el('div', { class: 'meta' }, el('button', { class: 'name', 'aria-label': 'Renommer', onclick: async () => { const t = prompt('Nom de la série', s.name || ''); if (t !== null) { await series.put({ ...s, name: t.trim() }); drawSeries(); } } }, s.name || new Date(s.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), icon('pen')), el('span', {}, s.blobs.length + (s.blobs.length > 1 ? ' photos' : ' photo'))),
    el('div', { class: 'acts' },
      el('button', { class: 'round', 'aria-label': 'Mettre en décor', onclick: () => decor.load(s.srcs || s.blobs) }, icon('decor')),
      el('button', { class: 'round', 'aria-label': 'Écrire l\'annonce', onclick: () => ad.load(s.blobs) }, icon('annonce')),
      el('button', { class: 'round', 'aria-label': 'Partager', onclick: () => share(s.blobs, 'remonte_' + s.id) }, icon('share')),
      el('button', { class: 'round soft', 'aria-label': 'Supprimer', onclick: async () => { if (confirm('Supprimer cette série ?')) { await series.del(s.id); drawSeries(); toast('Série supprimée'); } } }, icon('trash'))))));
}
onShow('series', drawSeries);
if (!matchMedia('(display-mode: standalone)').matches && !navigator.standalone) $('#install').hidden = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
go('home');
