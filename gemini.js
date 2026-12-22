// Appel à Gemini avec la clé gardée sur ce téléphone, partagé par l'annonce et les chats
import { $, sheet, toast } from './lib.js';
export const DEFAULT = 'gemini-3.5-flash-lite'; const LS = localStorage;
export const apiKey = () => (LS.getItem('remonte_key') || '').trim();
export const model = () => (LS.getItem('remonte_model') || '').trim() || DEFAULT;
export function hasKey(why) { if (apiKey()) return true; $('#key').value = ''; sheet('#settings', true); toast('Ajoute ta clé Gemini pour ' + why); return false; }
async function post(name, body) {
  let r; try {
    r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(name) + ':generateContent', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey() },
      body: JSON.stringify(body)
    });
  } catch { throw new Error('Pas de réseau. Réessaie une fois connecté.'); }
  return { r, j: await r.json().catch(() => ({})) };
}
export async function call({ system, parts, props, required, temperature = .3, max = 4000 }) {
  const { r, j } = await post(model(), { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: max, temperature, responseSchema: { type: 'OBJECT', properties: props, required } } });
  if (r.status === 429) throw new Error('Limite gratuite de Google atteinte. Réessaie dans une minute, ou demain si ça continue.');
  if (!r.ok) throw new Error(j.error && j.error.message || 'Erreur ' + r.status);
  const c = j.candidates && j.candidates[0];
  if (!c || !c.content) throw new Error('Google a bloqué la réponse (' + (c && c.finishReason || j.promptFeedback && j.promptFeedback.blockReason || 'inconnu') + '). Essaie d\'autres photos.');
  if (c.finishReason === 'MAX_TOKENS') throw new Error('Réponse coupée. Réessaie avec moins de photos.');
  return parse((c.content.parts || []).map(p => p.text || '').join(''));
}
// Image créée par Google à partir d'un texte (service payant chez Google). `closed` : la clé n'a pas droit aux images.
const IMAGE = 'gemini-3.1-flash-lite-image';
export async function imageOf(parts) {
  const { r, j } = await post(IMAGE, { contents: [{ role: 'user', parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '9:16', imageSize: '1K' } } }), msg = j.error && j.error.message || '';
  if (!r.ok) {
    const shut = r.status === 402 || r.status === 403 || (r.status === 429 && /limit: ?0\b|free.?tier|billing/i.test(JSON.stringify(j))) || /billing|paid|not available in your country/i.test(msg);
    throw Object.assign(new Error(shut ? 'Google n\'autorise pas la création d\'images avec ta clé : il faut activer la facturation sur ton compte Google AI Studio. Rien n\'a été facturé.' : r.status === 429 ? 'Trop de demandes d\'images. Réessaie dans une minute.' : msg || 'Erreur ' + r.status), { closed: shut });
  }
  const c = j.candidates && j.candidates[0], ps = (c && c.content && c.content.parts || []).filter(p => !p.thought), im = ps.find(p => p.inlineData && p.inlineData.data);
  if (!im) throw new Error(ps.map(p => p.text || '').join(' ').trim() || 'Google n\'a pas voulu créer cette image (' + (c && c.finishReason || j.promptFeedback && j.promptFeedback.blockReason || 'inconnu') + '). Reformule ta demande.');
  const s = atob(im.inlineData.data), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: im.inlineData.mimeType || 'image/png' });
}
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
