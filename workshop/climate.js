import { smooth } from './noise.js';
import { blur, blank, copy, aside, steps, NONE } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { ocean } from './ocean.js';

// A year on a planet, as January and July. The sun sets the temperature, land heats and cools faster than the sea, currents carry warmth
// along the coasts. Warm places draw the air in, cold ones push it out, the planet's spin bends it: that is the wind, with its trades,
// westerlies and monsoons. The highs of the subtropics move with the sun, the storm belts near 60 degrees hardly do, but they are deepest in winter. The wind carries water from the sea and drops it where the air rises: at the equator, in fronts, on mountains.

// z: heights on the planet grid g (a coarse one is enough). Returns temperatures at sea level in °C and rain in mm a month for both, and the wind.
// only: -1 just January, 1 just July (as {temp, rain, u, v, sea})
export const year = (z, g, opts = {}, streams = true, only = 0) => aside(() => own(seasons(z, g, opts, streams, only)));
function seasons(z, g, { warm = 0.5, wet = 0.5, tilt = 23.4 }, streams, only) {
  const { w, h, dy } = g, n = w * h, { sides } = steps(g), land = blank(n), hill = blank(n), warmth = blank(n), hot = (warm - 0.5) * 16, deg = 180 / Math.PI, rows = (f) => Float64Array.from(g.lat, (l) => f(l * deg, Math.abs(Math.sin(l))));
  for (let i = 0; i < n; i++) { land[i] = z[i] > 0 ? 1 : 0; hill[i] = Math.max(0, z[i]); } const inland = blur(copy(land), g, Math.round(w / 64), 2); blur(hill, g, 1);
  rows((l, a) => Math.max(-2, 29.3 - 41 * a ** 2.9 + hot * (0.6 + 0.8 * a))).forEach((t, y) => warmth.fill(t, y * w, y * w + w));
  const mean = rows((l, a) => 29.3 - 41 * a ** 2.9 - 9 * smooth(66, 82, Math.abs(l)) + hot * (0.6 + 0.8 * a)), sea0 = rows((l, a) => 7.5 * a ** 1.3), dry = rows((l, a) => 25 * a ** 1.2 * (1 - 0.6 * smooth(72, 84, Math.abs(l))));
  const air = (s, cur) => { // the state of the air: -1 January, when it is summer in the south, 1 July
    const T = blank(n), P = blank(n), u = blank(n), v = blank(n), shift = s * tilt * 0.38; run.heat(T, w, h, inland, land, cur || NONE.f, cur ? 1 : 0, mean, rows((l) => s * Math.sign(l) * (tilt / 23.4)), sea0, dry); blur(T, g, 1);
    run.press(P, T, w, h, rows((l) => { const bump = (at, wide, q = l - shift) => Math.exp(-(((q - at) / wide) ** 2)); return 11 * (bump(32, 13) + bump(-32, 13)) - 5 * bump(0, 14) - 10 * (1 - 0.4 * s * Math.sign(l)) * (bump(64, 12, l - shift * 0.2) + bump(-64, 12, l - shift * 0.2)) + 5 * smooth(72, 90, Math.abs(l)); })); blur(P, g, 2, 2);
    run.blowing(u, v, P, w, h, dy, g.dx, g.lat, ...sides); blur(u, g, 1); blur(v, g, 1); return { T, u, v };
  };
  const a = air(-1), b = air(1); let sea = null, near = null; if (streams) { const u = blank(n), v = blank(n); for (let i = 0; i < n; i++) { u[i] = (a.u[i] + b.u[i]) / 2; v[i] = (a.v[i] + b.v[i]) / 2; } sea = ocean(g, land, u, v, warmth); near = blur(copy(sea.warm), g, 1); } // first the wind, then what it does to the sea, then the air over that sea
  const one = (s) => { const { T, u, v } = near ? air(s, near) : s < 0 ? a : b; return { temp: T, u, v, rain: rains(T, u, v, hill, land, g, wet), sea }; }; if (only) return one(only);
  const [jan, jul] = [one(-1), one(1)], out = { sea }; for (const k of ['temp', 'rain', 'u', 'v']) out[k] = [jan[k], jul[k]]; return out;
}
function rains(T, u, v, hill, land, g, wet) {
  const { w, h, dy } = g, n = w * h, { sides } = steps(g), [hold, sum, rise, warm, div, backX, backY] = Array.from({ length: 7 }, () => blank(n)), at = blank(n * 2, 'i'), part = blank(n * 4), N = 30; let q = blank(n), next = blank(n);
  run.apart(div, u, v, w, h, dy, g.dx, ...sides); blur(div, g, 2); run.lifting(rise, warm, hold, backX, backY, T, u, v, div, hill, land, w, h, dy, g.dx, g.lat, ...sides); run.links(at, part, backX, backY, w, h); for (let i = 0; i < n; i++) q[i] = hold[i] * (land[i] ? 0.4 : 0.75);
  for (let k = 0; k < N; k++) { run.raining(q, next, sum, k >= N - 10 ? 1 : 0, at, part, w, n, hold, land, rise, warm); [q, next] = [next, q]; if (k % 3 === 2) blur(q, g, 6); } // storms stir the air
  const k = 70 * (0.35 + 1.3 * wet); for (let i = 0; i < n; i++) sum[i] = (sum[i] / 10) * k; return blur(sum, g, 1);
}

/* ---------- kinds of land ---------- */

// The climates of Köppen's map (see koppen in loops.js)
export const KOPPEN = ['', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Cwa', 'Cwb', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF'];
export const BIOMES = ['Sea', 'Ice', 'Tundra', 'Boreal forest', 'Mixed forest', 'Temperate forest', 'Temperate rainforest', 'Grassland', 'Mediterranean scrub', 'Steppe', 'Cold desert', 'Hot desert', 'Savanna', 'Dry forest', 'Tropical rainforest', 'Alpine', 'Marsh', 'Lake', 'Salt flat'];
export const B = Object.fromEntries(BIOMES.map((k, i) => [k, i]));
// The numbers of these in the order the loop 'plants' wants them
export const PLANTS = Int32Array.from(['Ice', 'Alpine', 'Tundra', 'Hot desert', 'Cold desert', 'Savanna', 'Steppe', 'Tropical rainforest', 'Dry forest', 'Mediterranean scrub', 'Temperate rainforest', 'Grassland', 'Temperate forest', 'Boreal forest', 'Mixed forest', 'Marsh', 'Lake', 'Salt flat'], (k) => B[k]);
