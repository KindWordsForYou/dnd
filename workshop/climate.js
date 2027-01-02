import { clamp } from './noise.js';
import { planetGrid, coarser, finer, blur, blank, copy, aside, steps } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { ocean, frozen } from './ocean.js';
import { mouths } from './deep.js';
import { heavens, sunlight, MOST } from './orbit.js';

// A year on a planet, as January, July, April and October, from the balance of energy to wind and rain

export const LAPSE = 0.0056; // °C a meter of height
export const LIFT = 6;
export const PAR = {
  // energy balance
  A: 207.7, B: 2.09, // W/m2: the planet sends out A + B T
  D: 1160000, // m2/s, storms
  thinly: 15, // mm of water in the snow that whitens half the ground
  top: 40, store: 35, seep: 2, // m, the sea's layer stirred all year, and in winter
  still: 4.5, stirred: 21, // W/m2/K from ground to air
  low: 0.67, clouds: 0.8, // share of the absorbed sun that reaches the ground
  // pressure, hPa, and wind. Calibrated on rain in the Americas and Australia
  lean: 16.5,
  high: 9.4, trough: 18, edge: 35.1, next: 31.5, // highs of the subtropics, lows of the storm belts
  heavy: 0.41, above: 0.025, // hPa/K for 1 km of warmer air
  deep: 0.86, costs: 24000,
  near: 7.6, lose: 0.5,
  gather: 0.86, bell: 5.5,
  drag: 0.00003, across: 0.6, // 1/s, friction
  // water
  mixes: 4250000, floor: 0.15,
  steep: 11.4, half: 0.522, ground: 0.433, sink: 0.14, // rain in mm a day = exp(steep (fill - half)) over sea
  soil: 130, // mm the ground keeps for plants
};
const DAY = 86400, MONTH = 30.4 * DAY, LATENT = 2500000, SMALL = 64, CELLS = (SMALL * SMALL) / 2, HOLD = Float64Array.from({ length: 301 }, (_, i) => 0.003767 * Math.exp((17.27 * (i - 90)) / (i - 90 + 237.3)));

export const year = (z, g, opts = {}, streams = true, only = 0, sun = null) => aside(() => own(seasons(z, g, opts, streams, only, sun)));

