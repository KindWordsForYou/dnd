import { clamp } from './noise.js';
import { planetGrid, coarser, finer, blur, blank, copy, aside, steps } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { ocean, frozen } from './ocean.js';
import { mouths } from './deep.js';
import { heavens, sunlight, MOST } from './orbit.js';

// A year on a planet, as January, July, April and October. Four steps, each from the one before:
// 1. The sun's power, what the planet sends back, and the storms that carry warmth and vapor toward the poles set the temperature (energy balance model).
// 2. Warm air is light: pressure follows from the temperature, wind from pressure, spin and friction.
// 3. The wind drives the sea, and the sea carries warmth, too.
// 4. The air carries water from sea and land, and drops it where it gets full. No water is made or lost on the way. The rivers get what the air leaves on land (evened in world.js).
// "Calibrated" means: chosen so that the Earth's land and sea give the Earth's numbers, on the Americas, Australia and means over the whole planet. Africa and Eurasia were kept aside as a test.

export const LAPSE = 0.0056; // °C a meter of height. In the Alps 5.4 to 5.8 a km (Rolland 2003), in the Cascades 3.9 to 5.2 (Minder et al. 2010)
export const LIFT = 6; // what a wind of 1 m/s adds to rain up a slope of 1, by the law of rain below: steep 11.4 x how full the air is, 0.55 x 2,000 s for drops to form and fall / 2,000 m depth of vapor (air at 9 °C)
export const PAR = {
  // energy balance
  A: 207.7, B: 2.09, // the planet sends out A + B T, W/m2 (North et al. 1981: 203.3 and 2.09). A: calibrated to 14.0 °C for the whole Earth (Jones et al. 1999)
  D: 1160000, // m2/s, how storms mix heat and vapor (Siler et al. 2018)
  thinly: 15, // mm of water in the snow that whitens half the ground. Our choice; 10 to 25 tried
  top: 40, store: 35, seep: 2, // m, the sea's layer stirred all year, and what winter stirs besides. In summer 35 to 92 m at most (Johnson & Lyman 2022), all in all 75 (North et al. 1981). seep: W/m2/K that leak from a warm top into the store, a guess
  still: 4.5, stirred: 21, // W/m2/K from ground to air, at a loss (cold air lies still) and at a gain. Calibrated, temperatures in the Americas and Australia
  low: 0.67, clouds: 0.8, // share of the absorbed sun that reaches the ground (161 of 240 W/m2, Wild et al. 2013); how much clouds lessen the ground's loss of heat, calibrated to 106 W/m2 left over (the same)
  // pressure, hPa, and wind. Calibrated on rain in the Americas and Australia, and so that water still sinks in the real North Atlantic
  lean: 16.5, // degrees the trough of the tropics must move for the summer's high to vanish and the winter's to double: the summer side of the Hadley circulation is the weak one (Lindzen & Hou 1988). Our number
  high: 9.4, trough: 18, edge: 35.1, next: 31.5, // highs of the subtropics, lows of the storm belts; degrees from equator to the highs, and from there to the lows, at the Earth's spin
  heavy: 0.41, above: 0.025, // hPa/K: what 1 km of warmer air weighs less (hydrostatic: 0.41 a km), and what the lowest 60 m of it do
  deep: 0.86, costs: 24000, // the lows of the tropics, see lows. hPa for each K that the air aloft is warmer; J/kg that a kg of air takes along when it comes in below and leaves aloft. Both calibrated. Siler et al. 2018 have about 20,000 at the equator (0.06 of 340 kJ/kg) and more farther away
  near: 7.6, lose: 0.5, // K below the warmest air aloft that still count for where the trough lies: calibrated. W/m2/K that warm air aloft sends to space besides: chosen
  gather: 0.86, bell: 5.5, // the share of the tropics' surplus that the rains carry into the trough, and the width of the trough's belt, degrees. Both calibrated
  drag: 0.00003, across: 0.6, // 1/s, friction. The part of the water that lies in the lowest 150 hPa: only there air runs straight into the lows
  // water
  mixes: 4250000, floor: 0.15, // m2/s, how storms mix vapor where it gets 7 K colder in 1,000 km; in proportion elsewhere, floor to twice as much (Held 1999: grows with that fall, about 2 million in the middle latitudes). Calibrated
  steep: 11.4, half: 0.522, ground: 0.433, sink: 0.14, // rain in mm a day = exp(steep (fill - half)) over sea (Bretherton et al. 2004); over land it begins earlier, calibrated to 800 mm a year. sink: where air sinks by a quarter of itself a day, the fill must be 0.1 higher, calibrated
  soil: 130, // mm of water that the ground keeps for plants: calibrated on the water that reaches the sea; Manabe's bucket has 150 (as in Manabe & Bryan 1985)
};
const DAY = 86400, MONTH = 30.4 * DAY, LATENT = 2500000, SMALL = 64, CELLS = (SMALL * SMALL) / 2, HOLD = Float64Array.from({ length: 301 }, (_, i) => 0.003767 * Math.exp((17.27 * (i - 90)) / (i - 90 + 237.3)));

