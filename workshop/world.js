import { PAST, drift } from './plates.js';
import { fbm3, noise3, clamp, smooth, mix, hash } from './noise.js';
import { planetGrid, flatGrid, blur, finer, coarser, sample, soft as softly, blank, copy, borrow, giveBack, aside, flow, collect, carve, distance, steps, NONE } from './water.js';
import { own } from './swift.js';
import { run } from './loops.js';
import { year, PLANTS } from './climate.js';
import { iceAge } from './ice.js';

// Grows a planet, then a region of it in detail. The same settings give the same world. Heights are in meters, times in million years.

export const DEFAULTS = { seed: 1, land: 0.3, years: 200, plates: 12, mountains: 0.5, wet: 0.5, warm: 0.5, ice: 0.6, tilt: 23.4 };
const saltOf = (o) => (o.seed % 100_000) * 13 + 7;
const clock = () => globalThis.performance?.now() ?? Date.now();

// The sea level that leaves this share of the planet dry
function seaLevel(z, g, land) { const lo = -9000, k = 4, n = 5000, bins = new Float64Array(n), all = run.tally(z, NONE.b, 0, 0, g.w, g.h, g.lat, lo, k, bins, n); let t = 0; for (let b = n - 1; b >= 0; b--) { t += bins[b]; if (t >= land * all) return lo + b * k; } return 0; }

// Earth's share of land below a height, and of the drowned rim of the continents above a depth
const HIGH = [[0, 0], [0.1, 90], [0.25, 290], [0.5, 640], [0.7, 1250], [0.86, 2350], [0.94, 3600], [0.985, 5300], [1, 7600]], DEEP = [[0, 0], [0.45, -110], [0.62, -220], [0.8, -1100], [1, -2600]];
const along = (curve, x) => { let k = 1; while (k < curve.length - 1 && x > curve[k][0]) k++; const a = curve[k - 1], b = curve[k]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))); };
// Bends the heights so that they spread as on Earth: wide lowlands, shelves under shallow sea, few high places. Which place is higher than which stays
function spread(z, g, sea, high, land0) { // land0: where the crust is a continent's
  const lo = -9000, k = 4, n = 5000, bins = new Float64Array(n), to = new Float32Array(n), deep = new Float32Array(n), at = (v) => clamp(((v - lo) / k) | 0, 0, n - 1), s = at(sea), rim = at(sea - 2300); run.tally(z, land0, 1, sea, g.w, g.h, g.lat, lo, k, bins, n);
  let land = 0, wet = 0; for (let b = s; b < n; b++) land += bins[b]; for (let b = rim; b < s; b++) wet += bins[b];
  let t = 0; for (let b = s; b < n; b++) { const h = along(HIGH, t / land); to[b] = h * mix(1, high, smooth(300, 2500, h)); t += bins[b]; } t = 0; for (let b = s - 1; b >= rim; b--) { to[b] = along(DEEP, t / wet); t += bins[b]; } for (let b = rim - 1; b >= 0; b--) to[b] = Math.min(-2600, lo + b * k + 350); for (let b = 0; b < n; b++) deep[b] = b >= s ? to[b] : Math.min(-20, lo + b * k - sea + Math.min(0, sea) * (1 - Math.exp((lo + b * k - sea) / 1500)) - (b >= rim ? 250 : 0));
  run.bend(z, land0, z.length, to, deep, lo, k, n);
}

export const ROCKS = ['', 'Granite', 'Slate', 'Sandstone', 'Limestone', 'Shale and coal', 'Basalt', 'Volcanic', 'River mud'];
export const ROCK = Object.fromEntries(ROCKS.map((k, i) => [k, i]));
const HARD = Float32Array.of(0.5, 1, 0.75, 0.45, 0.4, 0.2, 0.7, 0.35, 0);

// All the chance in a planet's crust that does not hang on its plates: rows from to to of a grid w wide. It can be worked out beforehand, and by several at once
export function fields(o, w, from = 0, to = w / 2) {
  return aside(() => { const F = Object.fromEntries(['wx', 'wy', 'wz', 'small', 'big', 'ridge', 'a', 'e'].map((k) => [k, blank(w * (to - from), 'f', false)])), { cx, sx } = around(w); run.chance(w, w / 2, from, to, saltOf(o), cx, sx, ...Object.values(F)); return own(F); });
}
const around = (w) => { const cx = new Float32Array(w), sx = new Float32Array(w); for (let x = 0; x < w; x++) { const lo = ((x + 0.5) / w) * 2 * Math.PI; cx[x] = Math.cos(lo); sx[x] = Math.sin(lo); } return { cx, sx }; };

