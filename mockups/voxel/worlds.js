// The worlds, grown from a seed and a look: a season for the island, a style or colour scheme elsewhere. Big, plain shapes: each voxel is meant to be read.
// build(seed, look) returns the land, its water cells, the four link landmarks and what moves about.
import { RUINS, BUILD, MARK, BOAT } from './ruins.js';
import { CITY, city, carModel } from './city.js';
import { Model, rng, hash, hash3, hex, noise, smooth, clamp, lerp } from './vox.js';
const H = 28, Q = Math.SQRT1_2, SEAS = ['spring', 'summer', 'autumn', 'winter'];

// tame: a straighter, narrower river, with the landmarks set back from it, for worlds with big buildings along the banks
const start = (seed, tame) => {
  const m = new Model(56, 70, 56, -H, -32, -H), r = rng(seed * 7919 + 13), ph = r() * 6.28, k1 = r(), k2 = r(), amp = tame ? .8 + k1 * .4 : 1.5 + k1 * 1.8, wid = tame ? 2.9 + k2 * .2 : 2.9 + k2 * .6;
  const river = (x, z) => { const s = (x + z + 1) * Q, a = (x - z) * Q - Math.sin(s * .13 + ph) * amp * smooth(39, 20, Math.abs(s)); return { s, a, d: Math.abs(a) - wid }; };
  const marks = (tame ? [[-22, 4.5], [-9.6, 13.5], [9.6, 13.5], [22, 4.5]] : [[-21, 0], [-9, 12.5], [8.5, 12.5], [21, 0]]).map(([u, d]) => { u += (r() - .5) * (tame ? .8 : 2.4); d += (r() - .5) * 3; const at = () => ({ x: Math.round((d + u) * Q), z: Math.round((d - u) * Q) }); for (let k = 0; k < 6 && river(at().x, at().z).d < 6; k++) u += Math.sign(u); return at(); });   // set back from the bank
  return { m, r, river, marks, near: (x, z, d) => marks.some((p) => Math.hypot(p.x - x, p.z - z) < d), wid, seed };
};
const shuffle = (a, r) => a.map((k) => [r(), k]).sort((p, q) => p[0] - q[0]).map((v) => v[1]);
const edge = (p, half, seed, rough) => (x, z) => { const a = Math.abs(x + .5) / half, b = Math.abs(z + .5) / half; return (1 - (a ** p + b ** p) ** (1 / p)) * half + (noise(x + 100, z + 100, 7, seed) - .5) * rough; };
const grid = () => { const h = new Int16Array(56 * 56).fill(-99), i = (x, z) => (x + H) * 56 + z + H; return { set: (x, z, v) => { h[i(x, z)] = v; }, at: (x, z) => x < -H || z < -H || x >= H || z >= H ? -99 : h[i(x, z)] }; };
const each = (f) => { for (let x = -H; x < H; x++) for (let z = -H; z < H; z++) f(x, z); };

function riverCells(is, yOff, fall, off) {
  const at = new Map(), key = (x, z) => x * 1000 + z; each((x, z) => { const w = is(x, z); if (w) at.set(key(x, z), { x, z, w: 1, shore: 99, sea: 0, ...w }); });
  for (const c of at.values()) c.sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => { const X = c.x + a, Z = c.z + b; if (X < -H || X >= H || Z < -H || Z >= H || off?.(X, Z)) return c.y - fall; return at.has(key(X, Z)) ? c.y - 2 : null; });
  return [...at.values()];
}
// the sea: fine cells near the land, coarser ones out to the horizon (the shader bends it over the edge of the world)
function seaCells(hAt, river, e) {
  const at = new Map(), key = (x, z) => x * 1000 + z, R = 40; let q = [];
  for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) if (hAt(x, z) < 0) { const v = river(x, z), inland = e(x, z) > 0; at.set(key(x, z), { x, z, w: 1, y: .5, sea: inland ? 0 : 1, shore: 99, s: v.s, acr: v.a }); }
  const N = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const c of at.values()) if (N.some(([a, b]) => hAt(c.x + a, c.z + b) >= 0)) { c.shore = 1; q.push(c); }
  while (q.length) { const n = []; for (const c of q) for (const [a, b] of N) { const o = at.get(key(c.x + a, c.z + b)); if (o && o.shore > c.shore + 1) { o.shore = c.shore + 1; n.push(o); } } q = n; }
  for (const c of at.values()) c.sides = N.map(([a, b]) => Math.abs(c.x + a + .5) > R || Math.abs(c.z + b + .5) > R || at.has(key(c.x + a, c.z + b)) ? c.y - 2 : null);
  const out = [...at.values()];
  for (const [lo, hi, w] of [[40, 72, 2], [72, 168, 4], [168, 424, 8]]) for (let x = -hi; x < hi; x += w) for (let z = -hi; z < hi; z += w) { const r = Math.hypot(x, z); if (r > hi + 8 || (x >= -lo && x < lo && z >= -lo && z < lo && (w < 4 || r < lo + 8 - w))) continue; const y = .5, d = y - w * (w > 4 ? 4 : 2); out.push({ x, z, w, y, sea: 1, shore: r - 24, s: 0, acr: 0, sides: [x >= 0 ? d : null, x < 0 ? d : null, z >= 0 ? d : null, z < 0 ? d : null] }); }
  return out;
}

/* ---------- plants ---------- */
const BARK = '#733e39';
const blob = (m, x, y, z, R, pal) => { (m.src ||= []).push([x, y, z, R, pal]); blob0(m, x, y, z, R, pal); };   // src: where leaves and petals come loose
const blob0 = (m, x, y, z, R, pal) => m.ball(x, y, z, R, R * .85, R, (a, b, c) => { const t = (b - y) / R + (hash3(a >> 1, b >> 1, c >> 1, 3) - .5) * .5; return t > .35 ? pal[2] : t > -.35 ? pal[1] : pal[0]; });
const canopy = (m, x, y, z, R, pal, r) => { blob(m, x, y + R * .35, z, R * .85, pal); for (let i = 0; i < 4; i++) { const a = i * 1.57 + r(); blob(m, x + Math.cos(a) * R * .55, y - R * .1 + r() * R * .25, z + Math.sin(a) * R * .55, R * .6, pal); } };
const dots = (m, x, y, z, R, cols, p, s) => { for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) { const X = Math.round(x + a), Y = Math.round(y + b), Z = Math.round(z + c); if (m.has(X, Y, Z) && !m.has(X, Y + 1, Z) && hash3(X, Y, Z, s) < p) m.set(X, Y, Z, cols[Math.floor(hash3(X, Y, Z, 9) * cols.length)]); } };
const trunk = (m, x, y, z, h, w, c = BARK) => { for (let i = -2; i < h; i++) m.box(x, y + i, z, x + w, y + i, z + w, c); };
const cone = (m, x, y, z, h, R, tiers, pal, snow) => {
  m.box(x, y - 1, z, x, y + 2, z, BARK); const t = (h - 1) / tiers;
  for (let i = 0; i < tiers; i++) { const r0 = lerp(R, 1.3, i / Math.max(1, tiers - 1)), y0 = Math.round(y + 1 + i * t), hh = Math.ceil(t) + 1; for (let k = 0; k < hh; k++) { const rr = r0 * (1 - k / (hh + .8)); for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) if (Math.hypot(a, b) <= rr + .2) m.set(x + a, y0 + k, z + b, k === 0 ? pal[0] : pal[1]); } }
  m.set(x, y + h, z, snow ? '#ffffff' : pal[2]); if (!snow) return;
  // snow lies in patches on the shoulders of the boughs, so the tree under it still reads as green
  for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) for (let k = 2; k < h; k++) { const X = x + a, Y = y + k, Z = z + b; if (m.has(X, Y, Z) && !m.has(X, Y + 1, Z) && (k > h - 3 || noise(X * 1.3 + 90, Z * 1.3 + Y * 2 + 90, 2.4, 17) > .56)) m.set(X, Y, Z, '#ffffff'); }
};
// a bare tree: limbs leave the trunk one above the other, climb outward and fork; snow lies only here and there along them
const twig = (m, a, b, c) => { const n = Math.ceil(Math.max(...a.map((v, i) => Math.abs(b[i] - v)))); for (let i = 0; i <= n; i++) m.set(...a.map((v, k) => lerp(v, b[k], i / n)), c); };   // one voxel a step: as thin as wood gets here
const bare = (m, x, y, z, H, w, c, r) => {
  const limb = (p, a, rise, len, n) => { const q = [p[0] + Math.cos(a) * len, p[1] + len * rise, p[2] + Math.sin(a) * len]; twig(m, p, q, c); if (len > 2) for (let k = 1; k <= len; k++) { const t = k / len, X = Math.round(lerp(p[0], q[0], t)), Y = Math.round(lerp(p[1], q[1], t)), Z = Math.round(lerp(p[2], q[2], t)); if (hash3(X, Y, Z, 31) < .3 && !m.has(X, Y + 1, Z)) m.set(X, Y + 1, Z, '#ffffff'); } if (n) { limb(q, a - .55 - r() * .3, rise + .35, len * .62, n - 1); limb(q, a + .5 + r() * .3, rise + .1, len * .7, n - 1); } };
  const n = H > 8 ? 6 : 4, a0 = r() * 6.28, cx = x + w / 2, cz = z + w / 2; m.line([cx, y, cz], [cx, y + H * .78, cz], .5, c);
  for (let i = 0; i < n; i++) { const t = i / (n - 1), a = a0 + i * 2.4; limb([cx, y + H * (.26 + t * .46), cz], a, .75 + t * .7, H * lerp(.3, .17, t), H > 8 ? 1 : 0); }
};
const palm = (m, x, y, z, h, L, n, r, snow) => { const a0 = r() * 6.28, big = h > 9; let px = x, pz = z; for (let i = -1; i <= h; i++) { const t = i / h; px = Math.round(x + Math.cos(a0) * h * .16 * t * t); pz = Math.round(z + Math.sin(a0) * h * .16 * t * t); m.box(px, y + i, pz, px + (big ? 1 : 0), y + i, pz + (big ? 1 : 0), i % 3 ? '#b86f50' : '#733e39'); }
  const T = y + h + 1; for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.28; for (let k = 0; k <= L; k += .5) { const t = k / L, X = px + Math.cos(a) * k, Z = pz + Math.sin(a) * k, Y = T + Math.sin(t * 2.5) * L * .26 - t * t * L * .5; m.set(X, Y, Z, snow ? '#ffffff' : t < .55 ? '#63c74d' : '#3e8948'); if (big && t > .2 && t < .8) { m.set(X - Math.sin(a), Y - .6, Z + Math.cos(a), '#3e8948'); } } } m.set(px, T, pz, '#63c74d'); m.set(px + 1, T - 2, pz + 1, '#be4a2f'); m.set(px - 1, T - 2, pz, '#be4a2f'); };

