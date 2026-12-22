// Fabrique un décor à partir d'une demande écrite : Gemini choisit une recette, le téléphone la peint sur les photos de décor déjà dans l'app.
import { canvas } from './lib.js';
import { call } from './gemini.js';
const S = { type: 'STRING' }, I = { type: 'INTEGER' }, one = (...e) => ({ type: 'STRING', enum: e });
const SYSTEM = `Tu règles un générateur de fonds pour photos de vêtements. Tu ne dessines pas : tu choisis une recette parmi ces réglages.
- base : "piece" = coin de pièce avec plinthe, sol en bois, panier en osier et plante verte ; "uni" = mur seul, de face.
- matiere du mur (seulement avec "uni", sinon "enduit") : enduit, lisse, beton, lambris (planches verticales), briques, carreaux, rayures.
- mur : couleur du mur en hexadécimal, réaliste pour un mur peint.
- sol, plinthe : couleur en hexadécimal, ou "" pour garder la teinte d'origine (seulement avec "piece").
- soleil : 0 = lumière plate, 60 = taches de soleil douces, 100 = soleil marqué.
- cote : côté d'où vient le soleil.
- lumiere : -40 à 40, clarté générale. 0 par défaut.
- nom : deux mots maximum.
- modifie : true si la demande retouche le décor actuel, false si c'est un nouveau décor.
- possible : false si la demande contient un lieu ou un objet que ces réglages ne savent pas montrer (plage, forêt, canapé, texte, personne). Propose quand même la recette la plus proche en couleur et en lumière.
- reponse : une ou deux phrases simples en français, en tutoyant. Si possible est false, dis précisément ce qui manque.`;
export async function recipe(text, past, now) {
  return clean(await call({ system: SYSTEM, temperature: .4, max: 1500,
    parts: [{ text: `Décor actuel : ${now ? JSON.stringify(now) : 'aucun décor généré'}\nÉchanges précédents : ${JSON.stringify(past)}\nDemande : ${text}` }],
    props: { reponse: S, possible: { type: 'BOOLEAN' }, modifie: { type: 'BOOLEAN' }, nom: S, base: one('piece', 'uni'), matiere: one('enduit', 'lisse', 'beton', 'lambris', 'briques', 'carreaux', 'rayures'), mur: S, sol: S, plinthe: S, soleil: I, cote: one('gauche', 'droite'), lumiere: I },
    required: ['reponse', 'possible', 'modifie', 'nom', 'base', 'matiere', 'mur', 'sol', 'plinthe', 'soleil', 'cote', 'lumiere'] }));
}
const hex = (s, d) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s || '').trim()); return m ? '#' + m[1].toLowerCase() : d; }, num = (v, a, b, d) => Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d;
const clean = r => ({ reponse: String(r.reponse || 'Voilà ton décor.'), possible: r.possible !== false, modifie: r.modifie === true, nom: String(r.nom || 'Décor').slice(0, 18), base: r.base === 'piece' ? 'piece' : 'uni', matiere: r.base === 'piece' ? 'enduit' : ['lisse', 'beton', 'lambris', 'briques', 'carreaux', 'rayures'].includes(r.matiere) ? r.matiere : 'enduit', mur: hex(r.mur, '#d9c8ae'), sol: hex(r.sol, ''), plinthe: hex(r.plinthe, ''), soleil: num(r.soleil, 0, 100, 60), cote: r.cote === 'droite' ? 'droite' : 'gauche', lumiere: num(r.lumiere, -40, 40, 0) });

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const load = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('Décor introuvable, vérifie le réseau')); i.src = src; });
// part : 1 = toute l'image, .76 = le mur seul, sans l'angle, le panier ni la plante
const px = (img, w, h, flip, part = 1) => { const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; if (flip) { x.translate(w, 0); x.scale(-1, 1); } x.drawImage(img, 0, 0, (img.naturalWidth || img.width) * part, (img.naturalHeight || img.height) * part, 0, 0, w, h); return [c, x, x.getImageData(0, 0, w, h)]; };
// hasard fixe : la même recette donne toujours la même image
const rnd = (a, b) => { let t = Math.imul(a + 17, 374761393) ^ Math.imul(b + 31, 668265263); t = Math.imul(t ^ t >>> 13, 1274126177); return ((t ^ t >>> 16) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (rnd(i, j) * (1 - s) + rnd(i + 1, j) * s) * (1 - t) + (rnd(i, j + 1) * (1 - s) + rnd(i + 1, j + 1) * s) * t; };
// creux entre deux éléments : sombre au fond, fin reflet sur l'arête
const joint = (d, w) => d < w ? .74 + .16 * d / w : d < w + 2 ? 1.03 : 1;
const MAT = {
  lisse: (x, y) => 1 + (rnd(x, y) - .5) * .012,
  beton: (x, y) => .93 + .1 * noise(x / 170, y / 150) + .05 * noise(x / 34, y / 30) + (rnd(x, y) - .5) * .035 - (noise(x / 5, y / 5) > .93 ? .07 : 0),
  lambris: (x, y) => { const k = Math.floor(x / 135), d = x - k * 135; return joint(Math.min(d, 135 - d), 3) * (.97 + .05 * rnd(k, 3)) * (1 + (noise(x / 5 + k * 9, y / 170 + k * 40) - .5) * .06 + (noise(x / 1.8, y / 60 + k * 11) - .5) * .03); },
  briques: (x, y) => { const j = Math.floor(y / 62), X = x + (j % 2 ? 84 : 0) + (noise(x / 30, y / 30) - .5) * 3, k = Math.floor(X / 168), dx = X - k * 168, dy = y - j * 62 + (noise(x / 26, y / 26) - .5) * 3, d = Math.min(dx, 168 - dx, dy, 62 - dy); return d < 4 ? .84 + .05 * rnd(x, y) : (d < 7 ? .97 : 1) * (.93 + .13 * rnd(k + 50, j)) * (.95 + .09 * noise(x / 9, y / 9) + (rnd(x, y) - .5) * .04); },
  carreaux: (x, y) => { const j = Math.floor(y / 135), k = Math.floor(x / 135), dx = x - k * 135, dy = y - j * 135, d = Math.min(dx, 135 - dx, dy, 135 - dy); return d < 3 ? .84 : (d < 6 ? 1.03 : 1) * (.98 + .035 * rnd(k, j)) * (1 + (.5 - dy / 135) * .025); },
  rayures: (x, y) => (Math.floor(x / 90) % 2 ? .93 : 1.01) * (1 + (rnd(x, y) - .5) * .018)
};
export async function paint(r) {
  const W = 1080, H = 1920, room = r.base === 'piece', [c, x, d] = px(await load('decor-mur.jpg'), W, H, !room && r.cote === 'droite', room ? 1 : .76), p = d.data, raw = p.slice();
  const z = room ? px(await load('decor-mur-zones.png'), W, H)[2].data : null, mat = MAT[r.matiere], soft = mat && (() => { const s = px(c, W / 12, H / 12)[0]; return px(s, W, H)[2].data; })(), sun = r.soleil / 60;
  const zones = [[0, rgb(r.mur), sun], r.sol && [1, rgb(r.sol), 1], r.plinthe && [2, rgb(r.plinthe), sun]].filter(Boolean).filter(q => room || !q[0]);
  for (const [k, to, force] of zones) {
    const m = [0, 0, 0]; let n = 0; for (let i = 0; i < p.length; i += 44) if (!z || z[i + k] > 250) { n++; for (let q = 0; q < 3; q++) m[q] += raw[i + q]; } m.forEach((v, q) => { m[q] = v / n; });
    const avg = .3 * m[0] + .59 * m[1] + .11 * m[2];
    for (let i = 0; i < p.length; i += 4) {
      const a = z ? z[i + k] / 255 : 1; if (!a) continue; const j = i / 4, s = soft && !k ? soft : raw, l = (.3 * s[i] + .59 * s[i + 1] + .11 * s[i + 2]) / avg, g = mat && !k ? mat(j % W, j / W | 0) : 1;
      for (let q = 0; q < 3; q++) { let v = to[q] * Math.pow(l * .8 + s[i + q] / m[q] * .2, force) * g; if (v > 225) v = 225 + 27 * (1 - Math.exp(-(v - 225) / 27)); p[i + q] += (v - raw[i + q]) * a; } // les reflets s'arrondissent au lieu de brûler
    }
  }
  if (r.lumiere) { const g = Math.pow(2, -r.lumiere / 60), t = Array.from({ length: 256 }, (_, v) => 255 * Math.pow(v / 255, g)); for (let i = 0; i < p.length; i++) if (i % 4 < 3) p[i] = t[p[i]]; }
  x.putImageData(d, 0, 0); return c;
}
