import { PAST, drift } from './plates.js';
import { fbm3, noise3, clamp, smooth, mix, hash } from './noise.js';
import { planetGrid, flatGrid, blur, finer, coarser, sample, soft as softly, blank, copy, borrow, giveBack, aside, flow, collect, carve, distance, steps, berm, BOOK, LOOSE, CUT, NONE, sink, shift, CLOSE } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { year, PLANTS, LAPSE, LIFT } from './climate.js';
import { iceAge, frost, cold, glaciate, loess } from './ice.js';
import { SKY } from './orbit.js';
import { shores } from './tides.js';

// Grows a planet, then a region of it in detail. The same settings give the same world. Heights are in meters, times in million years.

export const DEFAULTS = { seed: 1, land: 0.3, years: 200, plates: 12, mountains: 0.5, wet: 0.5, warm: 0.5, ice: 0.5, ...SKY }; // the sky: see orbit.js
const saltOf = (o) => (o.seed % 100_000) * 13 + 7;
const clock = () => globalThis.performance?.now() ?? Date.now();


// The sea level that leaves this share of the planet dry
function seaLevel(z, g, land) { const lo = -9000, k = 4, n = 5000, bins = new Float64Array(n), all = run.tally(z, g.w, g.h, g.lat, lo, k, bins, n); let t = 0; for (let b = n - 1; b >= 0; b--) { t += bins[b]; if (t >= land * all) return lo + b * k; } return 0; }

export const ROCKS = ['', 'Granite', 'Slate', 'Sandstone', 'Limestone', 'Shale and coal', 'Basalt', 'Andesite and ash', 'Loose sediment', 'Gneiss'];
export const ROCK = Object.fromEntries(ROCKS.map((k, i) => [k, i]));
// How easily rivers wear each rock down: the global index of Moosdorf, Cohen & von Hagke 2018, granite 1. For one rock on hills over millions of years. Shale and sandstone are one class there, andesite goes with basalt. The first is for where no rock is known
export const WEARS = Float32Array.of(1.2, 1, 1, 1.5, 1, 1.5, 1.4, 1.4, LOOSE, 1);
export const HARD = WEARS.map((e) => 1 - Math.log(e) / 1.7); // the same as 0 (soft) to 1 (hard): for ores and ice
// My of rivers: land rises out of low ground, as fast as it takes to stand where the crust floats today, the last 12.3 My as fast as the plates say.
// 25.5 My in all: chosen, not measured. The edges of Tibet rose in two steps within that time, 30 to 20 and 15 to 8 My ago. The plates wear their crust down only until then
const YEARS = { growing: 13.2, middle: 8.8, ice: 0.5, last: 3, now: 0.007 }; // now: since the sea has stood where it is (Stanley & Warne 1994), when today's deltas grew

// All the chance in a planet's crust that does not hang on its plates: rows from to to of a grid w wide. It can be worked out beforehand, and by several at once
export function fields(o, w, from = 0, to = w / 2) {
  return aside(() => { const F = Object.fromEntries(['wx', 'wy', 'wz', 'small', 'big', 'ridge', 'a', 'e'].map((k) => [k, blank(w * (to - from), 'f', false)])), { cx, sx } = around(w); run.chance(w, w / 2, from, to, saltOf(o), cx, sx, ...Object.values(F)); return own(F); });
}
const around = (w) => { const cx = new Float32Array(w), sx = new Float32Array(w); for (let x = 0; x < w; x++) { const lo = ((x + 0.5) / w) * 2 * Math.PI; cx[x] = Math.cos(lo); sx[x] = Math.sin(lo); } return { cx, sx }; };

