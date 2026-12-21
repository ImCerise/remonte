const $ = s => document.querySelector(s);
$('#model').value = localStorage.getItem('remonte_model') || 'gemini-3.5-flash-lite';
const photos = []; // {url, b64}

const toast = (m, ms = 2600) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), ms); };

// --- clé API
$('#key').value = localStorage.getItem('remonte_key') || '';
$('#saveKey').onclick = () => { localStorage.setItem('remonte_key', $('#key').value.trim()); localStorage.setItem('remonte_model', $('#model').value.trim() || 'gemini-3.5-flash-lite'); toast('Clé enregistrée'); refresh(); };
$('#delKey').onclick = () => { localStorage.removeItem('remonte_key'); $('#key').value = ''; toast('Clé effacée'); refresh(); };
const apiKey = () => (localStorage.getItem('remonte_key') || '').trim();
const refresh = () => { $('#go').disabled = !(photos.length && apiKey()); };
// --- nouvelle annonce / réglages repliés
function newAd() {
  photos.length = 0; drawThumbs();
  ['#info', '#flaws', '#priceInfo', '#title', '#body'].forEach(s => { $(s).value = ''; });
  $('#err').textContent = ''; $('#priceBox').textContent = ''; $('#flawBox').textContent = ''; $('#checkBox').textContent = '';
  $('#out').style.display = 'none';
  refresh(); window.scrollTo({ top: 0, behavior: 'smooth' }); toast('Prêt pour une nouvelle annonce');
}
['#newTop', '#newBottom'].forEach(s => { const b = $(s); if (b) b.onclick = newAd; });
const kc = $('#keyCard'); if (kc && !apiKey()) kc.open = true;

// --- photos
$('#pick').onclick = () => $('#picker').click();
$('#picker').onchange = async e => {
  for (const f of [...e.target.files]) {
    if (photos.length >= 8) { toast('8 photos maximum'); break; }
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/jpeg', 0.82);
      photos.push({ url, b64: url.split(',')[1] });
    } catch { toast('Image illisible : ' + f.name); }
  }
  e.target.value = '';
  drawThumbs(); refresh();
};
function drawThumbs() {
  const box = $('#thumbs'); box.textContent = '';
  photos.forEach((p, i) => {
    const d = document.createElement('div');
    const im = document.createElement('img'); im.src = p.url;
    const x = document.createElement('b'); x.textContent = '×';
    x.onclick = () => { photos.splice(i, 1); drawThumbs(); refresh(); };
    d.append(im, x); box.append(d);
  });
}

// --- prix
const wantPrice = () => $('#wantPrice').checked;
function priceAsk() {
  if (!wantPrice()) return '';
  return "\n\nPRIX : propose en plus une fourchette de prix de vente Vinted en euros (prix minimum, prix maximum, prix conseillé) et une raison courte, à partir du type d'article, de la marque si connue, de l'état visible et des prix fournis. Tu n'as pas accès aux prix actuels du marché : reste prudent, ne présente jamais un chiffre comme venant d'une source, et si les infos sont insuffisantes donne une fourchette large en le disant dans la raison. Ne mets pas le prix dans la description.";
}
function priceSchema() {
  return wantPrice() ? { prix: { type: 'OBJECT', properties: { min: { type: 'NUMBER' }, max: { type: 'NUMBER' }, conseille: { type: 'NUMBER' }, raison: { type: 'STRING' } } } } : {};
}

// --- génération
const SYSTEM = `Tu rédiges des annonces Vinted en français pour une vendeuse qui revend des vêtements et accessoires.
RÈGLES
1. Décris uniquement ce qui est visible sur les photos ou donné dans les infos. N'invente jamais marque, taille, matière, mesures ni composition. Si une information utile manque, ajoute-la dans "a_verifier".
2. Défauts : signale chaque défaut visible (tache, bouton manquant, boulochage, décoloration, accroc, couture défaite, usure, odeur signalée, etc.) avec sa localisation précise, sur un ton honnête et sans dramatiser. Reprends aussi ceux donnés par la vendeuse. S'il n'y en a pas de visible, écris dans la description « Aucun défaut visible » et ajoute dans "a_verifier" de vérifier l'article de près. La description doit mentionner les défauts : un acheteur informé ne rouvre pas de litige.
3. Ton vendeur, qui donne envie, avec des emojis pertinents (en début de ligne et dans le texte, sans excès), des lignes courtes et aérées.
4. Structure de la description : accroche, détails (couleur, coupe, style, matière si connue, détails remarquables), état et défauts, taille et mesures si connues, conseils de port ou d'association, mention du lot ou de l'envoi rapide et soigné.
5. Termine la description par 10 à 15 hashtags pertinents (type d'article, couleur, style, saison, marque si connue, mots que les acheteuses recherchent), séparés par des espaces.
6. Titre de 60 caractères maximum : type d'article + marque si connue + atout principal + taille si connue.
Réponds uniquement avec un objet JSON valide, sans texte autour :
{"titre": string, "description": string (hashtags inclus, sauts de ligne en \\n), "defauts": [string], "a_verifier": [string]}`;

