// Étiquettes photographiées : ce que l'IA y lit, puis les cases que cela remplit
import { call } from './gemini.js';
import { plain } from './trous.js';
const S = { type: 'STRING' };
export const SHAPE = { type: 'OBJECT', properties: { taille: S, matiere: S, marque: S, pays: S }, required: ['taille', 'matiere', 'marque', 'pays'] };
export const RULE = `ÉTIQUETTES : une ou plusieurs photos peuvent montrer une étiquette (taille, marque, composition, pays). Cherche-les sur toutes les photos, même petites, de travers ou en langue étrangère, et remplis "etiquette" :
- taille : recopiée telle quelle, sans conversion. Si plusieurs pays sont indiqués, prends la valeur FR, sinon EU avec la mention EU, sinon recopie-les.
- matiere : composition en français avec tous les pourcentages, par exemple « 80 % coton, 20 % polyester ». Si plusieurs parties sont indiquées, nomme-les : « Extérieur : … ; Doublure : … ».
- marque : lettre à lettre. pays : pays de fabrication en français.
- Un mot ou un chiffre flou, coupé ou caché ne se devine pas : laisse "" pour ce champ. Laisse "" aussi quand aucune étiquette ne donne l'information. Une matière reconnue à l'œil ne va jamais dans "etiquette".`;
export const USE = `\n\n${RULE}\nCe que tu lis sur une étiquette est une information sûre : écris-la dans l'annonce à la place de « [à compléter] ». Si la vendeuse a donné une autre valeur, la sienne passe avant, et tu signales la différence dans "a_verifier". Ne décris pas la photo de l'étiquette.`;
const KEYS = ['taille', 'matiere', 'marque', 'pays'], NAMES = { taille: 'Taille', matiere: 'Matière', marque: 'Marque', pays: 'Fabriqué en' };
export const clean = e => Object.fromEntries(KEYS.map(k => [k, String(e && e[k] || '').replace(/[[\]\n]+/g, ' ').trim()]).filter(([, v]) => v && !/^(?:aucune?|inconnue?|illisible|non (?:lisible|visible|indiquee?|precisee?)|n\/?a|null|-+|\?+)\.?$/.test(plain(v))));
export const read = async photos => clean((await call({ system: `Tu lis des étiquettes de vêtements sur des photos.\n${RULE}`, temperature: 0, max: 1500, props: { etiquette: SHAPE }, required: ['etiquette'], parts: [...photos.map(p => ({ inlineData: { mimeType: 'image/jpeg', data: p.b64 } })), { text: 'Lis les étiquettes visibles.' }] })).etiquette);
// valeur lue pour une case, d'après son nom
export const valueFor = (e, key) => e[key === 'taille' ? 'taille' : /matiere|composition|tissu/.test(key) ? 'matiere' : /^marque/.test(key) ? 'marque' : /pays|fabri|made in/.test(key) ? 'pays' : ''] || '';
// les pourcentages d'une composition font 100 par partie : sinon un chiffre a été mal lu
export const doubt = e => { const n = [...(e.matiere || '').matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map(m => parseFloat(m[1].replace(',', '.'))), t = n.reduce((a, b) => a + b, 0); return n.length > 0 && (Math.abs(t / 100 - Math.round(t / 100)) > .001 || t < 99); };
export const lines = e => KEYS.filter(k => e[k]).map(k => [NAMES[k], e[k]]);