/* ---------- the island, in its ocean ---------- */
const G = { spring: ['#63c74d', '#3e8948'], summer: ['#3e8948', '#63c74d'], autumn: ['#3e8948', '#b86f50'], winter: ['#ffffff', '#c0cbdc'] };
const OAK = { spring: ['#b55088', '#f6757a', '#f5b8c4'], summer: ['#265c42', '#3e8948', '#63c74d'], autumn: ['#be4a2f', '#f77622', '#feae34'] }, PINE = ['#193c3e', '#265c42', '#3e8948'];
const FRUIT = { spring: ['#8b9bb4', '#ffffff', '#ffffff'], summer: ['#265c42', '#3e8948', '#63c74d'], autumn: ['#733e39', '#a22633', '#be4a2f'] };
const BIRCH = { spring: ['#3e8948', '#63c74d', '#a8d95c'], summer: ['#3e8948', '#63c74d', '#a8d95c'], autumn: ['#f77622', '#feae34', '#fee761'] };
function island(seed, season) {
  const W = start(seed), { m, r, river, marks, near } = W, tr = rng(seed + 303), win = season === 'winter', g = G[season], e = edge(3.4, 24, seed, 6), hs = grid();
  const side = r() < .5 ? -1 : 1, pk = { x: Math.round((-13 + side * 11) * Q), z: Math.round((-13 - side * 11) * Q) };
  each((x, z) => {
    const d = e(x, z), R = river(x, z); let h = d < 0 ? -1.4 + d * .7 : d < 2.4 ? 1 : 2 + Math.floor(smooth(2.4, 8, d) * noise(x + 60, z + 60, 10, seed + 3) * 3.6);
    if (d > 2) h += Math.round(10 * Math.exp(-((x - pk.x) ** 2 + (z - pk.z) ** 2) / 34) * smooth(2, 6, d)); if (d > 0) h = R.d < 0 ? -2 : Math.min(h, 1 + Math.floor(R.d * .9));
    const top = Math.round(h); hs.set(x, z, top < -4 ? -9 : top); if (top < -4) return; const sand = d < 2.8 || (R.d < 1 && top < 2);
    for (let y = -6; y <= top; y++) m.set(x, y, z, top > 7 ? (win || y > 10 ? '#ffffff' : y > 7 ? '#8b9bb4' : '#5a6988') : sand ? '#ead4aa' : y === top ? (noise(x + 33, z + 33, 5, seed) > .62 ? g[1] : g[0]) : '#b86f50');
  });
  const kinds = shuffle(['light', ...shuffle(['oak', 'pine', 'birch', 'fruit'], tr).slice(0, 3)], r);
  marks.forEach((p, i) => { m.cur = i + 1; const y = p.y = Math.max(1, hs.at(p.x, p.z)) + 1, { x, z } = p, k = kinds[i];
    if (k === 'oak') { trunk(m, x, y, z, 6, 1); if (win) bare(m, x, y, z, 12, 1, BARK, tr); else canopy(m, x + .5, y + 7.5, z + .5, 4.6, OAK[season], tr); p.h = win ? 14 : 12; }
    // a lighthouse, always one of the four: shorter on high ground, so its light stays level with the trees
    if (k === 'light') {
      const L = clamp(14 - y, 6, 10), disc = (Y, R, c, ...q) => { for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (Math.hypot(a, b) <= R) m.set(x + a, y + Y, z + b, c, ...q); };
      for (let q = -3; q < 1; q++) disc(q, 3.7, '#8b9bb4'); for (let q = 1; q <= L; q++) disc(q, lerp(2.9, 2.1, q / L), ((q - 1) / 2.5 | 0) % 2 ? '#e43b44' : '#ffffff');
      disc(L + 1, 3.2, '#3a4466'); disc(L + 2, 1.5, '#feae34', 1, 1); disc(L + 3, 1.5, '#feae34', 1, 1); disc(L + 4, 2.3, win ? '#ffffff' : '#a22633'); disc(L + 5, 1, win ? '#ffffff' : '#a22633');
      for (const [a, b] of [[2, 2], [2, -2], [-2, 2], [-2, -2]]) m.set(x + a, y + L + 2, z + b, '#3a4466');   // the gallery's rail
      m.box(x, y + 1, z + 2, x, y + 2, z + 3, '#3e2731'); m.del(x, y + 1, z + 4); m.set(x + 2, y + 5, z, '#feae34', 1, 1); m.set(x, y + L - 1, z + 2, '#feae34', 1, 1); p.h = L + 5; p.keep = 1; }
    if (k === 'pine') { cone(m, x, y, z, 13, 4.6, 4, PINE, win); p.h = 14; }
    if (k === 'birch') { for (let q = -1; q < 8; q++) m.box(x, y + q, z, x + 1, y + q, z + 1, q % 3 === 1 ? '#3a4466' : '#ffffff'); if (win) bare(m, x, y, z, 12, 1, '#8b9bb4', tr); else { blob(m, x + .5, y + 8, z + .5, 3.6, BIRCH[season]); blob(m, x + .5, y + 11, z + .5, 2.4, BIRCH[season]); } p.h = 13; }
    if (k === 'fruit') { const a = rng(seed + 304);   // a broad fruit tree: white blossom, then red apples, then russet leaves
      if (!win) { const c = FRUIT[season]; trunk(m, x, y, z, 5, 1); canopy(m, x + .5, y + 8, z + .5, 4.6, c, a); if (season === 'summer') for (let X = x - 9; X <= x + 10; X++) for (let Z = z - 9; Z <= z + 10; Z++) for (let Y = y + 4; Y < y + 15; Y++) if (m.has(X, Y, Z) && hash3(X, Y, Z, 37) < .07) m.set(X, Y, Z, '#e43b44'); } else { // in the snow, a holly with berries and a white cap
        trunk(m, x, y, z, 5, 1); canopy(m, x + .5, y + 7, z + .5, 4.4, PINE, a); for (let X = x - 8; X <= x + 9; X++) for (let Z = z - 8; Z <= z + 9; Z++) for (let Y = y + 3; Y < y + 14; Y++) { if (!m.has(X, Y, Z)) continue; if (!m.has(X, Y + 1, Z) && Y > y + 7 && noise(X + 70, Z + 70, 3, 23) > .34) m.set(X, Y, Z, '#ffffff'); else if (hash3(X, Y, Z, 37) < .07) m.set(X, Y, Z, '#e43b44'); } }
      p.h = win ? 12 : 13; } });
  m.cur = 0;
  let cab = null; for (let i = 0; i < 500 && !cab; i++) { const x = Math.round((r() - .5) * 34), z = Math.round((r() - .5) * 34); if (e(x, z) < 6 || river(x, z).d < 5 || near(x, z, 7) || Math.hypot(x - pk.x, z - pk.z) < 9) continue; cab = { x, z, y: hs.at(x, z) }; }
  if (cab) { const { x, z, y } = cab; m.box(x - 2, y - 2, z - 2, x + 2, y + 3, z + 2, '#b86f50'); for (let k = 0; k < 4; k++) m.box(x - 3, y + 4 + k, z - 3 + k, x + 3, y + 4 + k, z + 3 - k, win ? '#ffffff' : '#a22633'); m.box(x, y + 1, z + 2, x, y + 2, z + 2, '#3e2731'); for (const a of [-2, 2]) m.set(x + a, y + 2, z, '#feae34', 1, 1); m.set(x - 1, y + 2, z + 2, '#feae34', 1, 1); m.box(x + 2, y + 5, z - 1, x + 2, y + 8, z - 1, '#5a6988'); }
  // in winter the icons clear the topmost twigs
  if (win) for (const p of marks) { if (p.keep) continue; let t = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) for (let k = 1; k < 24; k++) if (m.has(p.x + a, p.y + k, p.z + b)) t = Math.max(t, k); p.h = Math.min(t + 1, 18 - p.y); for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) for (let k = p.h; k < 24; k++) m.del(p.x + a, p.y + k, p.z + b); }
  const bs = -5 + r() * 5; each((x, z) => { const R = river(x, z), o = Math.abs(R.s - bs), sp = W.wid + 2.6; if (o < 1.6 && Math.abs(R.a) < sp) { const y = Math.round(2 + Math.cos(R.a / sp * 1.5) * 1.6); m.set(x, y, z, '#b86f50'); if (o > .9) m.set(x, y + 1, z, '#733e39'); } });
  const spots = []; for (let i = 0; i < 700 && spots.length < 13; i++) { const x = Math.round((r() - .5) * 44), z = Math.round((r() - .5) * 44), y = hs.at(x, z), k = r(); if (e(x, z) < 3.5 || river(x, z).d < 2.5 || near(x, z, 6.5) || y > 6 || (cab && Math.hypot(cab.x - x, cab.z - z) < 6) || (Math.abs(river(x, z).s - bs) < 4 && river(x, z).d < 5) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 5)) continue; spots.push({ x, z }); if (k < .55) cone(m, x, y + 1, z, 7, 2.6, 3, PINE, win); else { trunk(m, x, y + 1, z, 3, 0); if (win) bare(m, x, y + 1, z, 8, 0, BARK, tr); else blob(m, x, y + 5, z, 2.5, OAK[season]); } }
  if (!win) each((x, z) => { const y = hs.at(x, z), k = hash(x, z, seed + 40); if (y < 2 || y > 6 || e(x, z) < 3 || river(x, z).d < 1.2 || m.has(x, y + 1, z)) return; if (k < (season === 'spring' ? .05 : .022)) m.set(x, y + 1, z, season === 'autumn' ? '#f77622' : ['#ffffff', '#fee761', '#f6757a'][Math.floor(hash(x, z, 41) * 3)]); });
  return { ...W, cells: seaCells(hs.at, river, e), mover: 'boat' };
}