// z: heights on the planet grid g (a coarse one is enough). Returns lists for [January, July, April, October]: temperature at sea level in °C, rain in mm per 30.4 days, the wind (u east, v north, m/s),
// net: what sun and sky leave at the ground, W/m2; evap: what goes back into the air, as rain; taken: the same from the land alone; ice: share of the sea under ice; and sea, slope (of the ground between the cells of g) and sun (the energy balance, to be handed on).
// only: -1 just January, 1 July, 2 April, 3 October: the same without lists. streams: with the sea's currents. sun: from an earlier call
export const year = (z, g, opts = {}, streams = true, only = 0, sun = null) => aside(() => own(seasons(z, g, opts, streams, only, sun)));

// The energy balance on a coarse grid. heat: what the sea brings, W/m2. before: an earlier result to start from
// In 24 steps a year, or in 96 if somewhere it gets hotter than 50 °C or a step has gone astray: there the air takes up so much more water with each degree that long steps swing further and further
export function energy(z, g, opts, heat = null, before = null) { const E = balanced(z, g, opts, heat, before, before?.N || 24); return E.N > 24 || (E.top < 50 && E.top > -90) ? E : balanced(z, g, opts, heat, before, 96); }
function balanced(z, g, opts, heat, before, N) {
  const p = PAR, o = heavens(opts), e = planetGrid(SMALL), { w, h } = e, n = w * h, { land, hill } = split(z), L = coarser(land, g, e), H = coarser(hill, g, e), high = blank(n), d = (k) => blank(k, 'd'), [T, U, S, left] = [0, 0, 0, 0].map(() => d(n)), [out, kept, got] = [0, 0, 0].map(() => blank(4 * n)), mean = blank(n); let top = -999;
  for (let i = 0; i < n; i++) { const s = Math.sin(e.lat[(i / w) | 0]); T[i] = before ? before.T[i] : 29 - 43 * s * s; U[i] = before ? before.U[i] : T[i]; S[i] = before ? before.S[i] : 0; high[i] = L[i] > 0 ? (H[i] / L[i]) * LAPSE : 0; }
  const from = Int32Array.from(o.seasons, (q) => (Math.round(q * N - N / 24) + N) % N), co2 = 5.35 * Math.log(16) * ((opts.warm ?? 0.5) - 0.5); // warm: from a quarter of the CO2 to four times as much (Myhre et al. 1998)
  const base = (10330 * p.D * 1004) / 6371000 ** 2, bring = heat ? coarser(heat, g, e) : blank(n), sun = sunlight(opts, Float64Array.from(e.lat), N).map((q) => q * Math.min(1, MOST / o.light)), work = [0, 1, 2, 3, 4, 5, 6].map(() => d(n)), rows = [w, w, h + 1, h, h].map(d), some = [0, 0, 0, 0, 0, 0].map((_, k) => d(k ? (k < 2 ? 2 * h + 2 : h) : 2 * w)), storms = d(h), fix = blank(n), lack = blank(n), years = before ? 2 : 4; // 0.6 °C (root mean square) from where 40 years lead from nothing, 0.5 from an earlier result
  for (let k = 1; k <= years; k++) { // year after year until the seasons repeat. The sea alone would take decades: what a year leaves in a place says how much warmer it must get for the winds to carry that away and for space to take it (Newton's way)
    run.balance(T, out, kept, got, mean, from, L, high, bring, sun, HOLD, w, h, N, k === years ? 1 : 0, o.year * DAY, p.A - co2, p.B, base, 4760000, p.top * 4090000, p.store * 4090000, p.seep, p.thinly, S, U, left, ...work, ...rows); if (k === years) break;
    for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x++) t += T[y * w + x] / w; const q = clamp(Math.round(t) + 90, 0, 299); storms[y] = base * (1 + 1992 * (HOLD[q + 1] - HOLD[q])); } for (let i = 0; i < n; i++) lack[i] = left[i]; run.draw(fix, lack, w, h, 0, 1, 1, storms, p.B, ...some); for (let i = 0; i < n; i++) { const more = clamp(fix[i], -8, 8); T[i] += more; U[i] += more; }
  }
  for (let i = 0; i < 4 * n; i++) if (!(out[i] < top)) top = out[i]; const temp = [], net = [], spare = []; for (let m = 0; m < 4; m++) { const t = out.slice(m * n, m * n + n), a = blank(n), b = blank(n); for (let i = 0; i < n; i++) { // sun at the ground less the heat it sends up (Allen et al. 1998, equation 39)
    const k = clamp(t[i] - high[i] * L[i], -90, 45), damp = 0.8 * 0.6108 * Math.exp((17.27 * k) / (k + 237.3)); a[i] = p.low * got[m * n + i] - 5.67e-8 * (k + 273.15) ** 4 * Math.max(0.05, 0.34 - 0.14 * Math.sqrt(damp)) * p.clouds; b[i] = a[i] - kept[m * n + i]; } temp.push(t); net.push(a); spare.push(b); }
  if (heat) { const b = coarser(heat, g, e); for (const s of spare) for (let i = 0; i < n; i++) s[i] += b[i]; }
  let all = 0, sum = 0; for (let i = 0; i < n; i++) { const c = Math.cos(e.lat[(i / w) | 0]); all += c; sum += c * mean[i]; } const warm = sum / all, { wide, size } = reach(o.spin, warm), low = [], calm = []; for (let m = 0; m < 4; m++) { const q = lows(temp[m], got.subarray(m * n, m * n + n), kept.subarray(m * n, m * n + n), bring, e, o.spin, p.A - co2, wide, size); low.push(q.low); calm.push(q.calm); }
  return { temp, net, spare, mean, high, low, calm, T, U, S, land: L, warm, N, top }; // spare: with what the sea gives out of its store
}
// The lows of the tropics, hPa, on the energy balance's grid. Where the sun leaves the air more energy than it sends to space (F), air must rise and carry it off: over land in summer, for the sea stores what it gets. Where that lies, and not where the ground is hottest,
// decides where the rains go (Neelin & Held 1987; Prive & Plumb 2007). The surplus spreads aloft (draw in loops.js); under the warm air the pressure falls, and each longitude has its trough where the air aloft is warmest. So summer draws the trough over Asia inland to 25 degrees, over the Atlantic to 6 to 9
function lows(t, got, kept, heat, e, spin, A, wide, size) {
  const p = PAR, { w, h } = e, n = w * h, deg = 180 / Math.PI, F = blank(n), s = blank(n), belt = blank(n), d = (k) => blank(k, 'd'), row = d(h), storms = d(h), cs = e.lat.map(Math.cos); let all = 0, sum = 0, calm = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { row[y] += t[i] / w; F[i] = got[i] - A - p.B * t[i] - kept[i] + heat[i]; all += cs[y]; sum += cs[y] * F[i]; } for (let i = 0; i < n; i++) F[i] -= sum / all;
  for (let y = 0; y < h; y++) { const a = Math.max(0, y - 1), b = Math.min(h - 1, y + 1), q = clamp(Math.round(row[y]) + 90, 0, 299); storms[y] = ((10330 * p.D * 1004) / 6371000 ** 2) * (1 + 1992 * (HOLD[q + 1] - HOLD[q])) * clamp(Math.abs(row[a] - row[b]) / ((b - a) * (20000 / h)) / 0.007, 0.1, 1); } // as in the energy balance, but weak where it gets no colder toward the poles, see mixes
  const spread = () => run.draw(s, F, w, h, (p.costs * 1500 * p.deep * 100) / 1.2 / 6371000 ** 2, p.drag, spin, storms, p.lose, ...work), work = [2 * w, 2 * h + 2, h, h, h, h].map(d); spread(); // 1,500 kg/m2: the lowest 150 hPa
  const at = d(w), mean = d(h); for (let x = 0; x < w; x++) { let top = -999, a = 0, b = 0; for (let y = 0; y < h; y++) { top = Math.max(top, s[y * w + x]); mean[y] += s[y * w + x] / w; } for (let y = 0; y < h; y++) { const c = cs[y] * Math.max(0, s[y * w + x] - top + p.near) ** 2; a += c * e.lat[y] * deg; b += c; } at[x] = clamp(a / b, -wide, wide); calm += at[x] / w; }
  // The rains gather most of that surplus from the whole tropics of their longitude and free it in the narrow belt of the trough (bell), so the air answers a second time. The winds then follow from the heat here too, and ease off toward the equator,
  // where even a small fall of pressure drives much air. Of the rest only what differs along a row counts: the mean is in belts
  let less = 0; for (let x = 0; x < w; x++) { let t = 0, b = 0; for (let y = 0; y < h; y++) { const i = y * w + x, l = e.lat[y] * deg; belt[i] = Math.exp(-(((l - at[x]) / (p.bell * size)) ** 2)); b += cs[y] * belt[i]; if (Math.abs(l) < wide && F[i] > 0) { t += cs[y] * p.gather * F[i]; F[i] *= 1 - p.gather; } } for (let y = 0; y < h; y++) belt[y * w + x] *= t / b; less += t / all; }
  for (let y = 0; y < h; y++) { let m = 0; for (let x = 0; x < w; x++) m += F[y * w + x] / w; for (let x = 0; x < w; x++) { const i = y * w + x; F[i] += belt[i] - m - less; } } spread(); for (let i = 0; i < n; i++) s[i] *= -p.deep; return { low: s, calm };
}
const split = (z) => { const land = blank(z.length), hill = blank(z.length); for (let i = 0; i < z.length; i++) { land[i] = z[i] > 0 ? 1 : 0; hill[i] = Math.max(0, z[i]); } return { land, hill }; };
// From the energy balance's grid to a finer one. Coasts get sharper: in every row a field changes with the share of land by as much as it does there
function closer(a, E, e, g, shore, back) {
  const { w, h } = e, gap = new Float64Array(h); for (let y = 0; y < h; y++) { let up = 0, low = 0; for (let q = Math.max(0, y - 1); q <= Math.min(h - 1, y + 1); q++) { let l = 0, t = 0; for (let x = 0; x < w; x++) { l += E.land[q * w + x] / w; t += a[q * w + x] / w; } for (let x = 0; x < w; x++) { const d = E.land[q * w + x] - l; up += d * (a[q * w + x] - t); low += d * d; } } gap[y] = low > 0.5 ? up / low : 0; }
  const k = h / g.h, T = finer(a, e, g); run.patch(T, g.w, g.h, shore, back, Float64Array.from({ length: g.h }, (_, y) => { const Y = clamp((y + 0.5) * k - 0.5, 0, h - 1.001), j = Math.floor(Y); return gap[j] + (gap[j + 1] - gap[j]) * (Y - j); })); return T;
}
function seasons(z, g, opts, streams, only, sun) {
  const p = PAR, { w, h, dy } = g, n = w * h, { sides } = steps(g), e = planetGrid(SMALL), { spin, mixing } = heavens(opts), { land, hill } = split(z), wet = 0.35 + 1.3 * (opts.wet ?? 0.5), slope = { east: blank(n), north: blank(n) }; run.lean(hill, slope.east, slope.north, w, h, dy, g.dx, ...sides); blur(hill, g, 1); // wet: times what the sea gives off. A wish, no physics
  let E = sun || energy(z, g, opts), sea = null, stored = null, guess = null; const shore = blur(copy(land), g, 1), back = finer(E.land, e, g), fine = (a) => closer(a, E, e, g, shore, back), R = Math.round(w / 128);
  let known = null, maps = []; const warmth = (k) => { if (known !== E) { known = E; maps = []; } return (maps[k] ||= fine(E.temp[k])); };
  const winds = (T, k) => { // u, v: at the ground. U, V: where the vapor is, some hundred meters up
    const [P, Q, u, v, U, V] = [0, 0, 0, 0, 0, 0].map(() => blank(n)), row = new Float64Array(h); for (let y = 0; y < h; y++) { let t = 0; for (let x = 0; x < w; x++) t += T[y * w + x]; row[y] = t / w; }
    run.press(P, Q, T, w, h, belts(row, g, spin, E.warm, E.calm[k]), finer(E.low[k], e, g), p.heavy, p.above); blur(P, g, R, 2); blur(Q, g, R, 2); run.blowing(u, v, P, p.drag, 1, 14, w, h, dy, g.dx, g.lat, spin, ...sides); run.blowing(U, V, Q, p.drag, p.across, 16, w, h, dy, g.dx, g.lat, spin, ...sides); for (const a of [u, v, U, V]) blur(a, g, 1); return { u, v, U, V };
  };
  const airs = streams ? [0, 1, 2, 3].map((k) => winds(warmth(k), k)) : null;
  if (streams) { // first the wind, then what it does to the sea, then the air over that sea
    const u = blank(n), v = blank(n), alone = fine(E.mean); for (let i = 0; i < n; i++) { for (const a of airs) { u[i] += a.u[i] / 4; v[i] += a.v[i] / 4; } alone[i] = Math.max(-2, alone[i]); } /* rain and evaporation as they would be over a sea without currents, in mm a month: salt and rivers need them */ stored = soaked(); const all = blank(n), cold = copy(alone), ice = blank(n); for (let k = 0; k < 4; k++) { const t = warmth(k); for (let i = 0; i < n; i++) { all[i] += t[i] / 4; cold[i] = k ? Math.min(cold[i], t[i]) : t[i]; ice[i] += frozen(t[i]) / 4; } } for (let i = 0; i < n; i++) cold[i] = all[i] - cold[i];
    const rain = finer(stored.rain, e, g), evap = finer(stored.back, e, g), left = finer(stored.left, e, g), give = blank(n); for (let i = 0; i < n; i++) give[i] = land[i] * Math.max(0, left[i]) / (MONTH * 1000); sea = ocean(g, land, u, v, alone, { spin, salt: { rain, evap, ice, cold, river: mouths(g, z, give), floor: z, mixing } }); E = energy(z, g, opts, sea.heat, E); stored = soaked(stored);
  }
  function soaked(old = null) { // the ground keeps rain of one season for the next: twice around the year on the coarse grid
    const at = airs.map((a, k) => [warmth(k), a.U, a.V, fine(E.spare[k])].map((q) => coarser(q, g, e))), H = coarser(hill, g, e), L = coarser(land, g, e), S = old ? old.S : blank(CELLS), more = [0, 1, 2, 3].map(() => blank(CELLS)), last = old ? old.last : [], rain = blank(CELLS), back = blank(CELLS), left = blank(CELLS);
    for (let q = old ? 4 : 0; q < 8; q++) { const k = [0, 2, 1, 3][q % 4]; for (let i = 0; i < CELLS; i++) more[k][i] = S[i] / 3; const r = rains(...at[k].slice(0, 3), H, L, at[k][3], e, wet, more[k], last[k] || guess); guess = last[k] = r.air; if (q > 3) for (let i = 0; i < CELLS; i++) { rain[i] += r.rain[i] / 4; back[i] += r.back[i] / 4; left[i] += (r.rain[i] - r.taken[i]) / 4; } for (let i = 0; i < CELLS; i++) S[i] = clamp(S[i] + (r.rain[i] - r.back[i]) * 3, 0, p.soil); } return { more, last, S, rain, back, left };
  }
  const one = (k) => {
    const temp = copy(warmth(k)), { u, v, U, V } = winds(temp, k), net = fine(E.net[k]), { rain, back, air, taken } = rains(temp, U, V, hill, land, fine(E.spare[k]), g, wet, stored && finer(stored.more[k], e, g), stored ? stored.last[k] : guess); guess = air;
    for (let i = 0; i < n; i++) { const H = net[i] - back[i] * (LATENT / MONTH); temp[i] += land[i] * clamp(H / (H < 0 ? p.still : p.stirred), -25, 15); } return { temp, rain, evap: back, taken, u, v, net, ice: temp.map((t, i) => (land[i] ? 0 : frozen(t))) }; // what the ground doesn't spend on water it must hand to the air: by day and in deserts it is warmer than that, in the polar night colder
  };
  if (only) return { ...one([0, 0, 1, 2, 3][only + 1]), sea, slope }; const all = [0, 1, 2, 3].map(one), out = { sea, slope, sun: E }; for (const k in all[0]) out[k] = all.map((a) => a[k]); return out;
}
// The pressure of each row of latitude, hPa. Air sinks where the Hadley cell ends. Its width goes with spin^-1/3 (three models in Mitchell & Hill 2021) and grows by 0.3° a side and °C (Lu et al. 2007);
// the storm belt beyond it is as much wider or narrower. All grows with how much colder it is behind the storm belt than before it. The form, bells in latitude, is ours
const reach = (spin, warm) => { const wide = (Math.asin(clamp(Math.sin((PAR.edge * Math.PI) / 180) * (spin / 7.292e-5) ** (-1 / 3) * clamp(1 + 0.01 * (warm - 14), 0.7, 1.4), 0.1, 0.95)) * 180) / Math.PI; return { wide, size: wide / PAR.edge }; };
export function belts(row, g, spin, warm, calm) { // calm: the trough's mean latitude. The trough itself is in lows
  const p = PAR, deg = 180 / Math.PI, bell = (q, at, wide) => Math.exp(-(((q - at) / wide) ** 2)), near = (q) => row[clamp(Math.round(((90 - q) / 180) * g.h - 0.5), 0, g.h - 1)];
  const { wide, size } = reach(spin, warm), far = Math.min(88, wide + p.next * size), force = [1, -1].map((s) => clamp((near(s * wide) - near(s * far)) / 28, 0.2, 2));
  return Float64Array.from(g.lat, (r) => { const l = r * deg; return [1, -1].reduce((P, s, k) => P + force[k] * (p.high * clamp(1 - (s * calm) / p.lean, 0, 2) * bell(l, s * wide, 13 * size) - p.trough * bell(l, s * far, 12 * size)), 0); });
}
// Rain and evaporation in mm a month, and how full the air is. before: how full it was, a guess to begin with. The coarse grid first, then twice as fine, no finer: storms are not smaller
function rains(T, U, V, hill, land, net, G, wet, soil = null, before = null) {
  const p = PAR; let air = before, need = null, dry = null, was = null, full = null, rain, back, g; for (const size of G.w > SMALL && soil ? [SMALL, 128] : [SMALL]) {
    g = planetGrid(size); const n = g.w * g.h, [t, u, v, H, L, N, S] = [T, U, V, hill, land, net, soil || blank(G.w * G.h)].map((a) => (G.w > size ? coarser(a, G, g) : copy(a))), [out, sun, thin, f] = [0, 0, 0, 0].map(() => blank(n)), part = blank(n * 4); rain = blank(n); back = blank(n);
    const rowT = new Float64Array(g.h); for (let y = 0; y < g.h; y++) { const q = Math.sin(g.lat[y]) / 0.4, a = Math.exp(-(q ** 4)); let m = 0; for (let x = 0; x < g.w; x++) m += t[y * g.w + x] / g.w; rowT[y] = m; for (let x = 0; x < g.w; x++) t[y * g.w + x] += a * (m - t[y * g.w + x]); } /* near the equator the air some km up is as warm over cold sea as over hot land (Sobel et al. 2001), so there the row counts, not the place */ run.steam(f, sun, thin, t, H, N, n, LAPSE); for (let i = 0; i < n; i++) { sun[i] *= 1 + (wet - 1) * (1 - L[i]); S[i] /= MONTH; }
    let W = blank(n); if (was) { for (let i = 0; i < air.length; i++) air[i] /= full[i]; W = finer(air, was, g); for (let i = 0; i < n; i++) W[i] *= f[i]; } else for (let i = 0; i < n; i++) W[i] = f[i] * (before ? before[i] : 0.6);
    /* storms live on the fall of temperature toward the poles: where there is none, as over the deserts, nothing mixes */ const K = Float64Array.from(rowT, (_, y) => { const d = Math.round((8 / 180) * g.h), a = Math.max(0, y - d), b = Math.min(g.h - 1, y + d); return p.mixes * clamp(Math.abs(rowT[a] - rowT[b]) / ((b - a) * (20000 / g.h)) / 0.007, p.floor, 2); }); run.trade(part, out, u, v, thin, K, g.w, g.h, g.dy, g.dx); run.raining(W, rain, back, part, out, f, sun, L, S, g.w, g.h, 60, size > SMALL ? 0.3 : 0.2, p.steep, p.half, p.ground, p.sink * DAY); air = W; full = f; was = g; need = [S, sun]; dry = dry || W.map((v, i) => Math.min(1, v / f[i]));
  }
  /* taken: what goes back from the land alone */ const taken = blank(rain.length); for (let i = 0; i < rain.length; i++) { const m = rain[i] + need[0][i]; taken[i] = need[1][i] > 0 ? (m * need[1][i] * MONTH) / Math.hypot(m, need[1][i]) : 0; rain[i] *= MONTH; back[i] *= MONTH; } const [a, b, c] = [rain, back, taken].map((q) => (g.w < G.w ? finer(q, g, G) : q)); return { air: dry, rain: a, back: b, taken: c };
}

/* ---------- kinds of land ---------- */

// The climates of Köppen's map (see koppen in loops.js)
export const KOPPEN = ['', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Cwa', 'Cwb', 'Cfa', 'Cfb', 'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF', 'Csc', 'Cwc', 'Dsd'];
export const BIOMES = ['Sea', 'Ice', 'Tundra', 'Boreal forest', 'Mixed forest', 'Temperate forest', 'Temperate rainforest', 'Grassland', 'Mediterranean scrub', 'Steppe', 'Cold desert', 'Hot desert', 'Savanna', 'Dry forest', 'Tropical rainforest', 'Alpine', 'Marsh', 'Lake', 'Salt flat'];
export const B = Object.fromEntries(BIOMES.map((k, i) => [k, i]));
// The numbers of these in the order the loop 'plants' wants them
export const PLANTS = Int32Array.from(['Ice', 'Alpine', 'Tundra', 'Hot desert', 'Cold desert', 'Savanna', 'Steppe', 'Tropical rainforest', 'Dry forest', 'Mediterranean scrub', 'Temperate rainforest', 'Grassland', 'Temperate forest', 'Boreal forest', 'Mixed forest', 'Marsh', 'Lake', 'Salt flat'], (k) => B[k]);
