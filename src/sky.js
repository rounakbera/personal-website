// The sky's colours: by the hour, with a twist per world. Its own module so build.mjs can work out each style's opening sky (for boot.js)
import { mix, lerp } from './vox.js';
import { CITY } from './city.js';
import { RUINS } from './ruins.js';

// every world keeps the hour that suits it
export const HOUR = { island: 15, desert: 7.4, alien: 11, city: 11 };
const K = [[0, [10, 12, 38], [20, 24, 64], [40, 40, 90], 0, 0], [3.75, [10, 12, 38], [20, 24, 64], [40, 40, 90], 0, 0], [4.75, [16, 18, 52], [40, 38, 90], [92, 62, 112], .05, .15], [5.75, [28, 32, 82], [78, 64, 122], [196, 110, 120], .2, .45], [6.75, [60, 96, 170], [190, 140, 160], [250, 180, 120], .55, .6], [7.75, [66, 124, 206], [160, 170, 200], [245, 205, 160], .85, .35], [9, [70, 140, 220], [120, 180, 235], [190, 225, 240], 1, .08], [12, [52, 128, 222], [104, 172, 236], [180, 220, 244], 1, 0], [16, [60, 126, 210], [120, 170, 225], [220, 210, 190], 1, .12], [17.5, [62, 104, 184], [170, 150, 170], [245, 190, 130], .85, .5], [18.75, [64, 80, 150], [200, 120, 120], [250, 170, 90], .65, .8], [19.75, [40, 40, 96], [120, 70, 120], [230, 110, 80], .35, .7], [20.75, [22, 24, 64], [56, 46, 104], [120, 70, 110], .14, .35], [22.25, [10, 12, 38], [20, 24, 64], [40, 40, 90], 0, 0], [24, [10, 12, 38], [20, 24, 64], [40, 40, 90], 0, 0]];
export const sky = (t, world, look) => {
  if (world === 'alien') return { A: [9, 6, 24], B: [26, 14, 52], C: [62, 24, 84], L: .22, W: 0 };   // deep space: no day or night here
  if (world === 'city') { const s = CITY[look].sky; return { A: s.slice(0, 3), B: s.slice(3, 6), C: s.slice(6), L: .42, W: 0 }; }
  let i = 0; while (i < K.length - 2 && K[i + 1][0] <= t) i++; const a = K[i], b = K[i + 1], f = (t - a[0]) / (b[0] - a[0]);
  let [A, B, C] = [1, 2, 3].map((k) => mix(a[k], b[k], f)); const L = lerp(a[4], b[4], f), W = lerp(a[5], b[5], f);
  const tw = (d, n, k) => { const c = [0, 1, 2].map((j) => mix(n[j], d[j], L)); A = mix(A, c[0], k); B = mix(B, c[1], k); C = mix(C, c[2], k); };
  if (world === 'desert') tw(RUINS[look].sky, [[14, 13, 30], [36, 30, 40], [78, 60, 52]], .55);
  return { A, B, C, L, W };
};