// Work that others can do meanwhile: help(name, ...arguments) gives the result or a promise of it. TEAMS: into how many pieces the land is cut.
// It is always the same number, so that a planet doesn't hang on the computer it grew on
export const TEAMS = 12, SEAS = 3;
export const HELP = { plates: (o, size, tell) => drift({ seed: o.seed, years: o.years, count: o.plates }, Math.round(size * 0.084), tell), fields, year: (z, w, o, s) => year(z, planetGrid(w), o, true, s), basins, sprouts, grains };
export async function planet(settings = {}, tell = null, size = 1024, help = (name, ...a) => (name === 'basins' ? Array.from({ length: TEAMS + SEAS }, (_, k) => basins(a[0], k)) : HELP[name](...a))) {
  const o = { ...DEFAULTS, ...settings }, s = saltOf(o), times = {}; let t0 = clock(); const lap = (k) => { const t = clock(); times[k] = Math.round(t - t0); t0 = t; };
  const drifting = tell && ((ago, d, t) => tell({ what: 'plates', at: t * 0.4, ago, crust: d })); if (tell?.every) drifting.every = true; const each = (x) => { if (tell?.every) tell(x); }; // every: a film to be watched, with all its pictures
  const crust = help('plates', o, size, drifting), coming = help('fields', o, size / 2); for (const q of [crust, coming]) q?.catch?.(() => {}); await null;
  const c = await crust; lap('plates'); const F = await coming; lap('chance'); const mark = borrow(); try {

  /* the crust as heights, on a middle grid */
  const g = planetGrid(size / 2), { w, h } = g, n = w * h, [base, volc, fresh, fold, soft, hard, iso] = Array.from({ length: 7 }, () => blank(n)), cont = blank(n, 'b'), rock = blank(n, 'b'), past = heave(c, F, g, o, { base, volc, fresh, fold, cont }); for (const k in F) F[k] = copy(F[k]);
  blur(base, g, 1, 2); blur(fresh, g, 1, 2); blur(volc, g, 1); blur(fold, g, 1); const edge = blur(Float32Array.from(cont), g, 2, 1); for (let i = 0; i < n; i++) cont[i] = edge[i] > 0.14 ? 1 : 0;
  run.bedrock(n, base, volc, fresh, fold, cont, F.small, F.big, F.ridge, F.a, F.e, 900 + 2300 * o.mountains, HARD, iso, hard, soft, rock);
  let sea = seaLevel(iso, g, o.land * 1.02); spread(iso, g, sea, 0.55 + 0.9 * o.mountains, cont); shelves(iso, g, F, fresh, volc); lap('crust'); tell?.({ what: 'rise', at: 0.45, g, z: iso });

  /* the rough climate decides where rivers are strong. They find their ways on a coarse grid first, on land that is still low and uneven: that is what makes them branch like trees */
  const cg = planetGrid(size / 4), rg = planetGrid(size / 8), sky0 = year(coarser(iso, g, rg), rg, o, false), strength = Float32Array.from(sky0.rain[0], (r, i) => clamp((r + sky0.rain[1][i]) / 160, 0.06, 2.6)); lap('climate 1');
  const z1 = coarser(iso, g, cg), first = { g: cg, z: z1, iso: coarser(iso, g, cg), soft: coarser(soft, g, cg), rain: finer(strength, rg, cg) }; run.whole(first.iso, z1.length); run.lowLand(z1, coarser(F.small, g, cg), z1.length, s);
  for (let k = 0; k < 6; k++) carve(first, { dt: 2.2, cut: 0.3, tau: 3.2, salt: s + k, again: k % 2 > 0 }), each({ what: 'rivers', at: 0.46 + k * 0.01, g: cg, z: z1 }); tell?.({ what: 'rivers', at: 0.52, g: cg, z: z1 });
  const low = seaLevel(z1, cg, o.land), next = [-1, 1].map((q) => help('year', Float32Array.from(z1, (v) => v - low), cg.w, o, q)); for (const q of next) q?.catch?.(() => {}); await null; // the weather needs no more detail than this
  const T = { g, z: finer(z1, cg, g), iso, soft, hard, rain: finer(strength, rg, g), pos: blank(n * 3) }, z = T.z, { cx, sx } = around(w); run.spots(w, h, cx, sx, g.lat, T.pos); run.blend(z, iso, F.small, n, s);
  for (let k = 0; k < 4; k++) { carve(T, { dt: 2.2, cut: 0.34, tau: 3.2, salt: s + 20 + k, again: k % 2 > 0 }); each({ what: 'rivers', at: 0.54 + k * 0.015, g, z }); }
  sea = clamp(seaLevel(z, g, o.land), -200, 160); for (let i = 0; i < n; i++) { z[i] -= sea; iso[i] -= sea; } run.whole(z, n); plug(z, g, 15); lap('carve'); tell?.({ what: 'rivers', at: 0.6, g, z });

  /* the ice age */
  const was = copy(z), sheet = aside(() => iceAge(T, { sky: sky0, sg: rg, ...spotsOn(g, rg) }, o.ice, s + 400, tell && ((far, melt) => tell({ what: melt ? 'melt' : 'ice', at: 0.68 + (melt ? 0.08 : 0), g, z, ...far })))); for (let i = 0; i < n; i++) iso[i] += z[i] - was[i]; lap('ice age');

  /* closer up, cut along the watersheds */
  const teams = share(z, g, s), [jan, jul] = await Promise.all(next), sky = { temp: [jan.temp, jul.temp], rain: [jan.rain, jul.rain], u: [jan.u, jul.u], v: [jan.v, jul.v], sea: jan.sea }; lap('climate 2'); tell?.({ what: 'plants', at: 0.8, g, z });
  const f = planetGrid(size), N = f.w * f.h, parts = await help('basins', { o, w: size, teams, sky, mid: own({ z, iso, soft, rain: T.rain, rock, sheet, lean: lean(z, g, 1) }) }); lap('basins');
  const world = { kind: 'planet', g: f, settings: o, sky, sg: cg, times, more: own({ g, rock, hard, volc, fold, fresh, past }), tone: null }, cells = lists(teams, size), all = {}, even = own(soft); parts.forEach((p, k) => { if (p) for (const q in p) if (ArrayBuffer.isView(p[q]) && q !== 'shoal') { const b = p[q] instanceof Uint8Array; run[b ? 'putB' : 'putF'](all[q] ||= blank(N, b ? 'b' : 'f'), cells[k], cells[k].length, p[q]); } }); Object.assign(world, own(all));
  for (const p of parts) if (p) for (let q = 0; q < p.shoal.length; q += 2) world.z[p.shoal[q]] = Math.max(world.z[p.shoal[q]], p.shoal[q + 1]); world.rivers = parts.flatMap((p) => p?.rivers || []).sort((a, b) => b.length - a.length);
  later(world, 'pos', () => places({ kind: 'planet', g: f })); later(world, 'soft', () => own(finer(even, g, f))); later(world, 'froze', () => { if (!sheet) return null; const a = new Uint8Array(N); for (let i = 0; i < N; i++) a[i] = sheet[((i / f.w) >> 1) * w + ((i % f.w) >> 1)]; return a; }); lap('together'); times.teams = parts.map((p) => p?.ms || 0); return world;
  } finally { giveBack(mark); }
}
const later = (o, k, make) => { let v; Object.defineProperty(o, k, { get: () => (v === undefined ? (v = make()) : v), enumerable: false }); }; // only made once somebody asks
// What the plates have made, laid on a grid, with ragged edges
function heave(c, F, g, o, { base, volc, fresh, fold, cont }) {
  const { w, h } = g, n = w * h, from = blank(n, 'i'), { cx, sx } = around(w); run.lay(w, h, cx, sx, g.lat, F.wx, F.wy, F.wz, ...c.G.find, c.kind, c.thick, c.age, c.fresh, c.volc, c.fold, c.trench, mix(125, 175, o.mountains), base, volc, fresh, fold, cont, from);
  return Object.fromEntries(PAST.map((k) => { const a = new Float32Array(n), b = c[k]; for (let i = 0; i < n; i++) if (cont[i]) a[i] = b[from[i]]; return [k, a]; }));
}
// Rivers have carried mud to the coasts since long before: a shelf of it lies under shallow sea, wide where the coast is quiet, narrow where the sea floor dives below it. Then the ground falls away
function shelves(z, g, F, fresh, volc) {
  const d = distance(g, z, 0), busy = blank(z.length); for (let i = 0; i < z.length; i++) busy[i] = Math.min(1, fresh[i] * 0.7 + volc[i] / 1500); blur(busy, g, 3, 1); run.shelf(z, d, busy, F.big, F.small, z.length, 185);
}

