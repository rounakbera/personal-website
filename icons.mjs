// Draws the favicons from the head model, seen three-quarters on and a little from above, with the pale outline it wears on the page:
// public/assets/icons/head-{32,192}.png (transparent), head-180.png (Apple's touch icon, on the island's sky) and public/favicon.ico.
// Run by hand after changing the head (node icons.mjs); the files are committed.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { headModel } from './src/head.js';

const m = headModel(), at = (x, y, z) => { x -= m.ox; y -= m.oy; z -= m.oz; return x < 0 || y < 0 || z < 0 || x >= m.nx || y >= m.ny || z >= m.nz ? 0 : m.c[(x * m.nz + z) * m.ny + y]; };
// which way the face looks: from the middle of the head toward the glasses
const cells = []; for (let x = m.ox; x < m.ox + m.nx; x++) for (let y = m.oy; y < m.oy + m.ny; y++) for (let z = m.oz; z < m.oz + m.nz; z++) if (at(x, y, z)) cells.push([x, y, z, at(x, y, z)]);
const mid = [0, 1, 2].map((k) => cells.reduce((s, c) => s + c[k], 0) / cells.length), gold = cells.filter((c) => (c[3] & 0xffffff) === 0xe3c172);
const face = Math.atan2(gold.reduce((s, c) => s + c[0], 0) / gold.length - mid[0], gold.reduce((s, c) => s + c[2], 0) / gold.length - mid[2]);
const yaw = face - .62, pitch = .32;   // three-quarters on, the face turned to the viewer's right, looked at a little from above
// the view: d points from the eye into the scene; r and u span the picture
const d = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)], r = [Math.cos(yaw), 0, -Math.sin(yaw)], u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]].map((v) => -v);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
let lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const [x, y, z] of cells) for (const q of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]]) { const p = [x + q[0], y + q[1], z + q[2]], s = [dot(p, r), dot(p, u)]; lo = lo.map((v, k) => Math.min(v, s[k])); hi = hi.map((v, k) => Math.max(v, s[k])); }
const LIGHT = { 0: .78, 1: 1, 2: .9 };   // by the axis of the face hit: the sides, the top, the front and back

// one ray per pixel, stepped voxel by voxel (Amanatides and Woo) from in front of the head
const cast = (sx, sy) => {
  const t0 = dot(mid, d) - 80, p = [0, 1, 2].map((k) => r[k] * sx + u[k] * sy + d[k] * t0);
  const c = p.map(Math.floor), step = d.map(Math.sign), tD = d.map((v) => Math.abs(1 / v)), tM = p.map((v, k) => (d[k] > 0 ? c[k] + 1 - v : v - c[k]) * tD[k]); let axis = 1;
  for (let i = 0; i < 400; i++) { const v = at(...c); if (v) return [v, axis]; axis = tM[0] < tM[1] ? (tM[0] < tM[2] ? 0 : 2) : tM[1] < tM[2] ? 1 : 2; c[axis] += step[axis]; tM[axis] += tD[axis]; }
  return null;
};
const draw = (N, pad, bg) => {
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1]), k = span / (N - 2 * pad), cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, px = new Uint8Array(N * N * 4), hit = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const g = cast(cx + (i + .5 - N / 2) * k, cy - (j + .5 - N / 2) * k); if (!g) continue; const [v, a] = g, f = LIGHT[a];
    px.set([((v >> 16) & 255) * f, ((v >> 8) & 255) * f, (v & 255) * f, 255], (j * N + i) * 4); hit[j * N + i] = 1; }
  const w = Math.max(1, Math.round(N / 48));   // the pale outline, as on the page
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (hit[j * N + i]) continue; let near = false; for (let b = -w; b <= w && !near; b++) for (let a = -w; a <= w; a++) { const x = i + a, y = j + b; if (Math.abs(a) + Math.abs(b) <= w && x >= 0 && y >= 0 && x < N && y < N && hit[y * N + x]) { near = true; break; } }
    if (near) px.set([234, 212, 170, 255], (j * N + i) * 4); else if (bg) px.set([...bg, 255], (j * N + i) * 4); }
  return png(N, px);
};
const png = (N, px) => {
  const chunk = (t, b) => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); const tb = Buffer.concat([Buffer.from(t), b]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(tb)); return Buffer.concat([l, tb, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc(N * (N * 4 + 1)); for (let j = 0; j < N; j++) { raw[j * (N * 4 + 1)] = 0; Buffer.from(px.buffer, j * N * 4, N * 4).copy(raw, j * (N * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
};
const dir = 'public/assets/icons/', i32 = draw(32, 1), sky = [58, 126, 213];
writeFileSync(dir + 'head-32.png', i32); writeFileSync(dir + 'head-192.png', draw(192, 6)); writeFileSync(dir + 'head-180.png', draw(180, 22, sky));
// favicon.ico: one 32 px image, stored as PNG
const ico = Buffer.alloc(22); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); ico[6] = 32; ico[7] = 32; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(i32.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync('public/favicon.ico', Buffer.concat([ico, i32]));
console.log('wrote head-32, head-192, head-180 and favicon.ico');
