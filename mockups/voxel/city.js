// The neon city: part Hong Kong, part New York, part Night City. Blocks packed wall to wall, a canal through the middle, more of it hanging upside down beneath.
// A scheme is mostly walls: three plain tones t and four faded paints p (pink, green, cream, brick). Neon is kept for signs: a (with a pale a2), b and c. Then the canal's w and the sky.
import { Model, rng, hash, hash3 } from './vox.js';
const H = 28, Q = Math.SQRT1_2, WARM = '#feae34', CREAM = '#ead4aa', INK = '#181425', ROAD = '#262b44', STEEL = '#8b9bb4', PALE = '#c0cbdc', LAMP = '#e43b44', WOOD = '#733e39';
export const CITY = {
  neon: { label: 'Neon', a: '#e0609c', a2: '#f4a6c4', b: '#6cc8d4', c: '#927ed0', t: ['#5c5888', '#7c78a6', '#3c3a62'], p: ['#b8869e', '#7ca69e', '#ccb698', '#8e5662'], w: ['#26325f', '#3f5086'], sky: [20, 18, 46, 60, 42, 98, 160, 96, 146], far: [1, .78, .8] },
  amber: { label: 'Amber', a: '#e8944e', a2: '#f6cc98', b: '#68b8ac', c: '#c4604e', t: ['#6c5856', '#8e786e', '#483c40'], p: ['#bc8870', '#8a9c84', '#d2b68e', '#8c4e42'], w: ['#3c3444', '#62505c'], sky: [28, 22, 34, 92, 58, 58, 200, 130, 88], far: [1, .86, .62] },
  harbor: { label: 'Harbor', a: '#6cc8a6', a2: '#b8e8cc', b: '#ea988c', c: '#deb65e', t: ['#48646f', '#66868e', '#304650'], p: ['#b49a94', '#74a690', '#c8c4a0', '#86605a'], w: ['#1e4a56', '#34707c'], sky: [14, 28, 40, 34, 72, 86, 112, 166, 156], far: [.95, 1, .8] },
  dusk: { label: 'Dusk', a: '#b088e0', a2: '#dcc4f4', b: '#f0a88e', c: '#7cb0e0', t: ['#5c5e84', '#8284a8', '#404264'], p: ['#b894aa', '#8498b4', '#d2baa8', '#825a6e'], w: ['#343c70', '#5662a2'], sky: [30, 30, 66, 98, 76, 128, 228, 156, 142], far: [1, .88, .78] }
};
export const cityPal = (s) => { const P = CITY[s]; return { '#b55088': P.a, '#f6757a': P.a2, '#2ce8f5': P.b, '#63c74d': P.c, '#68386c': P.t[0], '#d9a07c': P.t[1], '#193c3e': P.t[2], '#3e8948': P.p[0], '#e4a672': P.p[1], '#f77622': P.p[2], '#be4a2f': P.p[3], '#124e89': P.w[0], '#265c42': P.w[1] }; };

// floors you can count. look: 0 a ribbon of windows every third floor, 1 tall windows between piers, 2 long strips up a sheer wall. Most panes are dark, some lit
function tower(m, x0, z0, x1, z1, y0, y1, look, wall, pane, lit, s, p = .45) {
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
    const fx = x === x0 || x === x1, fz = z === z0 || z === z1; if (!fx && !fz && y !== y1 && y !== y0) continue;
    const u = fx ? z - z0 : x - x0, v = y1 - y, f = fx ? (x === x0 ? 1 : 2) : z === z0 ? 3 : 4; let win = false, key = 0;
    if (fx !== fz && v > 0 && y > y0) { if (look === 0) { win = v % 3 === 2; key = hash3(u >> 1, v, f, s); } else if (look === 1) { win = u & 1 && v % 4 > 1; key = hash3(u, v >> 2, f, s); } else { win = u % 3 === 1; key = hash3(u, v / 5 | 0, f, s); } }
    const on = win && key < p * 1.35, turns = on && key > p * .55; m.set(x, y, z, win ? (on ? lit[key * 97 % 1 * lit.length | 0] : pane) : wall, on ? .55 : 0, turns ? 5 : on ? 4 : 0, key * 255);   // about half of the lit ones come and go
  }
}

