// The helper thread: builds each world (world.js), the first while the page sets up its graphics and the rest while the one on
// screen sinks away, and hands the arrays back without copying them. boot.js starts it
import { makeWorld } from './world.js';
addEventListener('message', ({ data: { id, job } }) => {
  try { const { out, moved } = makeWorld(job); postMessage({ id, out }, moved); } catch (e) { postMessage({ id, error: String(e && e.stack || e) }); }
});
