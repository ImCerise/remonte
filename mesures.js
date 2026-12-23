// Mesures collées en vrac (« aisselle a aisselle 28cm ») : on les relit une par une et on les range dans l'annonce
import { plain, holes, isMeasure } from './trous.js';
const num = t => parseFloat(t.replace(',', '.'));
const ACC = [[/\baisselle?s? a aisselle?s?\b/, 'aisselle à aisselle'], [/\ba plat\b/, 'à plat'], [/\bepaule/, 'épaule'], [/\bdiametre/, 'diamètre']];
const pretty = n => { let t = n; if (plain(t) === t.toLowerCase()) { t = t.toLowerCase(); for (const [re, v] of ACC) t = t.replace(re, v); } return t[0].toUpperCase() + t.slice(1); };
// [{ name: 'Aisselle à aisselle', value: '28', unit: 'cm' }]
export function parse(text) {
  const out = []; for (const m of String(text || '').matchAll(/(\p{L}[\p{L}'’()/ -]*?)[\s:=.-]*?(\d{1,3}(?:[.,]\d+)?)\s*(cm|mm|m(?!\p{L}))?(?!\s*[€%\d])/giu)) {
    const name = m[1].replace(/^(?:et|puis|cm)\s+/i, '').replace(/[\s(/-]+$/, '').trim(); if (name && (m[3] || isMeasure({ key: plain(name) }))) out.push({ name: pretty(name), value: m[2], unit: (m[3] || 'cm').toLowerCase() });
  } return out;
}
export const lines = list => list.map(m => `${m.name} : ${m.value} ${m.unit}`).join('\n');
export const id = m => canon(m.name) + '=' + num(m.value) + m.unit;
// même mesure sous deux écritures : « longueur » et « Longueur totale », « epaules » et « Épaule »
function canon(name) {
  const w = plain(name).replace(/[^a-z\d]+/g, ' ').trim().split(' ').map(x => x.replace(/[sx]$/, '')).filter(x => x && !/^(?:a|de|du|de|la|le|l|d|en|et|au|total|totale|environ|approximative|mesure|cm)$/.test(x)), flat = w.filter(x => x !== 'plat');
  return flat.join() === 'taille' ? 'taille plat' : [...new Set(flat)].sort().join(' ');
}
const VAL = /(\d{1,3}(?:[.,]\d+)?|\[[^\]]*\])(\s*(?:cm|mm)(?!\p{L}))/iu;
export function place(body, list) {
  const L = body.split('\n');
  for (const m of list) {
    const key = canon(m.name), rows = L.map((t, i) => { const at = t.indexOf(':'), left = t.slice(0, at); return { i, at, ok: at >= 0 && (VAL.test(t.slice(at)) || isMeasure({ key: plain(left) }) && holes(t).length > 0) && canon(left) === key }; }), r = rows.find(r => r.ok);
    if (r) { const head = L[r.i].slice(0, r.at), tail = L[r.i].slice(r.at); L[r.i] = head + (VAL.test(tail) ? tail.replace(VAL, (_, v, u) => m.value + u.replace(/cm|mm/i, m.unit)) : tail.replace(/\[[^\]]*\]/, `${m.value} ${m.unit}`)); continue; }
    // phrase ou ligne qui cite plusieurs mesures
    const has = t => [...t.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s*(?:cm|mm)/gi)].some(x => num(x[1]) === num(m.value)) && key.split(' ').some(w => plain(t).includes(w)); if (L.some(has)) continue;
    let k = L.findLastIndex ? L.findLastIndex(t => /^[^:]{2,45}:\s*(?:\d|\[)/.test(t) && VAL.test(t)) : -1; const pre = k >= 0 ? L[k].match(/^[\s*•-]*/)[0] : '';
    if (k < 0) k = L.findIndex(t => /^[^\p{L}]*mesures?\b/iu.test(t)); if (k < 0) { k = L.findIndex(t => /^\s*#\p{L}/u.test(t)); k = k < 0 ? L.length - 1 : k - 1; while (k > 0 && !L[k].trim()) k--; }
    L.splice(k + 1, 0, `${pre}${m.name} : ${m.value} ${m.unit}`);
  }
  return L.join('\n');
}