/* ---------- desert ruins over a cave ---------- */
// the island's open sea: a blue between the palette's two, in place of a purple it doesn't use
export const SEA_PAL = { '#68386c': '#1a6cae' };
const AU = '#feae34', CLAY = '#b86f50', AUL = '#fee761';
// each style's stone and ground take the place of palette colours this world doesn't use
export const ruinPal = (k) => { const { stone: S, ground: G, dark } = RUINS[k]; return { '#b55088': S[0], '#68386c': S[1], '#f6757a': S[2], '#193c3e': S[3], '#d9a07c': G[0], '#e4a672': G[1], '#be4a2f': G[2], '#e43b44': G[3], '#3e2731': dark, '#a22633': k === 'maya' ? '#9c4038' : '#a22633' }; };
function desert(seed, style) {
  const W = start(seed, true), { m, r, river, marks, near } = W, S = RUINS[style], [G0, G1, G2, G3] = S.ground, [STO, STD, STK, STX] = S.stone, wild = style === 'maya', hs = grid(), side = r() < .5 ? -1 : 1, FL = -20;
  const py = side > 0 ? { x: 4, z: -19 } : { x: -19, z: 4 }, tp = { x: py.z, z: py.x }, cheb = (x, z, p) => Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
  // a weathered mesa, not a slab: the rim wanders, its layers of sandstone wear back unevenly, and the floor below is a smaller crag of its own
  const e0 = edge(3, 27.6, seed, 7), e = (x, z) => Math.max(e0(x, z), Math.min(2.4, 10 - Math.min(cheb(x, z, py), cheb(x, z, tp)))), ef = edge(2.6, 26, seed + 9, 8), on = (x, z) => ef(x, z) > 1.5, layer = (y) => noise(50, y * 1.7 + 90, 2.3, seed + 12);
  // beds of sand and stone, folded a little, show all the way round and underneath
  const BEDS = wild ? [G2, G3, STD, G2, G3, G2, STK, G3, G2, STD, G3, G2] : style === 'greece' ? [G2, STD, G0, G2, G3, STK, STO, G2, STD, G3, G0, G2] : [G1, G2, G0, G1, G3, G2, '#ead4aa', G1, G2, G3, G0, G2], band = (x, y, z) => BEDS[(((Math.floor((y + noise(x + 70, z + 70, 13, seed + 14) * 5) / 1.35) % 12) + 12) % 12)];
  each((x, z) => {
    const d = Math.min(e(x, z), e(Math.round(x * .9), Math.round(z * .9))), R = river(x, z), warp = noise(x + 50, z + 50, 10, seed) * 7, dn = Math.abs(Math.sin((x * .8 + z * .35 + warp) * .22)); let h = 2 + (1 - dn) * 5 * noise(x + 90, z + 90, 14, seed + 2); h = lerp(2, h, smooth(9, 12, cheb(x, z, py)) * smooth(8, 11, cheb(x, z, tp)));
    h = R.d < 0 ? -1 : Math.min(h, 1 + R.d * .6); if (R.d >= 0 && d < 2) h -= (2 - d) * .8;
    if (d >= 0) {
      const top = Math.round(h), bot = -3 - Math.round(noise(x + 11, z + 11, 5, seed + 4) * 3 + smooth(0, 9, d) * 1.5), ripple = Math.sin((x * .5 - z * .9 + warp * 1.4) * 1.25) > .72; hs.set(x, z, top);
      for (let y = bot; y <= top; y++) { if (y < top - 1 && R.d > 1 && d < layer(y) * 2.6 - .4) continue; m.set(x, y, z, y === top ? (R.d >= 0 && R.d < 1.3 ? S.bank : S.ripple ? (ripple ? (style === 'egypt' ? '#ead4aa' : G1) : G0) : noise(x + 33, z + 33, 4, seed) > .58 ? G1 : G0) : band(x, y, z)); }
    }
    // the cave: an uneven floor
    const g = ef(x, z); if (g < 0) return; const f = FL + Math.round(noise(x + 40, z + 40, 7, seed + 6) * 2.6 - smooth(2, 0, g)), dd = Math.hypot(x, z) / 27, low = Math.max(-31, Math.round(FL - 2 - 9 * Math.max(0, 1 - dd ** 2) * (.5 + noise(x + 5, z + 5, 6, seed) * .9)));
    for (let y = low; y <= f; y++) m.set(x, y, z, y === f ? G2 : band(x, y, z));
  });
  const ceil = (x, z) => { for (let y = -9; y < 2; y++) if (m.has(x, y, z)) return y; return 0; }, flo = (x, z) => { for (let y = -10; y > FL - 8; y--) if (m.has(x, y, z)) return y; return FL; };
  const spike = (x, z, y, dir, L, R, c) => { for (let k = -1; k <= L; k++) { const w = R * (1 - k / (L + .5)); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (Math.hypot(a, b) <= Math.max(0, w)) { const X = x + a, Z = z + b; if (dir > 0 ? on(X, Z) : e(X, Z) > 2) m.set(X, y + dir * k, Z, k > L * .6 ? c[1] : c[0]); } } };
  // a heart of rock and stout corner pillars hold the desert up; spikes grow from both sides, and some have met
  const post = (x, z, R) => { for (let y = FL; y <= -4; y++) { const t = Math.abs((y + 12) / 8), w = R * (.62 + .5 * t * t); for (let a = -9; a <= 9; a++) for (let b = -9; b <= 9; b++) { const X = x + a, Z = z + b; if (Math.hypot(a, b) < w + noise(X + 60, Z + y + 60, 3, 5) * 1.2 - .5) m.set(X, y, Z, layer(y) > .5 ? G2 : G3); } } };
  post(-4, -4, 7); for (const [a, b] of [[-18, 17], [17, -18], [-17, -17], [20, 8], [7, 20]]) post(a + Math.round(r() * 2), b, 2.6 + r());
  for (let i = 0; i < 46; i++) { const x = Math.round((r() - .5) * 54), z = Math.round((r() - .5) * 54), L = 2 + r() * 6; spike(x, z, ceil(x, z), -1, Math.round(L), 1 + L * .16, [G3, G2]); } for (let i = 0; i < 26; i++) { const x = Math.round((r() - .5) * 52), z = Math.round((r() - .5) * 52), L = 2 + r() * 4; spike(x, z, flo(x, z), 1, Math.round(L), 1 + L * .2, [G2, G1]); }
  // what's buried down there: crystals, lamps, gold
  for (let i = 0; i < 9; i++) { const x = Math.round((r() - .5) * 50), z = Math.round((r() - .5) * 50), y = flo(x, z); if (y > FL + 4 || !on(x, z)) continue; const c = i % 3 ? AU : '#2ce8f5'; m.box(x, y, z, x, y + 3, z, c, .9); m.set(x + 1, y + 1, z, c, .9); m.set(x, y + 1, z + 1, c, .9); }
  for (const [a, b] of [[20, 2], [2, 20], [-20, 13], [13, -20]]) { const y = flo(a, b); if (ef(a, b) < 2.5) continue; m.box(a - 1, y, b - 1, a + 1, y + 1, b + 1, G0); m.box(a, y + 2, b, a, y + 4, b, G0); m.box(a - 1, y + 5, b - 1, a + 1, y + 5, b + 1, G1); m.set(a, y + 6, b, '#feae34', 1); }
  // time has been at all of it: columns of stone lose their tops, and the blocks lie where they fell
  const crumble = (x0, z0, x1, z1, y0, k, s) => { for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { let y = 34; while (y >= y0 && !m.has(x, y, z)) y--; for (let d = Math.floor((noise(x + 200, z + 200, 2.6, seed + s) - .36) * k); d > 0 && y >= y0; d--, y--) m.del(x, y, z); } };
  const ground = (x, z) => { let y = 34; while (y > -3 && !m.has(x, y, z)) y--; return y; }, dry = (x, z) => river(x, z).d > 1 && e(x, z) > 2;
  const rubble = (cx, cz, R, n, gold = .12) => { for (let i = 0; i < n; i++) { const a = r() * 6.28, d = R * (.5 + r() * .6), x = Math.round(cx + Math.cos(a) * d), z = Math.round(cz + Math.sin(a) * d), k = r(), c = r(); if (!dry(x, z) || near(x, z, 2.5)) continue; const y = ground(x, z) + 1, s = k < .4 ? 1 : 0; if (y > 8) continue; if (c < gold) { m.set(x, y, z, AU, .35); m.set(x + 1, y, z, AUL, .35); } else m.box(x, y, z, x + s, y + (k < .15 ? 1 : 0), z + s, c < .5 ? STD : c < .75 ? STK : STO); } };
  const c = { m, r, seed, e, river, hs, py, tp, ST: S.stone, crumble, rubble };
  if (style !== 'egypt') { BUILD[style].main(c); BUILD[style].temple(c); } else {
  // the pyramid, one corner fallen in on the gold it was hiding
  for (let k = -1; k < 10; k++) { const R = Math.min(8, 9 - k); m.box(py.x - R, 3 + k, py.z - R, py.x + R, 3 + k, py.z + R, (x, y, z) => hash3(x >> 1, y, z >> 1, seed) > .86 ? STD : STO); }   // fine courses, so the sides read as slopes
  for (let a = -8; a <= 8; a++) for (let b = -8; b <= 8; b++) { const X = py.x + a, Z = py.z + b, t = a + b - Math.abs(a - b) * .7 + (noise(X + 70, Z + 70, 2, seed) - .5) * 4, top = t > 3 ? Math.round(Math.max(3, 13 - (t - 3) * 2.2)) : 99; for (let y = 16; y > top; y--) m.del(X, y, Z); if (t > 4 && t < 12) { const g = top + (hash(X, Z, seed) > .6 ? 1 : 0); for (let y = top; y <= g; y++) if (y < 10) m.set(X, y, Z, hash(X, Z, 8) > .6 ? AUL : AU, .4); } }
  crumble(py.x - 8, py.z - 8, py.x - 2, py.z - 2, 3, 4, 21); m.box(py.x - 1, 11, py.z - 1, py.x, 12, py.z, AU, .4); m.set(py.x - 1, 13, py.z - 1, AUL, .5); rubble(py.x, py.z, 10, 26, .2);
  // the temple: a cracked floor, stumps of columns, one fallen in drums, and the altar still burning
  m.box(tp.x - 6, 2, tp.z - 5, tp.x + 6, 3, tp.z + 5, (x, y, z) => hash3(x >> 1, 0, z >> 1, seed) > .72 ? STK : STO); crumble(tp.x - 6, tp.z - 5, tp.x + 6, tp.z + 5, 3, 4, 22);
  const whole = r() * 5 | 0; [[-5, -5], [-1, -5], [3, -5], [-5, 3], [3, 3]].forEach(([a, b], i) => { const h = i === whole || i === (whole + 1) % 5 ? 8 : 1 + r() * 4 | 0; for (let y = 0; y < h; y++) m.box(tp.x + a, 3 + y, tp.z + b, tp.x + a + 1, 3 + y, tp.z + b + 1, y % 3 === 2 ? STK : STO); if (h === 8) { m.box(tp.x + a - 1, 11, tp.z + b - 1, tp.x + a + 2, 11, tp.z + b + 2, STD); m.box(tp.x + a, 10, tp.z + b, tp.x + a + 1, 10, tp.z + b + 1, AU, .25); m.del(tp.x + a + 2, 11, tp.z + b + 2); } else if (h > 1) m.del(tp.x + a + 1, 2 + h, tp.z + b); });
  for (let k = 0; k < 8; k++) if (k % 3 !== 2) m.box(tp.x - 2 + k, 4, tp.z + 1 + (k > 4 ? 1 : 0), tp.x - 2 + k, 5, tp.z + 2 + (k > 4 ? 1 : 0), k % 3 ? STD : STO);
  m.box(tp.x - 2, 4, tp.z - 2, tp.x, 4, tp.z - 1, STD); m.box(tp.x - 1, 5, tp.z - 2, tp.x - 1, 6, tp.z - 2, '#f77622', 1, 1); rubble(tp.x, tp.z, 8, 22);
  }
  // nothing stands in the river or right at its lip
  each((x, z) => { if (river(x, z).d < 1) for (let y = Math.max(0, hs.at(x, z) + 1); y < 30; y++) m.del(x, y, z); });
  const kinds = shuffle(S.kinds, r);
  marks.forEach((p, i) => { m.cur = i + 1; const { x, z } = p, y = p.y = Math.max(1, hs.at(x, z)) + 1, k = kinds[i];
    if (MARK[k]) p.h = MARK[k](c, x, y, z);
    if (k === 'obelisk') { m.box(x - 2, y - 2, z - 2, x + 2, y, z + 2, STD); m.box(x - 1, y + 1, z - 1, x + 1, y + 10, z + 1, STO); for (const q of [3, 7]) m.box(x - 1, y + q, z - 1, x + 1, y + q, z + 1, AU, .25); m.del(x + 1, y + 10, z + 1); m.del(x + 1, y + 9, z + 1); m.del(x + 1, y + 10, z); m.del(x, y + 10, z + 1); m.del(x + 1, y + 5, z + 1); m.del(x - 1, y + 10, z + 1); m.del(x + 2, y, z + 2); m.del(x + 2, y, z + 1);
      m.box(x + 3, y - 1, z - 1, x + 4, y, z + 1, STO); m.box(x + 5, y - 1, z - 1, x + 5, y, z, AU, .3); m.set(x + 6, y - 1, z, AUL, .5); p.h = 11; }
    if (k === 'palm') { palm(m, x, y, z, 10, 6, 8, r); p.h = 13; }
    if (k === 'gate') { m.box(x - 4, y - 2, z - 1, x - 2, y + 8, z + 1, STO); m.box(x + 2, y - 2, z - 1, x + 4, y + 5, z + 1, STO); m.box(x - 5, y + 9, z - 1, x + 1, y + 10, z + 1, STD); m.box(x + 2, y + 10, z - 1, x + 2, y + 10, z, STD); m.box(x - 5, y + 11, z - 1, x - 2, y + 11, z + 1, STO); for (const s of [-4, 2]) m.box(x + s, y + 3, z - 1, x + s + 2, y + 3, z + 1, STK); m.box(x - 4, y + 9, z + 1, x, y + 9, z + 1, AU, .3); m.box(x - 4, y + 6, z - 1, x - 2, y + 6, z + 1, AU, .25); m.del(x + 4, y + 5, z + 1); m.del(x + 4, y + 5, z); m.del(x + 4, y + 4, z + 1); m.del(x - 5, y + 11, z + 1); m.box(x + 4, y, z + 2, x + 6, y + 1, z + 3, STD); p.h = 12; }
    // a king's stone head, what's left of it, under a gold and blue headcloth
    if (k === 'king') {
      const w = [5, 5, 5, 5, 5, 4, 4, 4, 4, 3, 2], cloth = (Y) => Y % 3 === 2 ? [STK, 0] : [STD, 0]; m.box(x - 4, y - 3, z - 3, x + 4, y - 1, z + 3, STD);
      for (let Y = 0; Y <= 10; Y++) for (let a = -w[Y]; a <= w[Y]; a++) for (let b = -3; b <= 1; b++) { if (Math.abs(a) >= w[Y] - (Y > 8 ? 1 : 0) && (b === -3 || b === 1 && Y > 5)) continue; m.set(x + a, y + Y, z + b, ...cloth(Y)); }
      for (let Y = 0; Y < 4; Y++) for (const s of [-1, 1]) m.box(x + s * 4, y + Y, z + 2, x + s * 4, y + Y, z + 2, ...cloth(Y));   // the cloth falls forward over the shoulders
      for (let Y = 1; Y <= 8; Y++) for (let a = -2; a <= 2; a++) for (let b = 1; b <= 3; b++) if (Math.abs(a) + (b > 2 ? 1 : 0) + (Y < 2 ? 1 : 0) <= 2) m.set(x + a, y + Y, z + b, STO);
      for (const s of [-1, 1]) { m.set(x + s, y + 6, z + 3, STX); m.set(x + s * 2, y + 6, z + 2, STX); } m.box(x, y + 4, z + 4, x, y + 5, z + 4, STO); m.box(x - 1, y + 3, z + 3, x + 1, y + 3, z + 3, STK); m.box(x, y - 1, z + 3, x, y + 1, z + 3, AU, .2); m.box(x - 2, y + 9, z + 1, x + 2, y + 9, z + 2, AU, .2); m.set(x, y + 10, z + 2, AUL, .5);
      for (let a = 1; a <= 5; a++) for (let Y = 5; Y <= 10; Y++) for (let b = -3; b <= 2; b++) if (a + (Y - 5) * .7 + hash3(a, Y, b, seed) * 1.6 > 6.6) m.del(x + a, y + Y, z + b);   // one side has broken away
      p.h = 12; } }); m.cur = 0;
  // fallen stone over the whole plain, and a hoard in the cave below
  for (let i = 0; i < 9; i++) rubble((r() - .5) * 44, (r() - .5) * 44, 3, 5, .16);
  for (const [a, b, R] of [[16, 16, 4.6], [-8, 19, 3.2], [19, -9, 3.2]]) { const y = flo(a, b); for (let X = -6; X <= 6; X++) for (let Z = -6; Z <= 6; Z++) { const h = (R - Math.hypot(X, Z)) * .8 + hash(X + a, Z + b, seed); for (let Y = 0; Y < h; Y++) if (on(a + X, b + Z)) m.set(a + X, y + Y, b + Z, hash3(a + X, Y, b + Z, 6) > .6 ? AUL : AU, .4); } }
  let n = 0, pal = 0; for (let i = 0; i < 600 && n < (wild ? 34 : style === 'greece' ? 20 : 14); i++) {
    const x = Math.round((r() - .5) * 50), z = Math.round((r() - .5) * 50), R = river(x, z), y = hs.at(x, z) + 1, k = r(); if (e(x, z) < 3 || near(x, z, 6.5) || cheb(x, z, py) < 11 || cheb(x, z, tp) < 8) continue;
    if (style === 'greece' && R.d > 1.5 && k < .5) { n++; if (k < .2) cone(m, x, y, z, 6 + Math.round(k * 12), 1.5, 2, ['#265c42', '#3e8948', '#3e8948']); else { trunk(m, x, y, z, 2, 0, '#8f5748'); m.ball(x, y + 3, z, 2, 1.5, 2, (a, b, d) => hash3(a, b, d, 3) > .5 ? '#7f9a6a' : '#3e8948'); } }
    else if (wild && R.d > .8 && k < .75) { n++; if (k < .25) palm(m, x, y, z, 4 + Math.round(k * 10), 3.4, 6, r); else if (k < .55) { trunk(m, x, y, z, 3, 0); m.ball(x, y + 4, z, 2.6, 2, 2.6, (a, b, d) => hash3(a >> 1, b, d >> 1, 3) > .5 ? '#3e8948' : '#265c42'); } else m.ball(x, y, z, 1.8, 1.4, 1.8, (a, b, d) => hash3(a, b, d, 3) > .7 ? '#63c74d' : '#265c42'); }
    else if (R.d > .8 && R.d < 3) { if (k < .5 && pal < 4) { palm(m, x, y, z, 5 + Math.round(k * 3), 3.4, 6, r); pal++; } }
    else if (R.d > 5 && k < .4) { n++; if (k < .25) { const c = STK; m.set(x, y, z, c); for (const [a, b] of [[1, 0], [-1, 1], [0, -1]]) { m.set(x + a, y + 1, z + b, c); if (hash(x + a, z + b, 3) > .4) m.set(x + a * 2, y + 2, z + b * 2, c); } }   // dry brush
      else { const h = 1 + Math.round(k * 10 - 2); m.box(x, y - 1, z, x + 1, y + h, z + 1, (X, Y) => Y === y + h ? STD : STO); m.del(x + 1, y + h, z + 1); } } }   // a lone stump of column
  // the palms' dates are drawn in a shared colour whose slot this world has taken
  const date = 0x1be4a2f, to = parseInt(CLAY.slice(1), 16) | 0x1000000; for (let i = 0; i < m.c.length; i++) if (m.c[i] === date) m.c[i] = to;
  return { ...W, cells: riverCells((x, z) => { const R = river(x, z); return R.d < 0 && e(x, z) >= 0 ? { y: .5, s: R.s, acr: R.a } : null; }, 0, 22, (x, z) => e(x, z) < 0), mover: 'felucca' };
}

