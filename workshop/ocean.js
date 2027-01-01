import { clamp } from './noise.js';
import { blank, aside, steps } from './water.js';
import { run } from './loops.js';
import { level, grids, solve } from './solver.js';
import { SALT, WATER, EDDIES, DEEP, FULL, losses, shape, links, straits, overturn } from './deep.js';
import { PAR } from './climate.js'; // what the air loses to space and what its storms carry: the same numbers as in the energy balance there

// The sea. The wind drags the water along and turns whole oceans into gyres; because the planet's spin is felt more the farther one is from the
// equator, their western rims shrink to narrow streams like the Gulf Stream or the Kuroshio (Stommel 1948, Trans. AGU 29, 202-206). Every cell,
// and every land mass as a whole, keeps its balance of wind, spin and friction, so islands and currents around the whole planet come out by
// themselves (Godfrey 1989, Geophys. Astrophys. Fluid Dyn. 45, 89-112, here with friction). The uppermost water also moves aside of the wind (Ekman). Where
// that drives it apart, water wells up from below; where it crowds, it sinks, and returns there. This shallow round trip carries much of the heat in the tropics
// (Klinger & Marotzke 2000, J. Phys. Oceanogr. 30, 696-705). The deep overturning is in deep.js.

const SPIN = 7.292e-5, RADIUS = 6.371e6; // rad/s; m
const DRAG = 1.2 * 1.3e-3; // density of air times the drag of the sea's surface
const TURNS = [4, 16, 28, 40], MORE = 16, PACE = 0.7; // after which turns the deep sea is worked out, how many may follow, and how far it goes toward each new answer. On the real Earth 0.2 to 0.4 °C and 0.14 g/kg from the answer after 248 turns
const SLOW = 1.5e-6; // 1/s, friction of the gyres: western streams get SLOW/beta = 75 km wide, textbooks give 50 to 100. Calibrated within that on the current through Drake Passage under the observed wind
const HOLD = 1 / 172_800; // 1/s, friction of the wind-driven layer: 2 days. Chosen; sets how wide the upwelling at the equator is, half or double changes the heat across 24 degrees by a few percent
const PART = 0.2; // how much of a gyre flows within the stirred layer, and how deep that is (m). Chosen; anything from 0 to 0.5 moves the heat across 24 degrees by a tenth
const TOUCH = 20; // W/m2/K from water to air: 17 in the North Pacific, 9 to 33 in the North Atlantic (Park et al. 2005, J. Climate 18, 4582-4599)
const CLOSE = 0.03, PAST = 4; // °C; steps
const STIR = 1e-7; // m/s, mixing between the two layers of water: 1e-5 m2/s (tracer of Ledwell et al. 1993, Nature 364, 701-703) over 100 m. Tides over rough ground can add to this