// Work that others can do meanwhile: help(name, ...arguments) gives the result or a promise of it. TEAMS: into how many pieces the land is cut.
// It is always the same number, so that a planet doesn't hang on the computer it grew on
export const TEAMS = 12, SEAS = 3;
export const HELP = { plates: (o, size, tell) => drift({ seed: o.seed, years: o.years, count: o.plates, keep: mix(0.5, 1, o.mountains) }, Math.round(size * 0.084), tell), fields, year: (z, w, o, s, sun) => year(z, planetGrid(w), o, true, s, sun), ice: frost, basins, tides: shores, sprouts, grains };
export async function planet(settings = {}, tell = null, size = 1024, help = (name, ...a) => (name === 'basins' ? Array.from({ length: TEAMS + SEAS }, (_, k) => basins(a[0], k)) : HELP[name](...a))) {
  const o = { ...DEFAULTS, ...settings }, s = saltOf(o), times = {}; let t0 = clock(); const lap = (k) => { const t = clock(); times[k] = Math.round(t - t0); t0 = t; };
  const drifting = tell && ((ago, d, t) => tell({ what: 'plates', at: t * 0.4, ago, crust: d })); if (tell?.every) drifting.every = true; const each = (x) => { if (tell?.every) tell(x); }; // every: a film to be watched, with all its pictures
  const crust = help('plates', o, size, drifting), coming = help('fields', o, size / 2); for (const q of [crust, coming]) q?.catch?.(() => {}); await null;
  const c = await crust; lap('plates'); const F = await coming; lap('chance'); const mark = borrow(); try {

  /* the crust as heights, on a middle grid */
  const g = planetGrid(size / 2), { w, h } = g, n = w * h, [base, volc, fresh, fold, rate, thick, soft, hard, iso] = Array.from({ length: 9 }, () => blank(n)), cont = blank(n, 'b'), rock = blank(n, 'b'), past = heave(c, F, g, { base, volc, fresh, fold, rate, thick, cont }); for (const k in F) F[k] = copy(F[k]);
  const soften = blur(copy(base), g, 1, 1); for (let i = 0; i < n; i++) base[i] = mix(soften[i], base[i], smooth(500, 1500, base[i])); // sea floor and low land: without the steps between the cells of the plates. Mountains keep their fronts
  blur(fresh, g, 1, 2); blur(volc, g, 1); blur(fold, g, 1); const edge = blur(Float32Array.from(cont), g, 2, 1); for (let i = 0; i < n; i++) cont[i] = edge[i] > 0.5 ? 1 : 0;
  run.bedrock(n, base, volc, fresh, fold, cont, F.small, F.big, F.ridge, F.a, F.e, HARD, WEARS, iso, hard, soft, rock, past.cover, past.reef, past.arc);
  const sinks = bend(iso, g, base, volc, cont, past.old); let sea = seaLevel(iso, g, o.land * 1.02); for (let i = 0; i < n; i++) if (iso[i] <= sea) { iso[i] -= sinks[i]; sinks[i] = 0; } run.drown(iso, n, sea); const bare = copy(iso); lap('crust'); tell?.({ what: 'rise', at: 0.45, g, z: iso });

  /* the rough climate decides where rivers are strong. They find their ways on a coarse grid first, on land that is still low and uneven: that is what makes them branch like trees */
  const cg = planetGrid(size / 4), rg = planetGrid(size / 8), low0 = coarser(iso, g, rg), sky0 = evened(year(low0, rg, o, false), rg, low0, o), rough = supplyOf(sky0, rg, low0, spotsOn(rg, rg), o); lap('climate 1');
  const since = YEARS.middle + YEARS.ice + YEARS.last, young = copy(iso), lift = blank(n); for (let i = 0; i < n; i++) if (iso[i] > 0) { young[i] = Math.max(1, iso[i] * 0.05, iso[i] - rate[i] * since); lift[i] = (iso[i] - young[i]) / since; } // what has risen since then is still to come
  const z1 = coarser(young, g, cg), n1 = z1.length; run.whole(z1, n1); const was = copy(z1), first = { g: cg, z: z1, rate: blank(n1), soft: coarser(soft, g, cg), rain: finer(rough.rain, rg, cg), dry: finer(rough.dry, rg, cg), top: berm(z1, cg, rimOf(coarser(Float32Array.from(cont), g, cg))) }; run.lowLand(z1, first.rate, coarser(F.small, g, cg), n1, YEARS.growing, s);
  const sag = coarser(sinks, g, cg), span = YEARS.growing + since; for (let i = 0; i < n; i++) if (iso[i] > 0) lift[i] -= sinks[i] / span; for (let i = 0; i < n1; i++) if (first.rate[i] !== 0) first.rate[i] -= sag[i] / span; // troughs sink all the while, and rivers fill them
  for (let k = 0; k < 6; k++) carve(first, { dt: YEARS.growing / 6, salt: s + k, again: k % 2 > 0, last: k === 5 }), each({ what: 'rivers', at: 0.46 + k * 0.01, g: cg, z: z1 }); tell?.({ what: 'rivers', at: 0.52, g: cg, z: z1 });
  const low = seaLevel(z1, cg, o.land), next = Promise.resolve(help('year', Float32Array.from(z1, (v) => v - low), cg.w, o, 0, sky0.sun)) /* all four seasons by one helper: nearly all of the work is the same for each */; const frozen = next.then((a) => help('ice', own({ z: Float32Array.from(z1, (v) => v - low), w: cg.w, temp: a.temp, rain: a.rain, evap: a.evap, wind: { u: a.u, v: a.v }, sw: cg.w, strength: cold(o.ice) }))); for (const q of [next, frozen]) q.catch(() => {}); await null; // the weather needs no more detail than this
  const T = { g, z: finer(z1, cg, g), rate: lift, top: berm(iso, g, cont), mud: finer(first.mud, cg, g), soft, hard, rain: finer(rough.rain, rg, g), dry: finer(rough.dry, rg, g), pos: blank(n * 3) }, z = T.z, { cx, sx } = around(w); run.spots(w, h, cx, sx, g.lat, T.pos); run.blend(z, young, finer(was, cg, g), n, s);
  for (let k = 0; k < 4; k++) { carve(T, { dt: YEARS.middle / 4, salt: s + 20 + k, again: k % 2 > 0, last: k % 2 > 0 }); if (k === 1) { shift(T, -clamp(seaLevel(z, g, o.land), -200, 160)); run.whole(z, n); T.top = berm(z, g, cont); } /* where seas have silted up, others have grown */ each({ what: 'rivers', at: 0.54 + k * 0.015, g, z }); }
  sea = clamp(seaLevel(z, g, o.land), -200, 160); shift(T, -sea); run.whole(z, n); run.heal(z, T.top, w, h, 20, ...steps(g).sides); const strait = blank(n, 'b'); inland(T, s + 70, strait); T.top = berm(z, g, cont); lap('carve'); tell?.({ what: 'rivers', at: 0.6, g, z });

  /* the ice age */
  const cap = await frozen, cover = own({ w: cap.w, now: cap.now, skin: Float32Array.from(cap.now, (v, i) => v + Math.max(0, cap.base[i])) }); lap('ice, waiting'); const ice = aside(() => own(iceAge(T, cap, s + 400, tell && ((far, melt) => tell({ what: melt ? 'melt' : 'ice', at: 0.68 + (melt ? 0.08 : 0), g, z, ...far }))))), sheet = ice && ice.sheet; inland(T, s + 71, strait); lap('ice age');

  /* closer up, cut along the watersheds */
  const teams = share(z, g, s, strait), { sun, ...sky } = await next; evened(sky, cg, z1.map((v) => v - low), o); lap('climate 2'); tell?.({ what: 'plants', at: 0.8, g, z });
  const f = planetGrid(size), N = f.w * f.h, parts = await help('basins', { o, w: size, teams, sky, mid: own({ z, rate: lift, top: T.top, mud: T.mud, soft, rain: T.rain, dry: T.dry, wet: strait, rock, sheet, lean: lean(z, g, 1), cap: cover, ...(ice && { high: ice.high, thick: ice.thick, cut: ice.cut, till: ice.till, left: ice.left, go: ice.go }) }) }); lap('basins');
  const world = { kind: 'planet', g: f, settings: o, sky, sg: cg, times, more: own({ g, rock, hard, soft, volc, fold, fresh, rate, thick, bare, past, ice, cover }), tone: null }, cells = lists(teams, size), all = {}, even = own(soft); parts.forEach((p, k) => { if (p) for (const q in p) if (ArrayBuffer.isView(p[q])) { const b = p[q] instanceof Uint8Array; run[b ? 'putB' : 'putF'](all[q] ||= blank(N, b ? 'b' : 'f'), cells[k], cells[k].length, p[q]); } }); Object.assign(world, own(all)); world.book = new Float64Array(8); for (const p of parts) if (p?.book) p.book.forEach((v, q) => (world.book[q] += v)); const mouths = new Float64Array(cg.w * cg.h); for (const p of parts) if (p?.mouths) for (let q = 0; q < p.mouths.length; q += 2) mouths[p.mouths[q]] += p.mouths[q + 1];
  world.mud = new Float64Array(BOOK.length); for (const p of parts) p?.mud?.forEach((v, q) => (world.mud[q] += v)); const high = coarser(world.z, f, cg); world.mouths = offshore(mouths, cg, (i) => high[i] > 0); sky.from = { z: Float32Array.from(z1, (v) => v - low), high: Float32Array.from(high), sun: sky0.sun }; world.rivers = parts.flatMap((p) => p?.rivers || []).sort((a, b) => b.length - a.length);
  if (ice) sky.dust = loess(ice, z, sky, g, cg);
  later(world, 'pos', () => places({ kind: 'planet', g: f })); later(world, 'soft', () => own(finer(even, g, f))); later(world, 'froze', () => { if (!sheet) return null; const a = new Uint8Array(N); for (let i = 0; i < N; i++) a[i] = sheet[((i / f.w) >> 1) * w + ((i % f.w) >> 1)]; return a; }); lap('together'); times.teams = parts.map((p) => p?.ms || 0); return world;
  } finally { giveBack(mark); }
}
const later = (o, k, make) => { let v; Object.defineProperty(o, k, { get: () => (v === undefined ? (v = make()) : v), enumerable: false }); }; // only made once somebody asks
// What the plates have made, laid on a grid, with ragged edges
// bare: the sea floor and the land as they float, without the mud of a shelf. rate: how fast the land rises because its crust grows thicker, in m in a million years. thick: of the crust, in km
function heave(c, F, g, { base, volc, fresh, fold, rate, thick, cont }) {
  const { w, h } = g, n = w * h, from = blank(n, 'i'), { cx, sx } = around(w); run.lay(w, h, cx, sx, g.lat, F.wx, F.wy, F.wz, ...c.G.find, c.kind, c.thick, c.fresh, c.volc, c.fold, c.grew, volc, fresh, fold, rate, thick, cont, from);
  const a = Float32Array.from(thick, (t, i) => t * cont[i]), b = Float32Array.from(cont), N = c.kind.length; blur(a, g, 1, 1); blur(b, g, 1, 1); run.share(n, N, w, g.lat, from, cont, thick, a, b, new Float64Array(N), new Float64Array(N)); thick.set(a); run.settle(n, from, cont, thick, c.age, c.trench, c.stretch, c.since, c.laid, base); // 3 cells of 78 km are as wide as one of the plates: that makes even slopes
  return Object.fromEntries(PAST.map((k) => { const a = new Float32Array(n), b = c[k]; for (let i = 0; i < n; i++) if (cont[i]) a[i] = b[from[i]]; return [k, a]; }));
}
// Mountains lean on more than the crust right below them: the plate is stiff and bends under them (flexure of a thin elastic plate, Turcotte & Schubert). The load is what stands above the sea (base and half of volc, chosen). Its root spreads,
// so narrow ranges stand higher than they would float alone, and the ground beside them sinks: into that trough the rivers carry their mud. Lifts iso where it rises, and gives how far the other ground sinks, in m.
// How a load spreads over waves of wavenumber k is 1 / (1 + (k l)^4), l = (D / (3300 * 9.81))^(1/4), D = E T^3 / 12 / (1 - 0.25^2), E = 65 GPa. Two bell curves, 2 exp(-(k l)^2) - exp(-2 (k l)^2), come within 0.1 of it. 0.858: 2830 / 3300, see FLOAT in water.js; 5126 m: as high as crust of 70 km floats, (70 - 34) * 142.4; nothing is lifted further (70: THICKEST in plates.js)
// T, the elastic thickness: below 30 km in young plates, above 60 in those older than 1,500 My (Perez-Gussinye & Watts 2005, as others quote them)
const ELASTIC = [25, 65]; // km
function bend(iso, g, base, volc, cont, old) {
  const n = iso.length, load = blank(n), sinks = blank(n); for (let i = 0; i < n; i++) load[i] = cont[i] ? Math.max(0, base[i] + 0.5 * volc[i]) : 0;
  const spread = (T) => { const l = ((65e9 * (T * 1000) ** 3) / 11.25 / (3300 * 9.81)) ** 0.25, r = Math.max(1, Math.round(Math.sqrt((3 * l * l) / g.dy ** 2 + 0.25) - 0.5)), a = blur(copy(load), g, r, 2), b = blur(copy(a), g, r, 2); for (let i = 0; i < n; i++) a[i] = 2 * a[i] - b[i]; return a; }; // two means over 2 r + 1 cells have the variance r (r + 1) * 2 / 3, and it should be 2 l l
  const [weak, stiff] = ELASTIC.map(spread); for (let i = 0; i < n; i++) if (cont[i]) { const d = 0.858 * (load[i] - mix(weak[i], stiff[i], smooth(0.3, 0.7, old[i]))); if (d > 0) iso[i] += Math.min(d, Math.max(0, 5126 - base[i] - 0.5 * volc[i])); else sinks[i] = -d; } return sinks;
}
const rimOf = (part) => Uint8Array.from(part, (v) => (v >= 0.5 ? 1 : 0)); // cells that are mostly continent