/* ---------- alien: a floating island ---------- */
// colour schemes: a little dusty, but every part has a hue of its own. g ground, k rock, a and b the two glows, cap mushroom and roof,
// s stems, c shells, w the water, which is never a colour water should be. Each has a slot in the palette (alienPal)
const AL = {
  orchid: { label: 'Orchid', g: ['#7a5a86', '#94709a'], k: ['#4a5a6c', '#364356'], a: '#8fc8d0', b: '#d08a9c', cap: '#a05668', s: '#4a7a5e', c: '#c9b48e', w: ['#7f9a34', '#c2d060'] },
  lagoon: { label: 'Lagoon', g: ['#3f7a7a', '#5a9890'], k: ['#5a4a66', '#41364e'], a: '#e8d088', b: '#d8917a', cap: '#8a5a8c', s: '#3c5f4a', c: '#b9c4cc', w: ['#a04a86', '#de8abc'] },
  ember: { label: 'Ember', g: ['#9a5c42', '#b87a52'], k: ['#574450', '#3e323e'], a: '#8fd0b8', b: '#e0b860', cap: '#6a4a7c', s: '#6a7a40', c: '#cdb8a0', w: ['#5c4aa0', '#9a86d8'] },
  frost: { label: 'Frost', g: ['#7e96b4', '#a3b6c8'], k: ['#465578', '#333e5a'], a: '#e6a6b8', b: '#9ad0c0', cap: '#5f7aa8', s: '#56708a', c: '#d8d4e4', w: ['#c8702c', '#eeb04c'] }
};
export const alienPal = (s) => { const P = AL[s]; return { '#b55088': P.g[0], '#68386c': P.g[1], '#193c3e': P.k[0], '#d9a07c': P.k[1], '#2ce8f5': P.a, '#63c74d': P.b, '#e43b44': P.cap, '#265c42': P.s, '#3e8948': P.c, '#124e89': P.w[0], '#fee761': P.w[1] }; };
function alien(seed, scheme) {
  const W = start(seed), { m, r, river, marks, near } = W, P = AL[scheme], hs = grid(), e = edge(2.7, 27.5, seed, 6);
  const cr = []; for (let i = 0; i < 300 && cr.length < 3; i++) { const x = (r() - .5) * 40, z = (r() - .5) * 40, R = 3 + r() * 2; if (e(x, z) < R + 2 || river(x, z).d < R + 1 || near(x, z, R + 4) || cr.some((c) => Math.hypot(c.x - x, c.z - z) < R + c.R + 3)) continue; cr.push({ x, z, R }); }
  each((x, z) => { const d = e(x, z), R = river(x, z); if (d < 0) return; let h = 2 + Math.floor(noise(x + 60, z + 60, 8, seed + 3) * 4), pit = 0; for (const c of cr) { const q = Math.hypot(x - c.x, z - c.z) / c.R; if (q < 1.5) { h = q < 1 ? 1 : 5; pit = q < 1; } } h = R.d < 0 ? -1 : Math.min(h, 2 + Math.floor(R.d)); hs.set(x, z, h);
    // the underside: tapering, in hanging clumps of rock
    const dd = Math.hypot(x, z) / 27, bot = Math.max(-31, Math.round(-3 - 22 * Math.max(0, 1 - dd ** 1.5) * (.55 + noise(x + 20, z + 20, 6, seed + 8) * .9)));
    for (let y = bot; y <= h; y++) { const vein = y < -2 && noise(x + z * .6 + 90, y * 1.3 + 90, 4, seed + 7) > .84; m.set(x, y, z, y === h ? (pit ? P.k[0] : noise(x + 33, z + 33, 5, seed) > .6 ? P.g[1] : P.g[0]) : y > h - 2 ? P.g[0] : vein ? P.a : y < bot + 2 ? P.k[1] : P.k[0], vein ? .4 : 0); } });
  const src = m.src = [];
  const gem = (x, y, z, h, w, c, dir = 1, lx = 0, lz = 0) => { for (let k = -1; k <= h; k++) { const t = k / h, R = t < .65 ? w : w * (1 - t) / .35; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (Math.abs(a) + Math.abs(b) <= R + .2) m.set(x + a + lx * t, y + k * dir, z + b + lz * t, c, .3, 4); } };
  const shroom = (x, y, z, h, R, cap, dot) => { const w = R > 3 ? 1 : 0; src.push([x, y + h + 1, z, R, [dot, cap]]); m.box(x - w, y - 1, z - w, x + w, y + h, z + w, '#ead4aa'); for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) for (let k = 0; k <= R * .7; k++) { const q = Math.hypot(a, b) / (R + .3), t = k / (R * .72); if (q * q + t * t < 1) { const sp = k > 0 && hash3((a + 9) >> 1, k >> 1, (b + 9) >> 1, seed) > .74; m.set(x + a, y + h + k, z + b, k === 0 && q < .8 ? dot : sp ? dot : cap, k === 0 && q < .8 ? .4 : sp ? .4 : 0); } } };
  // crystals hang below, roots trail, and small rocks drift alongside
  for (let i = 0; i < 16; i++) { const x = Math.round((r() - .5) * 38), z = Math.round((r() - .5) * 38), k = r(); let y = -31; while (y < 0 && !m.has(x, y, z)) y++; if (y >= 0) continue; if (k < .6) gem(x, y, z, 3 + r() * 4, 1.2, i % 2 ? P.a : P.b, -1); else for (let q = 0; q < 3 + r() * 6; q++) m.set(x + Math.round(Math.sin(q * .8) * .6), y - q, z, P.s); }
  const kinds = shuffle(['shroom', 'crystal', 'bulbs', 'hive', 'horn', 'arch', 'slabs', 'coral', 'pod'], r);
  // things grown or left here; q scales them, so small ones turn up between the landmarks too. Each returns its height
  const MAKE = {
    // a horn that winds as it climbs, banded, with a light at its tip
    horn(x, y, z, q) { const h = Math.round(13 * q), n = h * 5, f = r() * 6.28; for (let i = -4; i <= n; i++) { const t = Math.max(0, i / n), g = f + t * 11, R = 2.9 * q * (1 - t) + .2, w = lerp(1.9 * q, .6, t); m.ball(x + Math.cos(g) * R, y + t * h, z + Math.sin(g) * R, w + .2, w + .2, w + .2, Math.floor(t * 9) & 1 ? P.b : P.c); } m.ball(x, y + h, z, .9, .9, .9, P.a, 0, 1, .6, 4); return h + 1; },
    // two ribs meeting overhead, with something hanging between them
    arch(x, y, z, q) { for (let i = 0; i <= 40; i++) { const t = i / 40 * Math.PI, u = Math.cos(t) * 5 * q, v = Math.sin(t) * 11 * q, w = (1.7 - Math.sin(t) * .6) * q + .2; m.ball(x + u * .83, y + v - 1, z - u * .55, w, w, w, i % 8 < 2 ? P.b : P.cap); } const e = Math.round(6 * q); m.box(x, y + e, z, x, y + Math.round(10 * q) - 1, z, P.s); m.ball(x, y + e, z, 1.7 * q, 2 * q, 1.7 * q, P.a, 0, 1, .4, 4); return Math.round(11 * q) + 1; },
    // slabs that don't touch, threaded on a light
    slabs(x, y, z, q) { const n = q < 1 ? 3 : 4; m.box(x, y, z, x, y + n * 3, z, P.a, .6, 4); for (let i = 0; i < n; i++) { const R = [3, 2, 3, 1][i] - (q < 1 ? 1 : 0), o = [0, 1, -1, 0][i]; m.box(x - R + o, y + i * 3 + (i ? 1 : -1), z - R, x + R + o, y + i * 3 + 2, z + R, (a, b) => b === y + i * 3 + 2 ? P.c : P.k[0]); } return n * 3 + 1; },
    // a fan of coral
    coral(x, y, z, q) { const limb = (p, a, l, n) => { const e = [p[0] + Math.sin(a) * l * .83, p[1] + Math.cos(a) * l, p[2] - Math.sin(a) * l * .55]; m.line(p, e, n > 1 && q === 1 ? .9 : .5, n & 1 ? P.b : P.cap); if (n) for (const s of [-1, 0, 1]) { if (s || n > 1) limb(e, a + s * (.5 + r() * .2), l * (s ? .72 : .8), n - 1); } else m.ball(...e, .9, .9, .9, P.a, 0, 1, .35, 4); }; limb([x, y - 1, z], 0, 4.6 * q, q < 1 ? 2 : 3); return Math.round(13 * q); },
    // a pod on three legs, its ports lit
    pod(x, y, z, q) { const h = 8 * q; for (let i = 0; i < 3; i++) { const g = i * 2.094 + .5, K = [x + Math.cos(g) * 4.4 * q, y + h * .75, z + Math.sin(g) * 4.4 * q]; m.line([x + Math.cos(g) * 3.6 * q, y - 2, z + Math.sin(g) * 3.6 * q], K, .5, P.s); m.line(K, [x, y + h, z], .5, P.s); } m.ball(x, y + h + q, z, 3.7 * q, 3 * q, 3.7 * q, (a, b) => b > y + h + 1.6 * q ? P.cap : Math.round(b - y - h) === 0 && (a + 40) % 2 ? P.a : P.c); m.box(x, y + h + 4 * q, z, x, y + h + 5 * q, z, P.a, .8, 4); return Math.round(h + 5 * q); }
  };
  marks.forEach((p, i) => { m.cur = i + 1; const { x, z } = p, y = p.y = Math.max(1, hs.at(x, z)) + 1, k = kinds[i];
    if (k === 'shroom') { shroom(x, y, z, 8, 5, P.cap, P.a); p.h = 12; }
    if (k === 'crystal') { gem(x, y, z, 13, 2, P.a); gem(x + 3, y, z + 1, 7, 1, P.b, 1, 1, 0); gem(x - 2, y, z + 2, 8, 1, P.b, 1, -1, 1); p.h = 14; }
    if (MAKE[k]) p.h = MAKE[k](x, y, z, 1);
    if (k === 'bulbs') { [[0, 0, 12], [4, 1, 8], [-3, 3, 9], [-1, -4, 7]].forEach(([a, b, h], q) => { m.line([x, y - 1, z], [x + a * .9, y + h * .5, z + b * .9], .5, P.s); m.line([x + a * .9, y + h * .5, z + b * .9], [x + a, y + h - 1, z + b], .5, P.s); src.push([x + a, y + h, z + b, 1.8, [q % 2 ? P.b : P.a]]); m.ball(x + a, y + h, z + b, 1.6, 1.6, 1.6, q % 2 ? P.b : P.a, 0, 1, .45); }); p.h = 13; }
    // a grown, not built, dwelling: a swollen tower that leans as it climbs, one smooth pale shell with a coloured crown, a few lit openings and a pod budding off it
    if (k === 'hive') {
      const rad = [4.2, 4.7, 4.8, 4.5, 3.9, 3.2, 2.8, 3.1, 3.6, 3.7, 3.3, 2.5, 1.6, 1, .5], shell = P.c, hull = (cx, cy, cz, rs, lean) => rs.forEach((R, q) => { const X = cx + Math.sin(q * .32) * lean, Z = cz + Math.cos(q * .32) * lean - lean; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { if (Math.hypot(a, b) <= R) m.set(X + a, cy + q, Z + b, q >= rs.length - 5 ? P.cap : shell); } });
      hull(x, y - 1, z, rad, 1.1); hull(x + 5, y - 1, z - 3, [1.9, 2.4, 2.5, 2.4, 2, 1.3, .5], 0);
      const lit = (a, Y, R) => { const q = Y + 1, X = x + Math.sin(q * .32) * 1.1, Z = z + Math.cos(q * .32) * 1.1 - 1.1; for (let d = 2; d < 6; d += .5) { const u = X + Math.cos(a) * d, v = Z + Math.sin(a) * d; for (const [e, f] of R ? [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, 2]] : [[0, 0], [0, 1]]) { const A = u - Math.sin(a) * e, B = v + Math.cos(a) * e; if (m.has(Math.round(A), y + Y + f, Math.round(B)) && !m.has(Math.round(A + Math.cos(a)), y + Y + f, Math.round(B + Math.sin(a)))) m.set(A, y + Y + f, B, R && f < 2 && !e ? '#181425' : '#feae34', R && f < 2 && !e ? 0 : .9, 4); } } };
      lit(.9, 0, 1); lit(1.9, 3, 0); lit(0, 3, 0); lit(.5, 7, 0); lit(1.4, 7, 0); lit(3.4, 3, 0); lit(4.4, 7, 0); lit(3, 7, 0); m.set(x + Math.sin(14 * .32) * 1.1, y + 14, z + Math.cos(14 * .32) * 1.1 - 1.1, P.a, 1, 2, 60); p.h = 14; } }); m.cur = 0;
  let n = 0; for (let i = 0; i < 800 && n < 18; i++) { const x = Math.round((r() - .5) * 50), z = Math.round((r() - .5) * 50), k = r(), y = hs.at(x, z) + 1; if (e(x, z) < 2.5 || river(x, z).d < 1.5 || near(x, z, 6.5)) continue; n++; if (k > .72) { MAKE[['coral', 'horn', 'slabs', 'arch', 'pod'][Math.floor(r() * 5)]](x, y, z, .42); continue; } if (k < .4) shroom(x, y, z, 2 + Math.round(r() * 2), 1.6 + r() * .9, P.cap, k < .2 ? P.a : P.b); else if (k < .65) gem(x, y, z, 3 + r() * 3, 1, k < .52 ? P.a : P.b); else { const h = 3 + r() * 5; for (let q = -1; q < h; q++) { const w = (1 - q / h) * 1.8; m.ball(x, y + q, z, w + .3, .6, w + .3, P.k[0]); } } }
  return { ...W, cells: riverCells((x, z) => { const R = river(x, z); return R.d < 0 && e(x, z) >= 0 ? { y: .5, s: R.s, acr: R.a } : null; }, 0, 24, (x, z) => e(x, z) < 0), mover: 'ufo', P };
}

