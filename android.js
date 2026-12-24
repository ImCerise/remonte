// Android : installation et bouton retour. Rien de ce fichier ne sert sur iPhone.
import { $, el, go, OUT, OUTICON } from './lib.js';
import * as vue from './vue.js';
export const ANDROID = /Android/i.test(navigator.userAgent);
// le bouton retour ferme d'abord ce qui est ouvert, puis revient à l'écran d'avant ; depuis l'accueil il quitte l'app
let path = ['home'], tab = 'home', moving = false;
const layer = () => $('dialog[open]') || (!$('#viewer').hidden && $('#viewer')) || (!$('#cropEditor').hidden && $('#cropEditor'));
const shut = l => { if (l.id === 'viewer') vue.close(); else if (l.id === 'cropEditor') $('#edCancel').click(); else if (l.id === 'splitter') $('#spShut').click(); else l.close(); };
const want = () => path.length - 1 + (layer() ? 1 : 0), have = () => (history.state && history.state.d) || 0;
// autant de pas dans l'historique que d'écrans à remonter
function sync() {
  const t = document.body.dataset.tab; if (t !== tab) { tab = t; if (path[path.length - 1] !== t) path = t === 'home' ? ['home'] : t === 'serie' ? [...path, t] : ['home', t]; }
  if (moving) return; const n = want() - have(); if (n > 0) for (let i = 0, d = have(); i < n; i++) history.pushState({ d: ++d }, ''); else if (n < 0) { moving = true; history.go(n); }
}
function back() {
  if (moving) { moving = false; return sync(); }
  if (want() > have()) { const l = layer(); if (l) shut(l); else { path.pop(); tab = path[path.length - 1]; go(tab); } } setTimeout(sync, 0);
}
export function init() {
  if (!ANDROID) return; const see = new MutationObserver(sync);
  see.observe(document.body, { attributes: true, attributeFilter: ['data-tab'] }); for (const d of document.querySelectorAll('dialog')) see.observe(d, { attributes: true, attributeFilter: ['open'] }); for (const i of ['#viewer', '#cropEditor']) see.observe($(i), { attributes: true, attributeFilter: ['hidden'] });
  addEventListener('popstate', back); sync(); $('#cropShare').setAttribute('aria-label', OUT); $('#cropShare use').setAttribute('href', '#i-' + OUTICON);
  // Chrome prévient quand l'app peut être installée : un bouton remplace alors la consigne
  const box = $('#install'), tip = () => box.replaceChildren('Pour l\'installer : menu ⋮ de Chrome, puis « Installer l\'application »');
  const offer = () => { const e = window.installer; if (!e) return tip(); box.replaceChildren(el('button', { class: 'chip', id: 'installGo', onclick: async () => { window.installer = null; try { await e.prompt(); } catch { /* refusé par Chrome */ } tip(); } }, 'Installer l\'application')); };
  addEventListener('beforeinstallprompt', () => setTimeout(offer, 0)); addEventListener('appinstalled', () => { box.hidden = true; }); offer();
}