async function generate() {
  $('#err').textContent = ''; $('#go').disabled = true; $('#go').textContent = 'Rédaction en cours…';
  try {
    const tone = { chaleureux: 'chaleureux et vendeur', chic: 'chic et soigné', court: 'court et direct (description brève)' }[$('#tone').value];
    const parts = photos.map(p => ({ inlineData: { mimeType: 'image/jpeg', data: p.b64 } }));
    parts.push({ text:
      `Infos de la vendeuse : ${$('#info').value.trim() || 'aucune'}\nDéfauts connus : ${$('#flaws').value.trim() || 'aucun indiqué'}\nPrix connus : ${$('#priceInfo').value.trim() || 'aucun'}\nTon demandé : ${tone}\nRédige l'annonce.` + priceAsk() + tplBlock() });
    const model = ($('#model').value.trim() || 'gemini-3.5-flash-lite');
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8000, temperature: 0.7,
          responseSchema: { type: 'OBJECT', properties: { ...priceSchema(), titre: { type: 'STRING' }, description: { type: 'STRING' }, defauts: { type: 'ARRAY', items: { type: 'STRING' } }, a_verifier: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['titre', 'description', 'defauts', 'a_verifier'] } }
      })
    });
    const j = await r.json();
    if (!r.ok) throw new Error((j.error && j.error.message) || ('Erreur ' + r.status));
    const cand = j.candidates && j.candidates[0];
    if (!cand || !cand.content) throw new Error('Réponse bloquée ou vide (' + ((cand && cand.finishReason) || (j.promptFeedback && j.promptFeedback.blockReason) || 'inconnu') + '). Essaie d\'autres photos.');
    const txt = cand.content.parts.map(b => b.text || '').join('');
    if (cand.finishReason === 'MAX_TOKENS') throw new Error('Réponse coupée, réessaie avec moins de photos.');
    show(parseLoose(txt));
  } catch (e) {
    $('#err').textContent = 'Échec : ' + e.message;
  }
  $('#go').textContent = "Générer l'annonce"; refresh();
}
// --- modèles de description
const tpls = () => { try { return JSON.parse(localStorage.getItem('remonte_tpls') || '[]'); } catch (e) { return []; } };
const saveTpls = a => localStorage.setItem('remonte_tpls', JSON.stringify(a));
let editing = null;
function drawTpl() {
  const sel = $('#tplSel'), a = tpls(), cur = localStorage.getItem('remonte_tpl_sel') || 'none';
  sel.textContent = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.append(o); };
  add('none', 'Aucun (style libre)');
  a.forEach(x => add(x.id, x.name));
  if (a.length > 1) add('all', 'Tous les modèles (style commun)');
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : 'none';
}
function openEd(id) {
  const x = id ? tpls().find(t => t.id === id) : null;
  editing = id || 'new';
  $('#tplName').value = x ? x.name : '';
  $('#tplText').value = x ? x.text : '';
  $('#tplEditor').hidden = false;
}
$('#tplSel').onchange = () => localStorage.setItem('remonte_tpl_sel', $('#tplSel').value);
$('#tplNew').onclick = () => openEd(null);
$('#tplEdit').onclick = () => {
  const v = $('#tplSel').value;
  if (v === 'none' || v === 'all') { toast('Choisis un modèle dans la liste'); return; }
  openEd(v);
};
$('#tplDel').onclick = () => {
  const v = $('#tplSel').value;
  if (v === 'none' || v === 'all') { toast('Choisis un modèle dans la liste'); return; }
  if (!confirm('Supprimer ce modèle ?')) return;
  saveTpls(tpls().filter(t => t.id !== v));
  localStorage.setItem('remonte_tpl_sel', 'none');
  $('#tplEditor').hidden = true; drawTpl(); toast('Modèle supprimé');
};
$('#tplSave').onclick = () => {
  const name = $('#tplName').value.trim(), text = $('#tplText').value.trim();
  if (!name || !text) { toast('Donne un nom et colle un texte'); return; }
  const a = tpls(); let id = editing;
  if (editing === 'new') { id = Date.now().toString(36); a.push({ id, name, text }); }
  else { const x = a.find(t => t.id === editing); if (x) { x.name = name; x.text = text; } }
  saveTpls(a); localStorage.setItem('remonte_tpl_sel', id);
  $('#tplEditor').hidden = true; drawTpl(); toast('Modèle enregistré');
};
$('#tplCancel').onclick = () => { $('#tplEditor').hidden = true; };
function tplBlock() {
  const v = $('#tplSel').value, a = tpls();
  const use = v === 'all' ? a : a.filter(x => x.id === v);
  if (!use.length) return '';
  return '\n\nMODÈLE' + (use.length > 1 ? 'S' : '') + ' DE LA VENDEUSE (à suivre fidèlement) :\n'
    + use.map(x => '--- ' + x.name + ' ---\n' + x.text).join('\n\n')
    + "\n--- fin du modèle ---\nConsigne : reproduis la structure, l'ordre des sections, le ton (il prime sur le ton demandé plus haut), les emojis, les phrases fixes (livraison, remises, politesse) et le format des hashtags de ce modèle. Remplace uniquement ce qui concerne l'article. Les champs entre [crochets] ou {accolades} se remplissent à partir des photos et des infos ; si une valeur est inconnue, ne l'invente pas et ajoute-la dans a_verifier. Les règles 1 et 2 (rien d'inventé, défauts mentionnés) restent prioritaires sur le modèle. Si plusieurs modèles sont fournis, inspire-toi de leur style commun.";
}
drawTpl();