// The energy balance on a coarse grid. heat: what the sea brings, W/m2. before: a result to start from
function energy(z, g, opts, heat = null, before = null) { const E = balanced(z, g, opts, heat, before, before?.N || 24); return E.N > 24 || (E.top < 50 && E.top > -90) ? E : balanced(z, g, opts, heat, before, 96); }
function balanced(z, g, opts, heat, before, N) {
  const p = PAR, o = heavens(opts), e = planetGrid(SMALL), { w, h } = e, n = w * h, { land, hill } = split(z), L = coarser(land, g, e), H = coarser(hill, g, e), high = blank(n), d = (k) => blank(k, 'd'), [T, U, S, left] = [0, 0, 0, 0].map(() => d(n)), [out, kept, got] = [0, 0, 0].map(() => blank(4 * n)), mean = blank(n); let top = -999;
  for (let i = 0; i < n; i++) { const s = Math.sin(e.lat[(i / w) | 0]); T[i] = before ? before.T[i] : 29 - 43 * s * s; U[i] = before ? before.U[i] : T[i]; S[i] = before ? before.S[i] : 0; high[i] = L[i] > 0 ? (H[i] / L[i]) * LAPSE : 0; }
  const from = Int32Array.from(o.seasons, (q) => (Math.round(q * N - N / 24) + N) % N), co2 = 5.35 * Math.log(16) * ((opts.warm ?? 0.5) - 0.5); // a quarter to four times the CO2
  const base = (10330 * p.D * 1004) / 6371000 ** 2, bring = heat ? coarser(heat, g, e) : blank(n), sun = sunlight(opts, Float64Array.from(e.lat), N).map((q) => q * Math.min(1, MOST / o.light)), work = [0, 1, 2, 3, 4, 5, 6].map(() => d(n)), rows = [w, w, h + 1, h, h].map(d), some = [0, 0, 0, 0, 0, 0].map((_, k) => d(k ? (k < 2 ? 2 * h + 2 : h) : 2 * w)), storms = d(h), fix = blank(n), lack = blank(n), years = before ? 2 : 4;
  for (let k = 1; k <= years; k++) {
    run.balance(T, out, kept, got, mean, from, L, high, bring, sun, HOLD, w, h, N, k === years ? 1 : 0, o.year * DAY, p.A - co2, p.B, base, 4760000, p.top * 4090000, p.store * 4090000, p.seep, p.thinly, S, U, left, ...work, ...rows); if (k === years) break;
    for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x++) t += T[y * w + x] / w; const q = clamp(Math.round(t) + 90, 0, 299); storms[y] = base * (1 + 1992 * (HOLD[q + 1] - HOLD[q])); } for (let i = 0; i < n; i++) lack[i] = left[i]; run.draw(fix, lack, w, h, 0, 1, 1, storms, p.B, ...some); for (let i = 0; i < n; i++) { const more = clamp(fix[i], -8, 8); T[i] += more; U[i] += more; }
  }
  for (let i = 0; i < 4 * n; i++) if (!(out[i] < top)) top = out[i]; const temp = [], net = [], spare = []; for (let m = 0; m < 4; m++) { const t = out.slice(m * n, m * n + n), a = blank(n), b = blank(n); for (let i = 0; i < n; i++) {
    const k = clamp(t[i] - high[i] * L[i], -90, 45), damp = 0.8 * 0.6108 * Math.exp((17.27 * k) / (k + 237.3)); a[i] = p.low * got[m * n + i] - 5.67e-8 * (k + 273.15) ** 4 * Math.max(0.05, 0.34 - 0.14 * Math.sqrt(damp)) * p.clouds; b[i] = a[i] - kept[m * n + i]; } temp.push(t); net.push(a); spare.push(b); }
  if (heat) { const b = coarser(heat, g, e); for (const s of spare) for (let i = 0; i < n; i++) s[i] += b[i]; }
  let all = 0, sum = 0; for (let i = 0; i < n; i++) { const c = Math.cos(e.lat[(i / w) | 0]); all += c; sum += c * mean[i]; } const warm = sum / all, { wide, size } = reach(o.spin, warm), low = [], calm = []; for (let m = 0; m < 4; m++) { const q = lows(temp[m], got.subarray(m * n, m * n + n), kept.subarray(m * n, m * n + n), bring, e, o.spin, p.A - co2, wide, size); low.push(q.low); calm.push(q.calm); }
  return { temp, net, spare, mean, high, low, calm, T, U, S, land: L, warm, N, top };
}
// The lows of the tropics, hPa
function lows(t, got, kept, heat, e, spin, A, wide, size) {
  const p = PAR, { w, h } = e, n = w * h, deg = 180 / Math.PI, F = blank(n), s = blank(n), belt = blank(n), d = (k) => blank(k, 'd'), row = d(h), storms = d(h), cs = e.lat.map(Math.cos); let all = 0, sum = 0, calm = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { row[y] += t[i] / w; F[i] = got[i] - A - p.B * t[i] - kept[i] + heat[i]; all += cs[y]; sum += cs[y] * F[i]; } for (let i = 0; i < n; i++) F[i] -= sum / all;
  for (let y = 0; y < h; y++) { const a = Math.max(0, y - 1), b = Math.min(h - 1, y + 1), q = clamp(Math.round(row[y]) + 90, 0, 299); storms[y] = ((10330 * p.D * 1004) / 6371000 ** 2) * (1 + 1992 * (HOLD[q + 1] - HOLD[q])) * clamp(Math.abs(row[a] - row[b]) / ((b - a) * (20000 / h)) / 0.007, 0.1, 1); }
  const spread = () => run.draw(s, F, w, h, (p.costs * 1500 * p.deep * 100) / 1.2 / 6371000 ** 2, p.drag, spin, storms, p.lose, ...work), work = [2 * w, 2 * h + 2, h, h, h, h].map(d); spread(); // kg/m2: the lowest 150 hPa
  const at = d(w), mean = d(h); for (let x = 0; x < w; x++) { let top = -999, a = 0, b = 0; for (let y = 0; y < h; y++) { top = Math.max(top, s[y * w + x]); mean[y] += s[y * w + x] / w; } for (let y = 0; y < h; y++) { const c = cs[y] * Math.max(0, s[y * w + x] - top + p.near) ** 2; a += c * e.lat[y] * deg; b += c; } at[x] = clamp(a / b, -wide, wide); calm += at[x] / w; }
  let less = 0; for (let x = 0; x < w; x++) { let t = 0, b = 0; for (let y = 0; y < h; y++) { const i = y * w + x, l = e.lat[y] * deg; belt[i] = Math.exp(-(((l - at[x]) / (p.bell * size)) ** 2)); b += cs[y] * belt[i]; if (Math.abs(l) < wide && F[i] > 0) { t += cs[y] * p.gather * F[i]; F[i] *= 1 - p.gather; } } for (let y = 0; y < h; y++) belt[y * w + x] *= t / b; less += t / all; }
  for (let y = 0; y < h; y++) { let m = 0; for (let x = 0; x < w; x++) m += F[y * w + x] / w; for (let x = 0; x < w; x++) { const i = y * w + x; F[i] += belt[i] - m - less; } } spread(); for (let i = 0; i < n; i++) s[i] *= -p.deep; return { low: s, calm };
}
const split = (z) => { const land = blank(z.length), hill = blank(z.length); for (let i = 0; i < z.length; i++) { land[i] = z[i] > 0 ? 1 : 0; hill[i] = Math.max(0, z[i]); } return { land, hill }; };
// From the energy balance's grid to a finer one, with sharper coasts
function closer(a, E, e, g, shore, back) {
  const { w, h } = e, gap = new Float64Array(h); for (let y = 0; y < h; y++) { let up = 0, low = 0; for (let q = Math.max(0, y - 1); q <= Math.min(h - 1, y + 1); q++) { let l = 0, t = 0; for (let x = 0; x < w; x++) { l += E.land[q * w + x] / w; t += a[q * w + x] / w; } for (let x = 0; x < w; x++) { const d = E.land[q * w + x] - l; up += d * (a[q * w + x] - t); low += d * d; } } gap[y] = low > 0.5 ? up / low : 0; }
  const k = h / g.h, T = finer(a, e, g); run.patch(T, g.w, g.h, shore, back, Float64Array.from({ length: g.h }, (_, y) => { const Y = clamp((y + 0.5) * k - 0.5, 0, h - 1.001), j = Math.floor(Y); return gap[j] + (gap[j + 1] - gap[j]) * (Y - j); })); return T;
}
function seasons(z, g, opts, streams, only, sun) {
  const p = PAR, { w, h, dy } = g, n = w * h, { sides } = steps(g), e = planetGrid(SMALL), { spin, mixing } = heavens(opts), { land, hill } = split(z), wet = 0.35 + 1.3 * (opts.wet ?? 0.5), slope = { east: blank(n), north: blank(n) }; run.lean(hill, slope.east, slope.north, w, h, dy, g.dx, ...sides); blur(hill, g, 1); // a wish, no physics
  let E = sun || energy(z, g, opts), sea = null, stored = null, guess = null; const shore = blur(copy(land), g, 1), back = finer(E.land, e, g), fine = (a) => closer(a, E, e, g, shore, back), R = Math.round(w / 128);
  let known = null, maps = []; const warmth = (k) => { if (known !== E) { known = E; maps = []; } return (maps[k] ||= fine(E.temp[k])); };
  const winds = (T, k) => { // at the ground and some hundred meters up
    const [P, Q, u, v, U, V] = [0, 0, 0, 0, 0, 0].map(() => blank(n)), row = new Float64Array(h); for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x++) t += T[y * w + x]; row[y] = t / w; }
    run.press(P, Q, T, w, h, belts(row, g, spin, E.warm, E.calm[k]), finer(E.low[k], e, g), p.heavy, p.above); blur(P, g, R, 2); blur(Q, g, R, 2); run.blowing(u, v, P, p.drag, 1, 14, w, h, dy, g.dx, g.lat, spin, ...sides); run.blowing(U, V, Q, p.drag, p.across, 16, w, h, dy, g.dx, g.lat, spin, ...sides); for (const a of [u, v, U, V]) blur(a, g, 1); return { u, v, U, V };
  };
  const airs = streams ? [0, 1, 2, 3].map((k) => winds(warmth(k), k)) : null;
  if (streams) {
    const u = blank(n), v = blank(n), alone = fine(E.mean); for (let i = 0; i < n; i++) { for (const a of airs) { u[i] += a.u[i] / 4; v[i] += a.v[i] / 4; } alone[i] = Math.max(-2, alone[i]); } /* as over a sea without currents, mm a month: for salt and rivers */ stored = soaked(); const all = blank(n), cold = copy(alone), ice = blank(n); for (let k = 0; k < 4; k++) { const t = warmth(k); for (let i = 0; i < n; i++) { all[i] += t[i] / 4; cold[i] = k ? Math.min(cold[i], t[i]) : t[i]; ice[i] += frozen(t[i]) / 4; } } for (let i = 0; i < n; i++) cold[i] = all[i] - cold[i];
    const rain = finer(stored.rain, e, g), evap = finer(stored.back, e, g), left = finer(stored.left, e, g), give = blank(n); for (let i = 0; i < n; i++) give[i] = land[i] * Math.max(0, left[i]) / (MONTH * 1000); sea = ocean(g, land, u, v, alone, { spin, salt: { rain, evap, ice, cold, river: mouths(g, z, give), floor: z, mixing } }); E = energy(z, g, opts, sea.heat, E); stored = soaked(stored);
  }
  function soaked(old = null) {
    const at = airs.map((a, k) => [warmth(k), a.U, a.V, fine(E.spare[k])].map((q) => coarser(q, g, e))), H = coarser(hill, g, e), L = coarser(land, g, e), S = old ? old.S : blank(CELLS), more = [0, 1, 2, 3].map(() => blank(CELLS)), last = old ? old.last : [], rain = blank(CELLS), back = blank(CELLS), left = blank(CELLS);
    for (let q = old ? 4 : 0; q < 8; q++) { const k = [0, 2, 1, 3][q % 4]; for (let i = 0; i < CELLS; i++) more[k][i] = S[i] / 3; const r = rains(...at[k].slice(0, 3), H, L, at[k][3], e, wet, more[k], last[k] || guess); guess = last[k] = r.air; if (q > 3) for (let i = 0; i < CELLS; i++) { rain[i] += r.rain[i] / 4; back[i] += r.back[i] / 4; left[i] += (r.rain[i] - r.taken[i]) / 4; } for (let i = 0; i < CELLS; i++) S[i] = clamp(S[i] + (r.rain[i] - r.back[i]) * 3, 0, p.soil); } return { more, last, S, rain, back, left };
  }
  const one = (k) => {
    const temp = copy(warmth(k)), { u, v, U, V } = winds(temp, k), net = fine(E.net[k]), { rain, back, air, taken } = rains(temp, U, V, hill, land, fine(E.spare[k]), g, wet, stored && finer(stored.more[k], e, g), stored ? stored.last[k] : guess); guess = air;
    for (let i = 0; i < n; i++) { const H = net[i] - back[i] * (LATENT / MONTH); temp[i] += land[i] * clamp(H / (H < 0 ? p.still : p.stirred), -25, 15); } return { temp, rain, evap: back, taken, u, v, net, ice: temp.map((t, i) => (land[i] ? 0 : frozen(t))) };
  };
  if (only) return { ...one([0, 0, 1, 2, 3][only + 1]), sea, slope }; const all = [0, 1, 2, 3].map(one), out = { sea, slope, sun: E }; for (const k in all[0]) out[k] = all.map((a) => a[k]); return out;
}
// The pressure of each row of latitude, hPa
const reach = (spin, warm) => { const wide = (Math.asin(clamp(Math.sin((PAR.edge * Math.PI) / 180) * (spin / 7.292e-5) ** (-1 / 3) * clamp(1 + 0.01 * (warm - 14), 0.7, 1.4), 0.1, 0.95)) * 180) / Math.PI; return { wide, size: wide / PAR.edge }; };
function belts(row, g, spin, warm, calm) {
  const p = PAR, deg = 180 / Math.PI, bell = (q, at, wide) => Math.exp(-(((q - at) / wide) ** 2)), near = (q) => row[clamp(Math.round(((90 - q) / 180) * g.h - 0.5), 0, g.h - 1)];
  const { wide, size } = reach(spin, warm), far = Math.min(88, wide + p.next * size), force = [1, -1].map((s) => clamp((near(s * wide) - near(s * far)) / 28, 0.2, 2));
  return Float64Array.from(g.lat, (r) => { const l = r * deg; return [1, -1].reduce((P, s, k) => P + force[k] * (p.high * clamp(1 - (s * calm) / p.lean, 0, 2) * bell(l, s * wide, 13 * size) - p.trough * bell(l, s * far, 12 * size)), 0); });
}
// Rain and evaporation in mm a month, and how full the air is. before: a guess to begin with
function rains(T, U, V, hill, land, net, G, wet, soil = null, before = null) {
  const p = PAR; let air = before, need = null, dry = null, was = null, full = null, rain, back, g; for (const size of G.w > SMALL && soil ? [SMALL, 128] : [SMALL]) {
    g = planetGrid(size); const n = g.w * g.h, [t, u, v, H, L, N, S] = [T, U, V, hill, land, net, soil || blank(G.w * G.h)].map((a) => (G.w > size ? coarser(a, G, g) : copy(a))), [out, sun, thin, f] = [0, 0, 0, 0].map(() => blank(n)), part = blank(n * 4); rain = blank(n); back = blank(n);
    const rowT = new Float64Array(g.h); for (let y = 0; y < g.h; y++) { const q = Math.sin(g.lat[y]) / 0.4, a = Math.exp(-(q ** 4)); let m = 0; for (let x = 0; x < g.w; x++) m += t[y * g.w + x] / g.w; rowT[y] = m; for (let x = 0; x < g.w; x++) t[y * g.w + x] += a * (m - t[y * g.w + x]); } /* near the equator the row counts, not the place */ run.steam(f, sun, thin, t, H, N, n, LAPSE); for (let i = 0; i < n; i++) { sun[i] *= 1 + (wet - 1) * (1 - L[i]); S[i] /= MONTH; }
    let W = blank(n); if (was) { for (let i = 0; i < air.length; i++) air[i] /= full[i]; W = finer(air, was, g); for (let i = 0; i < n; i++) W[i] *= f[i]; } else for (let i = 0; i < n; i++) W[i] = f[i] * (before ? before[i] : 0.6);
    /* storms live on the fall of temperature toward the poles */ const K = Float64Array.from(rowT, (_, y) => { const d = Math.round((8 / 180) * g.h), a = Math.max(0, y - d), b = Math.min(g.h - 1, y + d); return p.mixes * clamp(Math.abs(rowT[a] - rowT[b]) / ((b - a) * (20000 / g.h)) / 0.007, p.floor, 2); }); run.trade(part, out, u, v, thin, K, g.w, g.h, g.dy, g.dx); run.raining(W, rain, back, part, out, f, sun, L, S, g.w, g.h, 60, size > SMALL ? 0.3 : 0.2, p.steep, p.half, p.ground, p.sink * DAY); air = W; full = f; was = g; need = [S, sun]; dry = dry || W.map((v, i) => Math.min(1, v / f[i]));
  }
  /* from the land alone */ const taken = blank(rain.length); for (let i = 0; i < rain.length; i++) { const m = rain[i] + need[0][i]; taken[i] = need[1][i] > 0 ? (m * need[1][i] * MONTH) / Math.hypot(m, need[1][i]) : 0; rain[i] *= MONTH; back[i] *= MONTH; } const [a, b, c] = [rain, back, taken].map((q) => (g.w < G.w ? finer(q, g, G) : q)); return { air: dry, rain: a, back: b, taken: c };
}

// ---- kinds of land

// The climates of Köppen's map (see koppen in loops.js)
export const KOPPEN = ['', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Cwa', 'Cwb', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF', 'Csc', 'Cwc', 'Dsd'];
export const BIOMES = ['Sea', 'Ice', 'Tundra', 'Boreal forest', 'Mixed forest', 'Temperate forest', 'Temperate rainforest', 'Grassland', 'Mediterranean scrub', 'Steppe', 'Cold desert', 'Hot desert', 'Savanna', 'Dry forest', 'Tropical rainforest', 'Alpine', 'Marsh', 'Lake', 'Salt flat'];
export const B = Object.fromEntries(BIOMES.map((k, i) => [k, i]));
// In the order the loop 'plants' wants them
export const PLANTS = Int32Array.from(['Ice', 'Alpine', 'Tundra', 'Hot desert', 'Cold desert', 'Savanna', 'Steppe', 'Tropical rainforest', 'Dry forest', 'Mediterranean scrub', 'Temperate rainforest', 'Grassland', 'Temperate forest', 'Boreal forest', 'Mixed forest', 'Marsh', 'Lake', 'Salt flat'], (k) => B[k]);
