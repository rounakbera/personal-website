// What the page needs to know of each world, without the code that builds it (worlds.js, which runs in the helper): its styles and
// their colours, how it's framed, its water and what drifts in its air; the sun and the ringed planet; and where rain and snow fall.
import { Model, rng, hex, noise, hash3 } from './vox.js';
const SEAS = ['spring', 'summer', 'autumn', 'winter'];

/* ---------- the styles ---------- */
// the ruins: stone and ground run light to dark
export const RUINS = {
  egypt: { label: 'Egypt', stone: ['#dcc587', '#bb9f62', '#8d7548', '#614f36'], ground: ['#dcc587', '#bb9f62', '#8d7548', '#614f36'], dark: '#453626', bank: '#3e8948', ripple: 1, sky: [[146, 144, 122], [196, 178, 132], [226, 196, 138]], kinds: ['obelisk', 'palm', 'gate', 'king'] },
  greece: { label: 'Greece', stone: ['#efe9da', '#cdc5b2', '#a0978a', '#6f6a66'], ground: ['#b9b078', '#98955c', '#a58d68', '#6d5c48'], dark: '#4a4038', bank: '#3e8948', sky: [[72, 124, 176], [136, 176, 204], [222, 220, 200]], kinds: ['columns', 'cypress', 'statue', 'amphora'] },
  maya: { label: 'Maya', stone: ['#b4b59a', '#8f9478', '#6a7060', '#474d46'], ground: ['#5d8a48', '#47703f', '#86694a', '#5a4636'], dark: '#3a3029', bank: '#3e8948', sky: [[86, 124, 122], [140, 168, 146], [206, 208, 166]], kinds: ['head', 'stela', 'ceiba', 'arch'] },
  babylon: { label: 'Babylon', stone: ['#d3a673', '#b38454', '#875f40', '#5c412f'], ground: ['#d8b98a', '#bf9868', '#946f4c', '#654a36'], dark: '#47342a', bank: '#3e8948', ripple: 1, sky: [[132, 132, 134], [198, 168, 140], [232, 188, 138]], kinds: ['ishtar', 'lamassu', 'palm', 'tower'] }
};

// colour schemes: a little dusty, but every part has a hue of its own. g ground, k rock, a and b the two glows, cap mushroom and roof,
// s stems, c shells, w the water, which is never a colour water should be. Each has a slot in the palette (alienPal)
export const AL = {
  orchid: { label: 'Orchid', g: ['#7a5a86', '#94709a'], k: ['#4a5a6c', '#364356'], a: '#8fc8d0', b: '#d08a9c', cap: '#a05668', s: '#4a7a5e', c: '#c9b48e', w: ['#7f9a34', '#c2d060'] },
  lagoon: { label: 'Lagoon', g: ['#3f7a7a', '#5a9890'], k: ['#5a4a66', '#41364e'], a: '#e8d088', b: '#d8917a', cap: '#8a5a8c', s: '#3c5f4a', c: '#b9c4cc', w: ['#a04a86', '#de8abc'] },
  ember: { label: 'Ember', g: ['#9a5c42', '#b87a52'], k: ['#574450', '#3e323e'], a: '#8fd0b8', b: '#e0b860', cap: '#6a4a7c', s: '#6a7a40', c: '#cdb8a0', w: ['#5c4aa0', '#9a86d8'] },
  frost: { label: 'Frost', g: ['#7e96b4', '#a3b6c8'], k: ['#465578', '#333e5a'], a: '#e6a6b8', b: '#9ad0c0', cap: '#5f7aa8', s: '#56708a', c: '#d8d4e4', w: ['#c8702c', '#eeb04c'] }
};

