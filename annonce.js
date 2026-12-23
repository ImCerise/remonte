/* global SYSTEM, STRICT, TPL_ONE, TPL_MULTI, BUILT, OLD_MIEN */
import { $, $$, el, icon, toast, pick, go, toCanvas, sheet, keep, drop, kept, onShow, saveAd, hear } from './lib.js';
import { DEFAULT, apiKey, model, hasKey, call } from './gemini.js';
import { chat } from './chat.js';
import { brief, fix, measures, advise, text as sizes } from './taille.js';
import { holes, fill, missing, warn, isMeasure } from './trous.js';
import * as mesures from './mesures.js';
import * as tag from './etiquette.js';
const LS = localStorage;
let photos = [], editing = null, working = false;

// --- photos
export const add = () => pick(true, f => load(f));
let turn = 0;
// série à laquelle appartient l'annonce ; `from` : onglet d'où viennent les photos tant qu'elles ne sont pas enregistrées
let serie = null, from = null, talk = null;
// swap : une série arrive, elle remplace les photos et l'annonce en cours ; id et ad : la série et son annonce déjà écrite
export async function load(files, swap, id, ad) {
  if (swap) {
    if (working) return toast('Encore un instant, l\'annonce s\'écrit');
    if (!serie && photos.length && (last || full()) && !confirm('Une annonce est déjà en cours. La remplacer par cette série ?')) return;
    await save(); turn++; reset(); serie = id || null; from = id ? null : swap;
    if (ad) { $('#info').value = ad.info || ''; putMes(ad.mes); if (ad.last) show({ ...ad.last, titre: ad.title, description: ad.body }, true, true); }
  }
  const me = turn, fresh = []; if (swap !== 'crop') go('annonce');
  for (const f of files) {
    if (photos.length >= 12) { toast('12 photos maximum'); break; }
    try { const url = (await toCanvas(f, 2000)).toDataURL('image/jpeg', .85); if (me !== turn) return; const p = { url, b64: url.split(',')[1] }; photos.push(p); fresh.push(p); }
    catch { toast('Image illisible'); }
  }
  draw(); if ($('#adOut').hidden === false) grow(); save(); if (!swap && !working) labels(fresh);
}
// l'annonce en cours reste là quand l'app se ferme
let last = null;
export const save = () => {
  if (!photos.length) return drop('ad');
  const ad = { info: $('#info').value, mes: $('#mes').value, title: $('#title').value, body: $('#body').value, last }; if (serie && (last || full())) saveAd(serie, ad).catch(() => {});
  return keep({ id: 'ad', kind: 'ad', ord: 0, photos: photos.map(p => p.url), ...ad, serie, from });
};
async function restore() {
  const [r] = await kept('ad'); if (!r || photos.length) return; photos = r.photos.map(url => ({ url, b64: url.split(',')[1] })); $('#info').value = r.info || ''; putMes(r.mes); serie = r.serie || null; from = r.from || null;
  if (r.last) { show({ ...r.last, titre: r.title, description: r.body }, true, true); } draw();
}
// texte modifié depuis la page de la série : l'onglet Annonce suit s'il montre la même
export function refresh(id, ad) { if (serie !== id) return; $('#title').value = ad.title; $('#body').value = ad.body; setBase(); save(); }
function draw() {
  $('#adEmpty').hidden = photos.length > 0; $('#adFull').hidden = !photos.length;
  const s = $('#adStrip'); s.textContent = '';
  photos.forEach((p, i) => s.append(el('div', { class: 'pic' }, el('img', { src: p.url, alt: '' }),
    el('button', { class: 'x', 'aria-label': 'Retirer', onclick: () => { photos.splice(i, 1); if (!photos.length) return reset(); draw(); save(); } }, icon('x')))));
  s.append(el('button', { class: 'more', 'aria-label': 'Ajouter des photos', onclick: add }, icon('plus')));
}
function reset() {
  serie = from = null; talk && talk.clear(); photos = []; ['#info', '#title', '#body'].forEach(i => { $(i).value = ''; }); putMes();
  $('#adErr').hidden = true; $('#adOut').hidden = true; $('#adGo').hidden = false; $$('#adFull details').forEach(d => { d.open = false; }); last = null; draw(); save(); scrollTo(0, 0);
}

