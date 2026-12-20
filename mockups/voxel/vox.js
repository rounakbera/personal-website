// Voxel models: a dense grid of coloured cells, and a mesher that keeps only exposed faces and bakes
// corner occlusion and the glow of nearby emissive cells into the vertices.
export const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const hash = (x, y, s = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const hash3 = (x, y, z, s = 0) => hash(x + Math.imul(z, 7919), y, s);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const pack = (h) => parseInt(h.slice(1), 16) | 0x1000000;
export const noise = (x, y, cell, s) => {
  const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(x0, y0, s), hash(x0 + 1, y0, s), sx), lerp(hash(x0, y0 + 1, s), hash(x0 + 1, y0 + 1, s), sx), sy);
};

// how an emissive cell behaves: 0 always lit, 1 only at night, 2 blinks, 3 a pulse running along `phase`, 4 lit without spilling light on its surroundings.
// The city's: 5 a window switched on and off now and then (phase: which group), 6 a screen (phase: which), 7 light climbing a wall, 8 a hanging sign that wipes on or stutters
// (phase: sign * 8 + letter), 9 lights chasing round an edge (phase: place along it), 10 the beating rim of a heart, 11 an eye that looks about and blinks (phase: row * 9 + column)
export class Model {
  constructor(nx, ny, nz, ox = 0, oy = 0, oz = 0) {
    Object.assign(this, { nx, ny, nz, ox, oy, oz });
    const n = nx * ny * nz;
    this.c = new Uint32Array(n); this.e = new Uint8Array(n); this.id = new Uint8Array(n); this.an = new Uint8Array(n); this.ph = new Uint8Array(n);
    this.cur = 0;           // landmark id stamped on whatever is drawn
  }
  at(x, y, z) { x -= this.ox; y -= this.oy; z -= this.oz; return x < 0 || y < 0 || z < 0 || x >= this.nx || y >= this.ny || z >= this.nz ? -1 : (x * this.nz + z) * this.ny + y; }
  has(x, y, z) { const i = this.at(x, y, z); return i >= 0 && this.c[i] !== 0; }
  // colour: '#rrggbb', or an array of tones picked per cell
  set(x, y, z, col, emit = 0, anim = 0, phase = 0) {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    const i = this.at(x, y, z); if (i < 0) return;
    if (Array.isArray(col)) col = col[Math.floor(hash3(x, y, z, 5) * col.length)];
    this.c[i] = pack(col); this.e[i] = Math.round(emit * 255); this.an[i] = anim; this.ph[i] = phase & 255; this.id[i] = this.cur;
  }
  del(x, y, z) { const i = this.at(Math.round(x), Math.round(y), Math.round(z)); if (i >= 0) { this.c[i] = 0; this.e[i] = 0; } }
  box(x0, y0, z0, x1, y1, z1, col, ...r) { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) this.set(x, y, z, typeof col === 'function' ? col(x, y, z) : col, ...r); }
  ball(cx, cy, cz, rx, ry, rz, col, rough = 0, s = 1, ...r) {
    for (let x = Math.floor(cx - rx); x <= cx + rx + 1; x++) for (let y = Math.floor(cy - ry); y <= cy + ry + 1; y++) for (let z = Math.floor(cz - rz); z <= cz + rz + 1; z++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
      if (d < 1 - rough * hash3(x, y, z, s)) this.set(x, y, z, typeof col === 'function' ? col(x, y, z) : col, ...r);
    }
  }
  line(a, b, w, col, ...r) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 1.5) + 1;
    for (let i = 0; i <= n; i++) { const p = mix(a, b, i / n); if (w <= .6) this.set(...p, col, ...r); else this.ball(...p, w, w, w, col, 0, 1, ...r); }
  }
}

const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const UV = [[[0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 1, 0]]];
const AO = [.55, .7, .86, 1];
const RAD = 6;
export const STRIDE = 24;

