// Starts the page: the seasonal favicon, then main.js. If the world can't be drawn (no WebGL 2, or a script didn't arrive), the plain
// page takes its place.
const d = new Date(), season = ['winter', 'spring', 'summer', 'autumn'][Math.floor(((d.getMonth() + 1) % 12) / 3)];
document.querySelectorAll('[data-season-icon]').forEach((l) => { l.href = `assets/icons/${season}-${l.dataset.seasonIcon}.png`; });
import('./main.js').catch((e) => { console.error(e); document.documentElement.classList.replace('bleed', 'flat') || document.documentElement.classList.add('flat'); });