function parseLoose(txt) {
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Réponse illisible, réessaie.');
  try { return JSON.parse(m[0]); } catch (e) {}
  let out = '', inStr = false, esc = false;
  for (const ch of m[0]) {
    if (inStr) {
      if (esc) { out += ch; esc = false; }
      else if (ch === '\\') { out += ch; esc = true; }
      else if (ch === '"') { out += ch; inStr = false; }
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else out += ch;
    } else { out += ch; if (ch === '"') inStr = true; }
  }
  try { return JSON.parse(out); } catch (e) { throw new Error('Réponse mal formée, réessaie (touche Régénérer).'); }
}
function list(cls, title, arr) {
  if (!arr || !arr.length) return '';
  const d = document.createElement('div'); d.className = 'warn ' + cls;
  const b = document.createElement('b'); b.textContent = title;
  const ul = document.createElement('ul');
  arr.forEach(x => { const li = document.createElement('li'); li.textContent = x; ul.append(li); });
  d.append(b, ul); return d;
}
function show(o) {
  $('#title').value = o.titre || '';
  $('#body').value = o.description || '';
  const pb = $('#priceBox'); pb.textContent = '';
  const pr = o.prix;
  if (wantPrice() && pr && (pr.conseille || pr.min || pr.max)) {
    const d = document.createElement('div'); d.className = 'card';
    const h = document.createElement('h2'); h.textContent = 'Prix de vente estimé';
    const v = document.createElement('div'); v.style.cssText = 'font-size:22px;font-weight:800';
    v.textContent = (pr.min && pr.max ? pr.min + ' à ' + pr.max + ' €' : '') + (pr.conseille ? ' · conseillé ' + pr.conseille + ' €' : '');
    const r = document.createElement('div'); r.style.cssText = 'font-size:14px;line-height:1.4;margin-top:6px'; r.textContent = pr.raison || '';
    const n = document.createElement('small'); n.textContent = "Estimation sans accès aux prix du marché : compare avec des annonces similaires sur Vinted avant de fixer ton prix.";
    d.append(h, v, r, n); pb.append(d);
  }
  const fb = $('#flawBox'), cb = $('#checkBox'); fb.textContent = ''; cb.textContent = '';
  const a = list('bad', 'Défauts signalés dans l\'annonce', o.defauts); if (a) fb.append(a);
  const c = list('', 'À vérifier avant de publier', o.a_verifier); if (c) cb.append(c);
  $('#out').style.display = 'block';
  $('#out').scrollIntoView({ behavior: 'smooth' });
}
$('#go').onclick = generate;
$('#regen').onclick = generate;
$('#key').addEventListener('change', () => { localStorage.setItem('remonte_key', $('#key').value.trim()); refresh(); });
$('#model').addEventListener('change', () => localStorage.setItem('remonte_model', $('#model').value.trim()));
document.querySelectorAll('[data-copy]').forEach(b => b.onclick = async () => {
  const el = $('#' + b.dataset.copy);
  try { await navigator.clipboard.writeText(el.value); toast('Copié'); }
  catch { el.select(); toast('Sélectionné : touche Copier'); }
});
refresh();
