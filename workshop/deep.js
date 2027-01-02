import { clamp } from './noise.js';
import { blank, aside, flow, sample } from './water.js';
import { run } from './loops.js';
import { level, grids, solve } from './solver.js';

// Salt and the deep sea. Evaporation leaves salt behind, rain and rivers thin it, freezing ice gives off brine. Salty water that gets cold is dense and sinks. What sinks
// must come up again: where westerly winds blow over a sea without coasts all around the planet, for there only deep water can flow back to replace what the wind drives away
// (Toggweiler & Samuels 1995), and through slow mixing everywhere else. How deep the light water lies on the dense follows from that budget (Gnanadesikan 1999, Science 283, 2077-2079).

export const SALT = 34.7; // g/kg, mean of the whole sea
export const WATER = 1025 * 3990; // J/m3/K
const MIXING = 1e-5; // m2/s, through the base of the light water: 1 to 1.5e-5 (as quoted by Gnanadesikan 1999). Half of it from tides, half from wind: 0.6 to 0.9 and about 1 TW (Munk & Wunsch 1998, Deep-Sea Res. I 45, 1977-2010)
export const EDDIES = 1000; const SLOPE = 1.5e6; // m2/s, how eddies mix along the layers and flatten them; m, over which the light water thins out toward an open channel (both Gnanadesikan 1999)
const SOFT = 0.1; // kg/m3: with less than that to spare a current is weaker, so that it does not come and go at once. For the arithmetic
const WAY = 500; // m: sunken water needs a way that deep to the open sea, and open latitudes must be that deep all around. Chosen: about the depth of the ridge between Greenland and Scotland
const ABYSS = 1e-4, SCALE = 1300; // m2/s, mixing near the bottom (Munk & Wunsch 1998), and m, over how much depth it works there
const FLOE = 1, BRINE = 0.83; // m, thickness of floes, chosen; how much of its salt freezing water gives off: old floes keep about 6 g/kg (not checked)
export const DEEP = 50; // m, depth of the stirred layer
export const FULL = 3700; // m, depth of the sea where the salt is counted

const spread = (m, type = 'd') => blank(m, type);
// River water at the mouths, m3/s for every cell: give: m/s from each cell of land
export const mouths = (g, z, give) => { const out = blank(g.w * g.h); aside(() => { const { down, order } = flow(z, g), sum = blank(g.w * g.h, 'd'), last = order.length; for (let k = 0; k < last; k++) { const i = order[k]; sum[i] += Math.max(0, give[i]) * g.dy * g.dx[(i / g.w) | 0]; } for (let k = last - 1; k >= 0; k--) { const i = order[k], j = down[i]; if (j < 0) continue; if (z[j] > 0) sum[j] += sum[i]; else out[j] += sum[i]; } }); return out; };

