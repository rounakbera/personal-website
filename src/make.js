// What the page builds from code (the head, the name, icons and signs) as plain arrays, ready to upload; the world is world.js's.
// Also what to show first
import { meshFast as mesh } from './wmesh.js';
import { Model } from './vox.js';
import BAKED from './baked.js';
import { choose as chooseFrom } from './choose.js';
import { WORLDS, sunModel, moonModel } from './styles.js';
import { headModel, nameModel, iconModel, signModel, shuffleModel } from './head.js';

// what to show first (choose.js), with this site's worlds and their styles
export const LOOKS = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, w.looks.map(([q]) => q)]));
export const choose = (hash, seed, rnd) => chooseFrom(hash, seed, rnd, LOOKS);

export const take = (m, opt, moved) => { const g = mesh(m, opt); moved.push(g.data.buffer, g.ix.buffer); return { data: g.data, ix: g.ix, nx: m.nx, ny: m.ny }; };

// the fixed models' voxels, as build.mjs baked them: per model its size and place, its kinds of cell, then runs of cells of one kind
const unbake = ({ names, data }) => {
  const b = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)); let p = 0; const vu = () => { let n = 0, s = 0, x; do { x = b[p++]; n += (x & 127) * 2 ** s; s += 7; } while (x & 128); return n; }, zz = () => { const n = vu(); return n & 1 ? -(n + 1) / 2 : n / 2; };
  let prev = null; return Object.fromEntries(names.map((k) => {
    const m = new Model(vu(), vu(), vu(), zz(), zz(), zz()), types = [[0, 0, 0, 0, 0]], n = m.nx * m.ny * m.nz, put = (q, [c, e, id, an, ph]) => { m.c[q] = c; m.e[q] = e; m.id[q] = id; m.an[q] = an; m.ph[q] = ph; };
    for (let t = vu(); t > 0; t--) types.push([vu(), vu(), vu(), vu(), vu()]);
    if (k === 'headB') { for (const a of ['c', 'e', 'id', 'an', 'ph']) m[a].set(prev[a]); for (let d = vu(), q = 0; d > 0; d--) { q += vu(); put(q, types[vu()]); } }   // the open-eyed head, with what differs
    else for (let i = 0; i < n;) { const t = types[vu()], j = i + vu(); if (t[0]) for (let q = i; q < j; q++) put(q, t); i = j; }
    prev = m; return [k, m];
  }));
};
// what never changes: the head (and the head blinking), the name, sun, ringed planet, icons, shuffle button and signs
const SIGNS = ['GitHub', 'LinkedIn', 'Résumé', 'Email', 'Copied!', 'Failed'];
export function makeFixed() {
  const moved = [], t = (m, o = { centre: true }) => take(m, o, moved), B = BAKED ? unbake(BAKED) : null;
  const get = (k, f) => (B?.[k] || f());
  const out = {
    head: t(get('head', () => headModel()), {}), headB: t(get('headB', () => headModel(true)), {}), name: t(get('name', nameModel)),
    sun: t(get('sun', () => sunModel()), {}), sunRed: t(get('sunRed', () => sunModel('#f77622')), {}), giant: t(get('giant', () => moonModel(true)), {}),
    icons: Object.fromEntries(['github', 'linkedin', 'scroll', 'mail', 'shuffle'].map((k) => [k, t(get(k, () => (k === 'shuffle' ? shuffleModel() : iconModel(k))))])),
    signs: Object.fromEntries(SIGNS.map((s, i) => [s, t(get('sign:' + s, () => (i < 4 ? signModel(s, '#ead4aa', '#181425') : signModel(s))))])),
  };
  return { out, moved };
}

