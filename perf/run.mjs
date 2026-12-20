// Performance runs: loads the site in Chromium again and again and reports, per world, the median of
//   drawn         when the first picture is drawn to the canvas (ms after the page started)
//   shown         when it's on screen (the first contentful paint), which comes a little later
//   world in      when the land is ready to rise in (the same as the first frame for versions that build it first)
//   jank          the longest gap between frames from the first frame to two seconds in (before it, nothing shows)
//   shuffle       the longest gap between frames while a shuffle swaps the world
//   frame         what one frame costs, drawn back to back, graphics card included (only versions with __world.bench)
// and how much the page downloads, compressed. With --against, an older version (any git ref) is run alongside, load for load.
//
//   node perf/run.mjs [--against main|folder] [--runs 5] [--worlds island,city] [--size 390x780x3] [--gpu hw|wsl|soft] [--headed]
//                     [--visit first|return] [--net 150,1600] [--cpu 4] [--cold] [--json out.json]
//
// --gpu: hw (default) is headless Chromium on the real graphics card, as it picks it; wsl is for Windows' Linux subsystem, where Chromium
// only reaches the graphics card in a window (one opens on screen); soft is the software renderer, which says nothing about speed.
// The test server (serve.mjs) caches and compresses as Cloudflare does. --visit return loads each page once first, so the second load
// is a returning visitor's, with the browser's cache full. --net: a network of that round trip (ms) and speed (kbit/s).
// --cpu: the page's thread that many times slower (the helper thread isn't). --cold: a new browser with an empty profile for every
// load, and Mesa's shader cache off (Linux), so shaders are compiled from scratch: a first visit's. Without it, the browser keeps
// compiled shaders from one load to the next, as it would for someone coming back.
// Needs Playwright (npm i -g playwright, then npx playwright install chromium); it's found locally or globally.
// Run one at a time, on a quiet machine: two runs at once, or anything busy, skews both.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { serve } from './serve.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] ?? true; };
const RUNS = +arg('runs', 5), WORLDS = arg('worlds', 'island,desert,alien,city').split(','), GPU = arg('gpu', 'hw'), AGAINST = arg('against', null), JSON_OUT = arg('json', null);
const VISIT = arg('visit', 'first'), NET = arg('net', null), CPU = +arg('cpu', 1), COLD = process.argv.includes('--cold');
const [VW, VH, DPR] = arg('size', '390x780x3').split('x').map(Number), HASH = { island: 'island-seed4-winter', desert: 'desert-seed5-egypt', alien: 'alien-seed3-orchid', city: 'city-seed21-neon' };

const req = createRequire(import.meta.url); let pw;
try { pw = req('playwright'); } catch { pw = req(join(execSync('npm root -g').toString().trim(), 'playwright')); }

// the versions: this checkout's public/, and with --against a ref's, unpacked from git
const root = resolve(import.meta.dirname, '..'), tmp = mkdtempSync(join(tmpdir(), 'perf-')), versions = [['now', join(root, 'public')]];
try { execSync('node build.mjs --check', { cwd: root, stdio: 'pipe' }); } catch { console.warn('note: public/js is out of date with src/ (node build.mjs)'); }
if (AGAINST && existsSync(AGAINST)) { const d = existsSync(join(AGAINST, 'public', 'index.html')) ? join(AGAINST, 'public') : AGAINST; versions.unshift([AGAINST.replace(/\/$/, '').split('/').slice(-2).join('/'), resolve(d)]); }   // a built site, or a folder holding one in public/
else if (AGAINST) { execSync(`git archive ${AGAINST} public | tar -x -C ${tmp}`, { cwd: root }); versions.unshift([AGAINST, join(tmp, 'public')]); }

// watches the page from outside its own code, so it works on any version: the first draw to the canvas, and every gap between frames
const WATCH = () => {
  const P = (window.__perf = { first: null, gaps: [] }), raf = requestAnimationFrame.bind(window); let last = null;
  const loop = (t) => { if (last !== null) P.gaps.push([performance.now(), t - last]); last = t; raf(loop); }; raf(loop);
  const g = WebGL2RenderingContext.prototype, bind = g.bindFramebuffer; let toCanvas = true;
  g.bindFramebuffer = function (t, f) { toCanvas = !f; return bind.call(this, t, f); };
  for (const k of ['drawArrays', 'drawElements']) { const f = g[k]; g[k] = function (...a) { if (toCanvas && P.first === null) P.first = performance.now(); return f.apply(this, a); }; }
};

