// Builds the site's scripts and styles: everything in src/ bundled and minified into public/js/ (boot, main and worker, and chunks for
// the code they share, and for world.js, loaded only if the helper can't run), the head and each style's sky baked in (see src/baked.js
// and src/start.js), and src/site.css copied to public/css/. Every file is named after a hash of its content, so browsers can keep them
// for good (public/_headers), and index.html is rewritten to load them. The output is committed, so Cloudflare runs no build.
//   node build.mjs           build
//   node build.mjs --check   fail if public/ isn't what the sources build to (run before committing)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const check = process.argv.includes('--check'), tmp = mkdtempSync(join(tmpdir(), 'site-'));

// ---- the head, baked: it's the one fixed model that's slow to work out (the rest take a millisecond or two). Its voxels as runs of
// cell kinds, and the blinking head only as the cells that differ ----
const { headModel } = await import('./src/head.js');
const FIXED = { head: () => headModel(), headB: () => headModel(true) };
const bytes = []; const vu = (n) => { do { bytes.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7; } while (n); };   // varint
const zz = (n) => vu(n < 0 ? -2 * n - 1 : 2 * n);
const names = Object.keys(FIXED);
let prev = null;
for (const k of names) {
  const m = FIXED[k](), n = m.nx * m.ny * m.nz, key = (i) => `${m.c[i]},${m.e[i]},${m.id[i]},${m.an[i]},${m.ph[i]}`, types = new Map([['0,0,0,0,0', 0]]), seq = new Uint32Array(n);
  for (let i = 0; i < n; i++) { const t = key(i); if (!types.has(t)) types.set(t, types.size); seq[i] = types.get(t); }
  vu(m.nx); vu(m.ny); vu(m.nz); zz(m.ox); zz(m.oy); zz(m.oz); vu(types.size - 1);
  for (const t of [...types.keys()].slice(1)) { const [c, e, id, an, ph] = t.split(',').map(Number); vu(c); vu(e); vu(id); vu(an); vu(ph); }
  if (k === 'headB') { const d = []; for (let i = 0; i < n; i++) if (key(i) !== prev.key(i)) d.push(i); vu(d.length); let last = 0; for (const i of d) { vu(i - last); vu(seq[i]); last = i; } }
  else for (let i = 0; i < n;) { let j = i; while (j < n && seq[j] === seq[i]) j++; vu(seq[i]); vu(j - i); i = j; }
  prev = { key };
}
export const baked = `export default { names: ${JSON.stringify(names)}, data: '${Buffer.from(bytes).toString('base64')}' };`;
if (process.env.BAKE_ONLY) { writeFileSync(process.env.BAKE_ONLY, baked); process.exit(0); }

// ---- for boot.js: each world's styles, and each style's opening sky: top, middle and bottom ----
const { WORLDS } = await import('./src/styles.js'), { HOUR, sky } = await import('./src/sky.js');
const looks = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, w.looks.map(([q]) => q)]));
const rgb = (c) => `rgb(${c.map(Math.round)})`, skies = Object.fromEntries(Object.entries(looks).flatMap(([k, qs]) => qs.map((q) => { const s = sky(HOUR[k], k, q); return [k + ':' + q, [rgb(s.A), rgb(s.B), rgb(s.C)]]; })));
const start = `export default ${JSON.stringify({ looks, skies })};`;

