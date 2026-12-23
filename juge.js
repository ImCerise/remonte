// Second avis : un petit modèle entraîné à reconnaître un mur derrière un vêtement (voir LICENCES.md)
const ORT = ['https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/', 'https://unpkg.com/onnxruntime-web@1.31.1/dist/'], W = 384, H = 512;
let ready;
async function model() { // gardé dans le téléphone ; changer KEY quand le fichier change
  let store = null; try { store = await caches.open('remonte-modele'); } catch {} const KEY = new URL('modele-mur-v1', location.href).href, hit = store && await store.match(KEY); if (hit) return hit.arrayBuffer();
  const r = await fetch('mur.onnx'); if (!r.ok) throw new Error('HTTP ' + r.status); const b = await r.arrayBuffer(); try { store && await store.put(KEY, new Response(b)); } catch {} return b;
}
async function start() {
  let err; for (const b of ORT) { try { importScripts(b + 'ort.wasm.min.js'); ort.env.wasm.wasmPaths = b; err = null; break; } catch (e) { err = e; } } if (err) throw err;
  ort.env.wasm.numThreads = 1; return ort.InferenceSession.create(await model(), { executionProviders: ['wasm'] });
}
onmessage = async ({ data: { px } }) => {
  try {
    const s = await (ready = ready || start()), n = W * H, sum = new Float32Array(n);
    for (const flip of [false, true]) { // la photo puis son miroir : la moyenne des deux avis est plus sûre
      const f = new Float32Array(n * 3), at = i => flip ? i - 2 * (i % W) + W - 1 : i; for (let i = 0; i < n; i++) for (let k = 0, q = at(i) * 4; k < 3; k++) f[i + k * n] = px[q + k] / 127.5 - 1;
      const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, H, W]) }), m = r[s.outputNames[0]].data; for (let i = 0; i < n; i++) sum[at(i)] += m[i] / 2;
    }
    postMessage({ m: sum });
  } catch (e) { ready = null; postMessage({ error: String(e && e.message || e) }); }
};
