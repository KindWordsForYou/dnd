import { blur, blank, copy, finer, coarser, carve, shift, distance, steps, planetGrid, aside } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { clamp } from './noise.js';

// An ice age. What falls as snow and doesn't melt flows outward as ice under its own weight, on ground that sinks beneath it; the sea falls by the water that lies on the land.
// Where its bed is thawed the ice slides and wears down the rock. Heights in m, time in years. Sources stand beside each number; those with (!) were chosen here
export const ICE = {
  cool: 13.05, // K colder at the glacial maximum where a year's mean is below freezing today, without what the ice itself adds. The one number that is fitted: to 121 m of sea on the real Earth under its measured climate, without what Greenland and Antarctica added
  warm: 5.8, // and where it is above 15 degrees (low land between 45 S and 35 N, Seltzer et al. 2021); in proportion between them
  swing: 1, // takes the place of cool once a climate model gives the glacial fields: what their difference from today is multiplied by
  lapse: 0.0056, // K per m of height, the same as in the weather of today. Over ice 0.004 to 0.007 fit (Abe-Ouchi et al. 2007)
  inland: 1, // (!) summers far inland are taken to have hardly cooled (models disagree much on Siberia: Bakker et al. 2020): full cooling where summer and winter lie up to 30 K apart, none from 60 K on
  onset: 60_000, // (!) years until the cold is complete, of 90,000 in which the ice grows
  near: 3, // (!) cells of 156 km over which the cold air of a sheet reaches beyond it
  reach: 4, // (!) cells of 156 km, twice over, within which land or sea around a place makes its year wide or even
  air: 8.9, // days that water stays in the air (van der Ent & Tuinenburg 2017: 8 to 10)
  storms: 2e6, // m2/s, how storms mix it in the middle latitudes (Held 1999, as in climate.js)
  aloft: 2, // (!) the wind that carries it, times the wind at the ground; half or one and a half of it change the sea by a few m
  wring: 1, // (!) days in which air that has climbed a sheet loses what it can't hold any more
  soft: (2 * 1e-16 * (910 * 9.81) ** 3) / 5, // Glen's law, n = 3, 1e-16 a year and Pa3 (Huybrechts & Payne 1996)
  slip: 0.01 * 910 * 9.81, // sliding on a thawed bed: 0.01 m a year for each Pa of pull (Payne 1999, in Abe-Ouchi et al. 2007)
  heat: 0.042, // W/m2 out of the ground (Huybrechts & Payne 1996)
  sink: 5000, // years in which the ground follows its load (Abe-Ouchi et al. 2007; 4000 to 6600 measured at Richmond Gulf, Mitrovica et al. 2000)
  since: 11_700, // years since the ice age ended (Walker et al. 2009)
  shelf: 500, // m: deeper sea breaks the ice off once it has fallen by 130 m (Abe-Ouchi et al. 2007), less before
  plastic: Math.sqrt((2 * 1e5) / (910 * 9.81)), // a sheet at 1 bar, the first guess for today's ice
  wear: 9.1, // m worn off by all ice ages together where the ice slides 1 m a year at the maximum: fitted to 120 m under the Laurentide ice (Bell & Laine 1985)
  most: 2000, // (!) m: no place loses more, as the deepest fjords
  heap: 150, // (!) m: till, moraines and fans are no thicker than this on average
  dust: 250_000, // (!) m over which loess thins to a third downwind of its source
  stay: 0.1, // share of it that still lies on the land: drift gives a tenth of what the sea floor tells (Bell & Laine 1985)
};
// The middle of the slider is the last glacial maximum. Below it gets less cold, in proportion; its end is a third colder
export const cold = (ice) => (ice <= 0.5 ? ice * 2 : 1 + (ice - 0.5) * 0.66);
// Today's ice and that of the glacial maximum, on a grid of their own. z: heights, temp and rain: months at sea level (°C, mm a month) on the grid sg: January, July and, if there are, April and October.
// glacial: {temp, rain}, the same months of the glacial maximum from a climate model, without the ice sheets' own cold; without them they are guessed from today's. strength: 1 is the maximum, see cold
// wind {u, v} and evap, the same months: with them the sheets dry the air behind them, see shadow in loops.js
export const frost = (job) => aside(() => own(grow(job)));
// The year as a mean and a wave, and how much of the rain goes with the warmth: [mean, half range, rain, more of it in the warmest month]
function wave(temp, rain, sg, g, b0, lapse) {
  const fit = (a) => (sg.w === g.w ? a : finer(a, sg, g)), [t0, t1, t2, t3] = temp.map(fit), [r0, r1, r2, r3] = rain.map(fit), n = b0.length, out = [0, 0, 0, 0].map(() => blank(n)), [T, half, wet, more] = out;
  for (let i = 0; i < n; i++) { const a = (t1[i] - t0[i]) / 2, b = t3 ? (t2[i] - t3[i]) / 2 : 0, e = Math.hypot(a, b), p = (r1[i] - r0[i]) / 2, q = r3 ? (r2[i] - r3[i]) / 2 : 0; T[i] = (t3 ? (t0[i] + t1[i] + t2[i] + t3[i]) / 4 : (t0[i] + t1[i]) / 2) - lapse * Math.max(0, b0[i]); half[i] = e; wet[i] = r3 ? (r0[i] + r1[i] + r2[i] + r3[i]) / 4 : (r0[i] + r1[i]) / 2; more[i] = e > 0.01 ? (a * p + b * q) / e : 0; }
  return out;
}
// Where the fallen sea lays its floor dry, it no longer evens out the year. How much wider the year gets with more land around is read off each world itself: from cell to cell in rows of nearly the same latitude. And where the year gets wide, summers cool less (inland)
function shelves({ g, b0, half, K }) {
  const { w, h } = g, n = w * h, land = Float32Array.from(b0, (v) => (v > 0 ? 1 : 0)), slope = new Float64Array(h), more = blank(n), near = blank(n), c = planetGrid(w / 2); blur(land, g, K.reach, 2);
  for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let q = Math.max(0, y - 2); q <= Math.min(h - 1, y + 2); q++) { let l = 0, t = 0; for (let i = q * w; i < q * w + w; i++) { l += land[i] / w; t += half[i] / w; } for (let i = q * w; i < q * w + w; i++) { a += (land[i] - l) * (half[i] - t); b += (land[i] - l) ** 2; } } slope[y] = b > 1 ? Math.max(0, a / b) : 0; }
  return (year, sea, H, cold) => { if (run.dried(more, b0, H, n, sea)) aside(() => { run.refine(blur(coarser(more, g, c), c, K.reach / 2, 2), c.w, c.h, 1, near, w, h); run.widen(year[0], year[1], half, near, slope, w, n, cold * K.cool * K.inland); }); };
}
// What the sheets leave of the water in the air, on a grid of cells of 625 km
function vapor({ g, sg, wind, rain, evap, b0, K }) {
  const s = planetGrid(64), n = s.w * s.h, mean = (l) => { const a = blank(sg.w * sg.h); for (const q of l) for (let i = 0; i < a.length; i++) a[i] += q[i] / l.length; return coarser(a, sg, s); }, [u, v, R, E] = [wind.u, wind.v, rain, evap].map(mean), [out, q, give, lost] = [0, 0, 0, 0].map(() => blank(n)), part = blank(n * 4), holds = blank(n).fill(1), rate = 1 / (K.air * 86400), mixes = new Float64Array(s.h).fill(K.storms), up = blank(b0.length), ice = blank(b0.length);
  for (let i = 0; i < n; i++) { u[i] *= K.aloft; v[i] *= K.aloft; } run.trade(part, out, u, v, holds, mixes, s.w, s.h, s.dy, s.dx); run.shadow(q, give, part, out, lost, holds, rate, 0, s.w, s.h, 0);
  return (share, H, ground, now) => { run.topped(ice, up, H, now, ground, b0, up.length); run.reduce(up, g.w, holds, s.w, s.h); run.reduce(ice, g.w, lost, s.w, s.h); for (let i = 0; i < n; i++) lost[i] *= R[i] > 0 ? Math.min(1, E[i] / R[i]) * rate : rate; run.trade(part, out, u, v, holds, mixes, s.w, s.h, s.dy, s.dx); run.shadow(q, give, part, out, lost, holds, rate, 1 / (K.wring * 86400), s.w, s.h, 4); run.refine(q, s.w, s.h, 1, share, g.w, g.h); };
}
function grow({ z, w, temp, rain, wind = null, evap = null, sw, strength, glacial = null, K = ICE, dt = 1875, often = 2, old = 10_000, span = 90_000 }) {
  const g = planetGrid(w), sg = planetGrid(sw), { h, dy } = g, n = w * h, wide = Float64Array.from(g.lat, (l) => dy * Math.cos(l)), rim = Float64Array.from({ length: h + 1 }, (_, y) => Math.max(0, Math.cos((0.5 - y / h) * Math.PI)));
  const b0 = copy(z), bed = copy(z), [gain, H, ground, size, X, Y, now, chill, thaw] = Array.from({ length: 9 }, () => blank(n)), [c, d, u] = [n, n, w].map((m) => blank(m, 'd')), [warm, white, when] = [0, 0, 0].map(() => blank(101 * 21, 'd')), all = blank(n, 'i'), live = blank(h, 'i');
  const today = wave(temp, rain, sg, g, b0, K.lapse), then = glacial ? wave(glacial.temp, glacial.rain, sg, g, b0, K.lapse) : today.map((a) => copy(a)), year = today.map((a) => copy(a));
  for (let i = 0; i < n; i++) if (glacial) for (let q = 0; q < 4; q++) then[q][i] = today[q][i] + strength * K.swing * (then[q][i] - today[q][i]); else { const q = clamp(1 - (today[0][i] + K.lapse * Math.max(0, b0[i])) / 15), far = 1 - K.inland * clamp((today[1][i] - 15) / 15); then[0][i] -= strength * (K.warm * (1 - q) + K.cool * q * far); }
  run.degrees(warm, white, when); let sea = 0, first = 0, ocean = 0; for (let i = 0; i < n; i++) if (b0[i] < 0) ocean += wide[(i / w) | 0] * dy;
  const share = blank(n).fill(1), air = wind && strength > 0 ? vapor({ g, sg, wind, rain, evap, b0, K }) : null, bare = strength > 0 && !glacial ? shelves({ g, b0, half: today[1], K }) : null;
  const edge = () => (K.shelf * Math.min(0, sea)) / -130, go = (years, cold) => { for (let k = 0; k * dt < years; k++) {
    run.footing(ground, H, bed, live, k % often ? 0 : 1, w, h, sea);
    if (k % often === 0) { if (cold) { const t = Math.min(1, ((k + 1) * dt) / K.onset); year.forEach((a, q) => run.between(a, today[q], then[q], n, t)); bare?.(year, sea, H, t * strength); run.sheets(H, size, all, w, h, wide, dy); run.glare(chill, H, now, size, n); blur(chill, g, K.near, 2); air?.(share, H, ground, now); } run.feed(gain, H, ground, b0, ...year, chill, size, share, warm, white, when, n, K.lapse, edge()); run.basal(thaw, H, ground, gain, b0, year[0], chill, n, K.lapse, K.heat); if (k) { const load = copy(H); blur(load, g, 1); run.sink(bed, b0, load, n, 1 - Math.exp((-often * dt) / K.sink)); } }
    const deep = edge(); run.creep(H, b0, deep, ground, gain, X, Y, c, d, u, thaw, live, w, h, wide, rim, dy, dt, K.soft, K.slip); const v = run.calve(H, b0, live, w, h, wide, dy, deep); if (cold) sea = Math.min(0, ((first - v) * 910) / 1028 / ocean); else first = v;
  } run.footing(ground, H, bed, live, 1, w, h, sea); };
  run.footing(ground, H, bed, live, 1, w, h, 0); run.feed(gain, H, ground, b0, ...year, chill, size, share, warm, white, when, n, K.lapse, 0); for (let i = 0; i < n; i++) if (b0[i] <= 0) gain[i] = -1; const far = distance(g, gain, 0, true); for (let i = 0; i < n; i++) if (gain[i] > 0) { H[i] = Math.min(4000, K.plastic * Math.sqrt(far[i])); bed[i] -= H[i] * (910 / 3300); }
  go(old, 0); now.set(H); const out = { w, now: copy(H), base: copy(bed), had: first / 1e9 }; if (strength > 0) go(span, 1); const cut = blank(n); if (strength > 0) run.rub(cut, H, ground, bed, thaw, w, h, wide, dy, K.slip, K.wear, K.most);
  const high = blank(n), left = blank(n); for (let i = 0; i < n; i++) { high[i] = b0[i] + H[i]; left[i] = Math.max(0, out.base[i] - bed[i]) * Math.exp(-K.since / K.sink); } return Object.assign(out, { H, high, gain, thaw, cut, left, fall: -sea, more: ((-sea * ocean * 1028) / 910) / 1e9 });
}
const widths = (g) => (g.lat ? Float32Array.from(g.lat, (l) => g.dy * Math.cos(l)) : g.dx); // true ones: the grid's own are widened near the poles
const tough = (s) => clamp(s, 0.5, 2); // (!) weak rock wears up to four times as fast as hard rock
// The ice age on the planet's middle grid. T: as in carve. ice: what frost gave. The rivers run on over the dry shelf and cut into it; the rest is handed on, to be laid on the finer grid once its rivers are there:
// {high, thick, cut, till, left}: see grind, go: the share of what is worn off land that the rivers get, sheet: where ice lay, sum: the balance in km3: worn off land and sea floor, laid on land and sea floor
export function iceAge(T, ice, salt, tell = null) {
  const { g, z, soft } = T, { w, h } = g, n = w * h, { fall } = ice, wide = widths(g), far = planetGrid(ice.w), up = (a) => finer(a, far, g); if (!(fall > 0.5)) return null;
  shift(T, fall); carve(T, { dt: 0.5, salt, last: true }); shift(T, -fall); run.whole(z, n);
  const high = up(ice.high), thick = up(ice.H), cut = up(ice.cut), left = up(ice.left), melts = up(ice.gain), sheet = blank(n, 'b'), till = blank(n), film = blank(n), some = blank(n); let mean = 0, much = 0;
  for (let i = 0; i < n; i++) if (thick[i] > 30 && high[i] > z[i]) { sheet[i] = some[i] = 1; film[i] = thick[i] * 300; } else { thick[i] = 0; cut[i] = 0; } const deeper = blank(n); run.valleys(deeper, sheet, high, z, thick, n); for (let i = 0; i < n; i++) if (sheet[i]) { const a = cut[i] * wide[(i / w) | 0]; much += a; mean += a * tough(soft[i]) * deeper[i]; } if (!much) return null;
  const show = (melt, list) => { if (tell) for (const k of list) tell({ ice: film, from: 9e5 * k, fall: fall * (1 - k * (melt ? 1 : 0.6)) }, melt); }; show(false, [0.75, 0.45, 0.2, 0]);
  const near = distance(g, some, 0.5), sum = { land: 0, floor: 0, till: 0, fan: 0 }; let room = 0, deep = 0; // weaker rock wears faster, the whole stays the same
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const a = (wide[y] * g.dy) / 1e9, out = sheet[i] ? 0 : z[i] > 0 ? (near[i] < 150_000 ? 1.5 * Math.exp(-near[i] / 40_000) : 0) : near[i] < 2e6 ? Math.exp(-near[i] / 400_000) : 0; cut[i] *= (tough(soft[i]) * much) / mean; sum[z[i] > 0 ? 'land' : 'floor'] += cut[i] * deeper[i] * a; if (z[i] > 0) { till[i] = sheet[i] ? (melts[i] < 0 ? 1 : 0) : out; room += till[i] * a; } else { till[i] = out; deep += out * a; } }
  // till under the edge that melts and moraines before it get their share of all that is worn off; the rivers take the rest of what came off the land, and what came off the sea's floor lies on it again, farther out: thinner by 1/e every (!) 400 km
  const all = sum.land + sum.floor, lay = (v, a) => (a ? Math.min(ICE.heap, v / a) : 0), onLand = lay(ICE.stay * all, room), go = 1 - (onLand * room) / (all || 1), below = lay(go * sum.floor, deep); for (let i = 0; i < n; i++) till[i] *= z[i] > 0 ? onLand : below; sum.till = onLand * room; sum.fan = below * deep; show(true, [0.3, 0.6, 1]);
  return { high, thick, cut, till, left, sheet, go, sum, fall };
}
// Lays the work of the ice on a finer grid. at: how grind finds its places. old: heights that hold the coarser part of it already. No hollow becomes sea unless the sea reaches it. Gives the heights before and the rock that is gone, in km3
export function glaciate(W, ice, m, at, A, salt, old = null, T = null) {
  const { g, z } = W, n = g.w * g.h, { cells = null, count = cells ? cells.length : n, mine = count, x0 = 0, y0 = 0, full = g.w, where = null, sw = m } = at, was = copy(z), none = blank(1, 'i'), { L, R, U, D } = steps(g); const gone = run.grind(z, cells || none, count, mine, cells ? 0 : 1, g.w, widths(g), x0, y0, full, where || blank(1), where ? 1 : 0, sw, W.pos, m, ice.high, ice.thick, ice.cut, ice.till, ice.left, old || blank(1), T ? T.silt : blank(1), T ? T.mud : blank(1), T ? 1 : 0, ice.go || 0, A, old ? 1 : 0, salt);
  const wet = new Set(), go = []; for (let c = 0; c < count; c++) { const i = cells ? cells[c] : c; if (was[i] > 0 && z[i] <= 0) wet.add(i); } const sides = (i) => { const y = (i / g.w) | 0, x = i - y * g.w; return [i + L[x], i + R[x], i + U[y], i + D[y]]; };
  for (const i of wet) if (sides(i).some((j) => z[j] < 0 && !wet.has(j))) go.push(i); for (const i of go) wet.delete(i); while (go.length) for (const j of sides(go.pop())) if (wet.has(j)) { wet.delete(j); go.push(j); } for (const i of wet) z[i] = 1; return { was, gone: (gone * g.dy) / 1e9 };
}
// Loess: how much dust fell where, 0 to 1, on the climate's grid. The rivers that left the ice laid out bare silt, and the winds of every season took it along. Nothing falls on the ice itself
export function loess(ice, z, sky, g, sg) { return aside(() => {
  const n = ice.sheet.length, bare = blank(n), iced = blank(n); for (let i = 0; i < n; i++) { iced[i] = ice.sheet[i]; if (!iced[i] && z[i] > 0 && ice.till[i] > 0) bare[i] = 1; }
  const give = coarser(bare, g, sg), under = coarser(iced, g, sg), N = give.length, all = blank(N), k = sky.u.length, X = blank(N), Y = blank(N), at = blank(2 * N, 'i'), part = blank(4 * N), keep = Math.exp(-sg.dy / ICE.dust);
  for (let q = 0; q < k; q++) { let a = copy(give), b = blank(N); run.upwind(X, Y, sky.u[q], sky.v[q], sg.w, sg.h, sg.dy, sg.dx); run.links(at, part, X, Y, sg.w, sg.h); for (let t = 0; t < 8; t++) { run.blown(b, a, give, at, part, sg.w, N, keep); [a, b] = [b, a]; } for (let i = 0; i < N; i++) all[i] += (a[i] * (1 - under[i])) / k; } return own(all);
}); }
