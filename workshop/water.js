import { hash, clamp } from './noise.js';
import { run } from './loops.js';
import { blank, copy, borrow, giveBack, aside } from './swift.js';

// What water does to land, on a grid that may close on itself (a planet) or not (a region).
// Grid: {w, h, wrap, dy (m), dx (m, for each row), lat (radians, for each row or each cell)}

export function planetGrid(w) { const h = w / 2, dy = 20_015_000 / h, dx = new Float32Array(h), lat = new Float32Array(h); for (let y = 0; y < h; y++) { lat[y] = (0.5 - (y + 0.5) / h) * Math.PI; dx[y] = dy * Math.max(0.12, Math.cos(lat[y])); } return { w, h, wrap: true, dy, dx, lat }; }
export function flatGrid(w, h, dx) { return { w, h, wrap: false, dy: dx, dx: new Float32Array(h).fill(dx) }; }
// The steps to the eight neighbors; 0 where there is none
export function steps(g) {
  if (g.steps) return g.steps; const { w, h, wrap } = g, L = new Int32Array(w).fill(-1), R = new Int32Array(w).fill(1), U = new Int32Array(h).fill(-w), D = new Int32Array(h).fill(w);
  L[0] = wrap ? w - 1 : 0; R[w - 1] = wrap ? 1 - w : 0; U[0] = 0; D[h - 1] = 0; const far = Float32Array.from(g.dx, (x) => Math.hypot(x, g.dy)); return (g.steps = { L, R, U, D, far, sides: [L, R, U, D] });
}
export const NONE = { f: new Float32Array(1), i: new Int32Array(1), b: new Uint8Array(1) }; // for a loop that won't look at it
export function blur(a, g, r, turns = 1) { return aside(() => { run.smear(a, blank(a.length, 'f', false), blank(g.w, 'd', false), g.w, g.h, g.wrap ? 1 : 0, r, turns, g.dy, g.dx); return a; }); } // r cells each way; wider near the poles of a planet
export function sample(a, g, x, y) { // between cells; x, y count from the middle of the first cell
  const { w, h } = g; y = clamp(y, 0, h - 1.0001); if (g.wrap) { if (x < 0) x += w; else if (x >= w) x -= w; } else x = clamp(x, 0, w - 1.0001);
  const i = x | 0, j = y | 0, f = x - i, k = y - j, I = i + 1 === w ? 0 : i + 1, o = j * w, p = o + w; return (a[o + i] * (1 - f) + a[o + I] * f) * (1 - k) + (a[p + i] * (1 - f) + a[p + I] * f) * k;
}
export function soft(a, g, x, y) { // like sample, but without creases (quadratic spline)
  const { w, h } = g, i = Math.round(x), j = Math.round(y), f = x - i, k = y - j, X = [0.5 * (0.5 - f) ** 2, 0.75 - f * f, 0.5 * (0.5 + f) ** 2], Y0 = 0.5 * (0.5 - k) ** 2, Y1 = 0.75 - k * k, Y2 = 0.5 * (0.5 + k) ** 2, r0 = clamp(j - 1, 0, h - 1) * w, r1 = clamp(j, 0, h - 1) * w, r2 = clamp(j + 1, 0, h - 1) * w; let t = 0;
  for (let q = 0; q < 3; q++) { let c = i - 1 + q; c = g.wrap ? (c + w) % w : clamp(c, 0, w - 1); t += X[q] * (a[r0 + c] * Y0 + a[r1 + c] * Y1 + a[r2 + c] * Y2); } return t;
}
export function finer(a, g, G) { const b = blank(G.w * G.h, 'f', false); run.refine(a, g.w, g.h, g.wrap ? 1 : 0, b, G.w, G.h); return b; }
export function coarser(a, g, G) { const b = blank(G.w * G.h, 'f', false); run.reduce(a, g.w, b, G.w, G.h); return b; }

