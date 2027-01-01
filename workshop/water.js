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
export function flow(z, g, salt = 0, cells = null, old = null) {
  const { w, h } = g, n = w * h, { sides, far } = steps(g), fill = old?.fill || blank(n, 'f', false), down = old?.down || blank(n, 'i', false), all = old?.all || blank(n, 'i', false), most = Math.max(MOST, Math.ceil(run.highest(z, n) * 2) + 1); fill.set(z);
  const m = aside(() => run.flood(z, fill, down, blank(n, 'b', false), blank(n, 'i', false), blank(n, 'i', false), all, blank(most, 'i', false), most, cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1, w, h, g.wrap || g.walls ? 0 : 1, g.dy, far, ...sides, ODDS, salt, new Int32Array(16)));
  return { fill, down, all, order: all.subarray(0, m) };
}
// Sums what each cell gives, down the rivers
export function collect({ down, order }, give) { const f = copy(give); run.along(f, down, order, order.length); return f; }

// Some million years: rivers cut into the land (stream power law, solved as in Braun & Willett 2013), drop what they carry where they are
// slow (after Yuan et al. 2019) and build deltas; the crust floats up as it loses weight.
// T: {g, z, iso (the height the crust would float at), soft, rain (1: as on average), drop, inflow, cells and mine (the cells of one team)}
// again: the rivers keep the way they found the last time
export function carve(T, { dt, cut = 1, tau = 4, settle = 0.9, salt = 0, delta = 0.015, lift = 0, again = false }) {
  const { g, z, iso, soft, rain } = T, { w, h } = g, n = w * h, f = again && T.flow ? T.flow : (T.flow = flow(z, g, salt, T.cells, T.flow)), { far, sides } = steps(g), area = T.area ? T.area.fill(0) : (T.area = blank(n)), drop = T.drop || (T.drop = blank(n)); if (T.inflow) for (const [i, a] of T.inflow) area[i] += a;
  aside(() => run.wear(z, iso, soft, rain, drop, area, blank(n), copy(z), f.fill, f.down, f.order, f.order.length, w, g.dy, g.dx, far, ...sides, T.mine || NONE.b, T.mine ? 1 : 0, T.inflow ? 1 : 0, dt, cut, tau, settle, delta, lift, salt)); return f;
}
// How far each cell is from those where a is more than some value, in meters. not: from those where it isn't
export function distance(g, a, least, not = false) { const n = g.w * g.h, d = blank(n, 'f', false), { far, sides } = steps(g); run.start(d, a, n, least, not ? 1 : 0); run.wander(d, g.w, g.h, g.wrap ? 2 : 1, g.dy, g.dx, far, ...sides); return d; }
export { blank, copy, borrow, giveBack, aside };
