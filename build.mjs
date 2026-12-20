// Builds the site's scripts: everything in src/ bundled and minified into public/js/ (boot.js, main.js and worker.js, and shared-*.js chunks
// for the code they share), the head and each style's sky colour baked in (see src/baked.js), and index.html's preload list kept to match. The output is committed, so Cloudflare runs no build.
//   node build.mjs           build
//   node build.mjs --check   fail if public/js isn't what the sources build to (run before committing)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const check = process.argv.includes('--check'), out = check ? mkdtempSync(join(tmpdir(), 'site-')) : 'public/js';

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
const { WORLDS } = await import('./src/worlds.js'), { HOUR, sky } = await import('./src/sky.js');
const looks = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, w.looks.map(([q]) => q)]));
const rgb = (c) => `rgb(${c.map(Math.round)})`, skies = Object.fromEntries(Object.entries(looks).flatMap(([k, qs]) => qs.map((q) => { const s = sky(HOUR[k], k, q); return [k + ':' + q, [rgb(s.A), rgb(s.B), rgb(s.C)]]; })));
const start = `export default ${JSON.stringify({ looks, skies })};`;

// ---- the bundle ----
const r = await build({
  entryPoints: ['src/boot.js', 'src/main.js', 'src/worker.js'], bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022',
  outdir: out, entryNames: '[name]', chunkNames: 'shared-[hash]', legalComments: 'none', write: true, metafile: true, logLevel: 'warning',
  plugins: [{ name: 'baked', setup(b) { b.onLoad({ filter: /src[\\/]baked\.js$/ }, () => ({ contents: baked, loader: 'js' })); b.onLoad({ filter: /src[\\/]start\.js$/ }, () => ({ contents: start, loader: 'js' })); } }],
});
const files = readdirSync(out).filter((f) => f.endsWith('.js')).sort();

// ---- index.html: preload what the page loads (everything but the worker), between the markers ----
const html = readFileSync('public/index.html', 'utf8'), pre = files.filter((f) => f !== 'boot.js' && f !== 'worker.js').map((f) => `<link rel="modulepreload" href="js/${f}">`).join('\n');
const mark = /(<!-- scripts: written by build\.mjs -->)\n(?:[\s\S]*?\n)?(<script type="module" src="js\/boot\.js"><\/script>)/;
if (!mark.test(html)) throw Error('index.html: no preload marker found');
const html2 = html.replace(mark, `$1\n${pre}\n$2`);

if (check) {
  const stale = files.filter((f) => { try { return readFileSync(join(out, f), 'utf8') !== readFileSync(join('public/js', f), 'utf8'); } catch { return true; } });
  const extra = readdirSync('public/js').filter((f) => !files.includes(f)); rmSync(out, { recursive: true });
  if (stale.length || extra.length || html2 !== html) { console.error('public/js is out of date (run node build.mjs):', [...stale, ...extra, ...(html2 !== html ? ['index.html'] : [])].join(', ')); process.exit(1); }
  console.log('public/js is up to date');
} else {
  writeFileSync('public/index.html', html2);
  for (const f of files) console.log(f.padEnd(12), (readFileSync(join(out, f)).length / 1024).toFixed(1), 'KB');
  console.log('baked models', (bytes.length / 1024).toFixed(1), 'KB');
}