/* ---------- by watersheds ---------- */

// Which of the teams works on which cell of the middle grid: whole river basins that lie near one another, about the same amount of land for each,
// with the sea at their coast. The open sea is cut into strips
function share(z, g, s) {
  const { w, h } = g, n = w * h, { down, order } = flow(z, g, s + 9), root = new Int32Array(n).fill(-1), all = new Map(), who = new Uint8Array(n).fill(255), { L, R, U, D } = steps(g), { cx, sx } = around(w);
  for (const i of order) { const j = down[i], r = j >= 0 && root[j] >= 0 ? root[j] : i, y = (i / w) | 0, x = i - y * w, c = Math.cos(g.lat[y]); root[i] = r; let b = all.get(r); if (!b) all.set(r, (b = { r, n: 0, at: [0, 0, 0], k: 0 })); b.n++; b.at[0] += c * cx[x]; b.at[1] += Math.sin(g.lat[y]); b.at[2] += c * sx[x]; }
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
  if (sea) { run.bed(cells, count, w, x0, y0, m.w, mid.z, z); Object.assign(W, weatherOf(W)); W.pos = blank(n * 3); const turn = (c) => Float32Array.from({ length: w }, (_, x) => c[(x + x0) % size]); run.spots(w, h, turn(cx), turn(sx), g.lat, W.pos); return gather(W, ['z', 't0', 't1', ...dress(W)], []); }
  const iso = blank(n), soft = blank(n), rain = blank(n), froze = blank(n, 'b'); W.pos = blank(n * 3); run.unfold(cells, count, w, x0, y0, size, g.lat, cx, sx, s, m.w, mid.z, mid.iso, mid.soft, mid.rain, mid.sheet || NONE.b, mid.sheet ? 1 : 0, z, iso, soft, rain, froze, W.pos);
  const coast = rim(cells, mine, g), was = coast.map((i) => { half(i); const v = sample(mid.z, m, spot[0], spot[1]); return (z[i] = v > 0 ? Math.max(1, v) : Math.min(-1, v)); }); // what lies next to it and is another's
  const T = { g, z, iso, soft, rain, cells, mine }; for (let q = 0; q < 2; q++) carve(T, { dt: 1.5, cut: 0.42, tau: 3.2, salt: s + 50, again: q > 0 }); W.area = T.area;
  derive(W, level(W, froze, s)); W.rock = rocks(W); for (const l of W.rivers) for (const p of l) { p[0] += x0; p[1] += y0; }
  const shoal = []; coast.forEach((i, q) => { if (z[i] <= 0 && z[i] > was[q]) { const y = (i / w) | 0; shoal.push((y + y0) * size + ((i - y * w + x0) % size), z[i]); } }); return gather(W, ['z', 'area', 't0', 't1', 'r0', 'r1', 'kop', 'bio', 'damp', 'lakes', 'rock', ...dress(W)], shoal);
}
function gather(W, names, shoal) { // the team's cells one after the other, by row from the planet's seam on
  const { cells, g } = W, { w, x0, W: size } = g, m = cells.length, at = new Int32Array(m), out = { rivers: W.rivers || [], shoal: Float32Array.from(shoal) }, seam = size - x0; // cells beyond the seam come first in their row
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
function sprouts(J, a, b) { return aside(() => { const { w, h } = J, n = w * (b - a), pos = blank(n * 3, 'f', false), F = Object.fromEntries(['z', 'iso', 'soft', 'hard', 'rain', 'was'].map((k) => [k, blank(n, 'f', false)])); run.lying(w, h, a, b, J.lie, pos); run.sprout(0, b - a, w, pos, ...J.how, ...Object.values(F)); return own(F); }); }
function grains(J, a, b) { return aside(() => { const { w, h } = J, n = w * (b - a), F = { pos: blank(n * 3, 'f', false), rises: blank(n, 'd', false), at: blank(n * 2, 'f', false), near: blank(n, 'd', false), under: blank(n, 'b', false), froze: blank(n, 'b') }, { pos, ...rest } = F; run.lying(w, h, a, b, J.lie, pos); run.grain(n, pos, ...J.how, ...Object.values(rest)); return own(F); }); }
const joined = (parts) => { const out = {}; for (const k in parts[0]) { const all = parts.map((p) => p[k]), a = (out[k] = blank(all.reduce((n, p) => n + p.length, 0), all[0] instanceof Uint8Array ? 'b' : all[0] instanceof Float64Array ? 'd' : 'f', false)); let at = 0; for (const p of all) { a.set(p, at); at += p.length; } } return out; };

export async function region(P, from, spec, o = {}) { const mark = borrow(); try { return await sprouted(P, from, spec, o); } finally { giveBack(mark); } } // all arrays lie in the loops' memory meanwhile, or each loop would carry them in and out
async function sprouted(P, from, spec, { strokes = [], pause = null, size = 640, help = (name, J) => [HELP[name](J, 0, J.h)] }) { // help: gives the parts of sprouts or grains
  const { level: deep, lat, lon, width } = spec, o = P.settings, s = saltOf(o) + 5000, times = {}; let t0 = clock(); const lap = (k) => { const t = clock(); times[k] = Math.round(t - t0); t0 = t; };
  const { sg, more } = P, pf = frame(from), fg = from.g, cell = fg.dy / 1000, q = cell / 39, km = width / size, part = { kind: 'region', lat, lon, width }, p = [0, 0, 0], v3 = [0, 0, 0];
  const make = (w) => flatGrid(w, Math.round(w * RATIO), (width * 1000) / w), start = make(size / 2), n0 = start.w * start.h, g = make(size), n = g.w * g.h, rise = q ** 0.62, low = Math.min(1, (width / 2500) ** 0.62), flat = from.kind === 'planet' ? 0 : 1, fromLie = flat ? lie(from) : new Float64Array(5);
  const seed = help('sprouts', { w: start.w, h: start.h, lie: lie({ ...part, g: start }), how: [s, R / (150 * q), (0.9 * cell) / R, rise, o.mountains, from.z, fg.w, fg.h, flat, fromLie, more.hard, more.fresh, more.g.w, more.g.h, ...P.sky.rain, sg.w, sg.h] });
  const coming = help('grains', { w: g.w, h: g.h, lie: lie({ ...part, g }), how: [R / (1.4 * width / 160), low, s, sg.w, sg.h, saltOf(o), valleys(g), more.rock, more.g.w, more.g.h, from.froze || NONE.b, from.froze ? 1 : 0, fg.w, fg.h, flat, fromLie] }); coming.catch?.(() => {}); // the others do this while the rivers are carved here
  const { z, iso, soft, hard, rain, was } = joined(await seed);
  const T = { ...part, g: start, z, iso, soft, hard, rain, drop: null };
  if (deep === 1) for (const c of cones(P)) cone(T, c);
  for (const k of strokes) if (k.r < 1.2 * cell && k.r >= 1.2 * km) for (const c of k.at) dab(T, k, c); // what was too small for the coarser grid
  run.whole(z, n0); lap('start'); await pause?.();
  /* rivers from outside: where a river of the coarser grid crosses the edge */
  const mf = frame(T), inflow = new Map(), cellOf = (a) => a[1] * fg.w + (((a[0] % fg.w) + fg.w) % fg.w), inside = (a) => { pf.vec(a[0], a[1], v3); mf.at(v3[0], v3[1], v3[2], p); return p[2] > 0.2 && p[0] >= 0 && p[1] >= 0 && p[0] < start.w && p[1] < start.h ? [p[0] / start.w, p[1] / start.h] : null; };
  for (const line of from.rivers) { let last = inside(line[0]); for (let e = 1; e < line.length; e++) { const to = inside(line[e]); if (to && !last) inflow.set(cellOf(line[e]), { x: to[0], y: to[1], area: from.area[cellOf(line[e - 1])], water: line[e - 1][2] }); last = to; } }
  const doors = (g, zz) => { const l = []; for (const d of inflow.values()) { const x = clamp(Math.round(d.x * g.w), 0, g.w - 1), y = clamp(Math.round(d.y * g.h), 0, g.h - 1), e = [[x, 0, y], [g.w - 1 - x, 1, y], [y, 2, x], [g.h - 1 - y, 3, x]].sort((a, b) => a[0] - b[0])[0]; let best = -1; for (let t = -10; t <= 10; t++) { const c = e[2] + t, X = e[1] === 0 ? 2 : e[1] === 1 ? g.w - 3 : c, Y = e[1] === 2 ? 2 : e[1] === 3 ? g.h - 3 : c; if (X < 1 || Y < 1 || X > g.w - 2 || Y > g.h - 2) continue; const i = Y * g.w + X; if (zz[i] > 0 && (best < 0 || zz[i] < zz[best])) best = i; } if (best >= 0) l.push([best, d]); } return l; };
  T.inflow = doors(start, z).map(([i, d]) => [i, d.area]); const cut = 0.55, first = deep === 1 ? 9 : 6;
  for (let k = 0; k < first; k++) { carve(T, { dt: 0.8 * rise ** 0.5, cut, tau: 3, salt: s + k, delta: 0.01 }); if (k % 3 === 2) await pause?.(); }
  /* the land as a whole stays as high as it was */
  const keep = (g, zz, to) => { const d = blank(zz.length); for (let i = 0; i < d.length; i++) d[i] = zz[i] > 0 && to[i] > 0 ? to[i] - zz[i] : 0; blur(d, g, Math.max(1, Math.round((1.6 * fg.dy) / g.dy)), 2); for (let i = 0; i < d.length; i++) if (zz[i] > 0) zz[i] = Math.max(1, zz[i] + 0.9 * d[i] * smooth(0, 120, zz[i])); };
  keep(start, z, was); lap('carve 1');
  const { pos, rises, at: where, near, under, froze: icy } = joined(await coming), F = { ...part, g, z: finer(z, start, g), iso: finer(iso, start, g), soft: finer(soft, start, g), hard: finer(hard, start, g), rain: finer(rain, start, g), drop: null, pos }; run.roughen(n, rises, F.z, F.iso); run.whole(F.z, n);
  F.inflow = doors(g, F.z).map(([i, d]) => [i, d.area]); lap('finer'); await pause?.();
  for (let k = 0; k < 4; k++) { carve(F, { dt: 0.3 * rise ** 0.5, cut, tau: 3, salt: s + 50 + k, delta: 0.01 }); if (k % 2) await pause?.(); } lap('carve 2');
  const froze = from.froze ? own(icy) : null;
  if (deep < 3) { iceAge(F, { sky: P.sky, sg, x: where.filter((_, i) => !(i & 1)), y: where.filter((_, i) => i & 1) }, o.ice * 0.5, s + 400); lap('ice age'); await pause?.(); }
  level(F, froze, s); carve(F, { dt: 0.02, cut, tau: 60, salt: s + 60, delta: 0.02 }); plug(F.z, g, 200);
  const world = { ...part, level: deep, key: spec.key, g, z: F.z, soft: F.soft, hard: F.hard, settings: o, sky: P.sky, sg, at: where, pos, inflow: doors(g, F.z), froze, area: F.area, more, times }; lap('level'); soak(world, { near, under }); keepAll(world); lap('derive'); return world;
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

// Shallow hollows that no ice has made have long been filled with mud
function level(T, froze, s) { const f = flow(T.z, T.g, s + 77, T.cells); run.mudUp(T.z, f.fill, f.order, f.order.length, froze || NONE.b, froze ? 1 : 0); return f; }
// Pits below the sea's level that have no way to the sea are land, unless they are as big as a sea of their own
const plug = (z, g, most) => aside(() => run.plug(z, blank(z.length, 'b'), blank(z.length, 'i', false), g.w, g.h, g.wrap ? 1 : 0, ...steps(g).sides, most));
// More rain and rivers on a world that is there already, painted or grown, for some million years. Nothing rises but a little of the hills
export function weather(W, years = 3, tell = null) {
  const { g } = W, n = W.z.length, turns = Math.max(3, Math.round(years / 0.7)); return aside(() => {
    const z = copy(W.z), T = { g, z, iso: copy(z), soft: copy(W.soft), rain: blank(n), inflow: W.inflow?.map(([i, d]) => [i, d.area]) }; run.whole(z, n); for (let i = 0; i < n; i++) T.rain[i] = z[i] > 0 && W.r0 ? clamp((W.r0[i] + W.r1[i]) / 160, 0.06, 2.6) || 0.5 : 0.8;
    for (let k = 0; k < turns; k++) { carve(T, { dt: years / turns, cut: g.wrap ? 0.42 : 0.55, tau: 9, salt: k + Math.round(years * 7), delta: 0.02 }); tell?.({ what: 'rivers', at: (k + 1) / (turns + 1), g, z }); } W.z.set(z); W.area = own(T.area); return W;
  });
}
// After painting: new mountains mean new winds and rain, on a planet
export function settle(W) {
  if (W.kind === 'planet') W.sky = year(coarser(W.z, W.g, W.sg), W.sg, W.settings); return aside(() => keepAll(soak(W)));
}
const MADE = ['z', 'soft', 'hard', 'at', 'pos', 'area', 't0', 't1', 'r0', 'r1', 'kop', 'bio', 'damp', 'water', 'down', 'order', 'fill', 'lakes', 'rock'], keepAll = (W) => { for (const k of MADE) { const a = Object.getOwnPropertyDescriptor(W, k)?.value; if (a) W[k] = own(a); } return W; }; // out of the loops' memory, which is used again
function soak(W, known = null) { // climate, plants, rivers, and the mud that lies along them
  derive(W, null, known); const { g, r0, r1 } = W, give = blank(W.z.length);
  for (const i of W.order) give[i] = ((g.dx[(i / g.w) | 0] * g.dy) / 1e6) * clamp((r0[i] + r1[i]) / 160, 0.06, 2.6); if (W.inflow) for (const [i, d] of W.inflow) give[i] += d.area; W.area = collect(W, give); W.rock = rocks(W, known); return W;
}

// Single volcanoes where the plates make them: a cone with a crater. They are young, so rivers have hardly cut them yet
function volcanoes(P, s) {
  const { more, g } = P, m = more.g, out = [], f = frame(P), o = [0, 0, 0]; for (let y = 0; y < m.h; y++) { const step = Math.max(1, Math.round(m.dy / m.dx[y])); for (let x = 0; x < m.w; x += step) {
    const i = y * m.w + x, e = hash(x, y, s + 2); if (more.volc[i] < 700 || e > 0.45) continue; const X = (x + step * hash(x, y, s)) * (g.w / m.w), Y = (y + hash(x, y, s + 1)) * (g.h / m.h), v = sample(P.z, g, X, Y), high = 700 + 3300 * hash(x, y, s + 3) ** 2; if (v < -900 || (v + high < 300 && e > 0.2)) continue; f.vec(X, Y, o); out.push({ at: [...o], high }); } } return out;
}
export const cones = (P) => P.cones || (P.cones = volcanoes(P, saltOf(P.settings) + 5000)); // where they stand is settled before anybody paints
function cone(W, { at, high }) {
  const { g, z, iso } = W, p = (W.frame || (W.frame = frame(W))).at(...at, [0, 0, 0]), r = ((7 + high / 210) * 1000) / g.dy, q = Math.ceil(r * 2); if (p[2] < 0.2 || p[0] < -q || p[1] < -q || p[0] > g.w + q || p[1] > g.h + q) return;
  for (let y = Math.max(0, Math.floor(p[1] - q)); y <= Math.min(g.h - 1, p[1] + q); y++) for (let x = Math.max(0, Math.floor(p[0] - q)); x <= Math.min(g.w - 1, p[0] + q); x++) { const d = Math.hypot(x - p[0], y - p[1]) / r, up = high * Math.max(0, (Math.exp(-d * 2.4) - 0.022) / 0.978) * (d < 0.07 ? 0.82 : 1), i = y * g.w + x; z[i] += up; iso[i] += up; }
}

const spotsOn = (g, sg) => { const n = g.w * g.h, x = new Float32Array(n), y = new Float32Array(n), kx = sg.w / g.w, ky = sg.h / g.h; for (let q = 0, i = 0; q < g.h; q++) for (let p = 0; p < g.w; p++, i++) { x[i] = (p + 0.5) * kx - 0.5; y[i] = (q + 0.5) * ky - 0.5; } return { x, y }; }; // where the cells of one grid lie on another
// The rock under each cell. Rivers cover it with mud where they have been wide and slow
function rocks(W, known = null) { const { g, z, more, area, cells } = W, out = blank(z.length, 'b'); run.stone(cells || NONE.i, cells ? cells.length : z.length, cells ? 0 : 1, out, z, area, 60_000 * (g.dy / 39_000), W.pos || places(W), saltOf(W.settings), W.kind === 'planet' ? 2 : 4, more.rock, more.g.w, more.g.h, known ? known.under : NONE.b, known ? 1 : 0); return out; }

// Water, climate and land types for heights, grown or painted. world.where(i): the place on the planet's climate grid, for a region
// Warmth, rain and climate of every cell
function lean(z, g, soft) { // how the ground slopes in the large: more rain falls on the side the wind comes from
  const H = blank(z.length, 'f', false), east = blank(z.length), north = blank(z.length); run.above(H, z, z.length, 0); blur(H, g, Math.max(1, Math.round(24_000 / g.dy)), soft); run.lean(H, east, north, g.w, g.h, g.dy, g.dx, ...steps(g).sides); return { east, north };
}
const NO_D = new Float64Array(1), valleys = (g) => clamp(Math.round(Math.log2(350_000 / g.dy)), 3, 8); // how fine the rain differs
function weatherOf(W, known = null) {
  const { g, z, sky, sg, cells } = W, n = z.length, full = g.W || g.w, big = W.kind === 'planet', G = big ? W.more.g : g, { east, north } = W.lean || lean(big ? coarser(z, g, G) : z, G, big ? 1 : 3), out = Object.fromEntries(['t0', 't1', 'r0', 'r1', 'kop', 'damp', 'give', 'dries'].map((k) => [k, blank(n, k === 'kop' ? 'b' : 'f')]));
  run.weather(cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1, g.w, g.x0 || 0, g.y0 || 0, full, W.at || NONE.f, W.at ? 1 : 0, z, W.pos || NONE.f, saltOf(W.settings), valleys(g), sg.w, sg.h, ...sky.temp, ...sky.rain, ...sky.u, ...sky.v, G.w, G.h, G.wrap ? 1 : 0, east, north, known ? known.near : NO_D, known ? 1 : 0, ...Object.values(out)); return out;
}
export function derive(W, f = null, known = null) { // f: which way the water runs, if that is known. known: of a window's grains
  const { g, z, settings: o, cells } = W, n = z.length, s = saltOf(o), some = [cells || NONE.i, cells ? cells.length : n, cells ? 0 : 1], { t0, t1, r0, r1, kop, damp, give, dries } = weatherOf(W, known), bio = blank(n, 'b'), water = blank(n), lakes = blank(n, 'b'), { sides } = steps(g); // water: m3 a second
  f ||= flow(z, g, s + 1, cells); if (W.inflow) for (const [i, a] of W.inflow) water[i] += a.water; run.drain(water, give, dries, f.down, f.order, f.order.length, g.w, g.dy, g.dx); run.lakes(lakes, blank(n, 'b'), blank(n, 'i', false), f.fill, z, damp, water, dries, ...some, g.w, g.dy, g.dx, ...sides);
  run.plants(...some, bio, PLANTS, z, f.down, lakes, kop, damp, t0, t1, r0, r1, water, g.dy); Object.assign(W, { t0, t1, r0, r1, kop, bio, damp, water, down: f.down, order: f.order, fill: f.fill, lakes, tone: null, soil: null, wood: null }); W.rivers = trace(W); return W;
}
// Rivers as lines from the spring to the mouth: [[[x, y, water], ...]], the longest first
function trace({ g, z, water, down, order }, least = 0) {
  const { w } = g, n = z.length, fed = blank(n, 'b'), seen = blank(n, 'b'), heads = [], out = [], min = least || (g.dy / 39_000) ** 1.1 * 420; for (const i of order) if (water[i] > min && down[i] >= 0) fed[down[i]] = 1; for (const i of order) if (water[i] > min && !fed[i]) heads.push(i); heads.sort((a, b) => a - b);
  const long = new Map(heads.map((i) => { let k = 0; for (let j = i; j >= 0 && z[j] > 0; j = down[j]) k++; return [i, k]; })); heads.sort((a, b) => long.get(b) - long.get(a));
  for (let i of heads) { const line = []; let last = null; for (;;) { let x = i % w; if (last !== null && g.wrap) x += Math.round((last - x) / w) * w; line.push([x, (i / w) | 0, water[i]]); last = x; if (seen[i] || z[i] <= 0 || down[i] < 0) break; seen[i] = 1; i = down[i]; } if (line.length > 3) out.push(line); } return out;
}
