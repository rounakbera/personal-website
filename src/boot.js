// Starts the page: the seasonal favicon, the first world's choice and its sky for the page (so a dark world doesn't open on the
// stylesheet's blue), the helper thread that builds the world, then main.js. If the world can't be drawn (no WebGL 2, or a script didn't arrive), the plain page takes its place.
import { choose } from './choose.js';
import START from './start.js';
const d = new Date(), season = ['winter', 'spring', 'summer', 'autumn'][Math.floor(((d.getMonth() + 1) % 12) / 3)];
document.querySelectorAll('[data-season-icon]').forEach((l) => { l.href = `assets/icons/${season}-${l.dataset.seasonIcon}.png`; });
// main.js picks this up: the hash and the random numbers the choice is made from
const first = (globalThis.__first = { hash: location.hash, seed: 1 + Math.floor(Math.random() * 99999), rnd: [0, 0, 0, 0, 0].map(Math.random) });
if (START) { const { st, LOOK } = choose(first.hash, first.seed, first.rnd, START.looks), s = START.skies[st.world + ':' + LOOK[st.world]]; if (s) { document.documentElement.style.backgroundColor = s[0]; document.querySelector('meta[name=theme-color]').content = s[0]; document.body.style.background = `linear-gradient(${s[0]}, ${s[1]} 50%, ${s[2]})`; } }
// the helper thread (worker.js) starts building the first world straight away, alongside main.js; main.js takes it over. Its replies
// are kept until then
try { const helper = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), got = []; helper.onmessage = (e) => got.push(e.data);
  helper.onerror = (e) => { e.preventDefault(); got.failed = true; }; helper.postMessage({ id: 0, job: { first } }); globalThis.__helper = { helper, got }; } catch {}
import('./main.js').catch((e) => { console.error(e); document.body.style.background = ''; document.documentElement.style.backgroundColor = '';   // the plain page keeps its own colours
  document.documentElement.classList.replace('bleed', 'flat') || document.documentElement.classList.add('flat'); });