// The sea's balance of water, in m3/s that leave each coarse cell. evap, rain: mm per 30.4 days, river: m3/s, ice: share of the year or sea under ice, u, v: wind
export function losses(c, { evap, rain, river, ice }, g, land, u, v) {
  const { W, H, sea, part } = c, { w, h } = g, n = W * H, out = spread(n), floe = spread(n), a = spread(n), b = spread(n), MONTH = 30.4 * 86400 * 1000;
  for (let y = 0, i = 0; y < h; y++) { const s = (g.dy * g.dy * (Math.sin((Math.PI * y) / h) + Math.sin((Math.PI * (y + 1)) / h))) / 2; for (let x = 0; x < w; x++, i++) { if (land[i] > 0) continue; const k = (y >> 1) * W + (x >> 1); out[k] += ((evap[i] - rain[i]) / MONTH) * s - (river ? river[i] : 0); if (ice) { floe[k] += ice[i] * s; const m = 0.02, turn = g.lat[y] > 0 ? 0.42 : -0.42; a[k] += s * m * (u[i] * Math.cos(turn) + v[i] * Math.sin(turn)); b[k] += s * m * (v[i] * Math.cos(turn) - u[i] * Math.sin(turn)); } } }
  if (ice) for (let k = 0; k < n; k++) if (sea[k] > 0) { floe[k] *= FLOE / sea[k]; a[k] /= sea[k]; b[k] /= sea[k]; } // floes drift at a fiftieth of the wind, some 25 degrees aside of it
  const move = (i, j, q) => { const f = q * (q > 0 ? floe[i] : floe[j]) * BRINE * 0.9; out[i] += f; out[j] -= f; }; if (ice) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, e = x < W - 1 ? i + 1 : i - W + 1; if (c.wide.x[i]) move(i, e, ((a[i] + a[e]) / 2) * c.wide.x[i]); if (y && c.wide.y[i]) move(i, i - W, ((b[i] + b[i - W]) / 2) * c.wide.y[i]); }
  /* every sea that hangs together keeps its salt: what its balance lacks is spread over it */
  const sum = new Float64Array(c.seas), area = new Float64Array(c.seas); for (let k = 0; k < n; k++) if (sea[k] > 0) { sum[part[k]] += out[k]; area[part[k]] += sea[k]; } for (let k = 0; k < n; k++) if (sea[k] > 0) out[k] -= (sum[part[k]] * sea[k]) / area[part[k]]; out.left = sum[0]; return out;
}
// Which coarse cells hang together (part 0 is the largest sea), how wide and deep each side is open, and sill: how deep the deepest way from a cell to the bottom of that sea is
export function shape(c, g, land, floor) {
  const { W, H, sea } = c, { w, h } = g, n = W * H, part = spread(n, 'i').fill(-1), wide = { x: spread(n), y: spread(n) }, down = { x: spread(n), y: spread(n) }, far = { y: g.dy * 2 }, sill = spread(n), depth = spread(n), sizes = [], deep = spread(w * h); for (let i = 0; i < w * h; i++) deep[i] = land[i] > 0 ? -1 : floor ? Math.max(1, -floor[i]) : 4000;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; for (let q = 0; q < 2; q++) { const p = (y * 2 + q) * w + x * 2 + 1, r = x < W - 1 ? p + 1 : p - w + 1, a = Math.min(deep[p], deep[r]); if (a > 0) { wide.x[i] += g.dy; down.x[i] = Math.max(down.x[i], a); } depth[i] = Math.max(depth[i], deep[p], deep[p - 1]); if (y) { const s = y * 2 * w + x * 2 + q, b = Math.min(deep[s], deep[s - w]); if (b > 0) { wide.y[i] += c.rim[y] / 2; down.y[i] = Math.max(down.y[i], b); } } } }
  const near = (i, f) => { const y = (i / W) | 0, x = i - y * W, e = x < W - 1 ? i + 1 : i - W + 1, v = x ? i - 1 : i + W - 1; if (wide.x[i]) f(e, wide.x[i], 0, down.x[i]); if (wide.x[v]) f(v, wide.x[v], 0, down.x[v]); if (y && wide.y[i]) f(i - W, wide.y[i], 1, down.y[i]); if (y < H - 1 && wide.y[i + W]) f(i + W, wide.y[i + W], 1, down.y[i + W]); };
  const list = []; for (let s = 0; s < n; s++) { if (sea[s] <= 0 || part[s] >= 0) continue; const q = [s], k = sizes.length; part[s] = k; let a = 0; for (let t = 0; t < q.length; t++) { a += sea[q[t]]; near(q[t], (j) => { if (part[j] < 0) { part[j] = k; q.push(j); } }); } sizes.push(a); list.push(q); }
  const order = sizes.map((_, k) => k).sort((a, b) => sizes[b] - sizes[a]), rank = []; order.forEach((k, r) => (rank[k] = r)); for (let i = 0; i < n; i++) if (part[i] >= 0) part[i] = rank[part[i]];
  const main = list[order[0]] || [], rows = Array.from({ length: 250 }, () => []), at = (v) => Math.min(249, (v / 50) | 0); let first = main[0]; for (const i of main) if (depth[i] > depth[first]) first = i; sill[first] = depth[first]; rows[at(sill[first])].push(first); for (let b = 249; b >= 0; b--) for (let q = 0; q < rows[b].length; q++) { const i = rows[b][q]; if (at(sill[i]) > b) continue; near(i, (j, _, up, d) => { const t = Math.min(sill[i], d); if (t > sill[j]) { sill[j] = t; rows[at(t)].push(j); } }); }
  return Object.assign(c, { part, wide, deepest: down, far, depth, sill, near, seas: sizes.length, lists: order.map((k) => list[k]), main });
}
// How strongly the deep sea turns over, and where: from the densities of the layers. Changes c.up, c.down (W/K from and to the deep), c.X and c.Y (the flow that links them) half way toward what it finds.
export function overturn(c, T, B, S, Z, g, spin, mixing) {
  const { W, H, sea, rim, main, near, n } = c, rho = spread(n), low = spread(n), rows = Float64Array.from({ length: H }, (_, y) => (g.lat[y * 2] + g.lat[y * 2 + 1]) / 2), lat = (i) => rows[(i / W) | 0]; let most = -1e9, sizes = 0;
  /* winter: the stirred layer cools by itself until it is as heavy as the water below. From then on both turn over as one, and what cold is left has all of it to cool */
  run.winter(rho, low, c.drop, T, B, S, Z, c.cold, sea, n, DEEP, c.D); for (const i of main) sizes += sea[i];
  /* open latitudes: rows without land, where nothing but deep water can flow back under the wind's own flow */
  const gates = [[], []]; for (let y = 1; y < H; y++) { const l = Math.abs(90 - (y * 180) / H); if (l < 30) continue; let all = true, e = 0; for (let x = 0; x < W && all; x++) { const i = y * W + x; if (c.wide.y[i] < c.rim[y] * 0.99 || c.deepest.y[i] < WAY) all = false; e += c.wy[i]; } if (all) gates[y < H / 2 ? 0 : 1].push({ y, flow: (y < H / 2 ? -e : e) / WATER }); } gates[1].reverse(); // from the pole outward; flow: away from the pole, m3/s
  const ring = (D, q) => Math.max(0, q.flow - (EDDIES * rim[q.y] * W * D) / SLOPE); /* what storms in the sea (eddies) bring back */
  /* water can only sink into the deep if it is as dense as what comes up again in open latitudes (Wolfe & Cessi 2011): as the surface in winter at the edge of them, on its way around the planet.
     Where there are none, the light water ends where the density has come within 1/e of the densest: so it falls off with depth */
  const gate = gates.filter((a) => a.length).map((a) => a.at(-1)).sort((a, b) => b.flow - a.flow)[0], open = gate && ring(WAY, gate) > 0 ? gate.y : 0; let light = 0, size = 0, bar = 0, top = 0; if (open) { let t = 0, a = 0; for (let x = 0; x < W; x++) for (const i of [open * W + x, open * W - W + x]) { t += rho[i] * sea[i]; a += sea[i]; } bar = t / a; }
  else { const rank = main.slice().sort((a, b) => rho[b] - rho[a]); let t = 0, k = 0; while (t < sizes * 0.01) t += sea[rank[k++]]; bar = top = most = rho[rank[Math.max(0, k - 1)]]; } /* the densest: of the heaviest hundredth */
  for (let q = 0; q < (open ? 1 : 3); q++) { light = size = 0; for (const i of main) if (rho[i] < bar) { light += (open ? low[i] : Math.min(low[i], most)) * sea[i]; size += sea[i]; } light /= size || 1; if (!open) bar = Math.min(top, most - (most - light) / Math.E); }
  /* places where surface water is dense enough and the sea is deep */
  const seen = spread(n, 'i'), spots = []; for (const s of main) { if (seen[s] || !(rho[s] > bar) || c.sill[s] < WAY) continue; const q = [s]; seen[s] = 1; let a = 0, r = 0, z = 0, f = 0, X = 0, Y = 0, L = 0, tt = 0, ss = 0; for (let j = 0; j < q.length; j++) { const i = q[j], m = sea[i], o = m * (rho[i] - bar), x = ((i % W) / W) * 2 * Math.PI; a += m; z += o; r += o * rho[i]; f += o * Math.max(0.1, Math.abs(Math.sin(lat(i)))); L += o * lat(i); X += o * Math.cos(x); Y += o * Math.sin(x); tt += o * T[i]; ss += o * S[i]; near(i, (e, _, up, d) => { if (!seen[e] && rho[e] > bar && d > WAY) { seen[e] = 1; q.push(e); } }); }
    if (!(z > 0)) continue; const l = ((L / z) * 180) / Math.PI, side = gates[l > 0 ? 0 : 1], edge = side.length ? Math.abs(90 - (side.at(-1).y * 180) / H) : 91; spots.push({ cells: q, lat: l, lon: (((Math.atan2(Y, X) * 180) / Math.PI + 360) % 360) - 180, rho: r / z, weight: z, area: a, temp: tt / z, salt: ss / z, pull: (9.81 * Math.max(0, r / z - light)) / 1025 / (4 * spin * (f / z)), behind: Math.abs(l) > edge - 3, flow: 0 }); }
  /* depth of the light water: what sinks (the most a slope of D across a basin can carry against the spin, g' D2 / 2f: as over sills, Whitehead 1998) = what the wind lifts in open latitudes + what mixing lifts elsewhere */
  const slow = MIXING * (0.5 + 0.5 * mixing), free = spots.filter((s) => !s.behind), streams = []; /* places that deep water joins without a way around by the equator feed one current along the coast */
  const met = spread(n, 'i').fill(-1); free.sort((a, b) => b.weight - a.weight).forEach((s, k) => { let low = 9; for (const i of s.cells) low = Math.min(low, Math.abs(lat(i))); const q = [s.cells[0]], sign = Math.sign(s.lat); let to = null; if (met[q[0]] >= 0) to = streams[met[q[0]]]; if (!to) streams.push((to = { spots: [], at: streams.length, weight: 0, pull: 0, fill: 0, area: 0 })); for (const i of s.cells) { met[i] = to.at; q.push(i); } for (let j = 0; j < q.length; j++) near(q[j], (e, _, up, d) => { const l = lat(e); if (met[e] < 0 && d > WAY && l * sign >= low) { met[e] = to.at; q.push(e); } }); to.spots.push(s); to.pull = (to.pull * to.weight + s.pull * s.weight) / (to.weight + s.weight); to.weight += s.weight; to.area += s.area; });
  for (const t of streams) t.pull *= Math.min(1, t.weight / t.area / SOFT); const pull = streams.reduce((t, s) => t + s.pull, 0), lifts = (D) => gates.reduce((t, a) => t + (a.length ? ring(D, a.at(-1)) : 0), 0) + (slow * size) / D; let a = 20, b = 1500; for (let q = 0; q < 40; q++) { const D = (a + b) / 2; if (pull * D * D > lifts(D)) b = D; else a = D; } const D = (a + b) / 2; c.D = c.sum > 0 ? c.D + (D - c.D) * c.pace : D;
  /* the cell along the bottom, from behind the open latitudes: as much as mixing lifts there */
  const back = spots.filter((s) => s.behind).sort((a, b) => b.rho - a.rho), bottom = back.length ? (ABYSS * (0.5 + 0.5 * mixing) * sizes) / SCALE : 0, all = back.reduce((t, s) => t + s.weight, 0); const up = spread(n), down = spread(n);
  for (const s of back) { s.flow = (bottom * s.weight) / all; for (const i of s.cells) if (rho[i] > bar) { const q = (s.flow * sea[i] * (rho[i] - bar)) / s.weight; up[i] += q; down[i] += q; } }
  if (pull > 0) {
    for (const t of streams) for (const s of t.spots) { s.flow = (t.pull * D * D * s.weight) / t.weight; for (const i of s.cells) down[i] += (s.flow * sea[i] * Math.max(0, rho[i] - bar)) / s.weight; }
    for (const i of main) if (rho[i] < bar) up[i] += (slow * sea[i]) / D;
    for (const side of gates) { let was = 0; for (const q of side) { const now = ring(D, q), y = q.y < H / 2 ? q.y - 1 : q.y; let w = 0; for (let x = 0; x < W; x++) w += sea[y * W + x]; for (let x = 0; x < W; x++) { const i = y * W + x, v = ((now - was) * sea[i]) / w; if (v > 0) up[i] += v; else down[i] -= v; } was = now; } }
  }
  let sum = 0; for (const i of main) sum += up[i] - down[i]; for (const i of main) { const e = (sum * sea[i]) / sizes; if (e < 0) up[i] -= e; else down[i] += e; }
  /* the flow in between: the shortest way, without friction or spin */
  const P = c.links; for (let q = 0; q < P.n; q++) P.b[q] = up[main[q]] - down[main[q]]; const x = (c.way ||= spread(P.n)); aside(() => { const d = blank(P.n, 'd'), r = blank(P.n, 'd'); run.rest(r, P.b, x, P.start, P.col, P.val, P.dia, P.n, 1); const full = Math.max(1e5, Math.sqrt(run.dot(P.b, P.b, P.n))), left = Math.sqrt(run.dot(r, r, P.n)); if (left > 0.03 * full) { solve(c.chain, 0, d, r, 20, (0.03 * full) / left); run.shift(x, d, 1, P.n); } });
  const mix = c.sum > 0 ? c.pace : 1; for (let i = 0; i < n; i++) { c.up[i] += (up[i] * WATER - c.up[i]) * mix; c.down[i] += (down[i] * WATER - c.down[i]) * mix; }
  for (let q = 0; q < P.n; q++) { const i = main[q], y = (i / W) | 0, X = i - y * W, e = X < W - 1 ? i + 1 : i - W + 1; if (c.wide.x[i]) c.X[i] += (((x[q] - x[c.num[e]]) * c.wide.x[i]) / rim2(c, y) * WATER - c.X[i]) * mix; if (y && c.wide.y[i]) c.Y[i] += (((x[q] - x[c.num[i - W]]) * c.wide.y[i]) / c.far.y * WATER - c.Y[i]) * mix; }
  c.rho = low; c.sum = c.down.reduce((t, v) => t + v, 0); c.spots = spots; c.bar = bar; c.light = light;  c.gates = gates; c.ring = gates.map((a) => (a.length ? ring(D, a.at(-1)) : 0)); c.mixed = pull > 0 ? (slow * size) / D : 0; return c;
}
// Through straits and along coasts, where the spin can't turn it aside, heavy water runs out below and light water in above: at most g' H2 / 2f (Whitehead 1998, Rev. Geophys. 36, 423-440). Everywhere else only eddies mix.
// kx, ky: W/K for each m of depth. Halfway on a scale of powers, or strong and weak would take turns
export function straits(c, kx, ky, rho, g, spin) {
  const { W, H, sea, rim } = c, side = (k, i, j, wide, full, deep, far, y) => { const eddies = (WATER * EDDIES * wide) / far; if (!wide || wide > full * 0.99 || !rho) { k[i] = eddies; return; } const H = Math.min(deep, DEEP + c.D), f = 2 * spin * Math.max(0.1, Math.abs(Math.sin(g.lat[y * 2]))), q = (9.81 * Math.abs(rho[i] - rho[j]) * H * H) / 1025 / (2 * f); k[i] = Math.max(eddies, Math.sqrt(k[i] * ((q * WATER) / (DEEP + c.D)))); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; side(kx, i, x < W - 1 ? i + 1 : i - W + 1, c.wide.x[i], g.dy * 2, c.deepest.x[i], rim2(c, y), y); if (y) side(ky, i, i - W, c.wide.y[i], rim[y], c.deepest.y[i], g.dy * 2, y); }
}
const rim2 = (c, y) => (c.rim[y] + c.rim[y + 1]) / 2;
// The equation for that flow
export function links(c) {
  const { main, W, n } = c, num = (c.num = spread(n, 'i')); main.forEach((i, q) => (num[i] = q)); const L = (c.links = level(main.length, main.length, main.length * 4)); let o = 0; main.forEach((i, q) => { L.start[q] = o; L.dia[q] = 0; c.near(i, (j, wide, up) => { const a = wide / (up ? c.far.y : rim2(c, (i / W) | 0)); L.col[o] = num[j]; L.val[o++] = a; L.dia[q] += a; }); if (!L.dia[q]) L.dia[q] = 1; }); L.start[main.length] = o; c.chain = grids(L);
}
// How salty the sea is at every cell of a planet or a window, in hundredths of g/kg
export function salted(D) {
  const { z, g } = D, S = D.sky.sea?.salt, n = z.length, out = (D.salt = new Uint16Array(n)); if (!S) return; const pos = D.kind === 'planet' ? null : D.pos, w = Math.sqrt(S.length * 2), o = { w, h: w / 2, wrap: true }, there = Float32Array.from(S, (v) => (v > 0 ? 1 : 0));
  for (let i = 0; i < n; i++) { if (z[i] > 0) continue; let u, v; if (pos) { u = Math.atan2(pos[i * 3 + 2], pos[i * 3]) / (2 * Math.PI); v = 0.5 - Math.asin(clamp(pos[i * 3 + 1], -1, 1)) / Math.PI; } else { u = ((i % g.w) + 0.5) / g.w; v = (((i / g.w) | 0) + 0.5) / g.h; } const x = (u < 0 ? u + 1 : u) * w - 0.5, y = (v * w) / 2 - 0.5, a = sample(there, o, x, y); out[i] = Math.min(65_535, 100 * (a > 0.01 ? sample(S, o, x, y) / a : SALT) + 0.5); } // where only the finer map has water: the mean
}
