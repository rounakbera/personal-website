// The two meshers, WebAssembly and JavaScript, must give exactly the same mesh: this builds every world in every style, and the fixed
// models, meshes each both ways and compares them byte for byte, then times both, cold (as on a first visit) and warm.
//   node perf/mesh.mjs
import { mesh } from '../src/vox.js';
import { meshFast, wasm } from '../src/wmesh.js';
import { BUILD_WORLD } from '../src/worlds.js';
import { WORLDS, sunModel, moonModel } from '../src/styles.js';
import { headModel, nameModel, iconModel, signModel, shuffleModel } from '../src/head.js';

if (!wasm) { console.error('the WebAssembly mesher did not load'); process.exit(1); }
const models = [];
for (const [k, w] of Object.entries(WORLDS)) for (const [look] of w.looks) for (const seed of [4, 21]) models.push([`${k} ${look} ${seed}`, BUILD_WORLD[k](seed, look).m, { glow: true, floor: true }]);
models.push(['head', headModel(), {}], ['head blinking', headModel(true), {}], ['name', nameModel(), { centre: true }], ['sun', sunModel(), {}], ['planet', moonModel(true), {}], ['shuffle', shuffleModel(), { centre: true }],
  ...['github', 'linkedin', 'scroll', 'mail'].map((k) => [k, iconModel(k), { centre: true }]), ...['GitHub', 'Copied!'].map((s) => ['sign ' + s, signModel(s), { centre: true }]));
let bad = 0, tw = 0, tj = 0;
for (const [n, m, o] of models) {
  let t = performance.now(); const a = meshFast(m, o); tw += performance.now() - t; t = performance.now(); const b = mesh(m, o); tj += performance.now() - t;
  const same = a.data.length === b.data.length && a.ix.length === b.ix.length && a.data.every((v, i) => v === b.data[i]) && a.ix.every((v, i) => v === b.ix[i]);
  if (!same) { bad++; console.log('differs:', n); }
}
console.log(`${models.length} models, ${bad ? bad + ' differ' : 'all identical'} | cold: WebAssembly ${tw.toFixed(0)} ms, JavaScript ${tj.toFixed(0)} ms`);
tw = tj = 0; for (const [, m, o] of models) { let t = performance.now(); meshFast(m, o); tw += performance.now() - t; t = performance.now(); mesh(m, o); tj += performance.now() - t; }
console.log(`warm: WebAssembly ${tw.toFixed(0)} ms, JavaScript ${tj.toFixed(0)} ms`);
process.exit(bad ? 1 : 0);
