import { $, $$, el, icon, go, onShow, listSeries, openSeries, nameSeries, dropSeries, seriesCard, titleOf, saveAd, share, toast, toCanvas, toBlob, canvas, pick, createSeries, reorder, setPublished, leaveDecor, shrink, setOff, patchSeries, hear } from './lib.js';
import { missing, holes, warn, plain } from './trous.js';
import * as backup from './sauvegarde.js';
import { detectViewerRect } from './crop.js';
import * as vue from './vue.js';
import * as crop from './recadrer.js';
import * as ad from './annonce.js';
import { choose } from './choisir.js';

vue.init();
ad.init(crop.init({ toAd: ad.open })); hear('open', id => openOne(id));
$$('[data-go]').forEach(b => { b.addEventListener('click', () => go(b.dataset.go)); });
$('#gear').onclick = ad.openSettings;
$$('dialog').forEach(d => {
  d.addEventListener('close', () => document.documentElement.classList.remove('lock'));
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('.shut')) d.close(); });
});

// --- séries enregistrées
let urls = [];
const url = b => { const u = URL.createObjectURL(b); urls.push(u); return u; };
const full = (s, fn) => async () => { try { const r = await openSeries(s.id); if (!r.blobs.length) throw 0; await fn(r); } catch { toast('Photos illisibles sur ce téléphone'); } };
const day = s => new Date(s.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), many = n => n + (n > 1 ? ' photos' : ' photo');
// on choisit d'abord les photos ; le dernier choix de cette série est proposé
const send = (s, title, action, fn, max) => full(s, async r => {
  const c = await seriesCard(s.id), off = new Set(c && c.off || []), at = r.blobs.length > 1 ? await choose({ title, action, max, blobs: r.blobs, on: i => !off.has(r.ids[i]) }) : [0]; if (!at) return;
  if (r.blobs.length > 1) setOff(s.id, r.ids.filter((_, i) => !at.includes(i))); await fn(r, at);
});
const toCrop = s => send(s, 'Vers Recadrer', 'Envoyer', (r, at) => crop.open(s.id, r, at)), toText = s => send(s, 'Vers Annonce', 'Envoyer', (r, at) => ad.open(s.id, at.map(i => r.blobs[i]), at.map(i => r.ids[i])), 12);
const toShare = s => send(s, 'Partager', 'Partager', (r, at) => share(at.map(i => r.blobs[i]), 'remonte_' + s.id));
// où en est l'article : à finir tant que l'annonce manque ou a des trous
const step = s => s.pub ? 'pub' : s.ad && s.ad.last && !missing(s.ad).length ? 'ready' : 'todo', NAMES = { all: 'Tous', todo: 'À finir', ready: 'Prêts', pub: 'Publiés' };
function state(s) {
  const n = s.ad && s.ad.last ? missing(s.ad).length : 0, tag = (ok, t) => el('span', { class: ok ? 'ok' : '' }, ok ? icon('check') : null, t);
  return el('div', { class: 'state' }, s.todo ? tag(false, s.todo + ' à cadrer') : null, tag(s.ad && s.ad.last && !n, !(s.ad && s.ad.last) ? 'Annonce à écrire' : n ? n + (n > 1 ? ' infos à compléter' : ' info à compléter') : 'Annonce'), s.pub ? tag(true, 'Publié') : null);
}
let shown = 'all';
function sift() {
  const cards = $$('#serList .serie'), words = plain($('#serFind').value).split(/\s+/).filter(Boolean), num = k => cards.filter(c => k === 'all' || c.dataset.step === k).length;
  $('#serTabs').replaceChildren(...Object.entries(NAMES).map(([k, t]) => el('button', { class: 'chip', 'aria-pressed': String(k === shown), onclick: () => { shown = k; sift(); } }, t + ' ' + num(k))));
  let n = 0; cards.forEach(c => { c.hidden = !(shown === 'all' || c.dataset.step === shown) || !words.every(w => c.dataset.text.includes(w)); n += !c.hidden; }); $('#serNone').hidden = n > 0 || !cards.length;
}
$('#serFind').oninput = sift;
const openBackup = backup.init(() => { if (!$('#s-series').hidden) drawSeries(); }); $('#serSave').onclick = openBackup;
async function drawSeries() {
  await Promise.all([ad.flush(), crop.flush()]); const all = await listSeries().catch(() => []);
  urls.forEach(URL.revokeObjectURL); urls = [];
  $('#serEmpty').hidden = all.length > 0;
  $('#serSave').textContent = all.length ? 'Sauvegarder mes articles' : 'Rouvrir une sauvegarde'; $('#serTools').hidden = !all.length; $('#serTools').before(...(all.length ? [plus] : [])); if (!all.length) plus.remove();
  $('#serList').replaceChildren(...all.map(s => el('article', { class: 'serie', 'data-step': step(s), 'data-text': plain(titleOf(s) + ' ' + (s.ad && s.ad.last ? s.ad.body : '')) },
    el('button', { class: 'fan', 'aria-label': 'Ouvrir ' + titleOf(s), onclick: () => openOne(s.id) }, ...s.mini.map(b => el('img', { src: url(b), alt: '' }))),
    el('div', { class: 'meta' }, el('button', { class: 'name', onclick: () => openOne(s.id) }, el('span', {}, titleOf(s))), el('span', {}, many(s.n))), state(s),
    el('div', { class: 'acts' },
      el('button', { class: 'round', 'aria-label': 'Recadrer', onclick: toCrop(s) }, icon('crop')),
      el('button', { class: 'round', 'aria-label': 'Écrire l\'annonce', onclick: toText(s) }, icon('annonce')),
      el('button', { class: 'round', 'aria-label': 'Partager', onclick: toShare(s) }, icon('share')),
      el('button', { class: 'round soft', 'aria-label': 'Supprimer', onclick: () => erase(s) }, icon('trash')))))); sift();
}
async function erase(s) { if (!confirm('Supprimer cet article ? Ses photos et son annonce seront effacées.')) return false; await dropSeries(s.id); go('series'); toast('Article supprimé'); return true; }
onShow('series', drawSeries);
// accueil : dernier article touché
let lastUrl = '';
async function drawLast() {
  await Promise.all([ad.flush(), crop.flush()]).catch(() => {}); const s = (await listSeries().catch(() => [])).find(s => !s.pub), b = $('#homeLast'); b.hidden = !s; URL.revokeObjectURL(lastUrl); if (!s) return;
  lastUrl = s.mini[0] ? URL.createObjectURL(s.mini[0]) : ''; b.replaceChildren(el('img', { src: lastUrl, alt: '' }), el('div', {}, el('em', {}, 'Reprendre'), el('b', {}, titleOf(s))), icon('chev')); b.onclick = () => openOne(s.id);
}
onShow('home', drawLast);
const plus = el('button', { id: 'serAdd' }, icon('plus'), el('span', {}, 'Nouvel article')); // toujours en haut de la page

