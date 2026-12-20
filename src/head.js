// The voxel head (cut at the jaw), the name beside it and the link icons.
import { Model, noise, hash, clamp } from './vox.js';
import { ART } from './art.js';

// the face plane, one character a voxel: hairline at the top, chin at the bottom, x = -9..9
const FACE = [
  'hhhhhhssssssshhhhhh',
  'hhhhssssssssssshhhh',
  'hhhssssssssssssshhh',
  'hhssssssssssssssshh',
  'hhssssssssssssssshh',
  'hhssssssssssssssshh',
  'hsskkkkssssskkkkssh',
  'hskkkkkkssskkkkkksh',
  'hsssssssssssssssssh',
  'ssdeeeedsssdeeeedss',
  'sssweewsssssweewsss',
  'ssswiiwssssswiiwsss',
  'sssssssssssssssssss',
  'sssssssssssssssssss',
  'sssssssssssssssssss',
  'sssssssssssssssssss',
  'sssssssdddddsssssss',
  'sssssssssssssssssss',
  'sssssdsssssssdsssss',
  'ssssssmmmmmmmssssss',
  'sssssssspppssssssss',
  'sssssssssssssssssss',
  'sssssssssssssssssss',
  'sssssssssssssssssss',
  'sssssssssssssssssss'
];
const C = { l: '#c28569', s: '#b86f50', d: '#8f5748', k: '#181425', e: '#181425', w: '#ffffff', m: '#733e39', p: '#a8534a', i: '#733e39', h: '#181425', g: '#e3c172', G: '#ead4aa' };
const LAST = 24;
// the skull is a box with its edges knocked off: [from row, half width, front, back, corner cut]. The jaw drops straight from the ear, turns a corner low down, then runs nearly level to a narrower chin.
const BOX = [[0, 9, 9, 9, 2], [15, 9, 9, 8, 2], [16, 9, 9, 5, 2], [18, 8, 9, 5, 2], [20, 7, 9, 5, 2], [21, 7, 9, 5, 3], [22, 6, 9, 4, 3], [23, 6, 9, 2, 3], [24, 5, 8, -2, 2]];