// Seas without a way to the ocean. Deep ones and those as wide as the Mediterranean are seas of their own and stay. So does a wide one behind a low pass, which the sea has crossed whenever it stood higher, or behind a pass that its own outflow cuts through:
// by the law of the rivers (see carve) that takes long / (K * A ** 0.5), however high the pass is. A strait, one cell wide, then joins it to the ocean (wet: where). Any other is a hollow in the land, and the balance of its water decides what lies in it:
// a lake that runs over, or a salt lake. Its floor then lies just above the ocean's level, because whatever lies below is sea here
const STRAIT = { high: 50, time: 3, wide: 9e10, ocean: 2.5e12, deep: -1000 }; // m, million years, m2, m2, m (the mean depth): chosen, not measured
function inland(T, s, wet = null) { // T: as in carve, with dry
  return aside(() => {
    const { g, z } = T, { w, h } = g, n = w * h, name = blank(n, 'i'), main = run.seas(z, name, blank(n, 'i', false), w, h, g.dx, ...steps(g).sides), all = new Map(), cell = (i) => g.dx[(i / w) | 0] * g.dy;
    for (let i = 0; i < n; i++) if (name[i] && name[i] !== main) { let b = all.get(name[i]); if (!b) all.set(name[i], (b = { at: [], size: 0, low: i, sum: 0 })); b.at.push(i); b.size += cell(i); b.sum += z[i] * cell(i); if (z[i] < z[b.low]) b.low = i; } for (const [k, b] of all) if (b.size >= STRAIT.ocean || (b.size >= STRAIT.wide && b.sum / b.size < STRAIT.deep)) { all.delete(k); for (const i of b.at) name[i] = main; } if (!all.size) return 0;
    const old = copy(z); for (const b of all.values()) { const deep = z[b.low]; for (const i of b.at) z[i] = 3 - (2 * old[i]) / deep; }
    const full = flow(z, g, s), f = flow(z, g, s, null, null, T, CLOSE), give = blank(n), cut = []; for (const i of f.order) give[i] = cell(i) * T.rain[i]; const area = collect(f, give);
    for (const [k, b] of all) { if (b.size < STRAIT.wide) continue; const easy = full.fill[b.low] <= STRAIT.high, down = (easy ? full : f).down, way = []; let slow = 0, i = b.low; for (; i >= 0 && name[i] !== main; i = down[i]) if (name[i] !== k) { way.push(i); slow += Math.sqrt(cell(i) / area[i]) / CUT; } if (i >= 0 && (easy || slow <= STRAIT.time)) cut.push([b, way]); }
    for (const [b, way] of cut) { for (const i of b.at) z[i] = old[i]; for (const i of way) { z[i] = Math.min(z[i], old[i], -2); if (wet) wet[i] = 1; } } return all.size - cut.length;
  });
}
// What has to outlast the roughness of the finer grid. 1, straits: where an open sea hangs on the ocean by less than three cells, its shortest way there. 2: land without a sea next to it
function ways(z, g, wet) {
  aside(() => {
    const { w, h } = g, n = w * h, { L, R, U, D, sides } = steps(g), body = blank(n, 'b'), name = blank(n, 'i'), from = blank(n, 'i'), all = blank(n, 'i', false), near = (i, k) => { const y = (i / w) | 0, x = i - y * w, a = k < 3 ? L[x] : k < 6 ? R[x] : 0, b = k === 0 || k === 3 || k === 6 ? U[y] : k === 1 || k === 4 || k === 7 ? D[y] : 0; return i + a + b; };
    const open = blank(n); for (let i = 0; i < n; i++) { let c = z[i] <= 0 ? 1 : 0; for (let k = 0; k < 8; k++) c += z[near(i, k)] <= 0 ? 1 : 0; open[i] = c === 9 ? -1 : 1; if (c === 0) wet[i] = 2; } const main = run.seas(open, name, all, w, h, g.dx, ...sides); let m = 0; for (let i = 0; i < n; i++) if (name[i] === main) { body[i] = 1; from[i] = -1; all[m++] = i; }
    const met = new Set(); for (let q = 0; q < m; q++) { const i = all[q], b = name[i]; if (b && b !== main && !met.has(b)) { met.add(b); for (let j = i; from[j] >= 0; j = from[j]) wet[j] = 1; } for (let k = 0; k < 8; k++) { const j = near(i, k); if (!body[j] && z[j] <= 0) { body[j] = 1; from[j] = i; all[m++] = j; } } }
  });
}

/* ---------- by watersheds ---------- */

