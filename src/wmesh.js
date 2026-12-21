// The voxel mesher in WebAssembly (built from wasm/src/lib.rs into mesh-wasm.js), with mesh() from vox.js as the fallback: the same
// output, but no warm-up, which matters because every model is meshed once and the JavaScript version only gets fast after a while.
// It's small, so it's compiled on the spot, with no fetch to wait for
import { mesh } from './vox.js';
import B64 from './mesh-wasm.js';

let X = null;
try { X = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob(B64), (c) => c.charCodeAt(0)))).exports; } catch { X = null; }
export const wasm = !!X;   // whether the WebAssembly one is in use

export function meshFast(m, { glow = false, centre = false, floor = false } = {}) {
  if (!X) return mesh(m, { glow, centre, floor });
  const n = m.nx * m.ny * m.nz; X.reset();
  const pc = X.alloc(n * 4), pe = X.alloc(n), pi = X.alloc(n), pa = X.alloc(n), pp = X.alloc(n);
  const put = (p, a) => new Uint8Array(X.memory.buffer, p, a.byteLength).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  put(pc, m.c); put(pe, m.e); put(pi, m.id); put(pa, m.an); put(pp, m.ph);
  const q = X.mesh(m.nx, m.ny, m.nz, pc, pe, pi, pa, pp, glow ? 1 : 0, floor ? 1 : 0, centre ? m.nx / 2 : -m.ox, centre ? m.ny / 2 : -m.oy, centre ? m.nz / 2 : -m.oz);
  if (!q && n) return mesh(m, { glow, centre, floor });   // out of memory: the slow way
  return { data: new Uint8Array(X.memory.buffer, X.out_vertices(), q * 96).slice(), ix: new Uint32Array(X.memory.buffer, X.out_indices(), q * 6).slice() };
}