// ---- the bundle ----
const r = await build({
  entryPoints: ['src/boot.js', 'src/main.js', 'src/worker.js'], bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022',
  outdir: tmp, entryNames: '[name]', chunkNames: '[hash]', legalComments: 'none', write: false, metafile: true, logLevel: 'warning',
  plugins: [{ name: 'baked', setup(b) { b.onLoad({ filter: /src[\\/]baked\.js$/ }, () => ({ contents: baked, loader: 'js' })); b.onLoad({ filter: /src[\\/]start\.js$/ }, () => ({ contents: start, loader: 'js' })); } }],
});
rmSync(tmp, { recursive: true });
// the chunks come hashed (esbuild's hash covers what they import); the three entries are hashed here, each after the names it refers
// to are filled in: the worker, then main (which boot imports), then boot (which starts the worker)
const hashed = (name, text) => `${name}-${createHash('sha256').update(text).digest('base64url').slice(0, 8).replace(/[-_]/g, 'x')}`;
const js = new Map(r.outputFiles.map((f) => [f.path.slice(tmp.length + 1), f.text])), named = {};
for (const e of ['worker', 'main', 'boot']) {
  let t = js.get(e + '.js'); js.delete(e + '.js');
  for (const [k, v] of Object.entries(named)) { const n = t.split(`"./${k}.js"`).length - 1; t = t.replaceAll(`"./${k}.js"`, `"./${v}.js"`); if (e === 'boot' && !n) throw Error(`boot.js doesn't name ${k}.js`); }
  named[e] = hashed(e, t); js.set(named[e] + '.js', t);
}
const cssText = readFileSync('src/site.css', 'utf8'), css = { [hashed('site', cssText) + '.css']: cssText };

// ---- index.html: the styles, boot.js first, then preloads: main.js and what it imports, then (at low priority) the helper and what it
// imports, so it needn't wait for boot.js to ask for them. world.js's own chunk is left out: the page loads it only if the helper fails ----
const meta = r.metafile.outputs, key = (f) => Object.keys(meta).find((p) => p.endsWith('/' + f)), base = (p) => p.slice(p.lastIndexOf('/') + 1);
const deps = (f, got = new Set()) => { for (const i of meta[key(f)].imports) if (i.kind === 'import-statement' && !got.has(base(i.path))) { got.add(base(i.path)); deps(base(i.path), got); } return got; };
const pageDeps = new Set([...deps('main.js'), ...deps('boot.js')]), pre = [named.main + '.js', ...[...pageDeps].sort()], late = [named.worker + '.js', ...[...deps('worker.js')].filter((f) => !pageDeps.has(f)).sort()];
const html = readFileSync('public/index.html', 'utf8'), mark = /(<!-- scripts: written by build\.mjs -->\n)[\s\S]*?(<!-- end of scripts -->)/, link = /(<link rel="stylesheet" href="css\/)[^"]+(">)/;
if (!mark.test(html) || !link.test(html)) throw Error('index.html: no preload marker or stylesheet found');
const html2 = html.replace(link, `$1${Object.keys(css)[0]}$2`).replace(mark, `$1<script type="module" src="js/${named.boot}.js"></script>\n${[...pre.map((f) => `<link rel="modulepreload" href="js/${f}">`), ...late.map((f) => `<link rel="modulepreload" href="js/${f}" fetchpriority="low">`)].join('\n')}\n$2`);

const want = { 'public/js': Object.fromEntries(js), 'public/css': css };
if (check) {
  const bad = Object.entries(want).flatMap(([d, fs]) => [...Object.keys(fs).filter((f) => { try { return readFileSync(join(d, f), 'utf8') !== fs[f]; } catch { return true; } }), ...readdirSync(d).filter((f) => !(f in fs))].map((f) => `${d}/${f}`));
  if (html2 !== html) bad.push('public/index.html');
  if (bad.length) { console.error('public/ is out of date (run node build.mjs):', bad.join(', ')); process.exit(1); }
  console.log('public/js and public/css are up to date');
} else {
  for (const [d, fs] of Object.entries(want)) { rmSync(d, { recursive: true, force: true }); mkdirSync(d); for (const [f, t] of Object.entries(fs)) writeFileSync(join(d, f), t); }
  writeFileSync('public/index.html', html2);
  for (const [f, t] of [...js, ...Object.entries(css)]) console.log(f.padEnd(20), (Buffer.byteLength(t) / 1024).toFixed(1), 'KB', pre.includes(f) ? '(preloaded)' : late.includes(f) ? '(preloaded, low)' : '');
  console.log('baked models', (bytes.length / 1024).toFixed(1), 'KB');
}