// Which of the teams works on which cell of the middle grid: whole river basins that lie near one another, about the same amount of land for each,
// with the sea at their coast. The open sea is cut into strips
function share(z, g, s, wet) { // wet: 2 for land that has to stay land at full size, 1 for cells of the sea that have to stay sea, because a river ends there or because it is a strait. Otherwise its water would stand behind the wall around the team's land
  const { w, h } = g, n = w * h, { down, order } = flow(z, g, s + 9), root = new Int32Array(n).fill(-1), all = new Map(), who = new Uint8Array(n).fill(255), { L, R, U, D } = steps(g), { cx, sx } = around(w);
  for (const i of order) { const j = down[i], r = j >= 0 && root[j] >= 0 ? root[j] : i, y = (i / w) | 0, x = i - y * w, c = Math.cos(g.lat[y]); root[i] = r; if (j >= 0 && z[j] <= 0) wet[j] = 1; let b = all.get(r); if (!b) all.set(r, (b = { r, n: 0, at: [0, 0, 0], k: 0 })); b.n++; b.at[0] += c * cx[x]; b.at[1] += Math.sin(g.lat[y]); b.at[2] += c * sx[x]; }
  ways(z, g, wet);
  for (const b of all.values()) b.at = b.at.map((v) => v / b.n);
  const cut = (list, k, first) => { // halves what there is along its longest side, again and again
    if (k === 1 || list.length < 2) { for (const b of list) b.k = first; return; } let total = 0, side = 0, most = -1; for (const b of list) total += b.n; for (let q = 0; q < 3; q++) { let m = 0, v = 0; for (const b of list) m += b.n * b.at[q]; m /= total; for (const b of list) v += b.n * (b.at[q] - m) ** 2; if (v > most) { most = v; side = q; } }
    list.sort((a, b) => a.at[side] - b.at[side] || a.r - b.r); const half = k >> 1, want = (total * half) / k; let t = 0, c = 0; while (c < list.length - 1 && t + list[c].n / 2 < want) t += list[c++].n; cut(list.slice(0, c), half, first); cut(list.slice(c), k - half, first + half);
  }; cut([...all.values()], TEAMS, 0);
  for (const i of order) who[i] = all.get(root[i]).k;
  let ring = order; for (let q = 0; q < 2; q++) { const next = []; for (const i of ring) { const y = (i / w) | 0, x = i - y * w, u = U[y], d = D[y], l = L[x], r = R[x]; for (const j of [i + l, i + r, i + u, i + d, i + u + l, i + u + r, i + d + l, i + d + r]) if (who[j] === 255) { who[j] = who[i]; next.push(j); } } ring = next; }
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (who[i] === 255) who[i] = TEAMS + Math.floor((y * SEAS) / h); return who;
}
// The cells at full size of every team
function lists(who, W) { const w = W / 2, count = new Int32Array(TEAMS + SEAS); for (const k of who) count[k] += 4; const out = Array.from(count, (n) => new Int32Array(n)), at = new Int32Array(TEAMS + SEAS); for (let y = 0; y < w; y++) for (let x = 0, a = (y >> 1) * w; x < W; x++) { const k = who[a + (x >> 1)]; out[k][at[k]++] = y * W + x; } return out; }
// The part of the planet's grid around a team's cells: {x0, y0} is its corner. It needn't start at the seam
function pane(who, k, G) {
  const m = G.w / 2, col = new Uint8Array(m); let top = m, low = -1; for (let y = 0, i = 0; y < m / 2; y++) for (let x = 0; x < m; x++, i++) if (who[i] === k) { col[x] = 1; if (y < top) top = y; low = y; } if (low < 0) return null;
  let from = 0, gap = 0; for (let x = 0; x < m; x++) if (col[x]) { let e = 1; while (e < m && !col[(x + e) % m]) e++; if (e > gap) { gap = e; from = (x + e) % m; } } // the widest gap lies outside
  const wide = m - gap + 1 + 8 < m, x0 = wide ? 2 * ((from - 4 + m) % m) : 0, w = wide ? 2 * (m - gap + 9) : G.w, y0 = 2 * Math.max(0, top - 4), h = Math.min(G.h, 2 * (low + 5)) - y0; return { w, h, x0, y0, wrap: !wide, walls: true, W: G.w, dy: G.dy, dx: G.dx.slice(y0, y0 + h), lat: G.lat.slice(y0, y0 + h) };
}
// One team's work: its cells at full size, carved by rivers, with their climate, plants and rocks. dress: what else to do with them; gives the names of what it made
export function basins(job, k, dress) { const t = clock(), out = aside(() => team(job, k, dress)); if (out) out.ms = Math.round(clock() - t); return out; }
function team(job, k, dress = () => []) {
  const { o, w: size, teams, sky, mid } = job, G = planetGrid(size), m = planetGrid(size / 2), s = saltOf(o), g = pane(teams, k, G); if (!g) return null; const { w, h, x0, y0 } = g, n = w * h, sea = k >= TEAMS, mine = blank(n, 'b'), all = blank(n, 'i'), z = blank(n), { cx, sx } = around(size), count = run.theirs(teams, k, m.w, w, h, x0, y0, mine, all);
  const cells = all.subarray(0, count), W = { kind: 'planet', g, z, settings: o, sky, sg: planetGrid(size / 4), cells, sea, lean: mid.lean, more: { g: m, rock: mid.rock } }, spot = [0, 0], half = (i) => { const y = (i / w) | 0; spot[0] = (i - y * w + x0 + 0.5) / 2 - 0.5; spot[1] = (y + y0 + 0.5) / 2 - 0.5; };
  if (sea) { run.bed(cells, count, w, x0, y0, m.w, mid.z, z); for (const i of cells) { const y = (i / w) | 0; if (z[i] > -1 && mid.wet[((y + y0) >> 1) * m.w + (((i - y * w + x0) % size) >> 1)] === 1) z[i] = -1; } Object.assign(W, weatherOf(W)); W.pos = blank(n * 3); const turn = (c) => Float32Array.from({ length: w }, (_, x) => c[(x + x0) % size]); run.spots(w, h, turn(cx), turn(sx), g.lat, W.pos); if (mid.cut) { glaciate(W, mid, m.w, { cells, count, x0, y0, full: size }, 70, s + 400); for (let c = 0; c < count; c++) z[cells[c]] = Math.min(-1, z[cells[c]]); } return gather(W, ['z', 't0', 't1', ...dress(W)]); }
  const rate = blank(n), mud = blank(n), top = blank(n), soft = blank(n), rain = blank(n), dry = blank(n), froze = blank(n, 'b'), wet = (i) => { const y = (i / w) | 0; return mid.wet[((y + y0) >> 1) * m.w + (((i - y * w + x0) % size) >> 1)]; }; W.pos = blank(n * 3); run.unfold(cells, count, w, x0, y0, size, g.lat, cx, sx, s, m.w, mid.z, mid.rate, mid.soft, mid.rain, mid.mud, mid.top, mid.sheet || NONE.b, mid.sheet ? 1 : 0, z, rate, soft, rain, mud, top, froze, W.pos);
  for (const i of cells) { half(i); dry[i] = sample(mid.dry, m, spot[0], spot[1]); const k = wet(i); if (z[i] > -1 && k === 1) z[i] = -1; else if (z[i] <= 0 && k === 2) z[i] = 3 + z[i] * 0.02; }
  const coast = rim(cells, mine, g); for (const i of coast) { half(i); let v = sample(mid.z, m, spot[0], spot[1]); if (wet(i) === 1) v = Math.min(-1, v); z[i] = v > 0 ? Math.max(1, v) : Math.min(-1, v); } // what lies next to it and is another's
  const T = { g, z, rate, mud, top, soft, rain, dry, cells, mine }; for (let q = 0; q < 2; q++) carve(T, { dt: YEARS.last / 2, salt: s + 50, again: q > 0 });
  if (mid.cut) { // what the ice has done. It lies on the land as the rivers have left it, and the rivers of today carry off what it wore down
    for (const i of coast) { const y = (i / w) | 0, x = (i - y * w + x0) % size, c = Math.cos(g.lat[y]); W.pos[i * 3] = c * cx[x]; W.pos[i * 3 + 1] = Math.sin(g.lat[y]); W.pos[i * 3 + 2] = c * sx[x]; }
    T.silt = blank(n); glaciate(W, mid, m.w, { cells: Int32Array.from([...cells, ...coast]), mine: count, x0, y0, full: size }, 70, s + 400, null, T);
  }
  carve(T, { dt: YEARS.now, salt: s + 50, again: !mid.cut, last: true, high: true, still: true }); W.area = T.area; W.mud = T.book; plug(z, g, 60); for (const i of cells) if (z[i] > -1 && wet(i) === 1) z[i] = -1; // mud doesn't close a river's mouth
  const f = level(T, froze, s); f.bed = copy(z); run.cover(z, Int32Array.from([...cells, ...coast]), count + coast.length, 0, w, x0, y0, size, NONE.f, 0, 1, mid.cap.w, mid.cap.skin, mid.cap.now); // the water finds its way below the ice
  derive(W, f); W.rock = rocks(W); for (const l of W.rivers) for (const p of l) { p[0] += x0; p[1] += y0; }
  return gather(W, ['z', 'area', 't0', 't1', 'r0', 'r1', 'rain', 'kop', 'bio', 'damp', 'lakes', 'rock', ...dress(W)]);
}
function gather(W, names) { // the team's cells one after the other, by row from the planet's seam on
  const { cells, g } = W, { w, x0, W: size } = g, m = cells.length, at = new Int32Array(m), out = { rivers: W.rivers || [], book: W.book && Array.from(W.book), mouths: W.mouths && Array.from(W.mouths).flatMap((v, i) => (v > 0 ? [i, v] : [])), mud: W.mud && Array.from(W.mud) }, seam = size - x0; // cells beyond the seam come first in their row
  for (let c = 0, q = 0; c < m; ) { const y = (cells[c] / w) | 0; let e = c, cut = c; while (e < m && cells[e] < (y + 1) * w) { if (cells[e] - y * w < seam) cut = e + 1; e++; } for (let j = cut; j < e; j++) at[q++] = cells[j]; for (let j = c; j < cut; j++) at[q++] = cells[j]; c = e; }
  for (const k of names) { const a = W[k]; run[a instanceof Uint8Array ? 'pickB' : 'pickF'](a, at, m, out[k] = new a.constructor(m)); } return out;
}
function rim(cells, mine, g) { const { w } = g, { L, R, U, D } = steps(g), out = [], seen = mine.slice(), look = (j, to) => { if (!seen[j]) { seen[j] = 1; out.push(j); to.push(j); } }; let ring = cells; for (let k = 0; k < 4; k++) { const next = []; for (let c = 0; c < ring.length; c++) { const i = ring[c], y = (i / w) | 0, x = i - y * w; look(i + L[x], next); look(i + R[x], next); look(i + U[y], next); look(i + D[y], next); } ring = next; } return out; }