// --- mesures : un seul texte, collé tel quel
const old = { bust: 'Aisselle à aisselle', len: 'Longueur totale', waist: 'Taille à plat', paid: 'Prix d\'achat' }; // cases de la version 13
let seen = new Set();
const mes = () => $('#mes').value.trim(), list = () => mesures.parse(mes()), note = () => { seen = new Set(list().map(mesures.id)); };
const putMes = v => { $('#mes').value = typeof v === 'string' ? v : Object.entries(v || {}).filter(q => q[1] && old[q[0]]).map(([k, x]) => `${old[k]} : ${x} ${k === 'paid' ? '€' : 'cm'}`).join('\n'); note(); hint(); };
const full = () => [mes(), $('#info').value.trim()].filter(Boolean).join('\n'), sized = () => [mesures.lines(list()), full()].filter(Boolean).join('\n');
function hint() {
  tall($('#mes')); const m = measures(sized()), p = $('#sizeHint'); p.hidden = !(m.bust || m.waist); if (p.hidden) return;
  p.replaceChildren(el('b', {}, 'Taille conseillée'), ...[['Femme', false], ['Homme', true]].map(([t, man]) => el('span', {}, `${t} : ${sizes(advise(m, { man }))}`)), ...(m.bust ? [el('i', {}, 'Coupe normale. L\'annonce s\'ajuste si la coupe est ample.')] : []));
}
const tall = t => { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight, 100) + 'px'; };
// mesures collées ou corrigées après coup : seules celles qui ont changé sont rangées dans l'annonce
function commit() {
  const news = list().filter(m => !seen.has(mesures.id(m))); note(); if (!news.length || !last || $('#adOut').hidden || working) return save();
  let t = $('#title').value, b = mesures.place($('#body').value, news); const m = measures(mesures.lines(news));
  if (m.bust || m.waist) {
    const s = /femme|homme|mixte/.test(last.public || 'femme') && advise(measures(sized()), { loose: last.coupe === 'ample', man: last.public === 'homme' });
    if (s) { t = fill(t, { conseillee: s.short }); b = fill(b, { conseillee: s.short }); } b = fix({ titre: t, description: b, public: last.public, coupe: last.coupe }, sized()).description;
  }
  $('#title').value = t; $('#body').value = b; setBase(); grow(); toast(news.length > 1 ? news.length + ' mesures ajoutées à l\'annonce' : 'Mesure ajoutée à l\'annonce'); return save();
}
// --- infos manquantes : le texte de départ garde ses trous, les cases les remplissent sans repasser par l'IA ; les mesures ont un seul carré
let base = { t: '', b: '' }, vals = {};
function setBase() {
  base = { t: $('#title').value, b: $('#body').value }; vals = {}; const all = missing({ title: base.t, body: base.b }), want = all.filter(h => !isMeasure(h)), cm = all.filter(isMeasure), box = $('#holeList'), have = $$('label', box); $('#holes').hidden = !all.length;
  if (cm.length) want.push({ key: 'mesures', label: 'Mesures (' + cm.map(h => h.label.toLowerCase()).join(', ') + ')', many: true });
  have.filter(l => !want.some(h => h.key === l.dataset.key)).forEach(l => l.remove()); // les cases qui restent ne bougent pas : on peut passer de l'une à l'autre
  for (const h of want) {
    const l = have.find(l => l.dataset.key === h.key); if (l) { l.firstChild.textContent = h.label; if (!h.many) l.lastChild.value = ''; continue; }
    const i = h.many ? el('textarea', { rows: '3', placeholder: 'Colle tes mesures ici', 'aria-label': h.label }) : el('input', { type: 'text', autocomplete: 'off', 'data-key': h.key, 'aria-label': h.label });
    if (h.many) { i.value = $('#mes').value; i.oninput = () => { $('#mes').value = i.value; hint(); }; i.onchange = commit; } else { i.oninput = () => { vals[h.key] = i.value; apply(); }; i.onchange = save; }
    const n = el('label', { 'data-key': h.key }, h.label, i), end = $('[data-key=mesures]', box); end && !h.many ? end.before(n) : box.append(n);
  }
  count();
}
const count = () => { const n = missing({ title: $('#title').value, body: $('#body').value }).length; $('#holeN').textContent = n || 'Complet'; $('#holes').classList.toggle('done', !n); };
function apply() { $('#title').value = fill(base.t, vals); $('#body').value = fill(base.b, vals); grow(); count(); }

