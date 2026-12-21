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
const AO = [.55, .7, .86, 1], AO8 = AO.map((v) => v * 255);
const RAD = 6;
export const STRIDE = 24;
// the glow a light spreads about it: every offset within RAD of the light, and how much of its light reaches there
const KER = (() => { const o = []; for (let X = -RAD; X <= RAD; X++) for (let Z = -RAD; Z <= RAD; Z++) for (let Y = -RAD; Y <= RAD; Y++) { const d = Math.sqrt(X * X + Y * Y + Z * Z); if (d < RAD) o.push(X, Y, Z, (1 - d / RAD) ** 2 / (1 + d * .6)); } return new Float32Array(o); })();

// One quad per open face, four corners each, with corner shade (ambient occlusion), and glow from nearby lights baked in.
// Works on a copy of the grid with a one-cell empty border, so no neighbour lookup needs a bounds check
export function mesh(m, { glow = false, centre = false, floor = false } = {}) {
  const { nx, ny, nz, c, e, id, an, ph } = m, idx = (x, y, z) => (x * nz + z) * ny + y;
  const PY = ny + 2, PZ = nz + 2, SX = PZ * PY, P = new Uint8Array((nx + 2) * SX);
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) { const i = idx(x, 0, z), o = (x + 1) * SX + (z + 1) * PY + 1; for (let y = 0; y < ny; y++) if (c[i + y]) P[o + y] = 1; }
  const step = DIRS.map(([x, y, z]) => x * SX + z * PY + y), su = UV.map(([U]) => U[0] * SX + U[2] * PY + U[1]), sv = UV.map(([, V]) => V[0] * SX + V[2] * PY + V[1]);
  let G = null;
  if (glow) {
    G = new Float32Array(nx * ny * nz * 3); const n = KER.length;
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
      const i = idx(x, y, z); if (e[i] < 90 || an[i] > 2 && an[i] !== 8) continue;
      const col = c[i], k = e[i] / 255, r = (col >> 16 & 255) / 255 * k, g = (col >> 8 & 255) / 255 * k, b = (col & 255) / 255 * k;
      const near = x >= RAD && z >= RAD && y >= RAD && x < nx - RAD && z < nz - RAD && y < ny - RAD;
      for (let t = 0; t < n; t += 4) {
        const X = x + KER[t], Y = y + KER[t + 1], Z = z + KER[t + 2]; if (!near && (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz)) continue;
        const f = KER[t + 3], j = ((X * nz + Z) * ny + Y) * 3; G[j] += r * f; G[j + 1] += g * f; G[j + 2] += b * f;
      }
    }
  }
  // count the open faces, so everything is written straight into buffers of the right size
  let q = 0;
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
    const o = (x + 1) * SX + (z + 1) * PY + y + 1; if (!P[o]) continue;
    for (let d = 0; d < 6; d++) if (!P[o + step[d]] && !(floor && d === 3 && y === 0)) q++;
  }
  const buf = new ArrayBuffer(q * 4 * STRIDE), f = new Float32Array(buf), u = new Uint8Array(buf), ix = new Uint32Array(q * 6);
  const cx = centre ? nx / 2 : -m.ox, cy = centre ? ny / 2 : -m.oy, cz = centre ? nz / 2 : -m.oz, ao = [0, 0, 0, 0];
  let k6 = 0; q = 0;
  for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
    const o = (x + 1) * SX + (z + 1) * PY + y + 1; if (!P[o]) continue;
    const i = idx(x, y, z), col = c[i], cr = col >> 16 & 255, cg = col >> 8 & 255, cb = col & 255, ei = e[i], ii = id[i], ai = an[i], pi = ph[i];
    for (let d = 0; d < 6; d++) {
      const a0 = o + step[d]; if (P[a0] || (floor && d === 3 && y === 0)) continue;
      const [dx, dy, dz] = DIRS[d], [U, V] = UV[d], ax = x + dx, ay = y + dy, az = z + dz, U1 = su[d], V1 = sv[d];
      let gr = 0, gg = 0, gb = 0;
      if (G && ax >= 0 && ay >= 0 && az >= 0 && ax < nx && ay < ny && az < nz) { const j = idx(ax, ay, az) * 3; gr = Math.min(255, G[j] * 120); gg = Math.min(255, G[j + 1] * 120); gb = Math.min(255, G[j + 2] * 120); }
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const a = k & 1, b = k >> 1, pu = a ? U1 : -U1, pv = b ? V1 : -V1;
        const s1 = P[a0 + pu], s2 = P[a0 + pv], s3 = P[a0 + pu + pv], w = s1 && s2 ? 0 : 3 - s1 - s2 - s3; ao[k] = w; sum += AO[w];
        const p = (q * 4 + k) * 6, B = p * 4;
        f[p] = x + (dx > 0 ? 1 : 0) + a * U[0] + b * V[0] - cx; f[p + 1] = y + (dy > 0 ? 1 : 0) + a * U[1] + b * V[1] - cy; f[p + 2] = z + (dz > 0 ? 1 : 0) + a * U[2] + b * V[2] - cz;
        u[B + 12] = d; u[B + 13] = ii; u[B + 14] = ai; u[B + 15] = pi; u[B + 16] = cr; u[B + 17] = cg; u[B + 18] = cb;
        u[B + 20] = gr; u[B + 21] = gg; u[B + 22] = gb; u[B + 23] = ei;
      }
      const fl = Math.round(sum / 4 * 255); for (let k = 0; k < 4; k++) u[(q * 4 + k) * STRIDE + 19] = fl;
      const v = q * 4; if (ao[0] + ao[3] < ao[1] + ao[2]) { ix[k6] = v; ix[k6 + 1] = v + 1; ix[k6 + 2] = v + 2; ix[k6 + 3] = v + 1; ix[k6 + 4] = v + 3; ix[k6 + 5] = v + 2; } else { ix[k6] = v; ix[k6 + 1] = v + 1; ix[k6 + 2] = v + 3; ix[k6 + 3] = v; ix[k6 + 4] = v + 3; ix[k6 + 5] = v + 2; }
      k6 += 6; q++;
    }
  }
  return { data: u, ix };
}