const ODDS = Float32Array.from({ length: 4096 }, (_, i) => 0.62 + 0.76 * hash(i, 11, 3)), MOST = 24_000; // cells wait in buckets of half a meter: quicker than sorting them. These reach up to 12 km; a brush can build higher
// Which way water runs. fill: the surface with every hollow filled to its brim (Barnes et al. 2014). down: the next cell, -1 off the map.
// order: land cells, each after the one it runs into. A little chance keeps rivers from running in straight lines.
// cells: only these, as if walls stood around them; cut along watersheds, a planet can be worked on by several at once. old: arrays to use again
// T: {rain, dry, inflow} in 300 mm a year. With it, hollows that the sun keeps below their brim stay closed: water runs to their lowest place, and there down is -1 and pits above 0 (the height of the brim).
// Which hollows these are is known from the last time (old); what has changed since counts from the next time on, or after up to so many turns
export function flow(z, g, salt = 0, cells = null, old = null, T = null, turns = 1) {
  const { w, h } = g, n = w * h, { sides, far } = steps(g), fill = old?.fill || blank(n, 'f', false), down = old?.down || blank(n, 'i', false), all = old?.all || blank(n, 'i', false), pits = old?.pits || (T ? blank(n) : null), most = Math.max(MOST, Math.ceil(run.highest(z, n) * 2) + 1); let turned = old?.fresh || 0, next = 0; if (T) for (let i = 0; i < n; i++) if (pits[i] !== 0 && pits[i] <= z[i]) { if (pits[i] > 0) turned++; pits[i] = 0; } /* full of mud: it runs over */
  let m = 0; const pour = () => { fill.set(z); m = aside(() => run.flood(z, fill, down, blank(n, 'b', false), blank(n, 'i', false), blank(n, 'i', false), all, blank(most, 'i', false), most, cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1, w, h, g.wrap || g.walls ? 0 : 1, g.dy, far, ...sides, ODDS, salt, new Int32Array(16), pits || NONE.f, pits ? 1 : 0)); }; pour();
  for (let k = 0; T && k < turns; k++) { const fresh = aside(() => { const water = blank(n); if (T.inflow) for (const [i, a] of T.inflow) water[i] += (a * 300_000) / 31_557_600; return sink({ fill, down, order: all.subarray(0, m), pits }, g, z, { water, give: T.rain, dries: T.dry, unit: 300 }); }); next = fresh; if (!fresh || turns === 1) break; pour(); turned += fresh; next = 0; }
  return { fill, down, all, pits, salt, fresh: next, turned, order: all.subarray(0, m) };
}
export const CLOSE = 3; // how often it looks for closed hollows within closed hollows, at most
// The water of the rivers, see drain in loops.js. Gives how many hollows turn out to be closed that weren't known to be
export const sink = (f, g, z, { water, give, dries, damp = null, unit = 1, book = new Float64Array(6) }) => aside(() => run.drain(water, blank(z.length, 'f', false), blank(z.length, 'f', false), blank(z.length, 'f', false), blank(z.length, 'i', false), blank(z.length, 'i', false), f.pits, book, give, dries, damp || NONE.f, unit, damp ? 1 : 0, f.fill, z, f.down, f.order, f.order.length, g.w, g.dy, g.dx, steps(g).far));
// Sums what each cell gives, down the rivers
export function collect({ down, order }, give) { const f = copy(give); run.along(f, down, order, order.length); return f; }

