// What to show first: the hash may name a world, a style (-winter, -greece, -frost, -dusk) and a seed (-seed21). Whatever it leaves out
// is random: any of the styles, each as likely (rnd[4]), and a style for each of the other worlds (rnd[0..3]). looks: each world's
// styles, in order. It has no imports, so boot.js can use it before the rest has loaded
export function choose(hash, seed, rnd, looks) {
  const keys = Object.keys(looks), all = keys.flatMap((k) => looks[k].map((q) => [k, q])), [w0, q0] = all[Math.min(all.length - 1, Math.floor(rnd[4] * all.length))];
  const st = { world: w0, seed }, LOOK = Object.fromEntries(keys.map((k, i) => [k, k === w0 ? q0 : looks[k][Math.floor(rnd[i] * looks[k].length)]]));
  let named = false, styled = null;
  for (const p of hash.slice(1).split('-')) {
    if (looks[p]) { st.world = p; named = true; }
    else if (keys.some((k) => looks[k].includes(p) && (LOOK[k] = p) && (styled = k))) continue;
    else if (/^seed\d+$/.test(p)) st.seed = +p.slice(4);
  }
  if (!named && styled) st.world = styled;   // a style alone means its own world
  return { st, LOOK };
}