const ARGS = { hw: ['--ignore-gpu-blocklist', '--enable-gpu'], wsl: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--ozone-platform=x11'], soft: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }[GPU];
const env = { ...process.env, ...(GPU === 'wsl' ? { GALLIUM_DRIVER: 'd3d12', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } : {}), ...(COLD ? { MESA_SHADER_CACHE_DISABLE: 'true' } : {}) };
const launch = () => pw.chromium.launch({ headless: GPU !== 'wsl' && !process.argv.includes('--headed'), args: ARGS, env });
let browser = await launch();
const net = NET && (([rtt, kbps]) => ({ rtt, kbps }))(NET.split(',').map(Number));
const servers = await Promise.all(versions.map(([, d]) => serve(d, { net }))), url = (i) => `http://127.0.0.1:${servers[i].address().port}/`;
const med = (a) => { const b = a.filter((v) => v != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };

const once = async (i, world, { shuffle = false, frame = false } = {}) => {
  if (COLD) { await browser.close(); browser = await launch(); }   // a new browser has an empty profile, and with Mesa's cache off, no compiled shaders
  const c = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR }), p = await c.newPage(); await p.addInitScript(WATCH);
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  if (VISIT === 'return') { await p.goto(url(i) + '#' + HASH[world]); await p.waitForFunction(() => window.__world?.calm(), null, { timeout: 60000 }); await p.goto('about:blank'); }
  if (CPU > 1) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.goto(url(i) + '#' + HASH[world]); await p.waitForFunction(() => window.__world?.calm(), null, { timeout: 120000 });
  const r = await p.evaluate(() => { const P = window.__perf, m = performance.getEntriesByName('site: world in')[0], fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { marks: Object.fromEntries(performance.getEntriesByType('mark').filter((e) => e.name.startsWith('site: ')).map((e) => [e.name.slice(6), Math.round(e.startTime)])), first: P.first, shown: fcp ? fcp.startTime : null, world: m ? m.startTime : P.first, jank: Math.max(0, ...P.gaps.filter(([t, g]) => t - g >= P.first && t < 2000).map(([, g]) => g)) }; });
  if (shuffle) {
    await p.waitForTimeout(300); const t0 = await p.evaluate(() => { document.querySelector('[data-link="shuffle"]').click(); return performance.now(); });
    await p.waitForTimeout(400); await p.waitForFunction(() => window.__world.calm(), null, { timeout: 60000 });
    r.shuffle = await p.evaluate((t0) => Math.max(...window.__perf.gaps.filter(([t]) => t > t0).map(([, g]) => g)), t0);
  }
  if (frame) r.frame = await p.evaluate(() => { const b = window.__world.bench; if (!b) return null; b(30); const v = [0, 0, 0, 0, 0].map(() => b(100)).sort((x, y) => x - y); return v[2]; });
  if (errors.length) console.warn(versions[i][0], world, 'page errors:', errors);
  await c.close(); return r;
};

// what the page downloads, compressed: the files of the first load, each once (a browser keeps them), gzipped here (Cloudflare sends brotli, a little smaller)
const bytes = async (i) => {
  const c = await browser.newContext(), p = await c.newPage(), got = []; p.on('response', (r) => { if (r.status() === 200) got.push(new URL(r.url()).pathname); });
  await p.goto(url(i) + '#island'); await p.waitForFunction(() => window.__world?.calm(), null, { timeout: 60000 }); await c.close();
  return [...new Set(got)].filter((f) => /\.(js|css|html)$|\/$/.test(f)).reduce((n, f) => { const file = join(versions[i][1], f.endsWith('/') ? f + 'index.html' : f); return n + (existsSync(file) ? gzipSync(readFileSync(file), { level: 9 }).length : 0); }, 0);
};

console.log(`Chromium ${browser.version()}, ${GPU} graphics, ${VW}x${VH} at ${DPR}x, ${RUNS} runs each, ${VISIT} visit${COLD ? ', cold shaders' : ''}${net ? `, ${net.rtt} ms round trip at ${net.kbps} kbit/s` : ''}${CPU > 1 ? `, page ${CPU}x slower` : ''}\n`);
const out = {};
for (const [i, [v]] of versions.entries()) out[v] = { kb: +((await bytes(i)) / 1024).toFixed(1), worlds: {} };
for (const world of WORLDS) {
  const res = versions.map(() => []);
  for (let k = 0; k < RUNS; k++) for (const i of versions.keys()) res[i].push(await once(i, world, { shuffle: true, frame: true }));
  for (const [i, [v]] of versions.entries()) { const a = res[i], m = (k) => med(a.map((r) => r[k])); const names = Object.keys(a[0].marks || {}); out[v].worlds[world] = { marks: Object.fromEntries(names.map((n) => [n, med(a.map((r) => r.marks[n]))])), first: m('first'), shown: m('shown'), world: m('world'), jank: m('jank'), shuffle: m('shuffle'), frame: m('frame') }; }
}

const f = (x, d = 0) => (x == null ? '–' : x.toFixed(d)).padStart(9);
console.log('ms (median)      ' + ['drawn', 'shown', 'world in', 'jank', 'shuffle', 'frame'].map((h) => h.padStart(9)).join(''));
for (const world of WORLDS) for (const [v] of versions) { const r = out[v].worlds[world]; console.log(`${world.padEnd(7)} ${v.padEnd(9)}` + [r.first, r.shown, r.world, r.jank, r.shuffle].map((x) => f(x)).join('') + f(r.frame, 2)); }
for (const [v] of versions) { const m = out[v].worlds[WORLDS[0]].marks; if (Object.keys(m).length) console.log(`\n${v}, ${WORLDS[0]}: ` + Object.entries(m).sort((a, b) => a[1] - b[1]).map(([k, t]) => `${k} ${t}`).join(' → ')); }
console.log('\ndownloaded on a first visit, gzipped: ' + versions.map(([v]) => `${v} ${out[v].kb} KB`).join(', '));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ date: new Date().toISOString(), gpu: GPU, size: [VW, VH, DPR], runs: RUNS, visit: VISIT, cold: COLD, net, cpu: CPU, results: out }, null, 1));
await browser.close(); servers.forEach((s) => s.close()); rmSync(tmp, { recursive: true, force: true });
