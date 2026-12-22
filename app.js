import { $, $$, el, icon, go, onShow, listSeries, openSeries, nameSeries, dropSeries, share, toast, toCanvas, toBlob, canvas, pick, createSeries } from './lib.js';
import { detectViewerRect } from './crop.js';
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
  const all = await listSeries().catch(() => []), full = (s, fn) => async () => { try { const r = await openSeries(s.id); if (!r.blobs.length) throw 0; await fn(r); } catch { toast('Photos illisibles sur ce téléphone'); } };
  urls.forEach(URL.revokeObjectURL); urls = [];
  $('#serEmpty').hidden = all.length > 0;
  $('#serList').replaceChildren(...all.map(s => el('article', { class: 'serie' },
    el('button', { class: 'fan', 'aria-label': 'Voir les photos', onclick: full(s, r => { vue.view({ count: () => r.blobs.length, get: i => toCanvas(r.blobs[i], 2400) }); }) }, ...s.mini.map(b => el('img', { src: url(b), alt: '' }))),
    el('div', { class: 'meta' }, el('button', { class: 'name', 'aria-label': 'Renommer', onclick: async () => { const t = prompt('Nom de la série', s.name || ''); if (t !== null) { await nameSeries(s, t.trim()); drawSeries(); } } }, s.name || new Date(s.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), icon('pen')), el('span', {}, s.n + (s.n > 1 ? ' photos' : ' photo'))),
    el('div', { class: 'acts' },
      el('button', { class: 'round', 'aria-label': 'Recadrer', onclick: full(s, r => { crop.load(r.srcs || r.blobs, 'serie' + s.id, r.srcs ? null : s.id); }) }, icon('crop')),
      el('button', { class: 'round', 'aria-label': 'Mettre en décor', onclick: full(s, r => { decor.load(r.srcs || r.blobs, 'serie' + s.id, s.id); }) }, icon('decor')),
      el('button', { class: 'round', 'aria-label': 'Écrire l\'annonce', onclick: full(s, r => { ad.load(r.blobs, true); }) }, icon('annonce')),
      el('button', { class: 'round', 'aria-label': 'Partager', onclick: full(s, r => share(r.blobs, 'remonte_' + s.id)) }, icon('share')),
      el('button', { class: 'round soft', 'aria-label': 'Supprimer', onclick: async () => { if (confirm('Supprimer cette série ?')) { await dropSeries(s.id); drawSeries(); toast('Série supprimée'); } } }, icon('trash'))))));
  if (all.length) $('#serList').firstChild.after(plus);
}
onShow('series', drawSeries);
const plus = el('button', { id: 'serAdd' }, icon('plus'), el('span', {}, 'Nouvelle série')); // toujours juste sous la première série
// nouvelle série : on choisit les photos, les captures Vinted sont recadrées toutes seules
let adding = false;
const addSeries = () => adding || pick(true, async files => {
  adding = true; const out = [], label = plus.lastChild, was = label.textContent; let bad = 0;
  try {
    for (const f of files) {
      label.textContent = `Ajout ${out.length + bad + 1} sur ${files.length}`; $('#serEmpty span').textContent = label.textContent;
      try {
        const c = await toCanvas(f, 3000), r = detectViewerRect(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        if (r) { const o = canvas(r.w, r.h); o.getContext('2d').drawImage(c, -r.x, -r.y); out.push(await toBlob(o)); o.width = 0; } else out.push(await toBlob(c)); c.width = 0;
      } catch { bad++; }
    }
    if (out.length) await createSeries(out); await drawSeries(); scrollTo({ top: 0, behavior: 'smooth' });
    toast(bad ? (bad > 1 ? bad + ' images illisibles' : 'Une image illisible') : 'Série ajoutée');
  } catch { toast('Plus de place sur le téléphone : supprime une série', 5000); }
  adding = false; label.textContent = was; $('#serEmpty span').textContent = 'Créer ma première série';
});
plus.onclick = $('#serFirst').onclick = addSeries;
if (!matchMedia('(display-mode: standalone)').matches && !navigator.standalone) $('#install').hidden = false;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
// --- mise à jour : l'iPhone garde l'app ouverte en mémoire, on compare donc sa version à celle en ligne à chaque retour
const VERSION = '5';
let next = '';
const at = () => !$('#s-home').hidden && $('#viewer').hidden && $('#cropEditor').hidden && !$('dialog[open]') && !decor.working() && !adding;
const renew = () => { try { if (sessionStorage.remonte_maj === next) return; sessionStorage.remonte_maj = next; } catch { return; } location.reload(); };
async function check() {
  if (document.hidden) return;
  try { const t = await (await fetch('app.js?t=' + Date.now(), { cache: 'no-store' })).text(), v = (t.match(/const VERSION = '([^']+)'/) || [])[1]; if (!v || v === VERSION) return; next = v; $('#renew').hidden = false; if (at()) renew(); } catch { /* pas de réseau */ }
}
$('#version').textContent = 'Version ' + VERSION;
$('#renew').onclick = () => { if (decor.working()) return toast('Encore un instant, les photos se terminent'); try { delete sessionStorage.remonte_maj; } catch { /* rien */ } renew(); };
document.addEventListener('visibilitychange', check); addEventListener('pageshow', e => { if (e.persisted) check(); }); setTimeout(check, 3000);
go('home');