export function mesh(m, { glow = false, centre = false, floor = false } = {}) {
  const { nx, ny, nz, c, e } = m, idx = (x, y, z) => (x * nz + z) * ny + y;
  const solid = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz && c[idx(x, y, z)] ? 1 : 0;
  let G = null;
  if (glow) {
    G = new Float32Array(nx * ny * nz * 3);
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
      const i = idx(x, y, z); if (e[i] < 90 || m.an[i] > 2 && m.an[i] !== 8) continue;
      const col = c[i], k = e[i] / 255, r = (col >> 16 & 255) / 255 * k, g = (col >> 8 & 255) / 255 * k, b = (col & 255) / 255 * k;
      for (let X = Math.max(0, x - RAD); X <= Math.min(nx - 1, x + RAD); X++) for (let Z = Math.max(0, z - RAD); Z <= Math.min(nz - 1, z + RAD); Z++) for (let Y = Math.max(0, y - RAD); Y <= Math.min(ny - 1, y + RAD); Y++) {
        const d = Math.sqrt((X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2); if (d >= RAD) continue;
        const f = (1 - d / RAD) ** 2 / (1 + d * .6), j = idx(X, Y, Z) * 3; G[j] += r * f; G[j + 1] += g * f; G[j + 2] += b * f;
      }
    }
  }
  let cap = 1 << 14, buf = new ArrayBuffer(cap * 4 * STRIDE), f = new Float32Array(buf), u = new Uint8Array(buf), q = 0;
  const flips = [], cx = centre ? nx / 2 : -m.ox, cy = centre ? ny / 2 : -m.oy, cz = centre ? nz / 2 : -m.oz;
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
    const i = idx(x, y, z), col = c[i]; if (!col) continue;
    for (let d = 0; d < 6; d++) {
      const [dx, dy, dz] = DIRS[d]; if (solid(x + dx, y + dy, z + dz) || (floor && d === 3 && y === 0)) continue;
      if (q === cap) { cap *= 2; const nb = new ArrayBuffer(cap * 4 * STRIDE); new Uint8Array(nb).set(u); buf = nb; f = new Float32Array(buf); u = new Uint8Array(buf); }
      const [U, V] = UV[d], ax = x + dx, ay = y + dy, az = z + dz, ao = [];
      let gr = 0, gg = 0, gb = 0;
      if (G && ax >= 0 && ay >= 0 && az >= 0 && ax < nx && ay < ny && az < nz) { const j = idx(ax, ay, az) * 3; gr = G[j]; gg = G[j + 1]; gb = G[j + 2]; }
      for (let k = 0; k < 4; k++) {
        const a = k & 1, b = k >> 1, su = a ? 1 : -1, sv = b ? 1 : -1;
        const s1 = solid(ax + su * U[0], ay + su * U[1], az + su * U[2]), s2 = solid(ax + sv * V[0], ay + sv * V[1], az + sv * V[2]);
        const s3 = solid(ax + su * U[0] + sv * V[0], ay + su * U[1] + sv * V[1], az + su * U[2] + sv * V[2]);
        const o = s1 && s2 ? 0 : 3 - s1 - s2 - s3; ao[k] = o;
        const p = (q * 4 + k) * (STRIDE / 4), B = p * 4;
        f[p] = x + (dx > 0 ? 1 : 0) + a * U[0] + b * V[0] - cx; f[p + 1] = y + (dy > 0 ? 1 : 0) + a * U[1] + b * V[1] - cy; f[p + 2] = z + (dz > 0 ? 1 : 0) + a * U[2] + b * V[2] - cz;
        u[B + 12] = d; u[B + 13] = m.id[i]; u[B + 14] = m.an[i]; u[B + 15] = m.ph[i];
        u[B + 16] = col >> 16 & 255; u[B + 17] = col >> 8 & 255; u[B + 18] = col & 255; u[B + 19] = AO[o] * 255;
        u[B + 20] = Math.min(255, gr * 120); u[B + 21] = Math.min(255, gg * 120); u[B + 22] = Math.min(255, gb * 120); u[B + 23] = e[i];
      }
      const fl = Math.round(ao.reduce((v, o) => v + AO[o], 0) / 4 * 255); for (let k = 0; k < 4; k++) u[(q * 4 + k) * STRIDE + 19] = fl;
      flips.push(ao[0] + ao[3] < ao[1] + ao[2]); q++;
    }
  }
  const ix = new Uint32Array(q * 6);
  for (let k = 0; k < q; k++) ix.set(flips[k] ? [0, 1, 2, 1, 3, 2].map((v) => v + k * 4) : [0, 1, 3, 0, 3, 2].map((v) => v + k * 4), k * 6);
  return { data: new Uint8Array(buf, 0, q * 4 * STRIDE), ix };
}