/* ---------- places ---------- */

const R = 6371; // km
// Between places on the sphere and cells of a grid. vec(x, y, out): the direction of a cell. at(X, Y, Z, out): the cell in that direction; out[2] < 0 on the far side
export function frame(W) {
  const { w, h } = W.g; if (W.kind === 'planet') return {
    vec(x, y, o) { const la = (0.5 - (y + 0.5) / h) * Math.PI, lo = ((x + 0.5) / w) * 2 * Math.PI, c = Math.cos(la); o[0] = c * Math.cos(lo); o[1] = Math.sin(la); o[2] = c * Math.sin(lo); return o; },
    at(X, Y, Z, o) { let u = Math.atan2(Z, X) / (2 * Math.PI); if (u < 0) u += 1; o[0] = u * w - 0.5; o[1] = (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * h - 0.5; o[2] = 1; return o; } };
  const la = (W.lat * Math.PI) / 180, lo = (W.lon * Math.PI) / 180, sa = Math.sin(la), ca = Math.cos(la), so = Math.sin(lo), co = Math.cos(lo), k = W.width / w; // seen from straight above the middle, so that distances are true
  return {
    vec(x, y, o) { const X = (x + 0.5 - w / 2) * k, Y = (h / 2 - y - 0.5) * k, q = Math.hypot(X, Y) / R, s = q < 1e-9 ? 1 / R : Math.sin(q) / q / R, c = Math.cos(q), a = X * s, b = Y * s; o[0] = c * ca * co - a * so - b * sa * co; o[1] = c * sa + b * ca; o[2] = c * ca * so + a * co - b * sa * so; return o; },
    at(X, Y, Z, o) { const a = Z * co - X * so, b = Y * ca - (X * co + Z * so) * sa, c = Y * sa + (X * co + Z * so) * ca, s = Math.hypot(a, b), q = s < 1e-9 ? R : (Math.atan2(s, c) / s) * R; o[0] = (a * q) / k + w / 2 - 0.5; o[1] = h / 2 - 0.5 - (b * q) / k; o[2] = c; return o; } };
}
const lie = (W) => { const la = (W.lat * Math.PI) / 180, lo = (W.lon * Math.PI) / 180; return Float64Array.of(W.width / W.g.w, Math.cos(la), Math.sin(la), Math.cos(lo), Math.sin(lo)); }; // how a window lies, for the loops
const places = (W) => { const { w, h } = W.g, f = frame(W), a = new Float32Array(w * h * 3), o = [0, 0, 0]; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 3) { f.vec(x, y, o); a[i] = o[0]; a[i + 1] = o[1]; a[i + 2] = o[2]; } return a; };

/* ---------- closer and closer ---------- */

// The planet's grid is too coarse to come near. So there are windows on it, each 2.5 times as fine as the last. A window grows out of the
// coarser one around it and lies on a fixed lattice: the same place always looks the same, whichever way one came
export const WIDTHS = [0, 10_000, 4000, 1600, 640, 250]; // km
export function tile(level, lat, lon) { const width = WIDTHS[level], step = (width * 0.25) / 111.2, rows = Math.round(180 / step), j = clamp(Math.round(((lat + 90) / 180) * rows), 0, rows), la = (j / rows) * 180 - 90, n = Math.max(1, Math.round((360 * Math.cos((la * Math.PI) / 180)) / step)), i = ((Math.round((lon / 360) * n) % n) + n) % n; return { level, lat: la, lon: (i / n) * 360, width, key: `${level}/${j}/${i}` }; }
export const tileOf = (key) => { const [level, j, i] = key.split('/').map(Number), step = (WIDTHS[level] * 0.25) / 111.2, la = (j / Math.round(180 / step)) * 180 - 90, n = Math.max(1, Math.round((360 * Math.cos((la * Math.PI) / 180)) / step)); return { level, lat: la, lon: (i / n) * 360, width: WIDTHS[level], key }; };
export const above = (t) => (t.level > 1 ? tile(t.level - 1, t.lat, t.lon) : null);
export const RATIO = 0.625;

// from: the planet P or the window above. strokes: what was painted. pause: awaited now and then; it may throw to give up
// Parts of a window that several can work out at once, by rows from a to b. sprouts: its first shape, at half size. grains: what doesn't hang on the land's height
function sprouts(J, a, b) { return aside(() => { const { w, h } = J, n = w * (b - a), pos = blank(n * 3, 'f', false), F = Object.fromEntries(['z', 'soft', 'hard', 'x', 'y', 'was'].map((k) => [k, blank(n, 'f', false)])); run.lying(w, h, a, b, J.lie, pos); run.sprout(0, b - a, w, pos, ...J.how, ...Object.values(F)); return own(F); }); }
function grains(J, a, b) { return aside(() => { const { w, h } = J, n = w * (b - a), F = { pos: blank(n * 3, 'f', false), rises: blank(n, 'd', false), at: blank(n * 2, 'f', false), near: blank(n, 'd', false), under: blank(n, 'b', false), froze: blank(n, 'b') }, { pos, ...rest } = F; run.lying(w, h, a, b, J.lie, pos); run.grain(n, pos, ...J.how, ...Object.values(rest)); return own(F); }); }
const joined = (parts) => { const out = {}; for (const k in parts[0]) { const all = parts.map((p) => p[k]), a = (out[k] = blank(all.reduce((n, p) => n + p.length, 0), all[0] instanceof Uint8Array ? 'b' : all[0] instanceof Float64Array ? 'd' : 'f', false)); let at = 0; for (const p of all) { a.set(p, at); at += p.length; } } return out; };