/* ---------- neon city (its buildings are in city.js) ---------- */
function town(seed, look) {
  const W = start(seed, true); for (const [i, k] of [[0, 1], [3, -1]]) { W.marks[i].x += k; W.marks[i].z -= k; }   // the outer two a touch nearer in, to fit a phone
  const { river, e, P } = city({ ...W, shuffle }, look);
  return { ...W, river, cells: riverCells((x, z) => { const R = river(x, z); return R.d < 0 && e(x, z) >= 0 ? { y: .5, s: R.s, acr: R.a } : null; }, 0, 24, (x, z) => e(x, z) < 0), mover: 'cars', P };
}

const labels = (o) => Object.entries(o).map(([k, v]) => [k, v.label]);   // looks: what the style button steps through
// low: how far down the opening view should reach; pit: how far the camera may tip, [from below, from above]
export const WORLDS = {
  island: { build: island, looks: SEAS.map((s) => [s, s[0].toUpperCase() + s.slice(1)]), wave: 1, we: 0, sea: 1, low: -1, pit: [.1, .95], pitch: .36, clouds: true, nCloud: 3, water: () => ['#1a6cae', '#0099db', '#ffffff', '#124e89'], specks: (s) => ({ spring: [2, 34, .5, ['#f6757a', '#f5b8c4', '#ffffff', '#f6757a']], summer: [3, 12, .5, ['#fee761', '#fee761', '#ffffff', '#fee761']], autumn: [2, 34, .5, ['#f77622', '#be4a2f', '#feae34', '#f77622']], winter: [1, 140, .4, ['#ffffff', '#ffffff', '#c0cbdc', '#ffffff']] })[s] },
  desert: { build: desert, looks: labels(RUINS), wave: 1, we: 0, low: -21, pit: [-1.1, .95], pitch: .3, nCloud: 0, water: () => ['#0099db', '#2ce8f5', '#ffffff', '#0099db'], specks: (s) => s === 'maya' ? [3, 40, .5, ['#fee761', '#fee761', '#ffffff', '#fee761']] : [5, s === 'greece' ? 18 : 46, .4, [RUINS[s].ground[0], RUINS[s].ground[1], RUINS[s].ground[0], '#ead4aa']] },
  alien: { build: alien, looks: labels(AL), wave: 1.4, we: .25, low: -19, pit: [-1.1, .95], pitch: .28, nCloud: 0, water: (s) => [...AL[s].w, '#ffffff', AL[s].k[1]], specks: (s) => [4, 46, .45, [AL[s].a, AL[s].b, AL[s].a, '#ffffff']] },
  city: { build: town, looks: labels(CITY), wave: .6, we: .3, low: -19, pit: [-1.1, .95], pitch: .3, nCloud: 0, water: (s) => [...CITY[s].w, CITY[s].a, CITY[s].w[0]], specks: (s) => [6, 250, .5, [CITY[s].t[1], '#8b9bb4', CITY[s].t[1], '#8b9bb4']] }
};