export const CITY = {
  neon: { label: 'Neon', a: '#e0609c', a2: '#f4a6c4', b: '#6cc8d4', c: '#927ed0', t: ['#5c5888', '#7c78a6', '#3c3a62'], p: ['#b8869e', '#7ca69e', '#ccb698', '#8e5662'], w: ['#26325f', '#3f5086'], sky: [20, 18, 46, 60, 42, 98, 160, 96, 146], far: [1, .78, .8] },
  amber: { label: 'Amber', a: '#e8944e', a2: '#f6cc98', b: '#68b8ac', c: '#c4604e', t: ['#6c5856', '#8e786e', '#483c40'], p: ['#bc8870', '#8a9c84', '#d2b68e', '#8c4e42'], w: ['#3c3444', '#62505c'], sky: [28, 22, 34, 92, 58, 58, 200, 130, 88], far: [1, .86, .62] },
  harbor: { label: 'Harbor', a: '#6cc8a6', a2: '#b8e8cc', b: '#ea988c', c: '#deb65e', t: ['#48646f', '#66868e', '#304650'], p: ['#b49a94', '#74a690', '#c8c4a0', '#86605a'], w: ['#1e4a56', '#34707c'], sky: [14, 28, 40, 34, 72, 86, 112, 166, 156], far: [.95, 1, .8] },
  dusk: { label: 'Dusk', a: '#b088e0', a2: '#dcc4f4', b: '#f0a88e', c: '#7cb0e0', t: ['#5c5e84', '#8284a8', '#404264'], p: ['#b894aa', '#8498b4', '#d2baa8', '#825a6e'], w: ['#343c70', '#5662a2'], sky: [30, 30, 66, 98, 76, 128, 228, 156, 142], far: [1, .88, .78] }
};

// the island's open sea: a blue between the palette's two, in place of a purple it doesn't use
export const SEA_PAL = { '#68386c': '#1a6cae' };
// each style's stone and ground take the place of palette colours this world doesn't use
export const ruinPal = (k) => { const { stone: S, ground: G, dark } = RUINS[k]; return { '#b55088': S[0], '#68386c': S[1], '#f6757a': S[2], '#193c3e': S[3], '#d9a07c': G[0], '#e4a672': G[1], '#be4a2f': G[2], '#e43b44': G[3], '#3e2731': dark, '#a22633': k === 'maya' ? '#9c4038' : '#a22633' }; };
export const alienPal = (s) => { const P = AL[s]; return { '#b55088': P.g[0], '#68386c': P.g[1], '#193c3e': P.k[0], '#d9a07c': P.k[1], '#2ce8f5': P.a, '#63c74d': P.b, '#e43b44': P.cap, '#265c42': P.s, '#3e8948': P.c, '#124e89': P.w[0], '#fee761': P.w[1] }; };
export const cityPal = (s) => { const P = CITY[s]; return { '#b55088': P.a, '#f6757a': P.a2, '#2ce8f5': P.b, '#63c74d': P.c, '#68386c': P.t[0], '#d9a07c': P.t[1], '#193c3e': P.t[2], '#3e8948': P.p[0], '#e4a672': P.p[1], '#f77622': P.p[2], '#be4a2f': P.p[3], '#124e89': P.w[0], '#265c42': P.w[1] }; };