export async function region(P, from, spec, o = {}) { const mark = borrow(); try { return await sprouted(P, from, spec, o); } finally { giveBack(mark); } } // all arrays lie in the loops' memory meanwhile, or each loop would carry them in and out
async function sprouted(P, from, spec, { strokes = [], pause = null, size = 640, help = (name, J) => [HELP[name](J, 0, J.h)] }) { // help: gives the parts of sprouts or grains
  const { level: deep, lat, lon, width } = spec, o = P.settings, s = saltOf(o) + 5000, times = {}; let t0 = clock(); const lap = (k) => { const t = clock(); times[k] = Math.round(t - t0); t0 = t; };
  const { sg, more } = P, pf = frame(from), fg = from.g, cell = fg.dy / 1000, q = cell / 39, km = width / size, part = { kind: 'region', lat, lon, width }, p = [0, 0, 0], v3 = [0, 0, 0];
  const make = (w) => flatGrid(w, Math.round(w * RATIO), (width * 1000) / w), start = make(size / 2), n0 = start.w * start.h, g = make(size), n = g.w * g.h, rise = q ** 0.62, low = Math.min(1, (width / 2500) ** 0.62), flat = from.kind === 'planet' ? 0 : 1, fromLie = flat ? lie(from) : new Float64Array(5);
  const seed = help('sprouts', { w: start.w, h: start.h, lie: lie({ ...part, g: start }), how: [s, R / (150 * q), (0.9 * cell) / R, rise, from.z, fg.w, fg.h, flat, fromLie, more.hard, more.soft, more.g.w, more.g.h, sg.w, sg.h] });
  const coming = help('grains', { w: g.w, h: g.h, lie: lie({ ...part, g }), how: [R / (1.4 * width / 160), low, s, sg.w, sg.h, saltOf(o), valleys(g), more.rock, more.g.w, more.g.h, from.froze || NONE.b, from.froze ? 1 : 0, fg.w, fg.h, flat, fromLie] }); coming.catch?.(() => {}); // the others do this while the rivers are carved here
  const { z, soft, hard, x, y, was } = joined(await seed), { rain, dry } = supplyOf(P.sky, sg, z, { x, y }, o), T = { ...part, g: start, z, soft, hard, rain, dry, drop: null };
  if (deep === 1) for (const c of cones(P)) cone(T, c);
  for (const k of strokes) if (k.r < 1.2 * cell && k.r >= 1.2 * km) for (const c of k.at) dab(T, k, c); // what was too small for the coarser grid
  run.whole(z, n0); lap('start'); await pause?.();
  /* rivers from outside: where a river of the coarser grid crosses the edge */
  const mf = frame(T), inflow = new Map(), cellOf = (a) => a[1] * fg.w + (((a[0] % fg.w) + fg.w) % fg.w), inside = (a) => { pf.vec(a[0], a[1], v3); mf.at(v3[0], v3[1], v3[2], p); return p[2] > 0.2 && p[0] >= 0 && p[1] >= 0 && p[0] < start.w && p[1] < start.h ? [p[0] / start.w, p[1] / start.h] : null; };
  for (const line of from.rivers) { let last = inside(line[0]); for (let e = 1; e < line.length; e++) { const to = inside(line[e]); if (to && !last) inflow.set(cellOf(line[e]), { x: to[0], y: to[1], area: from.area[cellOf(line[e - 1])], water: line[e - 1][2] }); last = to; } }
  const doors = (g, zz) => { const l = []; for (const d of inflow.values()) { const x = clamp(Math.round(d.x * g.w), 0, g.w - 1), y = clamp(Math.round(d.y * g.h), 0, g.h - 1), e = [[x, 0, y], [g.w - 1 - x, 1, y], [y, 2, x], [g.h - 1 - y, 3, x]].sort((a, b) => a[0] - b[0])[0]; let best = -1; for (let t = -10; t <= 10; t++) { const c = e[2] + t, X = e[1] === 0 ? 2 : e[1] === 1 ? g.w - 3 : c, Y = e[1] === 2 ? 2 : e[1] === 3 ? g.h - 3 : c; if (X < 1 || Y < 1 || X > g.w - 2 || Y > g.h - 2) continue; const i = Y * g.w + X; if (zz[i] > 0 && (best < 0 || zz[i] < zz[best])) best = i; } if (best >= 0) l.push([best, d]); } return l; };
  T.inflow = doors(start, z).map(([i, d]) => [i, d.area]); const first = deep === 1 ? 9 : 6;
  /* the land as a whole stays as high as the coarser grid has it */
  const keep = (g, zz, to) => { const d = blank(zz.length), on = blank(zz.length); for (let i = 0; i < d.length; i++) if (zz[i] > 0 && to[i] > 0) { d[i] = to[i] - zz[i]; on[i] = 1; } const r = Math.max(1, Math.round((1.6 * fg.dy) / g.dy)); blur(d, g, r, 2); blur(on, g, r, 2); for (let i = 0; i < d.length; i++) if (zz[i] > 0) zz[i] = Math.max(1, zz[i] + d[i] / Math.max(0.25, on[i])); };
  for (let k = 0; k < first; k++) { carve(T, { dt: 0.8 * rise ** 0.5, salt: s + k, last: k === first - 1, still: true }); if (k % 3 === 2) { keep(start, z, was); await pause?.(); } }
  lap('carve 1');
  const { pos, rises, at: where, near, under, froze: icy } = joined(await coming), F = { ...part, g, z: finer(z, start, g), soft: finer(soft, start, g), hard: finer(hard, start, g), rain: finer(rain, start, g), dry: finer(dry, start, g), drop: null, pos }; run.roughen(n, rises, F.z); run.whole(F.z, n);
  F.inflow = doors(g, F.z).map(([i, d]) => [i, d.area]); lap('finer'); await pause?.();
  const held = finer(was, start, g); for (let k = 0; k < 4; k++) { carve(F, { dt: 0.3 * rise ** 0.5, salt: s + 50 + k, last: k === 3, still: true }); if (k % 2) { keep(g, F.z, held); await pause?.(); } } lap('carve 2');
  const froze = from.froze ? own(icy) : null;
  if (more.ice) { glaciate(F, more.ice, more.g.w, { where, sw: sg.w }, R / (0.9 * cell), s + 400 + deep, finer(was, start, g)); lap('ice age'); await pause?.(); }
  level(F, froze, s); carve(F, { dt: YEARS.now, salt: s + 60, last: true, high: true, still: true }); plug(F.z, g, 200); const f = flow(F.z, g, s + 1); f.bed = copy(F.z); if (more.cover) run.cover(F.z, NONE.i, n, 1, g.w, 0, 0, g.w, where, 1, sg.w, more.cover.w, more.cover.skin, more.cover.now);
  const world = { ...part, level: deep, key: spec.key, g, z: F.z, soft: F.soft, hard: F.hard, settings: o, sky: P.sky, sg, at: where, pos, inflow: doors(g, F.z), froze, area: F.area, more, times }; lap('level'); soak(world, f, { near, under }); keepAll(world); lap('derive'); return world;
}

/* ---------- painting ---------- */

// One touch of the brush. k: {kind, r (km), f (strength), seed}, c: the direction of its middle. Gives back the part of the grid it changed
export function dab(W, k, c) {
  const { g, z, iso } = W, { w, h, wrap } = g, fr = W.frame || (W.frame = frame(W)), p = fr.at(c[0], c[1], c[2], [0, 0, 0]), o = [0, 0, 0]; if (p[2] < 0.2) return null;
  const ry = (k.r * 1000) / g.dy, y0 = Math.max(0, Math.floor(p[1] - ry)), y1 = Math.min(h - 1, Math.ceil(p[1] + ry)); if (y1 < y0) return null; const rx = Math.min(w / 2 - 1, (k.r * 1000) / Math.min(g.dx[y0], g.dx[y1])), x0 = Math.floor(p[0] - rx), x1 = Math.ceil(p[0] + rx); if (!wrap && (x1 < 0 || x0 >= w)) return null;
  const old = k.kind === 'even' ? z.slice() : z, Q = (R / k.r) * 1.7, at = (x, y) => clamp(y, 0, h - 1) * w + (wrap ? (x + w) % w : clamp(x, 0, w - 1));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!wrap && (x < 0 || x >= w)) continue; const d = Math.hypot((x - p[0]) * g.dx[y], (y - p[1]) * g.dy) / 1000 / k.r; if (d >= 1) continue; const i = at(x, y), e = k.f * (1 - d * d) ** 2, was = z[i];
    if (k.kind === 'up') z[i] += e * (was < 0 ? Math.max(40, -was * 0.45) : 110);
    if (k.kind === 'down') z[i] -= e * (was > 0 ? Math.max(25, was * 0.3) : 60);
    if (k.kind === 'peaks') { fr.vec(x, y, o); const top = (900 + 2900 * k.f) * Math.min(1, (k.r / 60) ** 0.5), ridge = Math.max(0, 1 - Math.abs(fbm3(o[0] * Q, o[1] * Q, o[2] * Q, k.seed, 4)) * 3), to = top * (0.3 + 0.7 * ridge) * (1 - d * d); if (to > was) z[i] += (to - was) * 0.4 * (1 - d); }
    if (k.kind === 'even') { let t = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) t += old[at(x + a, y + b)]; z[i] += (t / 25 - was) * Math.min(1, e * 1.6); }
    if (iso) iso[i] += z[i] - was;
  }
  return [x0, y0, x1 + 1, y1 + 1];
}