/* ---------- things that move ---------- */
export function moverModel(kind, P, look) {
  if (kind === 'cars') return carModel(P);
  if (kind === 'felucca') return BOAT[look]();
  if (kind === 'boat') { const m = new Model(9, 11, 5, -4, -1, -2), hull = '#e43b44'; m.box(-3, -1, -1, 3, -1, 1, hull); m.box(-4, 0, -1, 4, 0, 1, hull); m.box(-2, 0, 0, 2, 0, 0, '#b86f50'); m.box(0, 1, 0, 0, 8, 0, '#733e39'); for (let y = 2; y <= 8; y++) for (let k = 1; k <= (9 - y) * .6; k++) m.set(k, y, 0, '#ffffff'); m.box(-1, 2, 0, -1, 5, 0, '#ffffff'); m.set(-3, 1, 0, '#feae34', 1, 1); return m; }
  const m = new Model(13, 9, 13, -6, -2, -6); m.ball(0, 0, 0, 6.2, 1.2, 6.2, '#c0cbdc'); m.ball(0, 1, 0, 2.8, 3, 2.8, '#2ce8f5', 0, 1, .4); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; m.set(Math.cos(a) * 5, -1, Math.sin(a) * 5, i % 2 ? '#fee761' : '#ff0044', 1, 2, i * 40); } m.ball(0, -1, 0, 2, .8, 2, P.a, 0, 1, 1); return m;
}
export function cloudModel(seed) { const r = rng(seed), m = new Model(24, 7, 12, -12, 0, -6), w = 5 + r() * 4 | 0; m.box(-w, 0, -2, w, 1, 2, '#ffffff'); m.box(-w + 2, 0, -3, w - 2, 1, 3, '#ffffff'); const o = r() * 3 | 0; m.box(-w + 2 + o, 2, -2, 1 + o, 3, 1, '#ffffff'); m.box(o, 2, -1, w - 2, 2, 2, '#ffffff'); return m; }
// a lump of rock, pitted, with a few glints of the world's own crystal
export function rockModel(seed, size, glint) {
  const m = new Model(17, 17, 17, -8, -8, -8), r = rng(seed * 31 + 5), q = [1, .8 + r() * .15, .7 + r() * .2], pits = Array.from({ length: 4 }, () => { const a = r() * 6.28, b = (r() - .5) * 2.4; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)].map((v, i) => v * size * q[i]); });
  for (let x = -8; x <= 8; x++) for (let y = -8; y <= 8; y++) for (let z = -8; z <= 8; z++) { const d = Math.hypot(x / q[0], y / q[1], z / q[2]), R = size + (noise(x * 1.3 + z * .7 + 40, y * 1.3 - z * .6 + 40, 3.5, seed) - .5) * size * .7, pit = pits.some((p) => Math.hypot(x - p[0], y - p[1], z - p[2]) < size * .34); if (d > R || pit) continue; const g = d > R - 1.2 && hash3(x, y, z, seed) > .95; m.set(x, y, z, g ? glint : noise(x + z + 50, y - z + 50, 2.6, seed + 3) > .55 ? '#5a6988' : '#8b9bb4', g ? .5 : 0, g ? 4 : 0); }
  return m;
}
export function sunModel(col = '#fee761') { const m = new Model(11, 11, 11, -5, -5, -5); m.ball(0, 0, 0, 5.2, 5.2, 5.2, col, 0, 1, 1); return m; }
export function moonModel(ring) { const R = 15, m = new Model(31, 31, 31, -R, -R, -R), k = ring ? 7.4 : 4.6; m.ball(0, 0, 0, k, k, k, (x, y, z) => ring ? ['#f77622', '#feae34', '#be4a2f', '#e4a672'][((y + 20) >> 1) & 3] : hash3((x + 9) >> 1, (y + 9) >> 1, (z + 9) >> 1) > .7 ? '#8b9bb4' : '#ffffff', 0, 1, ring ? .3 : .7); if (ring) for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) { const d = Math.hypot(x, z); if (d > 10 && d < 14.5) m.set(x, Math.round(x * .3), z, '#f6757a', .4); } return m; }