export function city(W, look) {
  const { m, r, marks, seed } = W, P = CITY[look], { a: A, a2: A2, b: B, c: C, t, p: paint } = P, U = (x, z) => (x + H) * 56 + z + H, used = new Uint8Array(56 * 56);
  const river = (x, z) => { const a = (x - z) * Q; return { s: (x + z + 1) * Q, a, d: Math.abs(a) - 3.1 }; }, e = (x, z) => { const a = Math.abs(x + .5), b = Math.abs(z + .5); return Math.min(27.4 - Math.max(a, b), (50 - a - b) * Q); };
  const each = (f) => { for (let x = -H; x < H; x++) for (let z = -H; z < H; z++) f(x, z); };
  const block = (a, b, c, d) => { for (let x = Math.max(-H, a); x <= Math.min(H - 1, c); x++) for (let z = Math.max(-H, b); z <= Math.min(H - 1, d); z++) used[U(x, z)] = 1; }, free = (a, b, c, d) => { for (let x = a; x <= c; x++) for (let z = b; z <= d; z++) if (x < -H || z < -H || x >= H || z >= H || used[U(x, z)]) return false; return true; };
  const road = (v) => ((v + 34) % 12 + 12) % 12, plaza = (x, z) => marks.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) < 5);
  // narrow streets two ways, with a bead of traffic in each lane: pale coming, red going
  each((x, z) => {
    const d = e(x, z), R = river(x, z); if (d < 0) { used[U(x, z)] = 1; return; }
    const dry = R.d >= 0, i = road(x), j = road(z), st = !plaza(x, z) && (i < 2 || j < 2); for (let y = -4; y <= (dry ? 1 : -1); y++) m.set(x, y, z, y === 1 ? st ? ROAD : R.d < 1 ? PALE : t[0] : y === 0 ? t[1] : t[2]);
    if (!dry || R.d < 1 || st || d < 1) used[U(x, z)] = 1;
    if (st && R.d >= 1) { if (i < 2 && j > 1) m.set(x, 1, z, i ? LAMP : CREAM, .8, 3, (i ? -z : z) * 5 + hash(x, 3) * 255); else if (j < 2 && i > 1) m.set(x, 1, z, j ? LAMP : CREAM, .8, 3, (j ? -x : x) * 5 + hash(z, 4) * 255); }
  });
  for (const p of marks) block(p.x - 4, p.z - 4, p.x + 4, p.z + 4);
  // a humped footbridge
  each((x, z) => { const R = river(x, z), q = Math.abs(R.s - 10); if (Math.abs(R.a) > 5.5 || q > 2.2) return; const y = Math.abs(R.a) < 2.6 ? 3 : 2; m.set(x, y, z, t[1]); if (q > 1.4) m.set(x, y + 1, z, A2, .5, 4); used[U(x, z)] = 1; });

  /* the blocks, filled edge to edge: tall at the back, stepping down toward the visitor, and low in front of a landmark */
  const PANE = t[2], GLOW = [CREAM, CREAM, WARM], tank = (x, y, z) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m.set(x + a, y, z + b, INK); m.box(x, y + 1, z, x + 1, y + 2, z + 1, WOOD); m.set(x, y + 3, z, WOOD); };
  // a screen set in a wall, and lights chasing round the edge of a roof
  let sid = seed % 50; const screen = (x0, y0, z0, x1, y1, z1) => { sid += 11; m.box(x0, y0, z0, x1, y1, z1, A, .7, 6, sid); }, chase = (x0, y, z0, x1, z1, col) => { let i = 0; const put = (x, z) => m.set(x, y, z, col, .8, 9, i++); for (let x = x0; x < x1; x++) put(x, z0); for (let z = z0; z < z1; z++) put(x1, z); for (let x = x1; x > x0; x--) put(x, z1); for (let z = z1; z > z0; z--) put(x0, z); };
  let last = -1;
  for (let z = -H; z < H; z++) for (let x = -H; x < H; x++) {
    if (!free(x, z, x, z)) continue; let w = 4 + r() * 3 | 0, d = 4 + r() * 3 | 0; while (w > 1 && !free(x, z, x + w - 1, z)) w--; while (d > 1 && !free(x, z, x + w - 1, z + d - 1)) d--;
    block(x, z, x + w - 1, z + d - 1); const X = x + w - 1, Z = z + d - 1, f = (x + z + w) * Q, k = r(), s = seed + x * 57 + z; if (w < 2 || d < 2) { if (k < .5) m.box(x, 2, z, X, 2, Z, t[1]); continue; }
    const front = marks.some((p) => { const a = (x + w / 2 - p.x), b = (z + d / 2 - p.z); return a + b > 0 && a + b < 18 && Math.abs(a - b) < 11; }), thin = w < 3 || d < 3;
    let h = Math.round(front ? 2 + r() * 2.5 : f < -14 ? 18 + r() * 11 : f < -3 ? 13 + r() * 10 : f < 10 ? 6 + r() * 7 : 3 + r() * 4); if (thin) h = Math.min(h, 4 + r() * 5 | 0); const top = 1 + h;
    let c = r() * 7 | 0; if (c === last) c = (c + 3) % 7; last = c;
    if (c === 6 && h > 8) {   // a megablock: dark and sheer, strips of light up the sides, a screen near the top
      tower(m, x, z, X, Z, 2, top, 2, t[2], t[0], [B, CREAM, A2], s, .4); const tall = Math.min(8, h - 3); if (w > 3) screen(x + 1, top - tall, Z, X - 1, top - 2, Z); if (d > 3) screen(X, top - tall, z + 1, X, top - 2, Z - 1); for (const [a, b] of [[X, Z], [X, z], [x, Z]]) m.box(a, 3, b, a, top, b, s & 1 ? A : B, .9, 7, k * 255); chase(x, top + 1, z, X, Z, s & 1 ? B : A);
    } else if (c === 3 || c === 4) {   // New York: brick or stone with tall windows, stepping in as it rises, a water tank on the roof
      const wall = c === 3 ? paint[3] : t[1], up = h > 9 && w > 4 && d > 4 ? Math.round(h * .65) : h; tower(m, x, z, X, Z, 2, 1 + up, 1, wall, PANE, GLOW, s); m.box(x, 1 + up, z, X, 1 + up, Z, c === 3 ? paint[2] : PALE); if (up < h) { tower(m, x + 1, z + 1, X - 1, Z - 1, 2 + up, top, 1, wall, PANE, GLOW, s + 3); m.box(x + 1, top, z + 1, X - 1, top, Z - 1, c === 3 ? paint[2] : PALE); } if (w > 3 && d > 3 && k < .6) tank(x + 1, top + 1, z + 1);
    } else {   // Hong Kong: a slab in faded paint, a ribbon of windows to each floor, air conditioners, clutter on top
      const wall = [paint[0], paint[1], paint[2], 0, 0, t[0], t[1]][c]; tower(m, x, z, X, Z, 2, top, 0, wall, PANE, GLOW, s); for (let y = 4; y < top - 1; y += 3) if (hash3(x, y, z, s) > .5) { const q = hash3(x, y, z, s + 1) * (w - 1) | 0; if (free(x, Z + 1, X, Z + 1)) m.set(x + q, top - y, Z + 1, PALE); }
      if (h > 11 && w > 3 && s % 5 < 2) screen(x, top - 6, Z, X, top - 1, Z); else if (h > 11 && d > 3 && s % 5 < 4) screen(X, top - 6, z, X, top - 1, Z); m.box(x + 1, top + 1, z + 1, x + Math.min(2, w - 1), top + 1, z + 1, STEEL); if (h > 12) { m.box(X - 1, top + 1, Z - 1, X - 1, top + 4, Z - 1, STEEL); m.set(X - 1, top + 5, Z - 1, LAMP, .9, 2, hash(x, z) * 255); }
    }
    // shop signs hang out over the street, and a lit awning runs beneath
    if (!thin) for (const side of [0, 1]) { const q = side ? X + 1 : Z + 1, open = side ? road(q) < 2 : road(q) < 2; if (!open || r() < .25 || h < 5) continue; const g = [A, B, C, A2][r() * 4 | 0], n = Math.min(h - 1, 3 + r() * 3 | 0), at = 1 + (r() * ((side ? d : w) - 2) | 0), sign = hash3(x, z, side, s) * 31 | 0; for (let y = 0; y < n; y++) for (const o of [0, 1]) { const ink = y % 2 === 1 && y < n - 1 && o === 0; if (side) m.set(q + o, top - 1 - y - (h > 8 ? h - 8 : 0), z + at, ink ? CREAM : g, .7, 8, sign * 8 + y); else m.set(x + at, top - 1 - y - (h > 8 ? h - 8 : 0), q + o, ink ? CREAM : g, .7, 8, sign * 8 + y); } if (side) m.box(X, 2, z, X, 2, Z, WARM, .6, 4); else m.box(x, 2, Z, X, 2, Z, WARM, .6, 4); }
  }

  /* the four landmarks: each a plain shape that can be named at a glance */
  const kinds = W.shuffle(['deco', 'facet', 'temple', 'screen', 'tank', 'pods'], r), rim = (x, y, z, R, c, ...q) => { for (let i = -R; i <= R; i++) for (const s of [-R, R]) { m.set(x + i, y, z + s, c, ...q); m.set(x + s, y, z + i, c, ...q); } };
  const MAKE = {
    // a pale stone skyscraper in three steps, with a lit crown and a needle
    deco(x, y, z) { [[4, 0, 6], [3, 7, 11], [2, 12, 14]].forEach(([R, a, b]) => { tower(m, x - R, z - R, x + R, z + R, y + a, y + b, 1, PALE, PANE, GLOW, seed, .55); m.box(x - R, y + b, z - R, x + R, y + b, z + R, '#ffffff'); chase(x - R, y + b, z - R, x + R, z + R, WARM); }); m.box(x - 1, y + 15, z - 1, x + 1, y + 15, z + 1, WARM, .8); m.box(x, y + 16, z, x, y + 19, z, PALE); return 19; },
    // a glass tower braced with big white crosses, slimmer toward the top, two masts
    facet(x, y, z) { const part = (R, a, b) => { for (let k = a; k <= b; k++) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const ei = Math.abs(i) === R, ej = Math.abs(j) === R; if (!ei && !ej && k < b) continue; const u = ei ? j : i, v = Math.round(((k - a) / (b - a) * 2 - 1) * R), x1 = ei && ej || u === v || u === -v || k === b; m.set(x + i, y + k, z + j, x1 ? PALE : k % 3 ? t[0] : CREAM, x1 || k % 3 ? 0 : .4, x1 || k % 3 ? 0 : 4); } }; part(4, 0, 8); part(3, 9, 16); for (const i of [-1, 1]) { m.box(x + i, y + 17, z - i, x + i, y + 19, z - i, '#ffffff', .4, 4); }   // lifts run up the middle of each face
      for (const i of [-1, 1]) { m.box(x, y + 1, z + 4 * i, x, y + 7, z + 4 * i, B, .8, 7, 60); m.box(x + 4 * i, y + 1, z, x + 4 * i, y + 7, z, B, .8, 7, 190); m.box(x, y + 9, z + 3 * i, x, y + 15, z + 3 * i, B, .8, 7, 60); m.box(x + 3 * i, y + 9, z, x + 3 * i, y + 15, z, B, .8, 7, 190); } return 19; },
    // a temple tower: red walls, broad curled roofs
    temple(x, y, z) { m.box(x - 4, y, z - 4, x + 4, y, z + 4, PALE); [[3, 4], [2, 4], [2, 3], [1, 2]].forEach(([R, E], i) => { const b = y + 1 + i * 4; m.box(x - R, b, z - R, x + R, b + 2, z + R, '#a22633'); for (let u = -R + 1; u < R; u += 2) for (const s of [-R, R]) { m.box(x + u, b, z + s, x + u, b + 1, z + s, WARM, .7, 4); m.box(x + s, b, z + u, x + s, b + 1, z + u, WARM, .7, 4); } m.box(x - E, b + 3, z - E, x + E, b + 3, z + E, t[2]); rim(x, b + 3, z, E, CREAM); for (const a of [-E, E]) for (const c of [-E, E]) m.set(x + a, b + 4, z + c, CREAM); }); m.box(x, y + 17, z, x, y + 18, z, WARM, .7); return 18; },
    // a block with a bright screen on each side: a heart, and an eye
    screen(x, y, z) {
      const HEART = ['.oo...oo.', 'o##o.o##o', 'o###o###o', 'o#######o', '.o#####o.', '..o###o..', '...o#o...', '....o....'];   // o: the rim it swells to on each beat
      tower(m, x - 3, z - 3, x + 3, z + 3, y, y + 6, 1, t[1], PANE, GLOW, seed, .5); m.box(x - 4, y + 7, z - 4, x + 4, y + 16, z + 4, INK);
      for (const s of [-4, 4]) for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) { const v = HEART[j][i]; m.set(x - 4 + i, y + 15 - j, z + s, v === '.' ? CREAM : A, .6, v === 'o' ? 10 : 4); m.set(x + s, y + 15 - j, z - 4 + i, B, .6, 11, j * 9 + i); } return 17; },
    // a brick block with a great wooden water tank
    tank(x, y, z) { tower(m, x - 4, z - 4, x + 4, z + 4, y, y + 7, 1, paint[3], PANE, GLOW, seed, .6); m.box(x - 4, y + 7, z - 4, x + 4, y + 7, z + 4, paint[2]); for (const a of [-2, 2]) for (const b of [-2, 2]) m.box(x + a, y + 8, z + b, x + a, y + 10, z + b, INK); for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const d = Math.hypot(a, b); for (let k = 0; k < 8; k++) if (k < 5 ? d < 3.5 : d < 3.9 - (k - 5) * 1.5) m.set(x + a, y + 11 + k, z + b, k === 1 || k === 4 ? INK : k > 4 ? STEEL : '#b86f50'); } return 19; },
    // white capsules plugged into a core, each with one round window
    pods(x, y, z) { m.box(x - 1, y, z - 1, x + 1, y + 16, z + 1, t[2]); for (let i = 0; i < 4; i++) [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([a, b], q) => { const c = y + 1 + i * 4 + (q & 1) * 2, X = x + a * 3, Z = z + b * 3; m.box(X - 1, c, Z - 1, X + 1, c + 2, Z + 1, (i + q) % 3 ? '#ffffff' : PALE); m.set(X + a, c + 1, Z + b, [WARM, B][hash3(i, q, 0, seed) * 2 | 0], .6, hash3(i, q, 1, seed) < .6 ? 5 : 4, hash3(i, q, 2, seed) * 255); }); m.box(x, y + 17, z, x, y + 18, z, STEEL); m.set(x, y + 19, z, LAMP, 1, 2, 70); return 19; }
  };
  marks.forEach((p, i) => { m.cur = i + 1; p.y = 2; p.h = MAKE[kinds[i]](p.x, 2, p.z); }); m.cur = 0;

  /* beneath: the block's roots, towers hanging head down with their own lights */
  for (let cx = -27; cx < 27; cx += 6) for (let cz = -27; cz < 27; cz += 6) {
    const X = cx + 2.5, Z = cz + 2.5, q = Math.max(Math.abs(X), Math.abs(Z)) / 27, k = hash(cx, cz, seed), dep = Math.round((1 - q ** 1.7) * 24 * (.5 + k * .7)); if (dep < 2 || e(cx, cz) < 1 || e(cx + 5, cz + 5) < 1) continue;
    const lo = Math.max(-30, -4 - dep), g = k > .6 ? 1 : 0; tower(m, cx + g, cz + g, cx + 5 - g, cz + 5 - g, lo, -5, k * 20 % 2 | 0, [t[0], t[1], paint[3], t[0], paint[0]][k * 17 % 5 | 0], PANE, GLOW, seed + cx, .35); m.box(cx + 2, lo - 1, cz + 2, cx + 3, lo - 1, cz + 3, k > .5 ? A : B, .8);
  }
  return { river, e, P };
}

