import { Model, rng, hash, lerp, mix, clamp, smooth, hex } from './vox.js';
import { choose, makeFixed } from './make.js';
import { Renderer, M4 } from './gl.js';
import { WORLDS, speckPaths, ruinPal, SEA_PAL, alienPal, CITY, cityPal } from './styles.js';
import { HOUR, sky } from './sky.js';
import { SHUF, NAME_W, NAME, ICON_D } from './head.js';

const $ = (s) => document.querySelector(s), cv = $('#world');
// Browser toolbars. Everything is laid out in the visible area with the toolbars showing (vw by vh, 100svh), and the canvas carries on
// past it, under the toolbars: the same view, only more of it. So hiding a toolbar uncovers more of the world and resizes nothing.
// Safari 26 on iPhone draws page pixels behind its bars only when the page is scrolled, and never draws fixed elements there. So in that
// browser (html.bleed) the page is a little taller than the screen and parked at a scroll offset (TB) that the visitor can't change, with the
// canvas in its flow, from TB px above the visible top to BB px below the bottom with the toolbar hidden (100lvh)
const BLEED = CSS.supports('-webkit-touch-callout: none') && CSS.supports('font: -apple-system-body') && !navigator.standalone, TB = 80, BB = 160;
const probe = (h) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;top:0;left:0;width:0;height:${h};visibility:hidden;pointer-events:none`; document.body.append(d); return d; }, svh = probe('100svh'), lvh = probe('100lvh');
if (BLEED) { document.documentElement.classList.add('bleed'); document.documentElement.style.setProperty('--off', TB + 'px'); }
// the canvas's size in art pixels: px, the visible width and rows (w, h), and view, the rows drawn over and under them (see onCanvas)
const sizes = () => {
  const full = Math.max(innerHeight, lvh.offsetHeight), seen = Math.min(innerHeight, svh.offsetHeight || innerHeight), dpr = Math.max(1, devicePixelRatio || 1);
  const p = Math.max(1, Math.round(Math.min(innerWidth / 190, seen / 280) * dpr - .15) / dpr), w = Math.ceil(innerWidth / p), h = Math.ceil(seen / p);
  return { full, seen, px: p, w, h, view: { above: BLEED ? Math.ceil(TB / p) : 0, rows: h, below: Math.ceil((full - seen + (BLEED ? BB : 0)) / p) } };
};
// the canvas gets its size before its graphics context exists: resizing it later waits for everything the graphics process has queued
{ const z = sizes(); cv.width = z.w; cv.height = z.view.above + z.h + z.view.below; cv.style.visibility = 'hidden'; }   // hidden until its first frame: until then it's black
const R = Renderer(cv), TAU = Math.PI * 2, Q = Math.SQRT1_2;
const L3 = (c) => c.map((v) => (v / 255) ** 2.2), hx = (h) => hex(h).map((v) => v / 255);

/* ---------- what to show: #world, optionally -seed21 and a style: -winter, -greece, -frost, -dusk (choose() in make.js) ---------- */
const first = globalThis.__first || { hash: location.hash, seed: 1 + Math.floor(Math.random() * 99999), rnd: [0, 0, 0, 0, 0].map(Math.random) };   // boot.js makes it
const { st, LOOK } = choose(first.hash, first.seed, first.rnd), look = () => LOOK[st.world];
// a helper thread builds every world (js/worker.js): boot.js started it on the first one (job 0). If there's none, or it fails, the
// world is built here instead, with code loaded only then (world.js)
let helper = null, asked = 0; const waiting = new Map();
const failed = () => { helper = null; for (const p of waiting.values()) p.no(Error('helper failed')); waiting.clear(); };
const reply = (data) => { const p = waiting.get(data.id); waiting.delete(data.id); if (data.error) p?.no(Error(data.error)); else p?.ok(data.out); };
const ask = (job, id = ++asked) => new Promise((ok, no) => { if (!helper) return no(Error('no helper')); waiting.set(id, { ok, no }); if (id) helper.postMessage({ id, job }); })
  .catch(() => import('./world.js').then((m) => m.makeWorld(job).out));
const B = globalThis.__helper; if (B) { helper = B.helper; helper.onmessage = (e) => reply(e.data); helper.onerror = (e) => { e.preventDefault(); failed(); }; }
const firstAsk = ask({ first }, B ? 0 : 1); B?.got.forEach(reply); if (B?.got.failed) failed();

// every world keeps the hour that suits it. LIGHT: how its light falls, as [right, up, toward the visitor] in the opening view
const LIGHT = { island: [.5, .95, .5], desert: [-.75, .62, .5], alien: [-.45, .9, .5], city: [-.35, .9, .5] };

// the page and the browser's bars take the first world's sky at once (the stylesheet has the island's), so nothing flashes before the first frame
{ const s = `rgb(${sky(HOUR[st.world], st.world, look()).A.map(Math.round)})`; document.documentElement.style.backgroundColor = s; $('meta[name=theme-color]').content = s; }

/* ---------- fixed models ---------- */
// the city's ground: street and two roofs, nearly grey, in the scheme's darkest tones
const ground = (w) => { const P = CITY[w.look]; if (!P) return new Float32Array(9); const g = (h, k) => { const c = hex(h).map((v) => v / 255), l = (c[0] + c[1] + c[2]) / 3; return c.map((v) => lerp(v, l, .8) * k); }; return new Float32Array([...g(P.t[2], .55), ...g(P.t[2], .9), ...g(P.t[0], .8)]); };
const neon = (l) => { const P = CITY[l]; return P ? new Float32Array([P.a, P.b, P.c, P.t[2]].flatMap((h) => hex(h).map((v) => v / 255))) : new Float32Array(12); };
// the head, icons and the first world are built while the browser compiles the shaders (they're only started above), then wait for them
// The first frame only needs the sky, the sun and the portrait (and they only grow in): the land starts out far below and rises in as
// the intro runs. So the page waits for just those shaders and the fixed models; the world is built after the first frame, and the
// intro holds at HOLD, with nothing of the world in view yet, if it isn't ready by then
const PROGS = (w) => [...(w === 'city' ? ['mainCity', 'skyCity'] : ['main', 'sky']), 'post', ...(w === 'island' ? [] : ['bloom'])], WORLD_PROGS = ['sh', 'water', 'speck', 'bloom'], HOLD = .05;   // bloom: the glow of lights, which the island's afternoon doesn't need at first
performance.mark('site: start'); R.want(PROGS(st.world)); const F = makeFixed().out; performance.mark('site: fixed models'); await R.ready(PROGS(st.world)); performance.mark('site: shaders');
const up = (g) => R.upload(g);
const head = up(F.head), headB = up(F.headB), name = up(F.name), sun = up(F.sun), sunRed = up(F.sunRed), giant = up(F.giant);
const LINKS = [['github', 'GitHub'], ['linkedin', 'LinkedIn'], ['scroll', 'Résumé'], ['mail', 'Email']].map(([k, label], i) => ({ k, label, i, mesh: up(F.icons[k]), w: F.icons[k].nx, h: F.icons[k].ny, el: $(`[data-link="${k}"]`), hov: 0, tip: 0, a: 0, spin: 0 }));
// the shuffle button lives beside the name; HITS is everything that can be pressed
const MIX = { k: 'shuffle', mesh: up(F.icons.shuffle), el: $('[data-link="shuffle"]'), hov: 0, tip: 0, a: 0, spin: 0 }, HITS = [...LINKS, MIX];

/* ---------- the current world ---------- */
let builds = 0, dirty = true, W = null, intro = 0, leaving = false, clouds = [], mover = null;
// o: a world as makeWorld() gives it
const palFor = (world, look) => R.palOf({ desert: ruinPal, island: () => SEA_PAL, alien: alienPal, city: cityPal }[world](look));
// what stands in for the first world until it's built: its sky and light, with nothing in it
const stub = (world, look, seed) => ({ stub: true, marks: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, h: 0 })), P: null, mover: null, path: null, seed, id: ++builds, D: WORLDS[world], world, look, mesh: null, water: null, vox: null, specks: null, pal: palFor(world, look) });
const build = (o) => {
  if (W) { W.mesh?.free(); W.water?.free(); clouds.forEach((c) => c.mesh.free()); mover?.free(); }
  const D = WORLDS[o.world];
  W = { marks: o.marks, P: o.P, mover: o.mover, path: o.path, seed: o.seed, id: ++builds, D, world: o.world, look: o.look, mesh: up(o.mesh), water: R.uploadWater(o.water), vox: Object.assign(Object.create(Model.prototype), o.vox), pal: palFor(o.world, o.look) };
  W.specks = o.specks && { uKind: o.specks.uKind, n: o.specks.n, uSz: o.specks.uSz }; if (o.specks) R.uploadSpecks(o.specks.paths);
  const r = rng(o.seed + 77);
  // what hangs in the air: clouds over the island, asteroids about the alien world, airships about the city. One off to each side, and a third, behind, for phones, where the sides are out of frame
  const hang = (mesh, a, rad, y, s, spin) => ({ mesh, a: a + (r() - .5) * .25, rad, y: y + r() * 2, s, spin, p: r() * TAU });
  clouds = D.nCloud ? [[1.25, 48, 32], [-1.35, 52, 28], [-.35, 44, 21]].map((v, i) => hang(up(o.hang[i]), ...v, .9, 0)) : o.world === 'alien' ? [[1.2, 47, 1, .09], [-1.25, 50, 33, -.06], [.25, 46, 25, .08]].map(([a, d, y, sp], i) => hang(up(o.hang[i]), a, d, y, 1, sp)) : o.world === 'city' ? [[1.2, 50, 26, .62], [-1.3, 54, 12, .8], [.3, 48, 25, .42]].map(([a, d, y, s], i) => hang(up(o.hang[i]), a, d, y, s, 0)) : [];
  mover = o.moverMesh ? up(o.moverMesh) : null;
};
// the next world is built by a helper while the one on screen sinks away; next holds it once it's ready
let next = null, ticket = 0;
const go = (o) => { Object.assign(st, o); leaving = true; next = null; const t = ++ticket, job = { world: st.world, seed: st.seed, look: look() }; Promise.all([ask(job), R.ready([...PROGS(job.world), ...WORLD_PROGS])]).then(([w]) => { if (t === ticket) next = w; }); };

// how high the tallest landmark's icon reaches, which the portrait has to clear: the most any seed gives, so the view can be framed before the world is built
const TALL = { island: 37, desert: 38, alien: 38, city: 39 };
/* ---------- camera ---------- */
const FOV = .42, YAW0 = Math.PI / 4 - .2, FACE = YAW0 + .16, cam = { yaw: 0, pitch: .12, vy: 0, vp: 0, zoom: 1, dist: 200, ty: 24, idle: 0, to: null };
// the opening move, one of four at random: where the camera starts and where, near the opening view, it settles
// (yaw: from the opening view's; up: its tilt; len: seconds). For checks, -open0 to -open3 in the hash picks one
const OPEN = [{ yaw: -.9, up: .12, end: 0 }, { yaw: .95, up: .14, end: -.07 }, { yaw: -.4, up: .95, end: -.06, len: 2.6 }, { yaw: -2.1, up: .2, end: -.1, len: 3 }];   // ends: never to the right, which would take the sun off a phone's screen
{ const n = /-open(\d)/.exec(first.hash)?.[1], o = OPEN[n ? n % OPEN.length : Math.floor(Math.random() * OPEN.length)]; cam.yaw = YAW0 + o.yaw; cam.pitch = o.up; cam.to = { t: 0, yaw: cam.yaw, pitch: o.up, end: YAW0 + o.end, len: o.len }; }
let vw = 1, vh = 1, narrow = false, G = { y: 52 }, SKY = null, glide = null;
const eyeAt = (yaw, pitch, d, ty) => [Math.sin(yaw) * Math.cos(pitch) * d, ty + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d];
const vpAt = (eye, ty) => { const p = M4.persp(FOV, vw / vh, 8, 900); return M4.mul(p, M4.look(eye, [0, ty, 0])); };
let px = 3, real = 0; const ZOOM0 = .6;   // the furthest out it zooms
let view = { above: 0, rows: 1, below: 0 }, fitted = '';   // in art pixels: the visible rows, and how many more are drawn over and under them
// the same picture on the taller canvas
const onCanvas = (m) => { const { above, rows, below } = view, H = above + rows + below, o = m.slice(); for (let i = 0; i < 4; i++) o[i * 4 + 1] = m[i * 4 + 1] * rows / H + m[i * 4 + 3] * (below - above) / H; return o; };
const fit = (ease) => {
  const z = sizes(), { full, seen } = z, now = [innerWidth, seen, full, devicePixelRatio].join(); if (!ease && now === fitted) return; fitted = now;
  vw = innerWidth; vh = seen; narrow = vw / vh < .8; const D = W.D, was = SKY && { ...SKY, dist: cam.dist, ty: cam.ty };
  // the portrait, name and icons are counted in art pixels, so the art pixel sets how big they are: it follows whichever of width and height is scarcer,
  // which keeps everything in proportion to the land. It's a whole number of the screen's own pixels; the canvas is drawn small and scaled up with hard edges
  const dpr = Math.max(1, devicePixelRatio || 1), wide = smooth(.7, 1.3, vw / vh), fs = lerp(.78, .88, wide);   // wide: 0 upright to 1 on its side; fs: the portrait against the lettering
  px = z.px; const { w, h } = z; view = z.view; const all = view.above + h + view.below; R.size(w, all); cv.style.width = w * px + 'px'; cv.style.height = all * px + 'px'; cv.style.top = -view.above * px + 'px';
  const bar = 48 / vh, r = lerp(27, 36, wide), lo = -1 + bar * (D.low < -10 ? .55 : 1); const tall = TALL[W.world]; let d = 120, ty = 14;   // tall: the highest icon's top, which has to clear the portrait
  // the portrait keeps its size on screen, so the land fits beneath it and it hangs just under the top edge
  const face = 34 * fs * 2 * px, gap = lerp(vh * .07, px * 8, wide), top1 = 1 - 2 * (gap + face + lerp(vh * .08, 4, wide)) / vh;
  for (let k = 0; k < 80; k++) {
    const vp = vpAt(eyeAt(YAW0, D.pitch, d, ty), ty), P = [[-r, 0], [r, 0]].map(([u, v]) => M4.pt(vp, [(v + u) * Q, 0, (v - u) * Q])), f = D.sea || D.ground ? 22 : 24, bot = M4.pt(vp, [f, D.low, f]), top = M4.pt(vp, [0, tall, 0]);
    ty += ((bot[1] + top[1]) / 2 - (lo + top1) / 2) * 9; const over = Math.max((top[1] - bot[1]) / (top1 - lo), Math.max(...P.map((p) => Math.abs(p[0]))) / .98); d *= lerp(1, over, .5);
  }
  d *= lerp(1.08, 1, wide);   // upright screens start a little further out
  const vp = vpAt(eyeAt(YAW0, D.pitch, d, ty), ty), aim = 1 - 2 * (gap + face / 2) / vh; let a = 10, b = 90; for (let k = 0; k < 30; k++) { const y = (a + b) / 2; if (M4.pt(vp, [0, y, 0])[1] < aim) a = y; else b = y; } G = { y: a, aim };
  // where the portrait, name and icons hang, sized so that one of their voxels is one art pixel in the opening view
  const cell = (p) => 2 * M4.pt(vp, p)[3] * Math.tan(FOV / 2) / vh * px, ns = cell([0, a, 0]), hc = 2 * ns * fs, span = 24 * hc + (NAME_W + 7) * 2 * ns, at = (u, y) => [Math.cos(FACE) * u, y, -Math.sin(FACE) * u];
  SKY = { ns, hc, hp: at(-span / 2 + 12 * hc, a - 1.5 * hc), np: at(span / 2 - NAME_W * ns, a), ic: W.marks.map((p) => cell([p.x + .5, p.y + p.h + 4, p.z + .5])) };
  // the sun or planet goes where the opening view has open sky: [across, up] on screen, and its radius in art pixels
  const ndc = (q) => M4.pt(vp, q)[1], crest = ndc([0, tall, 0]), chin = aim - face / vh, side = Math.min(.8, Math.max(.6, (66 + 24) * px / (vw / 2))), spot = {
    island: narrow ? [.74, aim - 64 * px / vh, 13] : [side, .83, 15], desert: narrow || vw / vh < 1.15 ? [.08, lerp(crest, chin, .08), 15] : [-.41, ndc([0, 8, 0]), 19], alien: narrow ? [.42, lerp(crest, chin, .55), 26] : [-.66, .2, 34] }[W.world];
  if (spot) { const z = d + 330, k = Math.tan(FOV / 2); SKY.orb = { x: Math.atan(spot[0] * k * vw / vh), y: Math.atan(spot[1] * k), z, r: spot[2], s: 2 * k * z / vh * px * spot[2] / (W.world === 'alien' ? 14.5 : 5.2) }; }
  // a new world is framed a little differently: the camera and the portrait ease over together, so the portrait stays put on screen
  glide = ease === true && was ? { t: real, was, now: { ...SKY, dist: d, ty } } : null; if (!glide) { cam.dist = d; cam.ty = ty; } else Object.assign(SKY, { hp: was.hp, np: was.np, hc: was.hc, ns: was.ns });
  // rain and snow fill everything that can be seen with the view zoomed all the way out, so there's more of it, not thicker, on a bigger
  // view: a disc round the middle, where it stops on the roofs, and over the sea or the city's ground all round it, a box of it that
  // repeats round the camera (as games do), so it's there right down to the bottom of the screen
  const sp = D.specks?.(W.look); if (W.vox && (sp?.[0] === 6 || sp?.[0] === 1)) { const snow = sp[0] === 1;
    const far = d / ZOOM0, hh = far * Math.tan(FOV / 2) * 1.15, R0 = far * Math.sin(Math.atan(Math.tan(FOV / 2) * vw / vh)) * 1.2 + hh * .42, Rd = Math.max(90, R0), B = far + Rd, span = { R: Rd, top: ty + hh * (1 + 2 * view.above / h) + 12, low: ty - hh * (1 + 2 * view.below / h) - 12 };
    if (!W.span || ['R', 'top', 'low'].some((k) => Math.abs(W.span[k] - span[k]) > 6)) { W.span = span; const n0 = Math.round(snow ? sp[1] / 8000 * Rd * 2 * span.top : sp[1] / 39000 * Rd * 2 * (span.top - span.low)), loose = D.sea || D.ground ? Math.min(2000, Math.round(n0 / (Math.PI * Rd * Rd) * (B * B - Math.PI * Rd * Rd) * (snow ? .25 : .6))) : 0; span.B = B; span.loose = loose; const n = n0 + loose; W.specks = { uKind: sp[0], n, uSz: sp[2] }; R.uploadSpecks(speckPaths(sp[0], n0, sp[3], W.vox, W.seed, D.sea || D.ground, 74, span)); }
  }
  dirty = true;
};

/* ---------- pointer: drag to turn, wheel or pinch to zoom; a drag that starts on a link isn't a click ---------- */
const stage = $('.stage'), ptr = new Map(); let moved = 0, pinch = 0, mouse = null, over = null;   // mouse: where a hovering mouse is; null on touch and while turning
let finger = false;   // whether the last press was a touch
stage.addEventListener('pointerdown', (e) => { if (e.button) return; finger = e.pointerType !== 'mouse'; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; cam.vy = cam.vp = 0; cam.to = null; });
addEventListener('pointermove', (e) => {
  mouse = e.pointerType === 'mouse' && !ptr.size ? [e.clientX, e.clientY] : null; const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); cam.idle = 0;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.zoom = clamp(cam.zoom * d / pinch, ZOOM0, 3); pinch = d; return; }
  cam.yaw -= dx * .0055; cam.pitch = clamp(cam.pitch + dy * .004, ...W.D.pit); cam.vy = clamp(-dx * .004, -.035, .035); cam.vp = clamp(dy * .003, -.02, .02); document.body.classList.add('drag');
});
const lift = (e) => { ptr.delete(e.pointerId); pinch = 0; if (!ptr.size) document.body.classList.remove('drag'); }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift); document.documentElement.addEventListener('pointerleave', () => { mouse = null; });
stage.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * .0012), ZOOM0, 3); cam.idle = 0; }, { passive: false });
// what's really under the pointer: a link only counts where its icon or landmark can be seen, not through whatever stands in front
const pick = (x, y) => {
  if (!cast || intro < .8 || leaving) return null; const { eye, f, r, u, boxes, icons } = cast, k = Math.tan(FOV / 2), nx = (x / vw * 2 - 1) * k * vw / vh, ny = (1 - y / vh * 2) * k, d = [0, 1, 2].map((i) => f[i] + r[i] * nx + u[i] * ny); let best = 1e9, hit = null;
  for (const b of boxes) { let t0 = 0, t1 = best; for (let i = 0; i < 3; i++) { const A = (b.lo[i] - eye[i]) / d[i], B = (b.hi[i] - eye[i]) / d[i]; t0 = Math.max(t0, Math.min(A, B)); t1 = Math.min(t1, Math.max(A, B)); } if (t0 < t1) { best = t0; hit = b.hit; } }
  for (const b of icons) if (Math.abs(x - b.x) < b.w && Math.abs(y - b.y) < b.h && b.d < best) { best = b.d; hit = b.hit; }
  // then walk the ray through the voxels
  const m = W.vox, lo = [m.ox, m.oy, m.oz], n = [m.nx, m.ny, m.nz]; let t0 = 0, t1 = best; for (let i = 0; i < 3; i++) { const A = (lo[i] - eye[i]) / d[i], B = (lo[i] + n[i] - eye[i]) / d[i]; t0 = Math.max(t0, Math.min(A, B)); t1 = Math.min(t1, Math.max(A, B)); } if (t0 >= t1) return hit;
  const c = [0, 1, 2].map((i) => clamp(Math.floor(eye[i] + d[i] * (t0 + 1e-4)), lo[i], lo[i] + n[i] - 1)), st = d.map(Math.sign), nt = [0, 1, 2].map((i) => (c[i] + (st[i] > 0 ? 1 : 0) - eye[i]) / d[i]);
  for (let t = t0; t < t1;) { const i = m.at(...c); if (i < 0) break; if (m.c[i]) return m.id[i] ? LINKS[m.id[i] - 1] : null; const j = nt[0] < nt[1] ? (nt[0] < nt[2] ? 0 : 2) : nt[1] < nt[2] ? 1 : 2; t = nt[j]; c[j] += st[j]; nt[j] += 1 / Math.abs(d[j]); }
  return hit;
};
let cast = null; const touchPick = (x, y, R) => { const p = pick(x, y); if (p && p !== 'name') return p; for (let i = 0; i < 8; i++) { const q = pick(x + Math.cos(i * .785) * R, y + Math.sin(i * .785) * R); if (q?.el) return q; } return null; };   // a little slack for fingers
// a lifted icon can slip behind a leaf: once pointed at, it stays so while the pointer is on it
const held = (x, y) => over?.el && cast && intro >= .8 && !leaving && cast.icons.some((c) => c.hit === over && Math.abs(x - c.x) < c.w && Math.abs(y - c.y) < c.h) ? over : null;
const hover = () => { const o = mouse && !ptr.size ? pick(...mouse) || held(...mouse) : null; if (o === over) return; over = o; for (const l of HITS) { l.el.style.pointerEvents = l === o ? 'auto' : 'none'; l.point = l === o; mark(l); } stage.style.cursor = o && o !== 'name' ? 'pointer' : ''; };
// there's no hovering with a finger, so the first tap on an icon shows its label and spins it, and the second goes through. A tap elsewhere puts the label away
const tapped = (o) => { const go = !o || o.arm || o === MIX; for (const l of HITS) { const arm = l === o && !go; if (!!l.arm !== arm) { l.arm = arm; mark(l); } } if (!go && o.spin <= 0) o.spin = 1; dirty = true; return go; };
stage.addEventListener('click', (e) => {
  if (moved > 6) { e.preventDefault(); e.stopPropagation(); return; } if (!e.detail) return;   // keyboard, or passed on from below
  const l = e.target.closest('.hit'), o = !finger ? pick(e.clientX, e.clientY) || held(e.clientX, e.clientY) : touchPick(e.clientX, e.clientY, 12); if (!finger && o?.el && o.el === l) return;
  e.preventDefault(); e.stopPropagation(); if (finger && !tapped(o?.el ? o : null)) return; if (o === 'head') { if (spin <= 0) spin = 1; } else o?.el?.click();
}, true);
stage.addEventListener('dblclick', () => { cam.zoom = 1; });
addEventListener('keydown', (e) => { const k = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, .03], ArrowDown: [0, -.03] }[e.key]; if (k) { cam.to = null; cam.vy = k[0]; cam.vp = k[1]; cam.idle = 0; e.preventDefault(); } });
const mark = (l) => { l.over = l.point || l.foc || l.arm; };
for (const l of HITS) { l.el.style.pointerEvents = 'none'; l.el.addEventListener('click', () => { if (l.spin <= 0) l.spin = 1; }); l.el.addEventListener('focus', () => { l.foc = l.el.matches(':focus-visible'); mark(l); }); l.el.addEventListener('blur', () => { l.foc = false; mark(l); }); }
// the address is never written out: it's put together from the name when asked for
// hover labels: little signs in the world, over each icon. The middle of one is high enough to clear the icon at its biggest
const SIGN_S = 1.1, signY = (l, s) => W.marks[l.i].y + W.marks[l.i].h + 5.2 + (l.h / 2 * 1.25 + 5 + l.label.h / 2 * SIGN_S) * s;
const signOf = (t) => { const g = F.signs[t]; return { mesh: up(g), w: g.nx, h: g.ny, text: t }; };
for (const l of LINKS) l.label = signOf(l.label);
// the answer hangs over the icon as a sign of its own, facing whichever way the icon does
const MAIL = LINKS[3], SIGN = Object.fromEntries([['ok', 'Copied!'], ['no', 'Failed']].map(([k, t]) => [k, signOf(t)])); MAIL.tag = 0;
const say = (k) => { MAIL.said = k; if (k) { MAIL.sign = SIGN[k]; MAIL.left = 2.6; MAIL.hush = 4; MAIL.tip = 0; } $('#status').textContent = k ? SIGN[k].text : ''; dirty = true; };
MAIL.el.addEventListener('click', async () => {
  const a = $('h1').textContent.toLowerCase().replace(/[^a-z]/g, '') + '@' + 'gmail' + '.com'; let ok = true;
  try { await navigator.clipboard.writeText(a); } catch { const t = Object.assign(document.createElement('textarea'), { value: a, readOnly: true }), f = document.activeElement; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); f?.focus?.({ preventScroll: true }); }
  say(ok ? 'ok' : 'no');
});
const PLACE = { island: 'Island', desert: 'Ruins', alien: 'Alien world', city: 'City' };   // said aloud to screen readers
// another world (never the one on screen), in any of its styles
MIX.el.addEventListener('click', () => {
  const any = (l) => l[Math.floor(Math.random() * l.length)]; let w, k; do { w = any(Object.keys(WORLDS)); k = any(WORLDS[w].looks)[0]; } while (w === st.world);
  LOOK[w] = k; go({ world: w, seed: 1 + Math.floor(Math.random() * 99999) }); $('#status').textContent = `${PLACE[w]}, ${WORLDS[w].looks.find(([q]) => q === k)[1]}`;
});
let spin = 0;

addEventListener('hashchange', () => { const k = location.hash.slice(1); if (WORLDS[k] && k !== st.world) go({ world: k }); });
addEventListener('resize', () => fit());

/* ---------- every frame ---------- */
let last = 0, T = 0, drawn = -1, popped = 0, skyNow = null, S0 = null, swap = 0;   // popped: the portrait arrives once and then stays; S0: the sky being left behind
// a button under the pointer grows and slowly turns, then settles facing the way it did; pressed, it whirls round once like the portrait
const stir = (l, dt) => { l.hov = lerp(l.hov, l.over ? 1 : 0, 1 - Math.exp(-dt * 10)); l.tip = lerp(l.tip, l.over && !l.hush ? 1 : 0, 1 - Math.exp(-dt * 14)); l.spin = Math.max(0, l.spin - dt); if (l.over && !l.said && !l.arm) l.a += dt * 1.3; else { const z = Math.round(l.a / TAU) * TAU; l.a = Math.abs(l.a - z) < .01 ? 0 : lerp(l.a, z, 1 - Math.exp(-dt * 5)); } };
let tinted = ''; const tint = (c) => { const s = `rgb(${c.map(Math.round)})`; if (s !== tinted) { tinted = s; document.documentElement.style.backgroundColor = s; $('meta[name=theme-color]').content = s; } };   // the browser's own bars match the sky
const CUT = 90;   // the sea and the city's ground go at least this far ahead of the middle
// how far below level the sea's or the city ground's edge is, for a tilt: as on a small planet, it dips more the higher the camera
// is, so it moves the same both ways as the camera tips. At the opening tilt it sits a little above the middle of the screen (more on
// wider screens), and never nearer than CUT beyond the middle. The sun, the planet and the stars keep their height above it, so the
// whole far view moves as one
const dip = (p) => { const D = W.D, h = (q) => Math.max(4, cam.ty + Math.sin(q) * cam.dist - 2); return Math.min((D.pitch - clamp(.03 + .03 * vw / vh, .05, .1)) * Math.sqrt(h(p) / h(D.pitch)), Math.atan(h(p) / (Math.cos(p) * cam.dist + CUT))); }, rise = () => cam.pitch - dip(cam.pitch) - W.D.pitch + dip(W.D.pitch);
const SLOW = .315;   // how much of the turn the far sky follows
const frame = (ms) => { requestAnimationFrame(frame); tick(ms); };
const tick = (ms) => {
  const dt = Math.min(.05, (ms - last) / 1000 || .016); last = ms; real += dt; T = Math.floor(real * 10) / 10; if (document.hidden) return;
  if (leaving) { intro = Math.max(0, intro - dt * 1.9); if (intro === 0 && next) { leaving = false; const old = W.D.pitch, w0 = W.world; S0 = skyNow; build(next); next = null; swap = w0 !== W.world ? 1 : 0; if (!ptr.size) cam.to = { t: real, yaw: cam.yaw, pitch: cam.pitch, end: cam.yaw, up: clamp(cam.pitch + W.D.pitch - old, ...W.D.pit), len: 1 }; fit(true); } } else intro = Math.min(W.stub ? HOLD : 1, intro + dt * .62);
  if (W.stub && firstWorld && WORLD_PROGS.every(R.done)) { build(firstWorld); firstWorld = null; fitted = ''; fit(); performance.mark('site: world in'); R.want(['main', 'sky', 'mainCity', 'skyCity']); }   // the first world is in: get the rest ready for shuffles
  // everything on screen belongs to the world being shown (W) until it has gone; only then does the sky turn into the next one's
  let S = sky(HOUR[W.world], W.world, W.look); const turn = S0 ? smooth(0, .45, intro) : 1; if (S0) { const n = S; S = { A: mix(S0.A, n.A, turn), B: mix(S0.B, n.B, turn), C: mix(S0.C, n.C, turn), L: lerp(S0.L, n.L, turn), W: lerp(S0.W, n.W, turn) }; if (turn === 1 && !leaving) S0 = null; } skyNow = S; tint(S.A); const night = 1 - S.L;
  if (glide) { const e = smooth(0, 1, real - glide.t), { was: a, now: b } = glide; for (const k of ['dist', 'ty']) cam[k] = lerp(a[k], b[k], e); for (const k of ['hc', 'ns']) SKY[k] = lerp(a[k], b[k], e); for (const k of ['hp', 'np']) SKY[k] = mix(a[k], b[k], e); if (e === 1) glide = null; }
  if (!ptr.size) { cam.idle += dt; cam.yaw += cam.vy * dt * 60; cam.pitch = clamp(cam.pitch + cam.vp * dt * 60, ...W.D.pit); const f = Math.exp(-dt * 4.5); cam.vy *= f; cam.vp *= f; if (cam.to) { const e = smooth(0, cam.to.len || 2.2, real - cam.to.t); cam.yaw = lerp(cam.to.yaw, cam.to.end, e); cam.pitch = lerp(cam.to.pitch, cam.to.up ?? W.D.pitch, e); if (e === 1) cam.to = null; } }
  hover();
  const still = intro === 1 && !leaving && !ptr.size && !cam.to && !glide && Math.abs(cam.vy) + Math.abs(cam.vp) < 1e-4 && spin <= 0 && MAIL.tag < .01 && !MAIL.hush && HITS.every((l) => !l.over && !l.said && l.hov < .01 && l.tip < .01 && !l.a && l.spin <= 0);
  if (still && !dirty && T === drawn) return; drawn = T; dirty = false;
  const dist = cam.dist / cam.zoom, ty = lerp(cam.ty, 12, clamp((cam.zoom - 1) / 2, 0, 1) * .5), eye = eyeAt(cam.yaw, cam.pitch, dist, ty), VP = vpAt(eye, ty);
  const [lr, lu, lf] = LIGHT[W.world], ll = Math.hypot(lr, lu, lf), sd = [(Math.cos(YAW0) * lr + Math.sin(YAW0) * lf) / ll, lu / ll, (Math.cos(YAW0) * lf - Math.sin(YAW0) * lr) / ll];
  const base = L3(mix(S.B, S.A, .4)), hor = L3(S.C), sunC = mix([.28, .38, .62], mix([.92, .86, .74], [1.05, .62, .34], W.world === 'desert' ? Math.max(.12, S.W) : S.W), S.L);
  const skyC = base.map((v, i) => v * .22 + lerp([.3, .33, .5][i], [.27, .27, .28][i], S.L)), gndC = hor.map((v, i) => v * .12 + lerp([.2, .22, .36][i], .3, S.L));
  const c = [0, 8, 0], sEye = c.map((v, i) => v + sd[i] * 130), SM = M4.mul(M4.ortho(58, 10, 260), M4.look(sEye, c));
  const g = { uVP: onCanvas(VP), uSM: SM, uT: T, uIn: intro, uNight: night, uSun: sd, uSunC: sunC, uSkyC: skyC, uGndC: gndC, uHaze: hor, uEye: eye, ...(W.P ? { uNeon: neon(W.look) } : {}) };
  const objs = W.mesh ? [{ mesh: W.mesh, m: M4.trs([0, 0, 0]), world: 1, fill: .55 * smooth(0, -.35, cam.pitch) }] : [], ease = 1 - (1 - intro) ** 3;
  let orb = null; if (SKY.orb) {
    const { x, y, z } = SKY.orb, t = ((cam.yaw - YAW0 + Math.PI) % TAU + TAU) % TAU - Math.PI, off = SLOW * t + (1 - SLOW) * Math.PI * (t / Math.PI) ** 3, ax = x + off, ay = y + rise();
    if (Math.abs(ax) < 1.2) { const V = M4.look(eye, [0, ty, 0]), X = Math.tan(ax) * z, Y = Math.tan(ay) * z; orb = { off, p: [0, 1, 2].map((i) => eye[i] - V[i * 4 + 2] * z + V[i * 4] * X + V[i * 4 + 1] * Y) }; }
  }
  // clouds or asteroids, hanging in the world itself and drifting slowly to and fro; placed to leave the name and the sun clear in the opening view
  const grow = smooth(.4, 1, intro); if (grow > .02) for (const k of clouds) { if (k === clouds[2] && !narrow) continue; const q = YAW0 + Math.PI + k.a + Math.sin(T * .03 + k.p) * .22; objs.push({ mesh: k.mesh, m: M4.trs([Math.sin(q) * k.rad, k.y, Math.cos(q) * k.rad], q + T * k.spin * 2, k.s * grow, T * k.spin), fill: .3 }); }
  if (mover && intro > .6) {
    const s = smooth(.6, 1, intro);
    if (W.mover === 'boat') { const q = T * .05 + st.seed, p = (q) => { const k = 29 / (Math.abs(Math.cos(q)) ** 6 + Math.abs(Math.sin(q)) ** 6) ** (1 / 6); return [Math.cos(q) * k, Math.sin(q) * k]; }, A = p(q), B = p(q + .04); objs.push({ mesh: mover, m: M4.trs([A[0], 1.4 + Math.round(Math.sin(T * 1.3) * 2) * .2, A[1]], -Math.atan2(B[1] - A[1], B[0] - A[0]), s * .9, 0, 0) }); }
    else if (W.mover === 'felucca') { const u = (T * .022 + .35) % 1, k = u * 256, k0 = Math.min(255, k | 0), f = k - k0, x = lerp(W.path[k0 * 2], W.path[k0 * 2 + 2], f), z = lerp(W.path[k0 * 2 + 1], W.path[k0 * 2 + 3], f); objs.push({ mesh: mover, m: M4.trs([x, 1.4, z], -Math.PI / 4, s * .8 * smooth(.06, .16, u) * smooth(.94, .84, u)) }); }
    else if (W.mover === 'cars') for (let i = 0; i < 4; i++) {   // four fly round the block in their own lanes, two each way
      const way = i & 1 ? -1 : 1, q = way * T * (.1 + i * .015) + i * 1.7 + st.seed, at = (q) => { const k = [31, 33, 30, 34][i] / (Math.abs(Math.cos(q)) ** 5 + Math.abs(Math.sin(q)) ** 5) ** .2; return [Math.cos(q) * k, Math.sin(q) * k]; }, a = at(q), b = at(q + .04 * way); objs.push({ mesh: mover, m: M4.trs([a[0], [9, 14, 4, 18][i], a[1]], -Math.atan2(b[1] - a[1], b[0] - a[0]), s * .75) });
    }
    else { const q = T * .16 + 3, p = [Math.cos(q) * 25, 21 + Math.round(Math.sin(T * .7) * 2) / 2, Math.sin(q) * 25]; objs.push({ mesh: mover, m: M4.trs(p, T * .8, s * .8) }); }
  }
  // the sun, or the alien world's ringed planet: so far off that turning the world barely moves it, at the stars' own slow pace.
  // It only falls behind once the visitor has turned well away, and is back in place after a full turn
  if (orb) objs.push({ mesh: W.world === 'alien' ? giant : W.world === 'desert' ? sunRed : sun, m: M4.trs(orb.p, cam.yaw - orb.off + (W.world === 'alien' ? T * .03 - YAW0 : 0), SKY.orb.s * ease, 0), shadow: false, fill: .25, flat: W.world === 'alien' ? 0 : 1, line: W.world === 'alien', grad: W.world === 'desert' ? [orb.p[1], SKY.orb.s * ease * 5.2] : null, back: !!(W.D.sea || W.D.ground) });
  // portrait, name and icons are fixed to the world like everything else in it: turning it turns them. A click on the portrait spins it once
  spin = Math.max(0, spin - dt); popped = Math.max(popped, smooth(.35, .95, intro)); const pop = popped, whirl = (s) => s > 0 ? (1 - s ** 3) * TAU : 0;
  const { hp, np, hc, ns } = SKY, side = Math.abs(Math.cos(cam.yaw - FACE));   // side: how square-on the lettering is
  const blink = T % 4.3 > 4.15, hy = FACE + whirl(spin);
  if (pop > .02) objs.push({ mesh: blink ? headB : head, m: M4.trs(hp, hy, hc * lerp(.2, 1, pop)), fill: .3 + .1 * night, flat: W.world === 'desert' ? .7 : .5, shadow: false, rim: true, top: 1 }, { mesh: name, m: M4.trs(np, FACE, ns * lerp(.2, 1, pop)), block: 1, top: 1, flat: 1, line: false, shadow: false });
  // the link icons over their landmarks
  const icons = [], lm = new Float32Array(20), up3 = (p) => { const q = M4.pt(VP, p); return [(q[0] * .5 + .5) * vw, (.5 - q[1] * .5) * vh, q[3]]; }, ready = intro > .8 && !leaving;
  for (const l of LINKS) {
    const p = W.marks[l.i], s = smooth(.55 + l.i * .07, .78 + l.i * .07, intro); stir(l, dt); lm.set([p.x + .5, p.y, p.z + .5, l.hov], (l.i + 1) * 4);
    const ip = [p.x + .5, p.y + p.h + 4 + l.hov * 1.2, p.z + .5], sc = SKY.ic[l.i] * s * (1 + l.hov * .25);
    if (s > .01) objs.push({ mesh: l.mesh, m: M4.trs(ip, YAW0 + l.a + whirl(l.spin), sc), block: 1, icon: 1, top: 1, flat: 1, line: false, shadow: false });
    if (s > .5) { const q = up3(ip); icons.push({ x: q[0], y: q[1], d: q[2], w: (l.w / 2 * (l.over || l.spin > 0 ? 1 : Math.abs(Math.cos(cam.yaw - YAW0 - l.a))) + ICON_D / 2) * sc * vh / 2 / Math.tan(FOV / 2) / q[2], h: l.h / 2 * sc * vh / 2 / Math.tan(FOV / 2) / q[2], hit: l }); { const c = icons[icons.length - 1]; c.w = Math.max(c.w, 16); c.h = Math.max(c.h, 18); }   // never too small to tap
      if (l.over) { const c = icons[icons.length - 1], g = 4 * sc * vh / 2 / Math.tan(FOV / 2) / q[2]; c.w += g; c.h += g; c.d -= 3; }   // some slack once it's pointed at, as it lifts and turns
      } const A = up3(ip), B = up3([p.x + .5, p.y, p.z + .5]), hh = 10 * px * cam.zoom, up = A[1] < B[1], y0 = Math.min(A[1] - hh, B[1]), y1 = Math.max(B[1], A[1] + hh), w = Math.max(44, 24 * px * cam.zoom); l.el.style.transform = `translate(${(A[0] + B[0]) / 2 - w / 2}px,${y0}px)`; l.el.style.width = w + 'px'; l.el.style.height = Math.max(44, y1 - y0) + 'px'; l.el.style.zIndex = Math.round(2000 - A[2]); l.el.style.visibility = ready ? 'visible' : 'hidden';
  }
  if (MAIL.said && (MAIL.left -= dt) <= 0) say('');   // timed by the animation, so a slow device still gets to read it after the whirl
  // its own label stays away until the sign has gone and the pointer has left the icon (for a few frames, as the sign covers it on its way out)
  if (MAIL.hush && !MAIL.said && MAIL.tag < .02) { if (MAIL.over) MAIL.hush = 4; else MAIL.hush--; }
  MAIL.tag = lerp(MAIL.tag, MAIL.said ? 1 : 0, 1 - Math.exp(-dt * 14));
  // the signs are objects in the world like any other: each has one place, over its icon, and one way to face, the icon's own at rest
  for (const l of LINKS) {
    const p = W.marks[l.i], s = SKY.ic[l.i], k = s * SIGN_S * smooth(.76, .99, intro), at = [p.x + .5, signY(l, s), p.z + .5]; if (k < .001) continue;
    const hang = (g, t) => objs.push({ mesh: g.mesh, m: M4.trs(at, YAW0, k * t), block: 1, icon: 1, top: 1, flat: 1, line: false, shadow: false });
    if (l.tip > .02) hang(l.label, l.tip);
    if (l.tag > .02 && l.sign) { hang(l.sign, l.tag); const q = up3(at), f = k * vh / 2 / Math.tan(FOV / 2) / q[2]; icons.push({ x: q[0], y: q[1], d: q[2], w: l.sign.w / 2 * f * Math.abs(Math.cos(cam.yaw - YAW0)) + 2 * f, h: l.sign.h / 2 * f, hit: null }); }
  }
  { // the shuffle button: it stays put beside the lettering, faint until it's pointed at, with a whirl of its own
    stir(MIX, dt); const s = ns * lerp(.2, 1, pop), [u, v] = SHUF.at, ip = [np[0] + Math.cos(FACE) * u * s, np[1] + v * s, np[2] - Math.sin(FACE) * u * s], sc = s * (1 + MIX.hov * .2), q = up3(ip), k = sc * vh / 2 / Math.tan(FOV / 2) / q[2], w = Math.max(44, SHUF.w * k), h = Math.max(44, SHUF.h * k);
    if (pop > .02) objs.push({ mesh: MIX.mesh, m: M4.trs(ip, FACE + MIX.a + whirl(MIX.spin), sc), block: 1, ghost: lerp(.65, 1, MIX.hov), top: 1, flat: 1, line: false, shadow: false });
    icons.push({ x: q[0], y: q[1], d: q[2] - 4, w: Math.max(22, (SHUF.w / 2 + 1) * k), h: Math.max(22, (SHUF.h / 2 + 1) * k), hit: MIX });
    Object.assign(MIX.el.style, { transform: `translate(${q[0] - w / 2}px,${q[1] - h / 2}px)`, width: w + 'px', height: h + 'px', zIndex: 2001, visibility: popped > .9 ? 'visible' : 'hidden' });
  }
  { // what the pointer can run into besides the land itself: the portrait, the name, clouds and whatever flies past
    const q = up3(hp), w = up3(np), k = vh / 2 / Math.tan(FOV / 2); icons.push({ x: q[0], y: q[1], d: q[2], w: 11 * hc * k / q[2], h: 14 * hc * k / q[2], hit: 'head' }, { x: w[0], y: w[1], d: w[2], w: (NAME.w / 2 * side + NAME.d / 2) * ns * k / w[2], h: NAME.h / 2 * ns * k / w[2], hit: 'name' });
    const box = (o, a, b) => { const s = Math.hypot(o.m[0], o.m[1], o.m[2]), p = [o.m[12], o.m[13], o.m[14]]; return { lo: p.map((v, i) => v + a[i] * s), hi: p.map((v, i) => v + b[i] * s), hit: null }; }, f = M4.look(eye, [0, ty, 0]);
    cast = { eye, name: icons[icons.length - 1], r: [f[0], f[4], f[8]], u: [f[1], f[5], f[9]], f: [-f[2], -f[6], -f[10]], icons, boxes: objs.flatMap((o) => clouds.some((c) => c.mesh === o.mesh) ? [W.world === 'alien' ? box(o, [-4, -4, -4], [4, 4, 4]) : W.world === 'city' ? box(o, [-11, -5, -4], [11, 4, 4]) : box(o, [-6, 0, -6], [6, 4, 6])] : o.mesh === mover ? [W.mover === 'ufo' ? box(o, [-5, -2, -5], [5, 3, 5]) : box(o, [-3, -1, -3], [3, 9, 3])] : []) };
  }
  const D = W.D, wc = D.water(W.look), fl = Math.hypot(eye[0], eye[2]), uFwd = [-eye[0] / fl, -eye[2] / fl], uCut = CUT, uDl = dip(cam.pitch), uTan = Math.tan(uDl);   // the edge's angle below level (dip())
  // where the city's ground (its top at 2) meets the sky, as the water shader cuts it: how far ahead of the camera (X), and so in
  // pixels up from the bottom of the visible rows; and how far that is beyond the middle (for the skyline's turning)
  // the colour just above that edge, for the water shader's haze: the nearest towers in the city, otherwise the sky's band there
  // (the island's haze is the sky's own dithered bands, worked out in the final pass)
  const hzC = (S) => mix(S.A, S.B, .25).map((v) => v / 255);
  // the skyline's rings: the eye along the ground, and which way the screen's leftmost and rightmost columns look at the horizon row
  const rays = () => { const f = M4.look(eye, [0, ty, 0]), k = Math.tan(FOV / 2), ny = horizon() / view.rows * 2 - 1, at = (nx) => [0, 1, 2].map((i) => -f[i * 4 + 2] + f[i * 4] * nx * k * vw / vh + f[i * 4 + 1] * ny * k); return { uEyeH: [eye[0], eye[2]], uDL: at(-1), uDR: at(1) }; };
  const X = Math.max((eye[1] - 2) / uTan, fl + uCut), horizon = (y = 2) => (M4.pt(VP, [eye[0] + uFwd[0] * X, y, eye[2] + uFwd[1] * X])[1] * .5 + .5) * view.rows;
  const uHzY = view.below + horizon(D.ground ? 2 : .5), haze = W.water && { uHzY, uBand: .028 * view.rows / 2 / Math.tan(FOV / 2), uHzC: hzC(S), uHzK: W.world === 'city' ? 1 : 0, uLow: view.below, uRows: view.rows, uSA: S.A.map((v) => v / 255), uSB: S.B.map((v) => v / 255), uSC: S.C.map((v) => v / 255) };
  R.frame({ g, objs, lm, view, haze, city: W.world === 'city', shadowKey: W.id + ':' + Math.round(intro * 12), bloom: lerp(0, .6, night),
    water: W.water && { mesh: W.water, u: { uW: new Float32Array([...hx(wc[0]), ...hx(wc[1]), ...hx(wc[2]), ...hx(wc[3])]), uWave: D.wave, uFwd, uCut: X - fl, uWE: D.we, uG: ground(W) } },
    sky: { uA: S.A.map((v) => v / 255), uB: S.B.map((v) => v / 255), uC: S.C.map((v) => v / 255), uPx: 1, uNight: W.world === 'city' ? 0 : night, uT: T, uYaw: -cam.yaw * .25, uPit: rise() * view.rows / 2 / Math.tan(FOV / 2), uStar: 1, uTown: W.world === 'city' ? 1 : 0, uRise: smooth(.05, .9, intro), uHz: horizon(), ...rays(), uTall: 1 - smooth(.6, 1.1, vw / vh), uStarC: mix(S.B.map((v) => v / 255), W.world === 'city' ? CITY[W.look].far : [1, .97, .88], swap ? turn : 1) },
    pal: W.pal, specks: intro > .8 && W.specks ? { ...W.specks, uBox: W.span?.B ? [eye[0] * .5, eye[2] * .5, W.span.B, W.span.R] : [0, 0, 1, 0], uTop: Math.tan(FOV / 2 * 1.5 - cam.pitch) } : null });
};
let firstWorld = null; W = stub(st.world, look(), st.seed); fit();
requestAnimationFrame((ms) => { frame(ms); cv.style.visibility = ''; performance.mark('site: first frame'); setTimeout(() => R.want(WORLD_PROGS)); firstAsk.then((o) => { firstWorld = o; dirty = true; }); });   // the world, once the first frame is out
if (BLEED) {   // stay parked: no scrolling by touch or wheel, and any other scroll snaps back
  history.scrollRestoration = 'manual'; const park = () => { if (scrollY !== TB) scrollTo({ top: TB, left: 0, behavior: 'instant' }); };
  park(); for (const e of ['load', 'pageshow', 'resize', 'scroll']) addEventListener(e, park, { passive: true });
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false }); addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
}
// a phone may take the graphics memory back while the page is away; start over when it returns
cv.addEventListener('webglcontextlost', (e) => e.preventDefault()); cv.addEventListener('webglcontextrestored', () => location.reload());
// bench(n): draw n frames back to back, turning a little, and wait for the graphics card: milliseconds per frame (perf/run.mjs)
const bench = (n = 100) => { const y = cam.yaw, t = performance.now(); for (let i = 0; i < n; i++) { dirty = true; cam.yaw = y + i * 1e-3; tick(last + 16); } R.gl.readPixels(0, 0, 1, 1, R.gl.RGBA, R.gl.UNSIGNED_BYTE, new Uint8Array(4)); cam.yaw = y; dirty = true; return (performance.now() - t) / n; };
window.__world = { bench, icons: () => cast.icons, mix: MIX, head: () => spin, calm: () => intro === 1 && !leaving && !cam.to && !glide, w: () => W, links: LINKS, orb: () => SKY.orb && [(Math.tan(SKY.orb.x) / Math.tan(FOV / 2) * vh / vw * .5 + .5) * vw, (.5 - Math.tan(SKY.orb.y) / Math.tan(FOV / 2) * .5) * vh, SKY.orb.r * px], cam, st, pick, set: (o) => { cam.to = null; Object.assign(cam, o); } };