/* ---------- what drifts in the air, and where each piece of it sets out and comes to rest ---------- */
// 6 rain, on the wind   1 snow: from above the top of the screen to whatever it lands on   2 leaves and petals: off the crowns that shed them
// 3 pollen: up out of the grass, catching the light   4 spores: off the mushroom caps and glowing bulbs   5 dust: along the ground, downwind
// span, for rain and snow: how far out it falls (R), from what height (top) and down to where (low)
export function speckPaths(kind, n, cols, m, seed, sea, sky, span) {
  const r = rng(seed + 501), out = new Float32Array(n * 11), low = sea ? 1 : -40, src = (m.src || []).filter((s) => kind !== 2 || cols.includes(s[4][1])), sum = src.reduce((v, s) => v + s[3] ** 2, 0); if ((kind === 2 || kind === 4) && !src.length) return null;
  const top = (x, z) => { x = Math.round(x); z = Math.round(z); for (let y = 37; y > -12; y--) if (m.has(x, y, z)) return y + 1.3; return low; }, spot = (lim) => { for (let k = 0; k < 60; k++) { const x = (r() - .5) * 52, z = (r() - .5) * 52, y = top(x, z); if (y > 2 && y < lim) return [x, y, z]; } return [0, 3, 0]; };
  for (let i = 0; i < n; i++) {
    let a, b, c = cols[i % cols.length], len;
    if (kind === 6) {   // blown slantwise across the whole view, until it meets a roof or is past the edge
      const L = .3, q = r() * 6.2832, d = Math.sqrt(r()) * span.R, x = Math.cos(q) * d, z = Math.sin(q) * d, at = (y) => [x + L * (14 - y), y, z - L * (14 - y)];
      let y = 38; while (y > -32 && !m.has(...at(y).map(Math.round))) y--; if (y === -32) y = span.low; a = at(span.top); b = at(y + 1); len = (span.top - y) / 58; }
    else if (kind === 1) {   // straight down with a little drift, onto the land or the sea, which curves away
      const q = r() * 6.2832, d = Math.sqrt(r()) * span.R, x = Math.cos(q) * d, z = Math.sin(q) * d; a = [x, span.top, z]; b = [x + 5, 0, z + 3]; b[1] = Math.max(span.low, top(b[0], b[2]) - Math.max(0, d - 32) ** 2 * .0062); len = (span.top - b[1]) / 8; }
    else if (kind === 2 || kind === 4) {
      let q = r() * sum, s = src[0]; for (const o of src) { s = o; if ((q -= o[3] ** 2) < 0) break; } const t = r() * 6.28, up = kind === 4; c = s[4][Math.floor(r() * s[4].length)];
      a = [s[0] + Math.cos(t) * s[3] * .95, s[1] + (up ? 0 : -s[3] * .25 * r()), s[2] + Math.sin(t) * s[3] * .95];
      if (up) { b = [a[0] + (r() - .5) * 7, a[1] + 9 + r() * 12, a[2] + (r() - .5) * 7]; len = 9 + r() * 6; } else { const d = 2 + r() * 7; b = [a[0] + Math.cos(t) * d + 2, 0, a[2] + Math.sin(t) * d + 1]; b[1] = top(b[0], b[2]); if (b[1] > a[1]) b[1] = a[1] - 2; len = (a[1] - b[1]) / 1.7 + 3; } }
    else if (kind === 3) { a = spot(7); b = [a[0] + (r() - .5) * 6, a[1] + 2 + r() * 4, a[2] + (r() - .5) * 6]; len = 7 + r() * 7; }
    else { a = spot(8); const d = 7 + r() * 10; b = [a[0] + d, 0, a[2] + d * .2]; b[1] = Math.max(top(b[0], b[2]), a[1] - 3); if (b[1] > a[1] + 2) b[1] = a[1] + 2; len = 3 + r() * 3; }
    out.set([...a, ...b, 1 / len, r(), ...hex(c).map((v) => v / 255)], i * 11);
  }
  return out;
}
