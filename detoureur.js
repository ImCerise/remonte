// Détourage dans un fil séparé : l'écran reste fluide et la mémoire est rendue à la fin
const ORT = ['https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/', 'https://unpkg.com/onnxruntime-web@1.31.1/dist/'];
const MODEL = new URL('isnet.onnx', location.href).href; // ISNet (licence Apache 2.0), voir LICENCES.md
let ready;
async function first(list, fn) { let err; for (const b of list) { try { return await fn(b); } catch (e) { err = e; } } throw err; }
async function get(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
async function model() {
  let store = null; try { store = await caches.open('remonte-modele'); } catch {}
  const KEY = new URL('modele-detourage-v2', location.href).href;
  const hit = store && await store.match(KEY); if (hit) return hit.arrayBuffer();
  const r = await get(MODEL), size = +r.headers.get('content-length') || 45257983, parts = []; let pos = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); pos += value.length; postMessage({ progress: Math.min(1, pos / size) }); }
  if (pos !== 45257983) throw new Error('Téléchargement incomplet');
  const all = new Uint8Array(pos); pos = 0; for (const p of parts) { all.set(p, pos); pos += p.length; } const buf = all.buffer;
  try { store && await store.delete(KEY.replace('-v2', '-v1')); } catch {}
  try { store && await store.put(KEY, new Response(buf)); } catch {}
  return buf;
}
async function start() {
  await first(ORT, async b => { importScripts(b + 'ort.wasm.min.js'); ort.env.wasm.wasmPaths = b; });
  ort.env.wasm.numThreads = 1;
  return ort.InferenceSession.create(await model(), { executionProviders: ['wasm'] });
}
onmessage = async ({ data: { id, px } }) => {
  try {
    ready = ready || start(); const s = await ready, N = 1048576, f = new Float32Array(N * 3), d = new Uint8ClampedArray(px);
    for (let i = 0, j = 0; j < N; i += 4, j++) { f[j] = (d[i] - 128) / 256; f[j + N] = (d[i + 1] - 128) / 256; f[j + 2 * N] = (d[i + 2] - 128) / 256; }
    const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, 1024, 1024]) }), o = r[s.outputNames[0]].data, a = new Uint8ClampedArray(N);
    for (let i = 0; i < N; i++) a[i] = o[i] * 255;
    postMessage({ id, a }, [a.buffer]);
  } catch (e) { ready = null; postMessage({ id, error: String(e && e.message || e) }); }
};
