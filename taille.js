// Taille conseillée calculée à partir des mesures à plat (cm) : l'IA ne la devine pas
const F = [['XS', 34, 80, 62], ['S', 36, 84, 66], ['M', 38, 88, 70], ['L', 40, 92, 74], ['XL', 42, 96, 78], ['XXL', 44, 100, 82], ['3XL', 46, 106, 88], ['4XL', 48, 112, 94], ['5XL', 50, 118, 100]];
const H = [['XS', 44, 86, 74], ['S', 46, 92, 78], ['M', 48, 96, 82], ['L', 50, 100, 86], ['XL', 52, 104, 92], ['XXL', 54, 110, 98], ['3XL', 56, 116, 104], ['4XL', 58, 122, 110]];
const num = '(\\d{2,3}(?:[.,]\\d)?)', plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const find = (t, re) => { const m = t.match(re); return m ? parseFloat(m[1].replace(',', '.')) : 0; };
// tour du vêtement : largeur à plat doublée ; au-dessus de 95 cm, la mesure est déjà un tour
export function measures(info) {
  const t = plain(info || ''), gap = '[^\\d\\n]{0,22}?';
  let bust = find(t, new RegExp('(?:aissel+es?|poitrine|buste|carrure sous bras)' + gap + num)), waist = find(t, new RegExp('(?:tour de taille|taille a plat|largeur (?:de )?(?:la )?taille|largeur ceinture|ceinture)' + gap + num));
  if (bust && (bust < 30 || bust > 190)) bust = 0; if (waist && (waist < 25 || waist > 160)) waist = 0;
  return { bust: bust && (bust <= 95 && !/tour de (?:poitrine|buste)/.test(t) ? bust * 2 : bust), waist: waist && (waist <= 58 ? waist * 2 : waist) };
}
const near = (T, k, v) => T.reduce((a, r, i) => Math.abs(r[k] - v) < Math.abs(T[a][k] - v) ? i : a, 0);
// { letters: 'L à XXL', numbers: '40 à 44', short: 'L/XL/XXL' }
export function advise(m, { loose, man } = {}) {
  const T = man ? H : F; let a, b;
  if (m.bust) { const lo = loose ? 88 + (m.bust - 120) * .154 + (man ? 8 : 0) : m.bust - 12, hi = loose ? lo + 8 : m.bust - 8; a = near(T, 2, Math.min(lo, m.bust - 14)); b = near(T, 2, Math.min(hi, m.bust - 10)); }
  else if (m.waist) { a = b = near(T, 3, m.waist - 2); }
  else return null;
  const j = (x, y, s) => x === y ? '' + x : x + s + y;
  return { letters: j(T[a][0], T[b][0], ' à '), numbers: j(T[a][1], T[b][1], ' à '), short: T.slice(a, b + 1).map(r => r[0]).join('/') };
}
export const text = s => `${s.letters} / ${s.numbers}`;
const own = info => /conseil+e+e?s?\s*:?\s*(?:en\s+)?(?:taille\s*)?(?:\d{2}\b|[smlx]{1,4}\b)/.test(plain(info || '')); // taille conseillée donnée à la main : on n'y touche pas
export function brief(info) {
  const m = measures(info); if (own(info) || !(m.bust || m.waist)) return '';
  const f = o => { const s = advise(m, o); return `${text(s)} (dans le titre : ${s.short})`; };
  return `\n\nTAILLE CONSEILLÉE, déjà calculée d'après les mesures, à recopier sans la modifier : ` + (m.bust ? `femme, coupe normale : ${f({})} ; femme, coupe ample ou oversize : ${f({ loose: true })} ; homme, coupe normale : ${f({ man: true })} ; homme, coupe ample ou oversize : ${f({ man: true, loose: true })}. Choisis la ligne qui correspond à l'article : la coupe est ample si elle tombe large sur les photos ou si la taille de l'étiquette est nettement plus petite que la taille calculée en coupe normale.` : `femme : ${f({})} ; homme : ${f({ man: true })}.`) + ` Pour un vêtement d'enfant, un sac ou un objet, n'en parle pas. Renseigne aussi "coupe" et "public".`;
}
// Dernier contrôle : la ligne existe et porte la valeur calculée
export function fix(o, info) {
  let d = (o.description || '').replace(/^\s*-{2,}\s*/, '').replace(/^(.*?)\s*-{3,}\s*$/m, '$1').replace(/^\s*-{3,}[^\n]*$/gm, '').trim();
  const m = measures(info), s = !own(info) && /femme|homme|mixte/i.test(o.public || 'femme') && advise(m, { loose: /ample|over/i.test(o.coupe || '') || !o.coupe && /oversize|ample|loose/i.test(d), man: /homme/i.test(o.public || '') && !/femme|mixte/i.test(o.public || '') });
  if (s) {
    const loose = /ample|over/i.test(o.coupe || '') || !o.coupe && /oversize|ample|loose/i.test(d), val = `${text(s)}${loose ? ' (coupe ample / oversize)' : ''}`, L = d.split('\n');
    const at = L.findIndex(l => /taille conseill[ée]e/i.test(l) && /:/.test(l));
    if (at >= 0) L[at] = L[at].replace(/^(\s*[^:]*:\s*).*?((?:\s*(?!\d)\p{Extended_Pictographic}\uFE0F?)*)\s*$/u, (_, a, e) => a + val + e);
    else { let k = L.findIndex(l => /^[^\p{L}]*taille[^:\n]{0,20}:/iu.test(l)); if (k < 0) k = L.findIndex(l => /^[^\p{L}]*mesures/iu.test(l)) - 1; const pre = k >= 0 ? (L[k].match(/^[\s*•-]*/) || [''])[0] : ''; L.splice(k >= 0 ? k + 1 : Math.min(1, L.length), 0, `${pre}Taille conseillée (selon mesures) : ${val} 👗`); }
    d = L.join('\n');
  }
  return { ...o, titre: (o.titre || '').replace(/^[\s-]+|[\s-]+$/g, ''), description: d };
}
