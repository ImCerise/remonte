// Infos manquantes d'une annonce : « [à compléter] » et les champs de modèle restés entre crochets
export const plain = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const HOLE = /\[([^[\]\n]{0,60})\]/g, EMPTY = /^\s*(?:a (?:completer|preciser|renseigner|verifier)\b.*|x+|\?+|\.{2,}|…|_+|taille.*|marque|couleur.*|matiere|composition.*|etat|genre|mesures?.*|longueur.*|)\s*$/;
const SIZE = /aissel|longueur|largeur|hauteur|diametre|profondeur|manche|entrejambe|a plat|tour de|epaule/;
export const isMeasure = h => /^(?:cm|mm)$/.test(h.unit || '') || SIZE.test(h.key);
// nom du champ : les mots juste avant le trou
function named(before) {
  const seg = before.replace(/\([^()]*\)/g, ' ').split(/ [-–—] |[,;()|/]/).pop().replace(/\[[^\]]*\]/g, ' '), i = seg.lastIndexOf(':'), tail = i >= 0 && seg.slice(i + 1).replace(/[^\p{L}\d]+/gu, ' ').trim(), raw = tail || (i >= 0 ? seg.slice(0, i) : seg);
  const w = raw.replace(/[^\p{L}\d'’ -]+/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(-4).join(' '); return w ? w[0].toUpperCase() + w.slice(1) : 'Info';
}
const keyOf = l => { const k = plain(l).replace(/[^a-z\d]+/g, ' ').trim(); return /^(?:en )?taille(?: (?:de l )?etiquette)?$/.test(k) ? 'taille' : /^(?:taille )?conseillee?s?(?: en)?$/.test(k) ? 'conseillee' : k; };
const each = (text, f) => String(text || '').split('\n').map(line => line.replace(HOLE, (all, what, at) => {
  if (!EMPTY.test(plain(what))) return all; const label = named(line.slice(0, at)), unit = (line.slice(at + all.length).match(/^\s*(cm|mm|%|€|kg|g|ml)(?![\p{L}\d])/u) || [])[1] || ''; const key = keyOf(label); return f({ key, label: key === 'conseillee' ? 'Taille conseillée' : label, unit, all });
})).join('\n');
// un même champ présent à deux endroits ne se remplit qu'une fois
export function holes(...texts) {
  const out = new Map(); for (const t of texts) each(t, h => { const o = out.get(h.key); if (!o) out.set(h.key, h); else if (!o.unit) o.unit = h.unit; return h.all; });
  return [...out.values()].map(({ all, ...h }) => h);
}
export const fill = (text, vals) => each(text, h => {
  let v = (vals[h.key] || '').trim(); if (!v) return h.all; const digits = /^\d+(?:[.,]\d+)?$/;
  if (h.unit) { const cut = v.replace(new RegExp('\\s*' + h.unit + '\\s*$', 'i'), ''); if (digits.test(cut)) v = cut; } else if (digits.test(v) && SIZE.test(h.key)) v += ' cm';
  return v;
});
export const missing = ad => ad ? holes(ad.title, ad.body) : [];
export const warn = l => 'Copié, mais il manque encore : ' + l.map(h => h.label.toLowerCase()).slice(0, 4).join(', ') + (l.length > 4 ? '…' : '');