// Shallow hollows that no ice has made have long been filled with mud, unless no river ever leaves them
function level(T, froze, s) { const f = flow(T.z, T.g, s + 77, T.cells, T.dry ? T.flow : null, T.dry ? T : null, 2); run.mudUp(T.z, f.fill, f.order, f.order.length, froze || NONE.b, froze ? 1 : 0); return f; }
// Pits below the sea's level that have no way to the sea are land, unless they are as big as a sea of their own
const plug = (z, g, most) => aside(() => run.plug(z, blank(z.length, 'b'), blank(z.length, 'i', false), g.w, g.h, g.wrap ? 1 : 0, ...steps(g).sides, most));
// More rain and rivers on a world that is there already, painted or grown, for some million years. Nothing rises but a little of the hills
export function weather(W, years = 3, tell = null) {
  const { g } = W, n = W.z.length, turns = Math.max(3, Math.round(years / 0.7)); return aside(() => {
    const z = copy(W.z), T = { g, z, soft: copy(W.soft), ...(W.dries ? { rain: W.give.map((v) => Math.max(0.01, v / 300)), dry: W.dries.map((v) => v / 300) } : supplyOf(W.sky, W.sg, z, W.at ? { x: Float32Array.from({ length: n }, (_, i) => W.at[i * 2]), y: Float32Array.from({ length: n }, (_, i) => W.at[i * 2 + 1]) } : spotsOn(g, W.sg), W.settings)), inflow: W.inflow?.map(([i, d]) => [i, d.area]) }; run.whole(z, n); for (let i = 0; i < n; i++) if (z[i] <= 0) T.rain[i] = 0.8;
    for (let k = 0; k < turns; k++) { carve(T, { dt: years / turns, salt: k + Math.round(years * 7), last: k === turns - 1, high: k === turns - 1 }); tell?.({ what: 'rivers', at: (k + 1) / (turns + 1), g, z }); } W.z.set(z); W.area = own(T.area); return W;
  });
}
// After painting: new mountains mean new winds and rain, on a planet. Its sky was worked out before the last rivers and the ice (sky.from), so only what has changed since is added to those heights. Otherwise the first stroke would change the climate everywhere
export function settle(W) {
  if (W.kind === 'planet') { const { from, dust } = W.sky || {}, z = own(coarser(W.z, W.g, W.sg)), high = from ? z.map((v, i) => from.z[i] + v - from.high[i]) : z; W.sky = Object.assign(aside(() => evened(year(high, W.sg, W.settings, true, 0, from?.sun), W.sg, high, W.settings)), from && { from }, dust && { dust }); } return aside(() => keepAll(soak(W)));
}
const MADE = ['z', 'soft', 'hard', 'at', 'pos', 'area', 't0', 't1', 'r0', 'r1', 'rain', 'give', 'dries', 'pits', 'kop', 'bio', 'damp', 'water', 'down', 'order', 'fill', 'lakes', 'rock'], keepAll = (W) => { for (const k of MADE) { const a = Object.getOwnPropertyDescriptor(W, k)?.value; if (a) W[k] = own(a); } return W; }; // out of the loops' memory, which is used again
function soak(W, f = null, known = null) { // climate, plants, rivers, and the mud that lies along them
  derive(W, f, known); const { g } = W; if (W.mouths) { const high = coarser(W.z, g, W.sg); W.mouths = offshore(W.mouths, W.sg, (i) => high[i] > 0); } const give = blank(W.z.length);
  for (const i of W.order) give[i] = ((g.dx[(i / g.w) | 0] * g.dy) / 1e6) * Math.max(0.01, W.give[i] / 300); if (W.inflow) for (const [i, d] of W.inflow) give[i] += d.area; W.area = collect(W, give); W.rock = rocks(W, known); return W;
}

// Single volcanoes where the plates make them: a cone with a crater. They are young, so rivers have hardly cut them yet
function volcanoes(P, s) {
  const { more, g } = P, m = more.g, out = [], f = frame(P), o = [0, 0, 0]; for (let y = 0; y < m.h; y++) { const step = Math.max(1, Math.round(m.dy / m.dx[y])); for (let x = 0; x < m.w; x += step) {
    const i = y * m.w + x, e = hash(x, y, s + 2); if (more.volc[i] < 700 || e > 0.45) continue; const X = (x + step * hash(x, y, s)) * (g.w / m.w), Y = (y + hash(x, y, s + 1)) * (g.h / m.h), v = sample(P.z, g, X, Y), high = 700 + 3300 * hash(x, y, s + 3) ** 2; if (v < -900 || (v + high < 300 && e > 0.2)) continue; f.vec(X, Y, o); out.push({ at: [...o], high }); } } return out;
}
export const cones = (P) => P.cones || (P.cones = volcanoes(P, saltOf(P.settings) + 5000)); // where they stand is settled before anybody paints
function cone(W, { at, high }) {
  const { g, z } = W, p = (W.frame || (W.frame = frame(W))).at(...at, [0, 0, 0]), r = ((7 + high / 210) * 1000) / g.dy, q = Math.ceil(r * 2); if (p[2] < 0.2 || p[0] < -q || p[1] < -q || p[0] > g.w + q || p[1] > g.h + q) return;
  for (let y = Math.max(0, Math.floor(p[1] - q)); y <= Math.min(g.h - 1, p[1] + q); y++) for (let x = Math.max(0, Math.floor(p[0] - q)); x <= Math.min(g.w - 1, p[0] + q); x++) { const d = Math.hypot(x - p[0], y - p[1]) / r, up = high * Math.max(0, (Math.exp(-d * 2.4) - 0.022) / 0.978) * (d < 0.07 ? 0.82 : 1), i = y * g.w + x; z[i] += up; }
}

const spotsOn = (g, sg) => { const n = g.w * g.h, x = new Float32Array(n), y = new Float32Array(n), kx = sg.w / g.w, ky = sg.h / g.h; for (let q = 0, i = 0; q < g.h; q++) for (let p = 0; p < g.w; p++, i++) { x[i] = (p + 0.5) * kx - 0.5; y[i] = (q + 0.5) * ky - 0.5; } return { x, y }; }; // where the cells of one grid lie on another
const flat = (slope, g) => slope * (39_000 / g.dy) ** 0.6; // what counts as flat, in m a meter: between cells of 39 km it is this, closer up the same ground is rougher
// The rock under each cell. Rivers cover it with mud where they have been wide and slow
function rocks(W, known = null) { const { g, z, more, area, cells } = W, out = blank(z.length, 'b'); run.stone(cells || NONE.i, cells ? cells.length : z.length, cells ? 0 : 1, out, z, W.down, area, 60_000 * (g.dy / 39_000), flat(0.0007, g), g.dy, W.pos || places(W), saltOf(W.settings), W.kind === 'planet' ? 2 : 4, more.rock, more.g.w, more.g.h, known ? known.under : NONE.b, known ? 1 : 0); return out; }