/* ---------- what flies ---------- */
export function carModel(P) { const m = new Model(9, 5, 5, -4, -1, -2); m.box(-3, 0, -1, 3, 0, 1, P.a); m.box(-2, 1, -1, 1, 1, 1, INK); m.box(-2, 1, 0, 1, 1, 0, P.b, .7); m.box(-2, -1, -1, 2, -1, 1, P.b, 1); m.box(3, 0, -1, 3, 0, 1, '#ffffff', 1); m.box(-3, 0, -1, -3, 0, 1, LAMP, 1); return m; }
// an airship with a screen down each flank
export function shipModel(seed, P) {
  const m = new Model(25, 13, 11, -12, -6, -5), s = seed & 1; m.ball(0, 0, 0, 11, 4.2, 4.2, P.t[1]); m.box(-3, -5, -1, 3, -5, 1, P.t[2]); m.box(-2, -5, -1, 2, -5, 1, WARM, .9); m.box(-11, -4, 0, -8, 4, 0, P.a); m.box(-11, 0, -4, -8, 0, 4, P.a);
  for (let x = -6; x <= 6; x++) for (let y = -2; y <= 1; y++) for (const z of [-4, 4]) m.set(x, y, z, P.a, .8, 6, 40 + seed % 200); m.set(11, 0, 0, '#ffffff', 1, 2, 30); m.set(-11, 5, 0, LAMP, 1, 2, 120); return m;
}