export function headModel(blink = false) {
  const m = new Model(34, 38, 34, -17, -15, -17), Y = (r) => 12 - r;
  const box = (r) => { let b = BOX[0]; for (const q of BOX) if (r >= q[0]) b = q; return b; };
  const inside = (x, r, z) => { if (r < 0 || r > LAST) return false; const [, w, f, k, c] = box(r), ax = Math.abs(x); return ax <= w && z <= f && z >= -k && ax - w + z - f + c <= 0 && ax - w - z - k + c <= 0; };
  const open = (x, r) => r >= 0 && r <= LAST && FACE[r][clamp(x, -9, 9) + 9] !== 'h';
  for (let r = 0; r <= LAST; r++) for (let x = -9; x <= 9; x++) {
    let c = FACE[r][x + 9]; if (blink && r >= 9 && r <= 11 && 'wei'.includes(c)) c = r === 11 ? 'e' : 's';
    for (let z = -9; z <= 9; z++) if (inside(x, r, z)) m.set(x, Y(r), z, C[z > 7 ? c : z < 3 && r < 9 || z < -3 && r < 14 ? 'h' : 's']);
  }
  const bump = (x, r, n, c) => { for (let k = 1; k <= n; k++) m.set(x, Y(r), box(r)[2] + k, c); };
  // brow and nose stand off the face
  for (const s of [-1, 1]) for (let a = 3; a <= 8; a++) { if (a < 8) bump(s * a, 7, 1, C.k); if (a > 2 && a < 7) bump(s * a, 6, 1, C.k); }
  for (const [r, ...n] of [[10, 1], [11, 1], [12, 2], [13, 3, 1, 1], [14, 3, 2, 1], [15, 2, 1, 1]]) n.forEach((d, x) => { bump(x, r, d, x || r === 15 ? C.s : C.l); bump(-x, r, d, x || r === 15 ? C.s : C.l); });
  // ears: a slab with a hollow
  for (const s of [-1, 1]) for (let r = 9; r <= 15; r++) for (let z = -3; z <= 0; z++) { if (r === 15 && z < -1) continue; m.set(s * 10, Y(r), z, C.s); if (!(r > 10 && r < 14 && z > -3 && z < 0)) m.set(s * 11, Y(r), z, C.s); else m.set(s * 10, Y(r), z, C.d); }
  // sideburns: a short strip down in front of each ear, narrowing at the end
  for (const s of [-1, 1]) for (let r = 8; r <= 12; r++) for (let z = 1; z <= (r > 11 ? 2 : 3); z++) { m.set(s * 9, Y(r), z, C.h); m.set(s * 10, Y(r), z, C.h); }
  // hair: its own chunky mass over the box, cropped at the ears and nape, with wavy locks swept out from a middle parting
  const put = (x, y, z, c) => { const r = 12 - y; if (z > 2 && (open(x, r) || r > 8) || z > -4 && r > 8 || inside(x, r, z) && z > 7 && open(x, r)) return; m.set(x, y, z, c); };
  for (let x = -12; x <= 12; x++) for (let y = -3; y <= 17; y++) for (let z = -13; z <= 11; z++) {
    const w = noise(x * .9 + z * .5 + 60, y + z * .6 + 60, 2.6, 21) - .5, low = y < 2 ? .6 : 0;
    if ((Math.abs(x) / (11 - low + w)) ** 3.6 + (Math.abs(y - 3) / (12.2 + w)) ** 3.2 + (Math.abs(z + .5) / (11 - low + w)) ** 3.6 < 1) put(x, y, z, w > .22 ? '#262b44' : '#181425');
  }
  // the back hangs past the ears to the nape in uneven locks, some lifting away from the rest
  for (let x = -12; x <= 12; x++) for (let z = -14; z <= -4; z++) {
    const l = hash((x + 40) >> 1, (z + 40) >> 1, 61), k = noise(x + 80, z + 80, 3.2, 62), end = -1 - Math.round(k * 3 + l * 3.4) + (z > -6 ? 2 : 0);
    for (let y = 8; y >= end; y--) { if (Math.abs(x) > 9 && y < 0) break; const out = 11.1 + (l > .6 && y < 4 ? 1 : 0) + (noise(x * 1.2 + y * .4 + 60, y * .7 + z + 60, 2.4, 63) - .5) * 1.6 - (y < end + 2 ? .7 : 0); if ((Math.abs(x) / Math.min(out, 11.6)) ** 3.4 + (Math.abs(z + .5) / out) ** 3.4 < 1) put(x, y, z, (l + y * .13 + 4) % 1 > .7 ? '#262b44' : '#181425'); }
  }
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const z0 = 8.4 - k * 3.1, lift = [.2, 1, .6, 1.1, .3, 0][k] + (s > 0 ? .3 : 0);
    for (let t = 0; t <= 1; t += .04) {
      const wave = Math.sin(t * 8 + k * 1.9 + (s > 0 ? 1 : 0)), x = s * (1 + 8.9 * Math.min(1, t * 1.25)), y = 14.4 + lift - Math.max(0, t - .45) ** 1.5 * 20 + wave * .6 - (k ? 0 : .6), z = z0 + wave * .5 - t * 1.2, b = 1.8 - t * .5;
      const c = t > .18 && t < .5 && k % 2 === (s > 0 ? 1 : 0) ? '#3a4466' : (k + (t > .6 ? 1 : 0)) % 2 ? '#262b44' : '#181425';
      for (let a = -2; a <= 2; a++) for (let d = -2; d <= 2; d++) for (let e = -2; e <= 2; e++) if (a * a + d * d + e * e < b * b) put(Math.round(x + a), Math.round(y + d), Math.round(z + e), d > 0 ? c : '#181425');
    }
  }
  // glasses: wire frames standing clear of the face, arms back to the ears
  const gz = 11, G = (x, r, z = gz) => m.set(x, Y(r), z, r === 8 && (x === -6 || x === 4) ? C.G : C.g);   // gold, with a glint on each lens
  for (const s of [-1, 1]) {
    for (let a = 3; a <= 7; a++) { G(s * a, 8); G(s * a, 13); } for (let r = 9; r <= 12; r++) { G(s * 2, r); G(s * 8, r); }
    G(s, 9); for (let z = gz; z >= -1; z--) G(s * (z > 9 ? 9 : 10), 9, z);
  }
  G(0, 9);
  return m;
}