// Water, climate and land types for heights, grown or painted. world.where(i): the place on the planet's climate grid, for a region
// Warmth, rain and climate of every cell
function lean(z, g, soft) { // how the ground slopes in the large: more rain falls on the side the wind comes from
  const H = blank(z.length, 'f', false), east = blank(z.length), north = blank(z.length); run.above(H, z, z.length, 0); blur(H, g, Math.max(1, Math.round(24_000 / g.dy)), soft); run.lean(H, east, north, g.w, g.h, g.dy, g.dx, ...steps(g).sides); return { east, north };
}
// The sun above the air, for thirst in loops.js: two waves of 12 months (cosine and sine of a year, cosine of half a year), then for each row what a degree of warmth dries up in each month, mm: radiation over the heat that makes vapor
// (2.45 MJ a kg) and over 100 (Oudin et al. 2005). light: daily mean W/m2 above the air, 12 parts of the year (the first from the northern winter solstice on) times h rows; without it the Earth's own orbit (Allen et al. 1998, eq. 21 to 25,
// 0.082 MJ a m2 and minute) with some tilt
const SUNNY = new Map(), HEAT = (86_400 * 30.4375) / 2.45e6 / 100;
export function sunshine(h, tilt = 23.4, light = null) {
  const key = light || h + ' ' + tilt; if (!SUNNY.has(key)) { if (SUNNY.size > 24) SUNNY.clear(); SUNNY.set(key, Float32Array.from({ length: h * 12 + 36 }, (_, k) => {
    if (k < 36) return k < 12 ? Math.cos((k * Math.PI) / 6) : k < 24 ? Math.sin(((k - 12) * Math.PI) / 6) : Math.cos((k * Math.PI) / 3); const row = ((k / 12) | 0) - 3, q = k % 12; if (light) return light[q * h + row] * HEAT;
    const la = (0.5 - (row + 0.5) / h) * Math.PI, t = (2 * Math.PI * (15 + 30.4375 * q)) / 365, tip = Math.asin(Math.sin((tilt * Math.PI) / 180) * Math.sin(t - 1.39)), set = Math.acos(clamp(-Math.tan(la) * Math.tan(tip), -1, 1));
    return ((1440 / Math.PI) * 0.082 * (1 + 0.033 * Math.cos(t)) * (set * Math.sin(la) * Math.sin(tip) + Math.cos(la) * Math.cos(tip) * Math.sin(set)) * 30.4375) / 2.45 / 100;
  })); } return SUNNY.get(key);
}
const netOf = (sky) => [...(sky.net || [NONE.f, NONE.f, NONE.f, NONE.f]), sky.net ? 1 : 0]; // the net radiation in January, July, April and October, if the climate knows it
// Rivers get what the air leaves. The climate knows how much goes back from the land of each of its cells, season by season, with what the ground has kept. So the yearly curve (spent in loops.js) only spreads that within a cell, by height and local rain: keep is how much more or less than the curve says goes back
const evenOf = (sky) => (sky.keep ? [sky.keep, 1] : [NONE.f, 0]);
export function evened(sky, sg, z, o) { // z: heights on the climate's grid
  const n = z.length, { rain, dry } = supplyOf(sky, sg, z, spotsOn(sg, sg), o), keep = new Float32Array(n).fill(1); for (let i = 0; i < n; i++) { let fall = 0, back = 0; for (let k = 0; k < 4; k++) { fall += sky.rain[k][i] * 3; back += sky.taken[k][i] * 3; } const curve = fall - rain[i] * 300; if (z[i] > 0 && curve > 1) keep[i] = clamp(back / curve, 0.5, 2); } sky.keep = own(keep); return sky;
}
// Runoff and the thirst of lakes for carve, see supply in loops.js. x, y: where the cells of z are on the climate's grid.
export function supplyOf(sky, sg, z, { x, y }, o) { const rain = blank(z.length, 'f', false), dry = blank(z.length, 'f', false); run.supply(z.length, x, y, z, sg.w, sg.h, ...sky.temp, ...sky.rain, ...evenOf(sky), ...netOf(sky), sunshine(sg.h, o.tilt, sky.light), LAPSE, rain, dry); return { rain, dry }; }
const NO_D = new Float64Array(1), valleys = (g) => clamp(Math.round(Math.log2(350_000 / g.dy)), 3, 8); // how fine the rain differs
function weatherOf(W, known = null) {
  const { g, z, sky, sg, cells } = W, n = z.length, full = g.W || g.w, big = W.kind === 'planet', G = big ? W.more.g : g, { east, north } = W.lean || lean(big ? coarser(z, g, G) : z, G, big ? 1 : 3), out = Object.fromEntries(['t0', 't1', 'r0', 'r1', 'rain', 'kop', 'damp', 'give', 'dries'].map((k) => [k, blank(n, k === 'kop' ? 'b' : 'f')]));
  run.weather(cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1, g.w, g.x0 || 0, g.y0 || 0, full, W.at || NONE.f, W.at ? 1 : 0, z, W.pos || NONE.f, saltOf(W.settings), valleys(g), sg.w, sg.h, LAPSE, LIFT, ...sky.temp, ...sky.rain, ...sky.u, ...sky.v, sky.slope.east, sky.slope.north, ...evenOf(sky), ...netOf(sky), sunshine(sg.h, W.settings.tilt, sky.light), G.w, G.h, G.wrap ? 1 : 0, east, north, known ? known.near : NO_D, known ? 1 : 0, ...Object.values(out)); return out;
}
export function derive(W, f = null, known = null) { // f: which way the water runs, if that is known. known: of a window's grains
  const { g, z, settings: o, cells } = W, n = z.length, s = saltOf(o), some = [cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1], { t0, t1, r0, r1, rain, kop, damp, give, dries } = weatherOf(W, known), bio = blank(n, 'b'), water = blank(n), lakes = blank(n, 'b'), { sides } = steps(g); // water: m3 a second
  const { sg } = W, book = new Float64Array(8); f ||= flow(z, g, s + 1, cells); f.pits ||= blank(n); const bed = f.bed || z; // bed: the ground below the ice
  for (let k = 0; ; k++) { water.fill(0); if (W.inflow) for (const [i, a] of W.inflow) water[i] += a.water; if (!sink(f, g, bed, { water, give, dries, damp, book }) || k === CLOSE) break; f = flow(bed, g, f.salt, cells, f); } // which hollows stay closed in the climate as it is now
  run.lakes(lakes, blank(n, 'b'), blank(n, 'i', false), f.fill, z, ...some, g.w, ...sides); run.shrink(lakes, blank(n), blank(n, 'i', false), f.pits, water, dries, damp, f.fill, z, f.down, f.order, f.order.length, g.w, g.dy, g.dx); book[6] = run.total(rain, f.order, f.order.length, g.w, g.dy, g.dx); if (W.inflow) for (const [, a] of W.inflow) book[7] += a.water; const mouths = W.kind === 'planet' ? arrive(z, water, g, sg, new Float64Array(sg.w * sg.h)) : null; for (let i = 0; i < n; i++) if (kop[i] === 27) lakes[i] = 0; // where no month thaws there is no open water
  run.plants(...some, bio, PLANTS, z, f.down, lakes, kop, damp, t0, t1, rain, water, g.dy, flat(0.0003, g)); Object.assign(W, { t0, t1, r0, r1, rain, kop, bio, damp, give, dries, book, mouths, water, pits: f.pits, down: f.down, order: f.order, fill: f.fill, lakes, tone: null, soil: null, wood: null }); W.rivers = trace(W); return W;
}
// The water that rivers bring to the sea, m3 a second, summed onto the climate's grid C. water: as drain leaves it. Adds to out. x0, y0: the corner of a part of the planet
function arrive(z, water, g, C, out) { const { w, h } = g, k = C.w / (g.W || w); for (let y = 0, i = 0; y < h; y++) { const o = (((y + (g.y0 || 0)) * k) | 0) * C.w; for (let x = 0; x < w; x++, i++) if (z[i] <= 0 && water[i] > 0) out[o + ((((x + (g.x0 || 0)) % (g.W || w)) * k) | 0)] += water[i]; } return out; }
// A mouth can lie in a cell of that grid that is land on the whole: its water goes to the nearest cell of the sea. dry(i): whether cell i is land
export function offshore(mouths, C, dry) {
  const { w, h } = C, out = new Float64Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if (!mouths[i]) continue; let to = i; if (dry(i)) { let best = Infinity; for (let r = 1; r < 12 && best === Infinity; r++) for (let b = Math.max(-r, -y); b <= Math.min(r, h - 1 - y); b++) for (let a = -r; a <= r; a++) { const j = (y + b) * w + ((x + a + w) % w), d = (a * C.dx[y]) ** 2 + (b * C.dy) ** 2; if (d < best && !dry(j)) { best = d; to = j; } } } out[to] += mouths[i];
  } return Float32Array.from(out);
}
// Where a year's rain goes, km3, from W.book (see drain in loops.js). wrong: what is missing, as a share of the rain
export function ledger({ book: b }) { const k = 31_557_600 / 1e9, [all, way, over, closed, sea, edge, rain, inflow] = Array.from(b, (v) => v * k), runoff = all - inflow; return { rain, air: rain - runoff, runoff, inflow, sea, edge, lakes: over, closed, rivers: way, wrong: (all - sea - edge - over - closed - way) / (rain + inflow) }; }
// Rivers as lines from the spring to the mouth, or to where a lake or the desert ends them: [[[x, y, water], ...]], the longest first
function trace({ g, z, water, down, order }, least = 0) {
  const { w } = g, n = z.length, fed = blank(n, 'b'), seen = blank(n, 'b'), heads = [], out = [], min = least || (g.dy / 39_000) ** 1.1 * 420; for (const i of order) if (water[i] > min && down[i] >= 0) fed[down[i]] = 1; for (const i of order) if (water[i] > min && !fed[i]) heads.push(i); heads.sort((a, b) => a - b);
  const long = new Map(heads.map((i) => { let k = 0; for (let j = i; j >= 0 && z[j] > 0; j = down[j]) k++; return [i, k]; })); heads.sort((a, b) => long.get(b) - long.get(a));
  for (let i of heads) { const line = []; let last = null; for (;;) { let x = i % w; if (last !== null && g.wrap) x += Math.round((last - x) / w) * w; line.push([x, (i / w) | 0, water[i]]); last = x; if (seen[i] || z[i] <= 0 || down[i] < 0 || (z[down[i]] > 0 && water[down[i]] < min * 0.3)) break; seen[i] = 1; i = down[i]; } if (line.length > 3) out.push(line); } return out;
}