// How much water turns around each point, m3/s, for land and wind stress. Returns what is left of the error, as a part of the wind's push
function gyres(g, land, tx, ty, spin, edge, psi, least) {
  const { w, h } = g, N = w * h, [L, R] = steps(g).sides, id = blank(N, 'i', false), queue = blank(N, 'i', false), n = run.masses(id, queue, land, w, h);
  const top = level(n, queue[0], 4 * N); run.knit(id, top.start, top.col, top.val, top.dia, top.b, tx, ty, Float64Array.from(g.lat, (l) => (2 * spin * Math.cos(l)) / RADIUS), edge, w, h, n, g.dy, g.dx, SLOW, L, R);
  const left = solve(grids(top), 0, top.x, top.b, 30, least); for (let i = 0; i < N; i++) psi[i] = top.x[id[i]]; return left; // the last land mass stands still, the rest counts from there
}
// The mixture of the vectors D that comes closest to r
function best(D, r, n) { const m = D.length, A = D.map((d, i) => [...D.map((e, j) => (j > i ? 0 : run.dot(d, e, n))), run.dot(d, r, n)]); for (let i = 0; i < m; i++) { A[i][i] *= 1 + 1e-9; for (let j = i + 1; j < m; j++) A[i][j] = A[j][i]; } for (let p = 0; p < m; p++) for (let i = 0; i < m; i++) if (i !== p) { const f = A[i][p] / A[p][p]; for (let j = p; j <= m; j++) A[i][j] -= f * A[p][j]; } return A.map((a, i) => a[m] / a[i] || 0); }
// Takes x and the steps it made so far, and changes it to the best guess of where it is going (Anderson mixing)
function mixer(x) {
  const n = x.length, [now, step, was, old] = [0, 0, 0, 0].map(() => blank(n, 'd', false)), D = [], G = []; let fresh = true; now.set(x);
  return (again) => {
    if (again) { D.length = G.length = 0; now.set(x); fresh = true; return; }
    step.set(x); run.shift(step, now, -1, n); if (!fresh) { const d = D.length < PAST ? blank(n, 'd', false) : D.shift(), q = G.length < PAST ? blank(n, 'd', false) : G.shift(); d.set(step); run.shift(d, was, -1, n); q.set(x); run.shift(q, old, -1, n); D.push(d); G.push(q); } fresh = false; was.set(step); old.set(x);
    const c = best(D, step, n); if (c.some((f) => Math.abs(f) > 5)) D.length = G.length = 0; else c.forEach((f, j) => run.shift(x, G[j], -f, n)); now.set(x);
  };
}
// land: 1 or 0, wind: its u and v in m/s, warmth: °C of the sea by itself, spin: rad/s against the stars, stir: see STIR.
// Gives {u, v in m/s, warm: how much warmer or colder the water is through its currents, in °C, heat: what they bring, W/m2 (zero on land, and over the whole sea together), well: m/s of water from below, warm and well reach one cell ashore, left: the error}
export function ocean(g, land, u, v, warmth, { spin = SPIN, stir = STIR, least = 0.005, salt = null, more = null } = {}) {
  const { w, h, dy } = g, n = w * h, [L, R] = steps(g).sides, F = (k = n) => blank(k), out = { u: F(), v: F(), warm: F(), heat: F(), well: F(), left: 0 }, edge = blank(h + 1, 'd'); for (let y = 1; y < h; y++) edge[y] = dy * Math.sin((Math.PI * y) / h);
  if (salt) out.salt = F(); let wet = 0; for (let i = 0; i < n; i++) if (land[i] <= 0) wet++; if (!wet) return out;
  aside(() => {
    const tx = F(), ty = F(), psi = blank(n, 'd'), [gx, gy, ex, ey] = [F(), F(), F(), F()]; run.drag(tx, ty, u, v, n, DRAG); out.left = gyres(g, land, tx, ty, spin, edge, psi, least);
    run.streams(gx, gy, ex, ey, out.u, out.v, out.well, F(), F(), psi, land, tx, ty, spin, HOLD, PART, DEEP, w, h, dy, g.dx, g.lat, edge, L, R); if (more) more({ psi, tx, ty, gx, gy, ex, ey });
    /* warmth on cells twice as wide: what flows through their sides is added up, so nothing is lost */
    const W = w / 2, H = h / 2, m = W * H, N = 5 * m, d = () => blank(m, 'd'), x = blank(N, 'd'), [T, B, air, S, Z] = [0, 1, 2, 3, 4].map((k) => x.subarray(k * m, k * m + m)), [by, sea, all, qx, qy, px, py, Q, kx, ky, gain, wx, wy, fx] = Array.from({ length: 14 }, d), rim = blank(H + 1, 'd'); for (let y = 0; y <= H; y++) rim[y] = edge[y * 2] * 2;
    for (let y = 0, i = 0; y < h; y++) { const size = (dy * (edge[y] + edge[y + 1])) / 2; for (let x = 0; x < w; x++, i++) { const k = (y >> 1) * W + (x >> 1); all[k] += size; if (land[i] <= 0) { sea[k] += size; by[k] += size * warmth[i]; } if (x & 1) { const e = WATER * ex[i], a = WATER * gx[i]; wx[k] += e; qx[k] += e + PART * a; px[k] += (1 - PART) * a - e; } if (!(y & 1)) { const e = WATER * ey[i], a = WATER * gy[i]; wy[k] += e; qy[k] += e + PART * a; py[k] += (1 - PART) * a - e; } } }
    for (let k = 0; k < m; k++) { if (sea[k] > 0) T[k] = B[k] = by[k] /= sea[k]; S[k] = Z[k] = SALT; } const base = { x: px.slice(), y: py.slice() };
    const c = { W, H, n: m, sea, rim, wx, wy, up: d(), down: d(), X: d(), Y: d(), cold: d(), drop: d(), full: d(), sum: 0, pace: PACE, Td: 0, Sd: SALT, D: 500 }; /* the deep sea */ c.keep = () => { c.fill(B, Z); let t = 0, a = 0; for (const k of c.main) { t += sea[k] * FULL; a += sea[k] * (DEEP * S[k] + c.D * Z[k] + (FULL - DEEP - c.D) * c.Sd); } const e = SALT - a / t; for (const k of c.main) { S[k] += e; Z[k] += e; } c.Sd += e; }; c.fill = (B, Z) => { let a = 0, b = 0, t = 0; for (let k = 0; k < m; k++) if (c.down[k] > 0) { t += c.down[k]; a += c.down[k] * Math.max(-1.8, B[k] - c.drop[k]); b += c.down[k] * Z[k]; } if (t > 0) { c.Td = a / t; c.Sd = b / t; } };
    if (salt) {
      shape(c, g, land, salt.floor); links(c); const lost = losses(c, salt, g, land, u, v); out.lost = lost.left; for (let k = 0; k < m; k++) gain[k] = c.part[k] ? 0 : lost[k] * WATER * SALT; /* seas cut off from the rest keep the mean: how salty they get is a matter of their past */ if (salt.cold) { for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (land[i] <= 0) c.cold[(y >> 1) * W + (x >> 1)] += (salt.cold[i] * dy * (edge[y] + edge[y + 1])) / 2; for (let k = 0; k < m; k++) if (sea[k] > 0) c.cold[k] /= sea[k]; }
      straits(c, kx, ky, null, g, spin);
    }
    const block = blank(128 * 128, 'd'), brine = blank(128 * 128, 'd'), lack = blank(128, 'd'), lifts = blank(128, 'd'), size = W / 16, LOSE = PAR.B, MIX = PAR.D * 10_330 * 1004, flat = d(), deep = () => (salt ? c.D : 0), loop = (M) => { if (!(c.sum > 0)) return; const up = new Float64Array(128), down = new Float64Array(128); for (let k = 0; k < m; k++) { const a = ((((k / W) | 0) / size) | 0) * 16 + (((k % W) / size) | 0); up[a] += c.up[k]; down[a] += c.down[k]; } for (let a = 0; a < 128; a++) { M[a * 129] += down[a]; for (let b = 0; b < 128; b++) M[a * 128 + b] -= (up[a] * down[b]) / c.sum; } }, /* what sinks in one region comes up in others */
      knots = () => { run.regions(block, all, qx, qy, px, py, kx, ky, rim, W, H, dy * 2, LOSE, MIX, DEEP + deep(), size); loop(block); run.halves(block, 128); if (salt) { run.regions(brine, all, qx, qy, px, py, kx, ky, rim, W, H, dy * 2, 1e-3, 0, DEEP + deep(), size); loop(brine); run.halves(brine, 128); } }; knots();
    /* a few turns, then whole regions at once, then the best guess from the last steps (Anderson mixing). Now and then the deep sea is worked out anew */
    const close = [mixer(x.subarray(0, 3 * m)), mixer(x.subarray(3 * m))], last = salt ? TURNS[TURNS.length - 1] : 0;
    for (out.turns = 4; ; out.turns += 4) {
      if (salt) c.fill(B, Z);
      out.change = run.mingle(T, B, air, S, Z, by, sea, all, gain, qx, qy, px, py, kx, ky, c.up, c.down, c.drop, rim, W, H, dy * 2, TOUCH, LOSE, MIX, WATER * stir, DEEP, deep(), c.Td, c.Sd, c.full, 4);
      if (salt) c.fill(B, Z);
      run.brought(Q, T, B, qx, qy, px, py, kx, ky, c.up, c.down, c.drop, DEEP, deep(), c.Td, W, H); if (out.turns > last && (out.change < CLOSE || out.turns >= last + (salt ? MORE : 72))) break;
      run.missing(lack, Q, air, all, rim, W, H, dy * 2, LOSE, MIX, size); run.exact(lifts, lack, block, 128); run.lift(T, B, air, lifts, W, H, size);
      if (salt) { run.brought(fx, S, Z, qx, qy, px, py, kx, ky, c.up, c.down, flat, DEEP, deep(), c.Sd, W, H); for (let k = 0; k < m; k++) fx[k] += gain[k]; run.missing(lack, fx, flat, all, rim, W, H, dy * 2, 0, 0, size); run.exact(lifts, lack, brine, 128); for (let k = 0; k < 128; k++) lifts[k] = clamp(lifts[k], -2, 2); run.lift(S, Z, flat, lifts, W, H, size); flat.fill(0); for (const l of c.lists.slice(1)) for (const k of l) S[k] = Z[k] = SALT;
        c.keep(); } /* every sea keeps its salt */
      if (salt && TURNS.includes(out.turns)) { overturn(c, T, B, S, Z, g, spin, salt.mixing ?? 1); straits(c, kx, ky, c.rho, g, spin); for (let k = 0; k < m; k++) { px[k] = base.x[k] + c.X[k]; py[k] = base.y[k] + c.Y[k]; } knots(); close.forEach((f) => f(true)); continue; }
      close[0](); if (salt) { close[1](); for (let k = 3 * m; k < N; k++) x[k] = clamp(x[k], 0, 300); }
    }
    if (salt) c.keep(); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const k = (y >> 1) * W + (x >> 1); if (land[i] <= 0) { out.warm[i] = T[k] - by[k]; out.heat[i] = Q[k] / sea[k]; if (salt) out.salt[i] = S[k]; } } if (more) more({ T, B, air, S, Z, by, sea, all, Q, W, H, deep: c, gain }); run.ashore(out.warm, land, w, h); run.ashore(out.well, land, w, h);
    if (salt) { run.ashore(out.salt, land, w, h); out.sinks = c.spots.filter((s) => s.flow > 1e5).map((s) => ({ lat: s.lat, lon: s.lon, flow: s.flow / 1e6, temp: s.temp, salt: s.salt, bottom: s.behind })).sort((a, b) => b.flow - a.flow); out.deep = { temp: c.Td, salt: c.Sd, light: c.D, winds: c.ring.map((v) => v / 1e6), mixed: c.mixed / 1e6 }; }
  }); return out;
}
// How much of the sea is covered with ice at some °C of its surface. Sea water freezes at -1.8 °C (as in HadISST, Rayner et al. 2003, J. Geophys. Res.); closed 4 °C below that, which is calibrated, for the more ice the colder the surface between floes and water
export const frozen = (t) => clamp((-1.8 - t) / 4);