// --- étiquettes : elles remplissent les cases encore vides, jamais une case déjà écrite
const boxes = () => $$('#holeList input').filter(i => !i.value.trim());
function useTags() {
  const e = last && last.etiquette || {}; let n = 0;
  for (const i of boxes()) { const v = tag.valueFor(e, i.dataset.key); if (v) { i.value = vals[i.dataset.key] = v; n++; } } if (n) apply(); return n;
}
function showTags() {
  const e = last && last.etiquette || {}, l = tag.lines(e), p = $('#tagRead'); p.hidden = !l.length;
  p.replaceChildren(el('b', {}, 'Lu sur les étiquettes'), ...l.map(([k, v]) => el('span', {}, `${k} : ${v}`)), ...(tag.doubt(e) ? [el('i', { class: 'bad' }, 'Les pourcentages ne font pas 100 : vérifie la composition.')] : []));
}
// photos ajoutées alors que l'annonce est déjà écrite
async function labels(list) {
  if (!list.length || !last || $('#adOut').hidden || !apiKey() || !boxes().some(i => tag.valueFor({ taille: 1, matiere: 1, marque: 1, pays: 1 }, i.dataset.key))) return;
  const me = turn, ad = last; toast('Lecture des étiquettes', 15000);
  try {
    const e = await tag.read(list); if (me !== turn) return; if (last !== ad) return toast('L\'annonce a été réécrite entre-temps', 4000);
    last.etiquette = { ...last.etiquette, ...e }; showTags(); const n = useTags(); await save(); toast(n ? n + (n > 1 ? ' cases remplies' : ' case remplie') + ' avec l\'étiquette' : Object.keys(e).length ? 'Étiquette lue, aucune case à remplir' : 'Aucune étiquette lisible sur ces photos', 4000);
  } catch (e) { if (me === turn) toast('Étiquettes non lues. ' + e.message, 5000); }
}

// --- modèles de description
const own = () => { try { return JSON.parse(LS.getItem('remonte_tpls') || '[]'); } catch { return []; } }, squash = t => t.replace(/\s+/g, '').toLowerCase();
const built = id => BUILT.find(b => b.id === id);
// modèles livrés (ou leur version modifiée) puis les tiens ; une copie identique d'un modèle livré n'est pas montrée deux fois
const tpls = () => { const a = own(); return [...BUILT.map(b => a.find(t => t.id === b.id) || b), ...a.filter(t => !built(t.id) && !BUILT.some(b => squash(b.text) === squash(t.text)))]; };
const saveTpls = a => LS.setItem('remonte_tpls', JSON.stringify(a));
const mix = () => tpls().filter(t => t.id !== 'sobre' && t.id !== 'phrases'); // choix automatique : ton modèle et ceux que tu as créés
const picked = () => { const v = LS.getItem('remonte_tpl_sel') || 'mien'; return v === 'none' || v === 'all' && mix().length > 1 || tpls().some(t => t.id === v) ? v : 'mien'; };
function drawTpl() {
  const a = tpls(), cur = picked(), box = $('#tpls'); box.textContent = '';
  const chip = (v, t) => box.append(el('button', { class: 'chip', 'aria-pressed': String(v === cur), onclick: () => { LS.setItem('remonte_tpl_sel', v); drawTpl(); } }, t));
  a.forEach(t => chip(t.id, t.name)); if (mix().length > 1) chip('all', 'Auto'); chip('none', 'Style libre');
  box.append(el('button', { class: 'chip plus', onclick: () => openTpl(null) }, icon('plus'), 'Nouveau'));
  $('#tplEdit').hidden = !a.some(t => t.id === cur);
}
function openTpl(id) {
  const t = tpls().find(t => t.id === id); editing = t ? id : null;
  $('#tplName').value = t ? t.name : ''; $('#tplText').value = t ? t.text : ''; $('#tplDel').hidden = !t || !!built(id) && !own().some(o => o.id === id); $('#tplDel').textContent = built(id) ? 'Revenir au modèle de départ' : 'Supprimer'; sheet('#tplSheet', true);
}
function tplBlock() {
  const v = picked(), a = tpls(), use = v === 'all' ? mix() : a.filter(t => t.id === v); if (!use.length) return '';
  return '\n\nMODÈLE' + (use.length > 1 ? 'S' : '') + ' DE LA VENDEUSE :\n' + use.map(t => '--- ' + t.name + ' ---\n' + t.text).join('\n\n') + '\n--- fin du modèle ---\n' + (use.length > 1 ? TPL_MULTI : TPL_ONE);
}

