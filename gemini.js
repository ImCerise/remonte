// Appel à Gemini avec la clé gardée sur ce téléphone, partagé par l'annonce et les chats
import { $, sheet, toast } from './lib.js';
export const DEFAULT = 'gemini-3.5-flash-lite'; const LS = localStorage;
export const apiKey = () => (LS.getItem('remonte_key') || '').trim();
export const model = () => (LS.getItem('remonte_model') || '').trim() || DEFAULT;
export function hasKey(why) { if (apiKey()) return true; $('#key').value = ''; sheet('#settings', true); toast('Ajoute ta clé Gemini pour ' + why); return false; }
// Une tentative. L'erreur porte `kind` : ce qu'il est utile de faire ensuite.
const LIMIT = 120000, oops = (kind, msg, more) => Object.assign(new Error(msg), { kind }, more);
async function once(name, body, stop) {
  const c = new AbortController(), cut = () => c.abort(), clock = setTimeout(() => { c.late = true; c.abort(); }, LIMIT); let slept = document.hidden; const eye = () => { if (document.hidden) slept = true; };
  document.addEventListener('visibilitychange', eye); stop && stop.addEventListener('abort', cut);
  try {
    if (stop && stop.aborted) throw 0;
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(name) + ':generateContent', { method: 'POST', signal: c.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey() }, body });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* page d'erreur ou réponse coupée */ } if (r.ok && !j) throw 0; return { status: r.status, ok: r.ok, j: j || {} };
  } catch {
    if (stop && stop.aborted) throw oops('stop', 'Arrêté.'); if (slept) throw oops('slept', 'L\'app est restée en arrière-plan trop longtemps. Réessaie en la gardant ouverte.');
    throw c.late ? oops('busy', 'Google ne répond pas. Réessaie dans quelques minutes.') : oops('net', navigator.onLine === false ? 'Pas de réseau. Réessaie une fois connecté.' : 'La connexion a été coupée. Réessaie avec un meilleur réseau.');
  } finally { clearTimeout(clock); document.removeEventListener('visibilitychange', eye); stop && stop.removeEventListener('abort', cut); }
}
function refused({ status, j }) {
  const e = j.error || {}, all = JSON.stringify(e), msg = e.message || '';
  if (status === 429) {
    if (/PerDay|per day|limit: ?0\b/i.test(all)) return oops('day', 'Limite gratuite du jour atteinte chez Google. Elle se remet à zéro demain matin.');
    const w = (all.match(/"retryDelay":"(\d+(?:\.\d+)?)s"/) || [])[1]; return oops('minute', 'Trop de demandes en une minute. Réessaie dans une minute.', { wait: w ? +w + 1 : 0 });
  }
  if (status >= 500 || status === 408) return oops('busy', 'Google est surchargé en ce moment. Réessaie dans quelques minutes.');
  if (/api.?key/i.test(msg) || status === 401 || status === 403) return oops('no', 'Google refuse ta clé. Vérifie-la dans les réglages, en haut de l\'Accueil.');
  if (status === 402) return oops('no', 'Il n\'y a plus de crédit sur ton compte Google.');
  if (status === 404) return oops('model', `Google ne connaît pas le modèle « ${model()} ». Vérifie son nom dans les réglages.`);
  if (status === 413) return oops('no', 'Les photos sont trop lourdes. Retires-en quelques-unes.');
  return oops('no', `Google a refusé la demande (erreur ${status}). ${msg}`.trim());
}
function answer(j) {
  const c = j.candidates && j.candidates[0], why = c && c.finishReason || j.promptFeedback && j.promptFeedback.blockReason;
  if (c && why === 'MAX_TOKENS') throw oops('again', 'La réponse de Google est arrivée coupée. Réessaie.');
  const t = (c && c.content && c.content.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  if (!t.trim()) { if (/SAFETY|PROHIBITED|BLOCK|RECITATION|SPII/.test(why || '')) throw oops('no', `Google a bloqué la réponse (${why}). Essaie d'autres photos.`); throw oops('again', 'Google a renvoyé une réponse vide. Réessaie.'); }
  try { return parse(t); } catch (e) { throw oops('again', e.message); }
}
export const pace = { k: 1 }; // les tests accélèrent les attentes
const rest = (s, stop) => new Promise((ok, ko) => { const end = () => { clearTimeout(t); ko(oops('stop', 'Arrêté.')); }, t = setTimeout(() => { stop && stop.removeEventListener('abort', end); ok(); }, s * 1000 * pace.k); if (stop) stop.aborted ? end() : stop.addEventListener('abort', end); });
const awake = stop => new Promise((ok, ko) => { if (!document.hidden) return ok(); const off = () => { document.removeEventListener('visibilitychange', see); stop && stop.removeEventListener('abort', end); }, see = () => { if (!document.hidden) { off(); ok(); } }, end = () => { off(); ko(oops('stop', 'Arrêté.')); }; document.addEventListener('visibilitychange', see); stop && stop.addEventListener('abort', end); });
// Les pannes passagères sont réessayées toutes seules. tell(texte) : dit pourquoi on attend ; stop : signal d'arrêt.
export async function call({ system, parts, props, required, temperature = .3, max = 8000, tell = () => {}, stop }) {
  const make = m => JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: m, temperature, responseSchema: { type: 'OBJECT', properties: props, required } } });
  let name = model(), body = make(max), tries = 0, slept = 0, again = 0;
  for (;;) {
    try { const r = await once(name, body, stop); if (!r.ok) throw refused(r); return answer(r.j); }
    catch (e) {
      if (!e.kind) throw e;
      if (e.kind === 'slept' && slept++ < 3) { await awake(stop); tell('Je reprends'); await rest(1, stop); continue; }
      if (e.kind === 'again' && !again++) { tell('Réponse incomplète, je redemande'); body = make(max * 2); continue; }
      if (e.kind === 'model' && name !== DEFAULT) { name = DEFAULT; continue; }
      if (e.kind === 'minute' && tries < 2 && e.wait <= 65) { tries++; tell('Google demande une pause, je reprends tout seul'); await rest(e.wait || 20 * tries, stop); await awake(stop); continue; }
      if ((e.kind === 'busy' || e.kind === 'net') && tries < 3) { tries++; tell(e.kind === 'busy' ? 'Google est surchargé, nouvel essai' : 'Connexion coupée, nouvel essai'); await rest([2, 6, 15][tries - 1] * (.8 + Math.random() * .4), stop); await awake(stop); continue; }
      throw e;
    }
  }
}
export const inline = async blob => ({ inlineData: { mimeType: blob.type || 'image/jpeg', data: await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => ko(new Error('Une photo est illisible. Retire-la et remets-la.')); r.readAsDataURL(blob); }) } });
export function parse(txt) {
  const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error('Réponse illisible. Réessaie.');
  try { return JSON.parse(m[0]); } catch {}
  let out = '', str = false, esc = false; // retours à la ligne bruts dans les textes
  for (const ch of m[0]) {
    if (!str) { out += ch; if (ch === '"') str = true; continue; }
    if (esc) { out += ch; esc = false; } else if (ch === '\\') { out += ch; esc = true; } else if (ch === '"') { out += ch; str = false; }
    else out += ch === '\n' ? '\\n' : ch === '\r' ? '\\r' : ch === '\t' ? '\\t' : ch;
  }
  try { return JSON.parse(out); } catch { throw new Error('Réponse mal formée. Réessaie.'); }
}