// The place for mud on the drowned rim of the continents (cont), for carve
export function berm(z, g, cont) { const n = z.length, near = distance(g, z, 0), off = blank(n, 'f', false), top = blank(n), { far, sides } = steps(g); for (let i = 0; i < n; i++) off[i] = cont[i] || z[i] > 0 ? 1e9 : 0; run.offing(off, z, g.w, g.h, 3, g.dy, g.dx, far, ...sides); run.berm(top, near, off, cont, n, EDGE, WIDEST); return top; }
// Lifts or lowers all of it, with the brims of the closed hollows that flow remembers
export function shift(T, by) { run.add(T.z, T.z.length, by); const p = T.flow?.pits; if (p) for (let i = 0; i < p.length; i++) if (p[i] > 0) p[i] += by; }
// Some million years of rivers. They cut into the land (stream power law), lay mud down where they are slow (Yuan et al. 2019) and fill the sea at their mouths; the crust rises or sinks as weight goes or comes.
// One K for every grid and for the ice age. CUT: in 1e-6 a year for granite and a runoff of 300 mm, calibrated on the real Earth: on its heights at 39 km, with the runoff of our climate, rivers take off 23 Gt a year (Willenbring et al. 2014, a discussion paper whose review was never finished); other studies use 0.01 to 10 (Ruetenik et al. 2023).
// The root of the area makes the relief the same on coarse and fine grids (Kwang & Parker 2017), and rivers' profiles on Earth fit it: median 0.425, half of them between 0.225 and 0.575 (Gailleton et al. 2021)
export const CUT = 0.32, STEEP = 1; // STEEP: 1, or 2: wear with the square of the slope
export const LOOSE = 3.2; // mud wears that much faster than granite (Moosdorf et al. 2018)
const SETTLE = 0.9; // of what a river would carry from its own cell; above 0.4 for two of three rivers (Guerit et al. 2019)
const FLOAT = 2830 / 3300; // of what is worn off, the crust (Christensen & Mooney 1995) gives back by floating up on the mantle
const STIFF = 40_800; // m: the crust bends over such a width, as the root of a variance. Half of a load 218 km wide is carried: 20 km of elastic crust, 65 GPa (as gFlex, Wickert 2016)
const REACH = 1_500_000; // m: how far along the coast waves and currents take mud: from the Amazon to the Orinoco (Anthony et al. 2010)
export const EDGE = 130; // m: how far the sea fell in the ice ages (130 to 134, Lambeck et al. 2014); shelves end at about that depth
const WIDEST = 500_000; // m: shelves get no wider: nine of ten on the Earth are narrower than 499 km, measured on its heights at 39 km
const TURNS = 2; // how often wear and mud are worked out from each other in a step; 16 turns give the same heights within some meters
export const BOOK = ['worn', 'land', 'coast', 'deep', 'edge', 'ice']; // T.book, in km2 times m of rock since the start
// T: {g, z, soft (1: granite), rain (runoff, 1: 300 mm), dry (what a lake would lose more than the land under it, in the same measure), rate (how fast the crust rises, m in a million years), mud (m of it on the ground), silt (m of rock that ice has worn off; rivers take it along), top (how high mud may lie in the sea, see berm), inflow, cells and mine (the cells of one team)}
// dt: million years. again: the rivers keep the way they found the last time. last: on this grid. high: deltas grow above the sea. still: the crust does not move
export function carve(T, { dt, salt = 0, again = false, last = false, high = false, still = false }) {
  const { g, z, soft, rain, rate, silt } = T, { w, h } = g, n = w * h, f = again && T.flow ? T.flow : (T.flow = flow(z, g, salt, T.cells, T.flow, T.dry ? T : null)), { far, sides } = steps(g), area = T.area ? T.area.fill(0) : (T.area = blank(n)), drop = T.drop || (T.drop = blank(n)), mud = T.mud || (T.mud = blank(n)), come = T.come || (T.come = blank(n)), book = T.book || (T.book = new Float64Array(BOOK.length)); if (!again && f.turned) come.fill(0); /* hollows closed or opened, rivers run elsewhere: last time's mud is no guess */ if (T.inflow) for (const [i, a] of T.inflow) area[i] += a;
  aside(() => {
    const was = copy(z), load = blank(n), m = f.order.length; run.wear(z, rate || NONE.f, rate ? 1 : 0, soft, rain, drop, mud, come, area, load, was, f.fill, f.down, f.order, m, n, w, g.dy, g.dx, far, ...sides, T.mine || NONE.b, T.mine ? 1 : 0, T.inflow ? 1 : 0, silt || NONE.f, silt ? 1 : 0, f.pits || NONE.f, f.pits ? 1 : 0, blank(n, 'i'), blank(n, 'i', false), blank(m * 12, 'd', false), blank(m, 'i', false), book, dt, T.cut || CUT, T.steep || STEEP, SETTLE, LOOSE, T.top || NONE.f, T.top ? 1 : 0, high ? 3 : 0, REACH, last ? 1 : 0, TURNS); if (silt) silt.fill(0);
    if (still) return; const gone = blank(n); load.fill(0); for (let q = 0; q < m; q++) { const i = f.order[q]; gone[i] = was[i] + (rate ? rate[i] * dt : 0) - z[i]; load[i] = 1; }
    const wide = (STIFF / g.dy) ** 2; if (wide < 2) { const turns = Math.max(1, Math.round(wide / 0.55)), along = Math.min(0.25, wide / 2 / turns); run.sway(z, gone, blank(n, 'f', false), load, f.order, m, w, ...sides, Float32Array.from(g.dx, (x) => Math.min(0.25, along * (g.dy / x) ** 2)), along, turns, FLOAT, drop); return; }
    const r = Math.round(Math.sqrt(1.5 * wide)); blur(gone, g, r, 2); blur(load, g, r, 2); for (let q = 0; q < m; q++) { const i = f.order[q]; z[i] = Math.max(1, 1 - drop[i], z[i] + (FLOAT * gone[i]) / Math.max(0.01, load[i])); } // finer grids
  }); return f;
}
// How far each cell is from those where a is more than some value, in meters. not: from those where it isn't
export function distance(g, a, least, not = false) { const n = g.w * g.h, d = blank(n, 'f', false), { far, sides } = steps(g); run.start(d, a, n, least, not ? 1 : 0); run.wander(d, g.w, g.h, g.wrap ? 2 : 1, g.dy, g.dx, far, ...sides); return d; }
export { blank, copy, borrow, giveBack, aside };