// --- page d'une série : un volet par onglet
// vignettes faites une par une : affichées en taille réelle, dix photos suffisent à faire fermer l'app
const SMALL = new WeakMap(), soft = b => { const i = el('img', { alt: '' }); i.photo = b; return i; };
async function fillPics(me) {
  for (const i of $$('#one img')) { if (me !== oneTurn) return; if (i.src || !i.photo) continue; const d = i.closest('details'); if (d && !d.open) { d.addEventListener('toggle', () => fillPics(me), { once: true }); continue; } try { if (!SMALL.has(i.photo)) SMALL.set(i.photo, await shrink(i.photo, 640, .82)); if (me === oneTurn) i.src = url(SMALL.get(i.photo)); } catch { /* photo illisible */ } }
}
let oneTurn = 0;
async function openOne(id) {
  const me = ++oneTurn; await Promise.all([ad.flush(), crop.flush()]); const s = await seriesCard(id); let r; try { r = await openSeries(id); if (!s || !r.blobs.length) throw 0; } catch { return toast('Photos illisibles sur ce téléphone'); } if (me !== oneTurn) return;
  go('serie'); urls.forEach(URL.revokeObjectURL); urls = [];
  const name = $('#oneName'); name.replaceChildren(titleOf(s), icon('pen')); name.onclick = async () => { const t = prompt('Nom de l\'article', s.name || ''); if (t !== null) { await nameSeries(id, t.trim()); openOne(id); } };
  $('#oneDel').onclick = () => erase(s);
  const fold = (ic, t, open, info, ...kids) => { const d = el('details', { class: 'fold' }, el('summary', {}, icon(ic), t, info ? el('em', {}, info) : null, icon('chev')), ...kids); d.open = open; return d; };
  const pics = list => el('div', { class: 'grid' }, ...list.map((b, i) => el('div', { class: 'pic' }, el('button', { class: 'open', 'aria-label': 'Voir la photo ' + (i + 1), onclick: () => vue.view({ at: i, count: () => list.length, get: k => toCanvas(list[k], 2400) }) }, soft(b)))));
  const main = (t, f, c = 'main wide') => el('button', { class: c, onclick: f }, t), a = s.ad && s.ad.last ? s.ad : null; let text;
  if (a) {
    const T = el('textarea', { rows: '2', 'aria-label': 'Titre' }), B = el('textarea', { 'aria-label': 'Description' }); T.value = a.title || ''; B.value = a.body || '';
    const size = () => { B.style.height = 'auto'; B.style.height = B.scrollHeight + 4 + 'px'; }, copy = f => el('button', { class: 'round', 'aria-label': 'Copier ' + (f === T ? 'le titre' : 'la description'), onclick: async () => { try { await navigator.clipboard.writeText(f.value); const m = holes(f.value); m.length ? toast(warn(m), 5000) : toast('Copié'); } catch { f.focus(); f.select(); toast('Texte sélectionné : touche Copier'); } } }, icon('copy'));
    B.oninput = size; T.onchange = B.onchange = async () => { a.title = T.value; a.body = B.value; ad.refresh(id, a); await saveAd(id, a); const c = await seriesCard(id); if (c && me === oneTurn) { s.name = c.name; name.replaceChildren(titleOf(c), icon('pen')); } };
    text = fold('annonce', 'Description', true, '', el('div', { class: 'ph' }, el('h2', {}, 'Titre'), copy(T)), T, el('div', { class: 'ph' }, el('h2', {}, 'Texte'), copy(B)), B, el('div', { class: 'pair' }, main('Modifier dans Annonce', toText(s)))); text.ontoggle = size; requestAnimationFrame(size);
  } else text = fold('annonce', 'Description', true, 'À écrire', el('p', {}, 'Cet article n\'a pas encore de description. Son titre donnera aussi son nom à l\'article.'), main('Créer la description', toText(s)));
  const shots = el('div', {}, pics(r.blobs));
  const thin = async () => { const at = await choose({ title: 'Supprimer des photos', action: 'Supprimer', blobs: r.blobs, on: () => false, max: r.blobs.length - 1, danger: true }); if (!at) return; const del = at.map(i => r.ids[i]); await patchSeries(id, { del }); crop.forget(del); ad.drop(del); await openOne(id); toast(at.length > 1 ? at.length + ' photos supprimées' : 'Photo supprimée'); };
  // nouvel ordre : on touche les photos l'une après l'autre, celles qu'on ne touche pas suivent
  const sort = () => {
    const order = [], pair = shots.nextSibling, done = main('Valider', async () => { done.disabled = true; try { await reorder(id, [...order, ...r.blobs.keys()].filter((v, i, a) => a.indexOf(v) === i)); await openOne(id); toast('Ordre enregistré'); } catch { done.disabled = false; toast('Ordre non enregistré'); } });
    const cells = r.blobs.map((b, i) => { const n = el('b', { class: 'rank' }), c = el('button', { class: 'open', 'aria-label': 'Photo ' + (i + 1), onclick: () => { const k = order.indexOf(i); k < 0 ? order.push(i) : order.splice(k, 1); paint(); } }, soft(b), n); return el('div', { class: 'pic' }, c); });
    const paint = () => { cells.forEach((c, i) => { const k = order.indexOf(i); $('.rank', c).textContent = k < 0 ? '' : k + 1; c.firstChild.setAttribute('aria-pressed', String(k >= 0)); }); done.disabled = !order.length; };
    shots.replaceChildren(el('p', {}, 'Touche les photos dans l\'ordre voulu. La première sera la couverture.'), el('div', { class: 'grid' }, ...cells)); pair.replaceChildren(main('Annuler', () => openOne(id), 'second'), done); done.className = 'main'; paint(); fillPics(me);
  };
  $('#one').replaceChildren(...[el('div', { class: 'where' }, state(s), main(s.pub ? 'Annuler « publié »' : 'Marquer comme publié', async () => { await setPublished(id, !s.pub); await openOne(id); }, 'chip')), fold('photo', 'Photos', true, many(r.blobs.length), shots, el('div', { class: 'pair' }, main('Partager', toShare(s), 'second'), r.blobs.length > 1 ? main('Changer l\'ordre', sort, 'second') : null), r.blobs.length > 1 ? el('button', { class: 'text center', onclick: thin }, 'Supprimer des photos') : null), text,
    r.srcs ? fold('photo', 'Photos d\'origine', false, '', pics(r.srcs), main('Partager', () => share(r.srcs, 'origine_' + id), 'second wide')) : null,
    fold('crop', 'Recadrer', false, '', el('p', {}, 'Ajuste le cadre des photos de cet article.'), main('Recadrer', toCrop(s))), el('p', { class: 'hint' }, 'Créé le ' + day(s))].filter(Boolean)); fillPics(me);
}
$('#oneBack').onclick = () => go('series');
// nouvelle série : on choisit les photos, les captures Vinted sont recadrées toutes seules
let adding = false;
const addSeries = () => adding || pick(true, async files => {
  adding = true; const out = [], label = plus.lastChild, was = label.textContent; let bad = 0;
  try {
    for (const f of files) {
      label.textContent = `Ajout ${out.length + bad + 1} sur ${files.length}`; $('#serEmpty span').textContent = label.textContent;
      try {
        const c = await toCanvas(f, 3000), r = detectViewerRect(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        if (r) { const o = canvas(r.w, r.h); o.getContext('2d').drawImage(c, -r.x, -r.y); out.push({ blob: await toBlob(o), crop: { f: await toBlob(c), rect: r, check: false } }); o.width = 0; } else out.push({ blob: await toBlob(c) }); c.width = 0;
      } catch { bad++; }
    }
    if (out.length) await createSeries(out); await drawSeries(); scrollTo({ top: 0, behavior: 'smooth' });
    toast(bad ? (bad > 1 ? bad + ' images illisibles' : 'Une image illisible') : 'Article ajouté');
  } catch { toast('Plus de place sur le téléphone : supprime un article', 5000); }
  adding = false; label.textContent = was; $('#serEmpty span').textContent = 'Ajouter mon premier article';
});
plus.onclick = $('#serFirst').onclick = addSeries;
if (!matchMedia('(display-mode: standalone)').matches && !navigator.standalone) $('#install').hidden = false;
leaveDecor().then(n => { if (n && !$('#s-series').hidden) drawSeries(); }).catch(() => {}); // rien n'est retiré si la série n'a pas pu être écrite
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
// --- mise à jour : l'iPhone garde l'app ouverte en mémoire, on compare donc sa version à celle en ligne à chaque retour
const VERSION = '15';
let next = '';
const at = () => !$('#s-home').hidden && $('#viewer').hidden && $('#cropEditor').hidden && !$('dialog[open]') && !ad.busy() && !adding;
const renew = () => { try { if (sessionStorage.remonte_maj === next) return; sessionStorage.remonte_maj = next; } catch { return; } location.reload(); };
async function check() {
  if (document.hidden) return;
  try { const t = await (await fetch('app.js?t=' + Date.now(), { cache: 'no-store' })).text(), v = (t.match(/const VERSION = '([^']+)'/) || [])[1]; if (!v || v === VERSION) return; next = v; $('#renew').hidden = false; if (at()) renew(); } catch { /* pas de réseau */ }
}
$('#version').textContent = 'Version ' + VERSION;
$('#renew').onclick = () => { if (ad.busy()) return toast('Encore un instant, l\'annonce s\'écrit'); try { delete sessionStorage.remonte_maj; } catch { /* rien */ } renew(); };
document.addEventListener('visibilitychange', check); addEventListener('pageshow', e => { if (e.persisted) check(); }); setTimeout(check, 3000);
go('home');