// --- rédaction
const PRICE = "\n\nPRIX : propose en plus une fourchette de prix de vente Vinted en euros (prix minimum, prix maximum, prix conseillé) et une raison courte, à partir du type d'article, de la marque si connue, de l'état visible et des prix fournis. Tu n'as pas accès aux prix actuels du marché : reste prudent, ne présente jamais un chiffre comme venant d'une source, et si les infos sont insuffisantes donne une fourchette large en le disant dans la raison. Ne mets pas le prix dans la description.";
async function write() {
  if (working) return;
  if (!hasKey('écrire l\'annonce')) return;
  let late = []; working = true; $('#adErr').hidden = true; $$('.write').forEach(b => { b.disabled = true; b.classList.add('busy'); });
  try {
    const sent = [...photos], info = sized(), given = list(), tpl = tplBlock(), price = true, S = { type: 'STRING' }, A = { type: 'ARRAY', items: S }, num = { type: 'NUMBER' };
    const parts = photos.map(p => ({ inlineData: { mimeType: 'image/jpeg', data: p.b64 } }));
    parts.push({ text: `Infos de la vendeuse, en vrac (marque, taille, mesures, matière, défauts connus, prix d'achat ou prix vus) : ${full() || 'aucune'}\n${given.length ? `Mesures relevées, à reprendre toutes, une par ligne à l'endroit prévu pour les mesures, même si le modèle en montre moins, avec leur nom et leur valeur exacte :\n${mesures.lines(given)}\n` : ''}Un défaut cité ici doit figurer dans l'annonce. Un prix cité ici sert uniquement à estimer le prix de vente : ne l'écris jamais dans le titre ni la description.\n${tpl ? '' : 'Ton : chaleureux et vendeur, sauf si la vendeuse en demande un autre.\n'}Rédige l'annonce.` + brief(info) + tag.USE + (price ? PRICE : '') + tpl });
    let o = await call({ system: tpl ? STRICT : SYSTEM, parts, max: 8000, temperature: tpl ? .2 : .7,
      props: { prix: { type: 'OBJECT', properties: { min: num, max: num, conseille: num, raison: S } }, public: { type: 'STRING', enum: ['femme', 'homme', 'mixte', 'enfant', 'objet'] }, coupe: { type: 'STRING', enum: ['normale', 'ample', 'sans objet'] }, etiquette: tag.SHAPE, titre: S, description: S, defauts: A, a_verifier: A }, required: ['etiquette', 'public', 'coupe', 'titre', 'description', 'defauts', 'a_verifier'] });
    seen = new Set(given.map(mesures.id)); o.etiquette = tag.clean(o.etiquette); o = fix(o, info); o.description = mesures.place(o.description, given); show(o, price); useTags(); save(); late = photos.filter(p => !sent.includes(p));
  } catch (e) { $('#adErr').textContent = e.message; $('#adErr').hidden = false; }
  working = false; $$('.write').forEach(b => { b.disabled = false; b.classList.remove('busy'); });
  if (last) commit(); labels(late);
}
function show(o, price, quiet) {
  last = { prix: o.prix, defauts: o.defauts, a_verifier: o.a_verifier, public: o.public, coupe: o.coupe, etiquette: o.etiquette }; showTags();
  $('#title').value = o.titre || ''; $('#body').value = o.description || ''; $('#adOut').hidden = false; $('#adGo').hidden = true; setBase(); grow();
  const p = price && o.prix; $('#price').hidden = !(p && (p.conseille || p.min || p.max));
  if (p) { $('#priceMain').textContent = (p.conseille || p.max || p.min) + ' €'; $('#priceRange').textContent = p.min && p.max ? `entre ${p.min} et ${p.max} €` : ''; $('#priceWhy').textContent = (p.raison || '') + ' Estimation sans accès aux prix réels : compare sur Vinted.'; }
  const list = (id, a) => { $(id).hidden = !(a && a.length); $(id + ' ul').replaceChildren(...(a || []).map(t => el('li', {}, t))); $(id + ' b').textContent = (a || []).length; };
  list('#flawList', o.defauts); list('#checkList', o.a_verifier);
  if (quiet) return; save(); $('#adOut').scrollIntoView({ behavior: 'smooth' });
}
const grow = () => { const b = $('#body'); b.style.height = 'auto'; b.style.height = Math.max(b.scrollHeight, 40) + 4 + 'px'; };

// --- chat : la vendeuse demande une réécriture, seul ce qu'elle demande change
const EDIT = `Tu modifies une annonce Vinted déjà écrite, à la demande de la vendeuse.
- Applique uniquement sa demande. Garde mot pour mot le reste, ainsi que la mise en page, les puces et les retours à la ligne.
- N'invente jamais un fait : marque, matière, mesure, état, authenticité. Si la demande en exige un que tu n'as pas, laisse le texte et pose la question dans reponse.
- Ne retire ni n'adoucis jamais un défaut signalé. S'il faut le faire pour répondre à la demande, refuse et dis pourquoi dans reponse.
- N'écris pas de prix dans le titre ni la description.
- Si la vendeuse pose seulement une question, réponds dans reponse et rends titre et description inchangés.
- reponse : une ou deux phrases simples, en tutoyant, qui disent ce qui a changé.`;
async function rewrite(text, past) {
  if (working) throw new Error('Encore un instant, l\'annonce s\'écrit');
  const me = turn, t0 = $('#title').value, b0 = $('#body').value, S = { type: 'STRING' }, d = last && last.defauts || [];
  const o = await call({ system: EDIT, temperature: .3, max: 5000, props: { reponse: S, titre: S, description: S }, required: ['reponse', 'titre', 'description'], parts: [...photos.slice(0, 4).map(p => ({ inlineData: { mimeType: 'image/jpeg', data: p.b64 } })),
    { text: `Infos de la vendeuse : ${full() || 'aucune'}\nLu sur les étiquettes : ${tag.lines(last && last.etiquette || {}).map(l => l.join(' : ')).join(' ; ') || 'rien'}\nDéfauts signalés : ${d.length ? d.join(' ; ') : 'aucun'}\nTitre actuel : ${t0}\nDescription actuelle :\n${b0}\n--- fin de la description ---\nÉchanges précédents : ${JSON.stringify(past)}\nDemande : ${text}` }] });
  if (me !== turn || !photos.length) throw new Error('L\'annonce a changé entre-temps, redemande.');
  if ($('#title').value !== t0 || $('#body').value !== b0) throw new Error('Tu as modifié le texte pendant ma réponse, je n\'y ai pas touché. Redemande.');
  const put = (t, b) => { $('#title').value = t; $('#body').value = b; setBase(); grow(); return save(); }, t1 = (o.titre || '').trim() || t0, b1 = (o.description || '').trim() || b0, same = t1 === t0 && b1 === b0.trim();
  if (!same) await put(t1, b1); return { text: o.reponse || (same ? 'Je n\'ai rien changé.' : 'C\'est fait.'), undo: same ? null : () => { if (me !== turn) throw new Error('Cette annonce n\'est plus ouverte.'); return put(t0, b0); } };
}

export function init() {
  talk = chat($('#adChat'), { title: 'Modifier le texte', hint: 'Plus court, sans emoji…', send: rewrite });
  hear('serie', e => { if (!serie && from === e.from && photos.length) { serie = e.id; from = null; save(); } }); hear('detache', e => { if (from === e.from) from = null; });
  $('#adAdd').onclick = add; $('#adReset').onclick = $('#adNew').onclick = reset; $$('.write').forEach(b => { b.onclick = write; }); $('#body').oninput = () => { grow(); setBase(); }; $('#title').oninput = setBase; $('#mes').oninput = () => { hint(); const o = $('#holeList textarea'); if (o) o.value = $('#mes').value; }; $('#mes').onchange = commit; hint(); ['#info', '#title', '#body'].forEach(i => $(i).addEventListener('change', save)); onShow('annonce', () => { grow(); hint(); });
  $$('[data-copy]').forEach(b => { b.onclick = async () => { const f = $(b.dataset.copy); try { await navigator.clipboard.writeText(f.value); const m = holes(f.value); m.length ? toast(warn(m), 5000) : toast('Copié'); } catch { f.focus(); f.select(); toast('Texte sélectionné : touche Copier'); } }; });
  $('#tplEdit').onclick = () => openTpl(picked());
  $('#tplSave').onclick = () => {
    const name = $('#tplName').value.trim(), text = $('#tplText').value.trim(); if (!name || !text) { toast('Il faut un nom et un texte'); return; }
    const a = own(), t = a.find(t => t.id === editing), id = editing || Date.now().toString(36); t ? Object.assign(t, { name, text }) : a.push({ id, name, text });
    saveTpls(a); LS.setItem('remonte_tpl_sel', id); sheet('#tplSheet', false); drawTpl(); toast('Modèle enregistré');
  };
  $('#tplDel').onclick = () => { const b = built(editing); if (!confirm(b ? 'Remettre le texte de départ ?' : 'Supprimer ce modèle ?')) return; saveTpls(own().filter(t => t.id !== editing)); if (!b) LS.setItem('remonte_tpl_sel', 'mien'); sheet('#tplSheet', false); drawTpl(); toast(b ? 'Modèle de départ remis' : 'Modèle supprimé'); };
  $('#key').value = apiKey(); $('#model').value = model();
  $('#setSave').onclick = () => { LS.setItem('remonte_key', $('#key').value.trim()); LS.setItem('remonte_model', $('#model').value.trim() || DEFAULT); sheet('#settings', false); toast('Réglages enregistrés'); };
  $('#setCopy').onclick = async () => {
    const txt = TAG + JSON.stringify({ key: apiKey(), model: model(), sel: picked(), tpls: own() });
    try { await navigator.clipboard.writeText(txt); toast('Clé et modèles copiés'); } catch { prompt('Copie tout ce texte', txt); }
  };
  $('#setPaste').onclick = async () => {
    let txt; try { txt = await navigator.clipboard.readText(); } catch { txt = prompt('Colle ici les réglages copiés'); }
    if (txt == null) return;
    let o; try { if (!txt.trim().startsWith(TAG)) throw 0; o = JSON.parse(txt.trim().slice(TAG.length)); } catch { toast('Touche d\'abord Copier dans l\'autre app'); return; }
    const mine = own(), got = (Array.isArray(o.tpls) ? o.tpls : []).filter(t => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.text === 'string');
    saveTpls([...mine.filter(t => !got.some(g => g.id === t.id)), ...got.map(({ id, name, text }) => ({ id, name, text }))]);
    if (typeof o.key === 'string' && o.key) LS.setItem('remonte_key', o.key);
    if (typeof o.model === 'string' && o.model) LS.setItem('remonte_model', o.model);
    if (typeof o.sel === 'string') LS.setItem('remonte_tpl_sel', o.sel);
    $('#key').value = apiKey(); $('#model').value = model(); drawTpl(); toast(got.length > 1 ? got.length + ' modèles et ta clé récupérés' : 'Réglages récupérés');
  };
  if (!LS.getItem('remonte_tpl_v1')) { if (LS.getItem('remonte_tpl_sel') === 'none') LS.removeItem('remonte_tpl_sel'); LS.setItem('remonte_tpl_v1', '1'); } // une seule fois : ton modèle devient le choix de départ
  if (own().some(t => squash(t.text) === squash(OLD_MIEN))) { const gone = own().filter(t => squash(t.text) === squash(OLD_MIEN)).map(t => t.id); saveTpls(own().filter(t => !gone.includes(t.id))); if (gone.includes(LS.getItem('remonte_tpl_sel'))) LS.setItem('remonte_tpl_sel', 'mien'); }
  drawTpl(); restore();
}
const TAG = 'REMONTE1:';
export const openSettings = () => { $('#key').value = apiKey(); $('#model').value = model(); sheet('#settings', true); };