// "Rounak" over "Bera", with a block of shade falling down and to the right
const GLYPH = {
  R: ['###.', '#..#', '#..#', '###.', '#.#.', '#..#', '#..#'], B: ['###.', '#..#', '#..#', '###.', '#..#', '#..#', '###.'],
  o: ['.##.', '#..#', '#..#', '#..#', '.##.'], u: ['#..#', '#..#', '#..#', '#..#', '.###'], n: ['###.', '#..#', '#..#', '#..#', '#..#'],
  a: ['.##.', '...#', '.###', '#..#', '.###'], k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'], e: ['.##.', '#..#', '####', '#...', '.###'], r: ['#.##', '##..', '#...', '#...', '#...']
};
// each glyph cell is stretched so strokes are three art pixels wide and the spaces between them two
const COLS = [3, 2, 2, 3], TALL = [3, 2, 2, 3, 2, 2, 3], SHORT = [3, 2, 3, 2, 3], PW = 6 * 12 - 2, PH = 17 * 2 + 5;
export const NAME = { w: PW, h: PH, d: 7 }, NAME_W = PW / 2;   // NAME_W in the head's voxels, which are two art pixels each
export function nameModel() {
  const m = new Model(PW, PH, NAME.d);
  ['Rounak', 'Bera'].forEach((word, l) => [...word].forEach((ch, i) => { const g = GLYPH[ch], R = g.length === 7 ? TALL : SHORT; let y = (l ? 0 : 22) + R.reduce((a, b) => a + b, 0);
    const on = (j, k) => g[j]?.[k] === '#', put = (x, y) => { m.box(x, y, 0, x, y, NAME.d - 1, '#c0cbdc'); m.set(x, y, 0, '#ffffff'); m.set(x, y, NAME.d - 1, '#ffffff'); };
    g.forEach((row, j) => { y -= R[j]; let x = i * 12; COLS.forEach((w, k) => {
      // corners are clipped by a single pixel, so strokes join up instead of touching at a point
      const side = k === 0 ? 1 : k === 3 ? -1 : 0, up = on(j - 1, k), dn = on(j + 1, k), soft = !on(j, k) && side && on(j, k + side) && (up || dn);
      if (on(j, k) || soft) for (let a = 0; a < w; a++) for (let b = 0; b < R[j]; b++) { const edge = side > 0 ? a === 0 : a === w - 1; if (soft && edge && (up && dn ? true : up ? b === 0 : b === R[j] - 1)) continue; put(x + a, y + b); }
      x += w; }); }); }));
  return m;
}

// two thin arrows trading places; it hangs in the space after "Bera", level with the middle of the small a. at: its middle, from the name's
const SHUFFLE = ['.........#..', '.........##.', '###...######', '..##.##..##.', '...###...#..', '....#.......', '...###...#..', '..##.##..##.', '###...######', '.........##.', '.........#..'];
export const SHUF = { w: 12, h: 11, at: [54 + 6 - PW / 2, 6.5 - PH / 2] };
export function shuffleModel() { const m = new Model(SHUF.w, SHUF.h, 2); SHUFFLE.forEach((row, j) => [...row].forEach((v, x) => { if (v === '#') m.box(x, SHUF.h - 1 - j, 0, x, SHUF.h - 1 - j, 1, '#ffffff'); })); return m; }

