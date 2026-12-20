// Everything the page builds from code (the world, the head, the name, icons and signs) as plain arrays, so it can be made in a
// worker (js/worker.js) while the page sets up its graphics, and passed over without copying. main.js only uploads the result
import { meshFast as mesh } from './wmesh.js';
import { WORLDS, moverModel, cloudModel, rockModel, sunModel, moonModel, speckPaths } from './worlds.js';
import { shipModel } from './city.js';
import { headModel, nameModel, iconModel, signModel, shuffleModel } from './head.js';

const Q = Math.SQRT1_2, SEASONS = ['spring', 'summer', 'autumn', 'winter'];

// what to show first: the hash may name a world, a style (-winter, -greece, -frost, -dusk) and a seed (-seed21). Otherwise it's the island
// in this season; the other worlds get a style from rnd, one number per world, so the page and the worker come to the same answer
export function choose(hash, seed, rnd) {
  const st = { world: 'island', seed }, LOOK = Object.fromEntries(Object.entries(WORLDS).map(([k, w], i) => [k, k === 'island' ? SEASONS[(Math.floor(((new Date().getMonth() + 1) % 12) / 3) + 3) % 4] : w.looks[Math.floor(rnd[i] * w.looks.length)][0]]));
  for (const p of hash.slice(1).split('-')) { if (WORLDS[p]) st.world = p; else if (Object.keys(WORLDS).some((k) => WORLDS[k].looks.some(([q]) => q === p) && (LOOK[k] = p))) continue; else if (/^seed\d+$/.test(p)) st.seed = +p.slice(4); }
  return { st, LOOK };
}

const take = (m, opt, moved) => { const g = mesh(m, opt); moved.push(g.data.buffer, g.ix.buffer); return { data: g.data, ix: g.ix, nx: m.nx, ny: m.ny }; };

// what never changes: the head (and the head blinking), the name, sun, ringed planet, icons, shuffle button and signs
export function makeFixed() {
  const moved = [], t = (m, o = { centre: true }) => take(m, o, moved);
  const out = {
    head: t(headModel(), {}), headB: t(headModel(true), {}), name: t(nameModel()), sun: t(sunModel(), {}), sunRed: t(sunModel('#f77622'), {}), giant: t(moonModel(true), {}),
    icons: Object.fromEntries(['github', 'linkedin', 'scroll', 'mail', 'shuffle'].map((k) => [k, t(k === 'shuffle' ? shuffleModel() : iconModel(k))])),
    signs: Object.fromEntries(['GitHub', 'LinkedIn', 'Résumé', 'Email', 'Copied!', 'Failed'].map((s, i) => [s, t(i < 4 ? signModel(s, '#ead4aa', '#181425') : signModel(s))])),
  };
  return { out, moved };
}

// a water cell for the GPU: corner, width, surface; shore, river, sea, across; where each side ends (1e4: no side)
export const packCells = (cells) => { const v = new Float32Array(cells.length * 12), none = 1e4; cells.forEach((c, i) => { const s = c.sides; v.set([c.x, c.z, c.w, c.y, c.shore, c.s, c.sea, c.acr, s[0] ?? none, s[1] ?? none, s[2] ?? none, s[3] ?? none], i * 12); }); return v; };

// one world: job is { world, seed, look }, or { first } with what choose() needs
export function makeWorld(job) {
  const { world, seed, look } = job.first ? (({ st, LOOK }) => ({ ...st, look: LOOK[st.world] }))(choose(job.first.hash, job.first.seed, job.first.rnd)) : job;
  const D = WORLDS[world], w = D.build(seed, look), m = w.m, moved = [], t = (g, o = {}) => take(g, o, moved);
  const sp = D.specks?.(look), paths = sp && sp[0] !== 6 && sp[0] !== 1 ? speckPaths(sp[0], sp[1], sp[3], m, seed, D.sea, 74) : null;
  // what hangs in the air (main.js places them): clouds over the island, asteroids about the alien world, airships about the city
  const hang = D.nCloud ? [0, 1, 2].map((i) => t(cloudModel(seed + i * 31))) : world === 'alien' ? [3.4, 5.4, 3].map((size, i) => t(rockModel(seed + i * 17, size, w.P.a))) : world === 'city' ? [0, 1, 2].map((i) => t(shipModel(seed + i, w.P))) : [];
  // the felucca keeps to the middle of the river: its course from one end to the other, in 256 steps
  let path = null; if (w.mover === 'felucca') { path = new Float32Array(514); for (let k = 0; k <= 256; k++) { const sx = -29 + 58 * k / 256; let x = sx * Q, z = sx * Q; for (let i = 0; i < 4; i++) { const r = w.river(x, z); x -= r.a * Q * .5; z += r.a * Q * .5; } path[k * 2] = x; path[k * 2 + 1] = z; } moved.push(path.buffer); }
  const water = packCells(w.cells), out = {
    world, seed, look, marks: w.marks, P: w.P, mover: w.mover, path, water, mesh: t(m, { glow: true, floor: true }), hang, moverMesh: w.mover ? t(moverModel(w.mover, w.P, look)) : null,
    vox: { nx: m.nx, ny: m.ny, nz: m.nz, ox: m.ox, oy: m.oy, oz: m.oz, c: m.c, id: m.id }, specks: paths && { uKind: sp[0], n: sp[1], uSz: sp[2], paths },
  };
  moved.push(water.buffer, m.c.buffer, m.id.buffer); if (paths) moved.push(paths.buffer);
  return { out, moved };
}
