// A helper thread for shuffles: builds the next world (js/make.js) while the one on screen sinks away, and hands the arrays back
// without copying them. main.js starts it once the first world is on screen
import { makeWorld } from './make.js';
addEventListener('message', ({ data: { id, job } }) => {
  try { const { out, moved } = makeWorld(job); postMessage({ id, out }, moved); } catch (e) { postMessage({ id, error: String(e && e.stack || e) }); }
});
