// One world, built from code as plain arrays so it can be made in the helper thread (worker.js) and passed over without copying:
// main.js only uploads the result. The page loads this only if the helper can't run
import { BUILD_WORLD, moverModel, cloudModel, rockModel } from './worlds.js';
import { WORLDS, speckPaths } from './styles.js';
import { shipModel } from './city.js';
import { choose, take } from './make.js';

const Q = Math.SQRT1_2;

// a water cell for the GPU: corner, width, surface; shore, river, sea, across; where each side ends (1e4: no side)
// Only the sides a cell has are drawn: they're listed first (aS where each ends, aD which way it faces), and the cells are sorted by how
// many they have, so each count is one draw of just that many (groups: [sides, first cell, cells])
export const packCells = (cells) => {
  const F = [0, 1, 4, 5], has = cells.map((c) => [0, 1, 2, 3].filter((j) => c.sides[j] != null)), up = cells.map((c) => c.sea < .5), at = cells.map((_, i) => i).sort((a, b) => up[a] - up[b] || has[b].length - has[a].length);
  const v = new Float32Array(cells.length * 16), groups = [];
  at.forEach((i, n) => { const c = cells[i], h = has[i], k = h.length, g = groups.at(-1); if (g?.[0] === k && g[3] === up[i]) g[2]++; else groups.push([k, n, 1, up[i]]);
    v.set([c.x, c.z, c.w, c.y, c.shore, c.s, c.sea, c.acr, ...[0, 1, 2, 3].map((q) => (q < k ? c.sides[h[q]] : 0)), ...[0, 1, 2, 3].map((q) => (q < k ? F[h[q]] : 0))], n * 16); });
  return { v, groups };
};

// one world: job is { world, seed, look }, or { first } with what choose() needs
export function makeWorld(job) {
  const { world, seed, look } = job.first ? (({ st, LOOK }) => ({ ...st, look: LOOK[st.world] }))(choose(job.first.hash, job.first.seed, job.first.rnd)) : job;
  const D = WORLDS[world], w = BUILD_WORLD[world](seed, look), m = w.m, moved = [], t = (g, o = {}) => take(g, o, moved);
  const sp = D.specks?.(look), paths = sp && sp[0] !== 6 && sp[0] !== 1 ? speckPaths(sp[0], sp[1], sp[3], m, seed, D.sea || D.ground, 74) : null;
  // what hangs in the air (main.js places them): clouds over the island, asteroids about the alien world, airships about the city
  const hang = D.nCloud ? [0, 1, 2].map((i) => t(cloudModel(seed + i * 31))) : world === 'alien' ? [3.4, 5.4, 3].map((size, i) => t(rockModel(seed + i * 17, size, w.P.a))) : world === 'city' ? [0, 1, 2].map((i) => t(shipModel(seed + i, w.P))) : [];
  // the felucca keeps to the middle of the river: its course from one end to the other, in 256 steps
  let path = null; if (w.mover === 'felucca') { path = new Float32Array(514); for (let k = 0; k <= 256; k++) { const sx = -29 + 58 * k / 256; let x = sx * Q, z = sx * Q; for (let i = 0; i < 4; i++) { const r = w.river(x, z); x -= r.a * Q * .5; z += r.a * Q * .5; } path[k * 2] = x; path[k * 2 + 1] = z; } moved.push(path.buffer); }
  const water = packCells(w.cells), out = {
    world, seed, look, marks: w.marks, P: w.P, mover: w.mover, path, water, mesh: t(m, { glow: true, floor: true }), hang, moverMesh: w.mover ? t(moverModel(w.mover, w.P, look)) : null,
    vox: { nx: m.nx, ny: m.ny, nz: m.nz, ox: m.ox, oy: m.oy, oz: m.oz, c: m.c, id: m.id }, specks: paths && { uKind: sp[0], n: sp[1], uSz: sp[2], paths },
  };
  moved.push(water.v.buffer, m.c.buffer, m.id.buffer); if (paths) moved.push(paths.buffer);
  return { out, moved };
}