const labels = (o) => Object.entries(o).map(([k, v]) => [k, v.label]);   // looks: what the style button steps through
// low: how far down the opening view should reach; pit: how far the camera may tip, [from below, from above]
export const WORLDS = {
  island: { looks: SEAS.map((s) => [s, s[0].toUpperCase() + s.slice(1)]), wave: 1, we: 0, sea: 1, low: -1, pit: [.1, .95], pitch: .36, clouds: true, nCloud: 3, water: () => ['#1a6cae', '#0099db', '#ffffff', '#124e89'], specks: (s) => ({ spring: [2, 34, .5, ['#f6757a', '#f5b8c4', '#ffffff', '#f6757a']], summer: [3, 12, .5, ['#fee761', '#fee761', '#ffffff', '#fee761']], autumn: [2, 34, .5, ['#f77622', '#be4a2f', '#feae34', '#f77622']], winter: [1, 140, .4, ['#ffffff', '#ffffff', '#c0cbdc', '#ffffff']] })[s] },
  desert: { looks: labels(RUINS), wave: 1, we: 0, low: -21, pit: [-1.1, .95], pitch: .3, nCloud: 0, water: () => ['#0099db', '#2ce8f5', '#ffffff', '#0099db'], specks: (s) => s === 'maya' ? [3, 40, .5, ['#fee761', '#fee761', '#ffffff', '#fee761']] : [5, s === 'greece' ? 18 : 46, .4, [RUINS[s].ground[0], RUINS[s].ground[1], RUINS[s].ground[0], '#ead4aa']] },
  alien: { looks: labels(AL), wave: 1.4, we: .25, low: -19, pit: [-1.1, .95], pitch: .28, nCloud: 0, water: (s) => [...AL[s].w, '#ffffff', AL[s].k[1]], specks: (s) => [4, 46, .45, [AL[s].a, AL[s].b, AL[s].a, '#ffffff']] },
  city: { looks: labels(CITY), wave: .6, we: .3, low: -1, ground: 1, pit: [.1, .95], pitch: .3, nCloud: 0, water: (s) => [...CITY[s].w, CITY[s].a, CITY[s].w[0]], specks: (s) => [6, 250, .5, [CITY[s].t[1], '#8b9bb4', CITY[s].t[1], '#8b9bb4']] }
};

/* ---------- the sun and the ringed planet ---------- */
export function sunModel(col = '#fee761') { const m = new Model(11, 11, 11, -5, -5, -5); m.ball(0, 0, 0, 5.2, 5.2, 5.2, col, 0, 1, 1); return m; }
export function moonModel(ring) { const R = 15, m = new Model(31, 31, 31, -R, -R, -R), k = ring ? 7.4 : 4.6; m.ball(0, 0, 0, k, k, k, (x, y, z) => ring ? ['#f77622', '#feae34', '#be4a2f', '#e4a672'][((y + 20) >> 1) & 3] : hash3((x + 9) >> 1, (y + 9) >> 1, (z + 9) >> 1) > .7 ? '#8b9bb4' : '#ffffff', 0, 1, ring ? .3 : .7); if (ring) for (let x = -R; x <= R; x++) for (let z = -R; z <= R; z++) { const d = Math.hypot(x, z); if (d > 10 && d < 14.5) m.set(x, Math.round(x * .3), z, '#f6757a', .4); } return m; }

/* ---------- what drifts in the air, and where each piece of it sets out and comes to rest ---------- */
// 6 rain, on the wind   1 snow: from above the top of the screen to whatever it lands on   2 leaves and petals: off the crowns that shed them
// 3 pollen: up out of the grass, catching the light   4 spores: off the mushroom caps and glowing bulbs   5 dust: along the ground, downwind
// span, for rain and snow: how far out it falls (R), from what height (top) and down to where (low)
export function speckPaths(kind, n, cols, m, seed, sea, sky, span) {
  const r = rng(seed + 501), out = new Float32Array((n + (span?.loose || 0)) * 11), low = sea ? 1 : -40, src = (m.src || []).filter((s) => kind !== 2 || cols.includes(s[4][1])), sum = src.reduce((v, s) => v + s[3] ** 2, 0); if ((kind === 2 || kind === 4) && !src.length) return null;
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
  // over the sea or the city's ground: anywhere in a box that the shader repeats round the camera, each falling to the ground; a
  // negative speed marks them, and the shader leaves out any that land in the disc above
  for (let i = n; i < n + (span?.loose || 0); i++) {
    const x = (r() - .5) * span.B, z = (r() - .5) * span.B, c = cols[i % cols.length]; let a, b, len;
    if (kind === 6) { const L = .3, at = (y) => [x + L * (14 - y), y, z - L * (14 - y)]; a = at(span.top); b = at(1); len = (span.top - 1) / 58; }
    else { a = [x, span.top, z]; b = [x + 5, 1, z + 3]; len = (span.top - 1) / 8; }
    out.set([...a, ...b, -1 / len, r(), ...hex(c).map((v) => v / 255)], i * 11);
  }
  return out;
}
