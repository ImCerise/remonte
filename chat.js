// Petit chat textuel. `send(texte, échanges)` renvoie { text, undo } ; `undo` ajoute un bouton Annuler sous la réponse. Une erreur peut porter `other` : { label, run } pour proposer une autre voie.
import { el, icon } from './lib.js';
import { hasKey } from './gemini.js';
export function chat(box, { title, hint, send, close, waiting = 'Un instant…' }) {
  let past = [], busy = false;
  const log = el('div', { class: 'log', role: 'log', 'aria-live': 'polite' }), field = el('textarea', { rows: '1', placeholder: hint, 'aria-label': title }), go = el('button', { class: 'round go', 'aria-label': 'Envoyer', type: 'button' }, icon('send'));
  const fit = () => { field.style.height = 'auto'; field.style.height = Math.min(140, field.scrollHeight) + 'px'; };
  const say = (who, t, ...more) => { const b = el('div', { class: 'msg ' + who }, el('p', {}, t), ...more); log.append(b); return b; };
  async function run(e, other) {
    const t = other ? other.text : field.value.trim(); if (!t || busy || !hasKey('utiliser le chat')) return;
    busy = true; go.disabled = true; if (field.value.trim() === t) field.value = ''; fit(); log.querySelectorAll('.undo').forEach(b => b.remove()); if (!other) say('me', t);
    const wait = say('bot wait', waiting), was = past; wait.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    try {
      const r = await (other ? other.run : send)(t, past.slice(-6)); wait.remove(); if (was !== past) { busy = false; go.disabled = false; return; } past.push({ moi: t, reponse: r.text });
      const m = say('bot', r.text); if (r.undo) { const b = el('button', { class: 'undo', type: 'button', onclick: async () => { b.disabled = true; try { await r.undo(); b.remove(); say('bot', 'Annulé.'); past.push({ moi: 'Annule', reponse: 'Annulé.' }); } catch (e) { b.disabled = false; say('bot bad', e.message); } } }, 'Annuler'); m.append(b); }
      m.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (e) { wait.remove(); if (was !== past) { busy = false; go.disabled = false; return; } const m = say('bot bad', e.message || 'Réessaie.'); if (e.other) m.append(el('button', { class: 'undo', type: 'button', onclick: () => run(null, { text: t, run: e.other.run }) }, e.other.label)); if (!field.value) { field.value = t; fit(); } }
    busy = false; go.disabled = false;
  }
  field.oninput = fit; go.onclick = () => run(); field.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); run(); } };
  box.classList.add('chat');
  box.replaceChildren(el('div', { class: 'ph' }, el('h2', {}, title), close ? el('button', { class: 'round', 'aria-label': 'Fermer le chat', onclick: close }, icon('x')) : null), log, el('div', { class: 'ask' }, field, go));
  return { clear() { past = []; log.replaceChildren(); field.value = ''; fit(); }, focus: () => field.focus(), get busy() { return busy; } };
}