// a little hanging sign in the name's hand; like the name, its lettering goes right through, so from behind it's mirrored. Rows run from the tall letters' top to the tails' foot
const SMALL = {
  G: ['.###', '#...', '#...', '#.##', '#..#', '#..#', '.###'], H: ['#..#', '#..#', '#..#', '####', '#..#', '#..#', '#..#'], L: ['#...', '#...', '#...', '#...', '#...', '#...', '####'], I: ['#', '#', '#', '#', '#', '#', '#'],
  R: ['###.', '#..#', '#..#', '###.', '#.#.', '#..#', '#..#'], F: ['####', '#...', '#...', '###.', '#...', '#...', '#...'], E: ['####', '#...', '#...', '###.', '#...', '#...', '####'], S: ['.###', '#...', '#...', '.##.', '...#', '...#', '###.'], u: ['', '', '#..#', '#..#', '#..#', '#..#', '.###'],
  b: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '###.'], k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'], é: ['..##', '', '.##.', '#..#', '####', '#...', '.###'], s: ['', '', '.###', '#...', '.##.', '...#', '###.'],
  m: ['', '', '####.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'], l: ['#', '#', '#', '#', '#', '#', '#'], h: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '#..#'], f: ['.##', '#..', '###', '#..', '#..', '#..', '#..'],
  C: ['.###', '#...', '#...', '#...', '#...', '#...', '.###'], o: ['', '', '.##.', '#..#', '#..#', '#..#', '.##.'], p: ['', '', '###.', '#..#', '#..#', '#..#', '###.', '#...', '#...'], i: ['#', '', '#', '#', '#', '#', '#'],
  e: ['', '', '.##.', '#..#', '####', '#...', '.###'], d: ['...#', '...#', '.###', '#..#', '#..#', '#..#', '.###'], '!': ['#', '#', '#', '#', '#', '', '#'], a: ['', '', '.##.', '...#', '.###', '#..#', '.###'],
  n: ['', '', '###.', '#..#', '#..#', '#..#', '#..#'], '’': ['#', '#'], t: ['.#.', '.#.', '###', '.#.', '.#.', '.#.', '..#'], ' ': ['..'], c: ['', '', '.###', '#...', '#...', '#...', '.###'], y: ['', '', '#..#', '#..#', '#..#', '#..#', '.###', '...#', '###.']
};
export function signModel(text, board = '#a22633', ink = '#ffffff') {
  const wide = (c) => Math.max(...SMALL[c].map((r) => r.length)), w = [...text].reduce((a, c) => a + wide(c) + 1, -1) + 8, h = 13, D = 3, m = new Model(w, h, D);
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (!((x === 0 || x === w - 1) && (y === 0 || y === h - 1))) m.box(x, y, 0, x, y, D - 1, board);
  let x = 4; for (const c of text) { SMALL[c].forEach((row, j) => [...row].forEach((v, i) => { if (v === '#') { m.set(x + i, h - 3 - j, D - 1, ink); m.set(x + i, h - 3 - j, 0, ink); } })); x += wide(c) + 1; }
  return m;
}

export const ICON_D = 5;
export function iconModel(kind) {
  const src = ART[kind].rows, pad = kind === 'linkedin' ? 3 : 1, w = src[0].length + pad * 2, h = src.length + pad * 2;
  const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (src[y - pad]?.[x - pad] || '.') !== '.' ? 1 : 0));
  if (kind === 'github') { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!g[y][x] && Math.hypot(x - 8.5, y - 8) < 7.3) g[y][x] = 2; }
  else if (kind === 'linkedin') { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!g[y][x] && !((x === 0 || x === w - 1) && (y === 0 || y === h - 1))) g[y][x] = 2; }
  else { const out = [[0, 0]], seen = new Set(['0,0']); while (out.length) { const [x, y] = out.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, k = X + ',' + Y; if (X < 0 || Y < 0 || X >= w || Y >= h || g[Y][X] || seen.has(k)) continue; seen.add(k); out.push([X, Y]); } } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!g[y][x] && !seen.has(x + ',' + y)) g[y][x] = 2; }
  const K = { github: ['#181425', '#ffffff'], linkedin: ['#ffffff', '#0099db'], scroll: ['#733e39', '#ead4aa'], mail: ['#a22633', '#ffffff'] }[kind];
  // a solid badge: the picture goes right through it like the name's letters, so from behind it's mirrored, with a plain rim between
  const D = ICON_D, m = new Model(w, h, D), rim = { github: '#5a6988', linkedin: '#0099db', scroll: '#b86f50', mail: '#c0cbdc' }[kind];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = g[y][x]; if (!v) continue; const Y = h - 1 - y; m.box(x, Y, 1, x, Y, D - 2, rim); m.set(x, Y, D - 1, K[v - 1]); m.set(x, Y, 0, K[v - 1]); }
  return m;
}
