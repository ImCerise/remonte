// Sauvegarde des séries dans un fichier zip ordinaire : les photos restent lisibles même sans l'app
import { $, el, sheet, toast, series, seriesCard, listSeries, putBack, titleOf } from './lib.js';
const ANDROID = /Android/i.test(navigator.userAgent); // Chrome y interdit le partage d'un zip : il est téléchargé
const LS = localStorage, PART = 150e6, enc = new TextEncoder(), dec = new TextDecoder();
const TAB = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 3988292384 ^ n >>> 1 : n >>> 1; return n; });
const crc = b => { let c = -1; for (let i = 0; i < b.length; i++) c = TAB[(c ^ b[i]) & 255] ^ c >>> 8; return (c ^ -1) >>> 0; };
const head = (sig, ...f) => { const n = f.reduce((t, [s]) => t + s, 4), v = new DataView(new ArrayBuffer(n)); v.setUint32(0, sig, true); let p = 4; for (const [s, x] of f) { s === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += s; } return v.buffer; };
export function zip() {
  const parts = [], dir = []; let at = 0, day; { const d = new Date(); day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(); }
  return {
    get size() { return at; },
    async add(name, blob) {
      const b = new Uint8Array(await blob.arrayBuffer()), n = enc.encode(name), c = crc(b), same = [[2, 20], [2, 2048], [2, 0], [2, 0], [2, day], [4, c], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
      dir.push(head(0x02014b50, [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), n); const h = head(0x04034b50, ...same); parts.push(h, n, new Blob([b])); at += h.byteLength + n.length + b.length;
    },
    end() { const n = dir.length / 2, size = dir.reduce((t, d) => t + d.byteLength, 0); return new Blob([...parts, ...dir, head(0x06054b50, [2, 0], [2, 0], [2, n], [2, n], [4, size], [4, at], [2, 0])], { type: 'application/zip' }); }
  };
}
export async function unzip(file) {
  const read = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer()), from = Math.max(0, file.size - 65557), t = await read(from, file.size); let e = t.byteLength - 22;
  while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('Ce fichier n\'est pas une sauvegarde complète');
  const n = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), start = t.getUint32(e + 16, true), d = await read(start, start + size), map = new Map(); let p = 0;
  for (let i = 0; i < n; i++) { const q = k => d.getUint16(p + k, true), Q = k => d.getUint32(p + k, true), len = q(28); map.set(dec.decode(new Uint8Array(d.buffer, p + 46, len)), { how: q(10), crc: Q(16), size: Q(20), at: Q(42) }); p += 46 + len + q(30) + q(32); }
  return { has: k => map.has(k), async get(k) {
    const f = map.get(k); if (!f) throw new Error('Fichier abîmé'); const h = await read(f.at, f.at + 30), s = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true); let b = await file.slice(s, s + f.size).arrayBuffer();
    if (f.how) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); if (crc(new Uint8Array(b)) !== f.crc) throw new Error('Fichier abîmé'); return b;
  } };
}
const tpls = () => { try { const a = JSON.parse(LS.getItem('remonte_tpls') || '[]'); return Array.isArray(a) ? a.filter(Boolean) : []; } catch { return []; } };
const clean = s => s.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 50) || 'Article';
// remplit un zip à partir de la série `i`, s'arrête quand il est assez gros ; rend la position suivante
export async function pack(ids, i, tell, limit = PART) {
  const z = zip(), list = [], first = i; let lost = 0;
  for (; i < ids.length && (i === first || z.size < limit); i++) {
    tell(i); const r = await series.get(ids[i]), c = await seriesCard(ids[i]); if (!r) continue; const dir = `${new Date(r.date).toISOString().slice(0, 10)} ${clean(titleOf(c || r))} ${r.id}`, put = async (a, sub) => { const out = []; for (const b of a) { const k = `${dir}/${sub}${out.length + 1}.jpg`; await z.add(k, b); out.push(k); } return out; };
    const good = r.blobs.filter(Boolean); if (!good.length) { lost++; continue; } const o = { id: r.id, date: r.date, card: c ? { name: c.name, auto: c.auto, ad: c.ad, pub: c.pub } : { name: r.name }, blobs: await put(good, 'photo ') };
    if (r.srcs && r.srcs.every(Boolean)) o.srcs = await put(r.srcs, 'avant decor/photo '); if (c && c.ad && c.ad.body) await z.add(`${dir}/annonce.txt`, new Blob([`${c.ad.title || ''}\n\n${c.ad.body}`])); list.push(o);
  }
  await z.add('remonte.json', new Blob([JSON.stringify({ remonte: 1, series: list, tpls: tpls() })])); return { file: z.end(), next: i, lost };
}
// une série déjà présente sur le téléphone n'est jamais remplacée
export async function unpack(file, tell = () => {}) {
  const z = await unzip(file); if (!z.has('remonte.json')) throw new Error('Ce fichier ne vient pas de Remonte'); const m = JSON.parse(dec.decode(await z.get('remonte.json'))), have = new Set(await series.keys()); let add = 0, same = 0, bad = 0, full = false;
  for (const [i, s] of (m.series || []).entries()) {
    tell(i, m.series.length); if (have.has(s.id)) { same++; continue; }
    let rec; try { const get = a => Promise.all(a.map(async k => new Blob([await z.get(k)], { type: 'image/jpeg' }))); rec = { id: +s.id, date: +s.date, blobs: await get(s.blobs), srcs: s.srcs && await get(s.srcs) }; if (!rec.id || !rec.blobs.length) throw 0; } catch { bad++; continue; }
    try { await putBack(rec, s.card || {}); add++; } catch { full = true; await series.del(rec.id).catch(() => {}); break; }
  }
  const mine = tpls(), more = (m.tpls || []).filter(t => t && typeof t.id === 'string' && typeof t.name === 'string' && typeof t.text === 'string' && !mine.some(x => x.id === t.id)); if (more.length) LS.setItem('remonte_tpls', JSON.stringify([...mine, ...more])); return { add, same, bad, full, tpls: more.length };
}
const many = n => n + (n > 1 ? ' articles' : ' article');
export function init(after) {
  const say = t => { $('#bkSay').textContent = t; }, go = $('#bkGo'), send = $('#bkSend'), back = $('#bkBack'), input = $('#zipper'); let ids = [], at = 0, part = 0, file = null, busy = false, run = 0;
  const last = () => { const d = +LS.getItem('remonte_sauve'); return d ? 'Dernière sauvegarde le ' + new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : 'Aucune sauvegarde pour l\'instant'; };
  const lock = b => { busy = b; go.disabled = back.disabled = b; };
  const reset = () => { run++; ids = []; at = part = 0; file = null; send.hidden = true; go.hidden = false; lock(false); say(last()); };
  async function prepare() {
    const me = run; lock(true); send.hidden = true; go.hidden = false;
    try { const r = await pack(ids, at, i => me === run && say(`Préparation : article ${i + 1} sur ${ids.length}`)); if (me !== run) return; at = r.next; part++; file = new File([r.file], `Remonte ${new Date().toISOString().slice(0, 10)}${part > 1 || at < ids.length ? ' partie ' + part : ''}.zip`, { type: 'application/zip' }); lock(false); go.hidden = true; send.hidden = false; say(`${at < ids.length || part > 1 ? `Partie ${part} prête` : many(ids.length) + (ids.length > 1 ? ' prêts' : ' prêt')} (${Math.max(1, Math.round(file.size / 1e6))} Mo). ${ANDROID ? 'Il ira dans Téléchargements. Copie-le ensuite dans Google Drive.' : 'Choisis « Enregistrer dans Fichiers », puis iCloud Drive.'}${r.lost ? ' ' + many(r.lost) + ' illisible' + (r.lost > 1 ? 's' : '') + '.' : ''}`); }
    catch { if (me === run) { reset(); say('Sauvegarde impossible : le téléphone manque de place ou de mémoire.'); } }
  }
  go.onclick = async () => { if (busy) return; lock(true); const all = await listSeries().catch(() => []); if (!all.length) { reset(); return say('Aucun article à sauvegarder.'); } ids = all.map(s => s.id); at = part = 0; await prepare(); };
  send.onclick = async () => {
    if (!file) return;
    if (!ANDROID && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') say('L\'envoi a échoué, touche encore une fois.'); return; } }
    else { const a = el('a', { download: file.name }); a.href = URL.createObjectURL(file); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    if (at < ids.length) return prepare(); LS.setItem('remonte_sauve', Date.now()); reset(); toast('Sauvegarde terminée');
  };
  back.onclick = () => { if (!busy) { input.value = ''; input.click(); } };
  input.onchange = async () => {
    const f = input.files[0]; if (!f) return; reset(); const me = run; lock(true);
    try { const r = await unpack(f, (i, n) => me === run && say(`Lecture : article ${i + 1} sur ${n}`)); after(); lock(false); say([r.add ? many(r.add) + (r.add > 1 ? ' ajoutés' : ' ajouté') : 'Aucun article ajouté', r.same && many(r.same) + ' déjà sur ce téléphone', r.bad && many(r.bad) + ' abîmé' + (r.bad > 1 ? 's' : ''), r.tpls && r.tpls + (r.tpls > 1 ? ' modèles ajoutés' : ' modèle ajouté'), r.full && 'plus de place sur le téléphone'].filter(Boolean).join(', ') + '.'); }
    catch (e) { lock(false); say(/sauvegarde|Remonte/.test(e.message) ? e.message + '.' : 'Ce fichier est illisible.'); }
  };
  return () => { if (!busy) reset(); sheet('#backup', true); };
}
