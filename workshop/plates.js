import { rng, clamp, quantile } from './noise.js';
import { run, cellAt } from './loops.js';
import { blank, copy, aside, own as keep } from './swift.js';

// Plates on a sphere. A supercontinent breaks up and its pieces drift

// Rows of latitude, each with as many cells as fit
let last = null;
export function sphere(R) {
  if (last?.R === R) return last; const n = new Int32Array(R), first = new Int32Array(R + 1); for (let r = 0; r < R; r++) { n[r] = Math.max(4, Math.round(2 * R * Math.cos(((r + 0.5) / R - 0.5) * Math.PI))); first[r + 1] = first[r] + n[r]; }
  // row 0 is at y = -1
  const N = first[R], rows = new Int32Array(8194), edge = new Float64Array(R + 1); for (let r = 0; r <= R; r++) edge[r] = Math.sin((r / R - 0.5) * Math.PI); for (let i = 0; i < 8194; i++) rows[i] = Math.min(R - 1, ((Math.asin(Math.min(1, i / 4096 - 1)) + Math.PI / 2) * (R / Math.PI)) | 0);
  const P = new Float32Array(N * 3), nb = new Int32Array(N * 8), find = [R, rows, edge, n, first]; run.ball(...find, P, nb); return (last = { R, N, P, nb, find, at: (x, y, z) => cellAt(x, y, z, ...find) });
}

let pairs = null; // 1 / (1 - cosine between places), for stir
const nearness = (Q) => { if (!pairs) { pairs = new Float32Array(ZONES * ZONES); for (let a = 0; a < ZONES; a++) for (let b = 0; b < a; b++) pairs[a * ZONES + b] = pairs[b * ZONES + a] = 1 / (1 - Math.min(Q[a * 3] * Q[b * 3] + Q[a * 3 + 1] * Q[b * 3 + 1] + Q[a * 3 + 2] * Q[b * 3 + 2], 0.99)); } return copy(pairs); };
const OCEAN = 1, LANDCRUST = 2, STEP = 5; // My
function turn(m, ax, ay, az, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, r = [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay, t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax, t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c], o = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
  return o;
}
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

// What the crust remembers, for ores and fuels
export const PAST = ['old', 'arc', 'clash', 'torn', 'peat', 'salt', 'ooze', 'isle', 'cover', 'reef'];
const SEACRUST = 34; // km, floats at the height of the sea
const FLOATS = ['thick', 'born', 'fresh', 'volc', 'fold', 'grew', 'stretch', 'since', 'press', 'laid', ...PAST], MOST = 40;
const SEAFLOOR = 7.1; // km, new sea floor
const MAGMA = 0.74; // km of new crust for each km2 that goes down
const THICKEST = 70; // km, as under Tibet
const TERRANE = 15;
const YIELDS = 0.25;
const ZONES = 500;
const TORN = 24;
// N for each m of edge, calibrated. RIDGE: the push of a ridge
const SLAB = 1e13, RIDGE = 3e12;
const DRAG = 1e15, KEEL = 2, ROOTED = 0.5; // Pa s/m, calibrated
const CLASH = 3e22; // Pa s, calibrated: continent against continent
const FASTEST = 200; // km/My
const PILE = 4000;
const RESIST = 2.5e12;
const GROWN = 660;
const SINKS = 185;
const STIR = 2.65e-18; // m/s for each km2 of slab, calibrated
const STRENGTH = 1e12;
const OPENS = 8; // mm a year: slower rifts fail
const STILL = 2;
const SUTURE = 130;

// {G, kind, thick (km), age (My), fresh (raised lately), volc (m), grew (km/My), stretch (beta), since (My), trench, book} and PAST. keep: how much of the crust stays when continents collide
export function drift(o = {}, R = 140, tell = null) { const G = sphere(R); return { ...aside(() => keep(drifting(o, G, tell))), G }; }
function drifting({ seed = 1, years = 200, count = 12, crust = 0.43, keep = 0.75 }, G, tell) { // calibrated
  const { R, N, find, at } = G, P = copy(G.P), nb = copy(G.nb, 'i'), r = rng(seed), s = (seed % 100_000) * 13 + 7, lumps = (scale, z, many) => { const a = blank(N, 'f', false); run.rough(N, P, scale, z, many, a); return a; };
  const spot = () => { const y = r() * 2 - 1, a = r() * 6.2832, c = Math.sqrt(1 - y * y); return [c * Math.cos(a), y, c * Math.sin(a)]; };

  // the supercontinent
  const mid = unit([Math.cos(r() * 6.28), (r() - 0.5) * 0.9, Math.sin(r() * 6.28)]), score = lumps(1.7, s, 5); for (let i = 0; i < N; i++) score[i] = (P[i * 3] * mid[0] + P[i * 3 + 1] * mid[1] + P[i * 3 + 2] * mid[2]) * 1.1 + 1.25 * score[i];
  const line = quantile(score, 1 - crust);

  // one block of memory for all plates, one after the other
  const stuff = blank(N * MOST * FLOATS.length, 'f', false), all = Object.fromEntries(FLOATS.map((k, f) => [k, stuff.subarray(f * N * MOST, (f + 1) * N * MOST)])), kinds = blank(N * MOST, 'b'), plates = [], M = new Float64Array(9 * MOST), C = new Float64Array(4 * MOST), rank = new Float64Array(MOST), sum = new Float64Array(6);
  const make = () => { const id = plates.length, from = id * N, p = { id, from, kind: kinds.subarray(from, from + N), m: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), axis: [0, 1, 0], w: 0, local: [0, 1, 0], alive: true, broke: -1e9 }; for (const k of FLOATS) p[k] = all[k].subarray(from, from + N).fill(0); rank[id] = r(); plates.push(p); return p; };
  const seeds = []; while (seeds.length < count) { const p = spot(); if (seeds.every((q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.8)) seeds.push(p); else if (r() < 0.02) seeds.push(p); }
  seeds.forEach(make); const [n1, n2, n3, cores, thick, olds, floor] = [[2, 1000, 4], [2, 2000, 4], [2, 3000, 4], [2.6, 4000, 3], [3, 5000, 4], [2.3, 8000, 3], [2, 6000, 3]].map(([f, z, n]) => lumps(f, s + z, n));
  const spread = blank(N), dive = blank(MOST * MOST, 'b'), older = new Float64Array(MOST * MOST), rub = new Float64Array(MOST * MOST), Q = new Float64Array(3 * ZONES), zone = blank(N, 'i'), cold = new Float64Array(ZONES), flow = new Float64Array(3 * ZONES), sunk = new Float64Array(MOST * MOST).fill(GROWN), went = new Float64Array(MOST * MOST), times = new Float64Array(MOST * MOST), pull = blank(N * 3), CELL = Math.PI / R, crowd = blank(N * 8, 'f', false), bins = new Float64Array(32), crushed = blank(N + 1, 'i'), first = blank(N * MOST, 'i', false), once = blank(N, 'i'), rest = blank(N, 'i', false), mark = blank(N, 'i'), pick = blank(N, 'i', false), sorted = Array.from({ length: N }, (_, i) => i).filter((i) => score[i] <= line).sort((a, b) => floor[a] - floor[b] || a - b); sorted.forEach((i, k) => { spread[i] = k / sorted.length; });
  // a ring of trenches around it, as around Pangaea
  for (let i = 0; i < N; i++) {
    const a = P[i * 3] + 0.3 * n1[i], b = P[i * 3 + 1] + 0.3 * n2[i], c = P[i * 3 + 2] + 0.3 * n3[i]; const land = score[i] > line; let best = 0, d = -9; for (let k = 0; k < seeds.length; k++) { if ((k === 0) !== land) continue; const q = seeds[k], e = a * q[0] + b * q[1] + c * q[2]; if (e > d) { d = e; best = k; } }
    const j = best * N + i; kinds[j] = land ? LANDCRUST : OCEAN; if (land) { const old = Math.max(0, 1 - Math.abs(cores[i]) * 7); all.thick[j] = Math.min(36.5, 28.5 + (score[i] - line) * 34) + 22 * thick[i] + 6 * old;
      all.old[j] = clamp(0.9 * (score[i] - line) + 1.5 * olds[i] + 0.25 - 0.8 * old, 0, 1); all.cover[j] = 1300 * Math.max(0, 1 + 1.5 * floor[i] - 0.7 * old) * (1.7 - 1.3 * all.old[j]); /* m, calibrated. Least on old mountain belts and the oldest cores */ } else { all.born[j] = -years - 180 * (1 - Math.sqrt(1 - spread[i])); all.thick[j] = SEAFLOOR; }
  }
  const place = ({ m, local: q }) => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]];
  const measure = (p) => { run.extent(N, P, kinds, p.from, sum); p.size = sum[4]; p.land = sum[5]; if (!p.size) { p.alive = false; return; } p.local = [sum[0], sum[1], sum[2]]; p.reach = Math.cos(Math.min(Math.PI, Math.acos(clamp(sum[3], -1, 1)) + 0.04)); };
  for (const p of plates) measure(p);
  // hotspots: 0.05 km3 of lava a year each
  const hot = Array.from({ length: 16 }, () => ({ at: spot(), force: 0.35 + r() * 0.9 }));

  const out = { kind: blank(N, 'b'), trench: blank(N, 'b'), age: blank(N), ...Object.fromEntries(FLOATS.filter((k) => k !== 'born').map((k) => [k, blank(N)])) }, own = blank(N, 'i'), loc = blank(N, 'i'), gaps = blank(N, 'i'), met = blank(MOST * MOST, 'i'), [gain, more, arc, melt, hit, old, damp, sunny] = Array.from({ length: 8 }, () => blank(N)), steps = Math.round(years / STEP), seen = blank(N * MOST, 'i').fill(-1), book = new Float64Array(6), turning = new Float64Array(9 * MOST), spin = new Float64Array(3 * MOST), area = 5.101e14 / N, edge = (20_015_000 / R) * (Math.PI / 4);
  for (let a = 0; a < ZONES; a++) { const y = 1 - (2 * a + 1) / ZONES, c = Math.sqrt(1 - y * y), o = a * 2.399963; Q[a * 3] = c * Math.cos(o); Q[a * 3 + 1] = y; Q[a * 3 + 2] = c * Math.sin(o); } run.near(N, P, ZONES, Q, zone); const close = nearness(Q);
  let start = 0; for (const p of plates) start += crustOf(p);
  for (let i = 0; i < N; i++) { const lat = Math.abs(Math.asin(P[i * 3 + 1])) * 57.3; damp[i] = Math.exp(-((lat / 11) ** 2)) + 0.75 * Math.exp(-(((lat - 52) / 11) ** 2)); sunny[i] = Math.exp(-(((lat - 24) / 9) ** 2)); }
  for (let t = 0; t <= steps; t++) {
    const now = -years + t * STEP; for (const a of [gain, more, arc, melt, hit, met]) a.fill(0); if (t) for (const p of plates) if (p.alive) p.m = turn(p.m, ...p.axis, p.w * STEP);
    const on = Int32Array.from(plates.filter((p) => p.alive), (p) => p.id); for (const k of on) { const p = plates[k]; M.set(p.m, k * 9); C.set(place(p), k * 4); C[k * 4 + 3] = p.reach; }
    const left = run.layers(N, P, MOST, on, on.length, M, C, rank, ...find, kinds, all.thick, all.born, own, loc, hit, more, gain, melt, arc, met, gaps, keep, MAGMA, seen, t, book, dive, all.press, crushed);
    // slabs in the deep mantle
    if (!t) { const ring = []; for (let i = 0; i < N; i++) for (let q = 0; q < 8; q += 2) { const k = own[nb[i * 8 + q]]; if (k >= 0 && k !== own[i] && kinds[loc[i]] === OCEAN && kinds[loc[nb[i * 8 + q]]] === LANDCRUST) { ring.push(i); break; } } for (const i of ring) cold[zone[i]] += (3.4e6 * SINKS) / ring.length; }
    else { for (let b = 0; b < ZONES; b++) cold[b] *= 1 - STEP / SINKS; run.fallen(N, zone, arc, melt, area * 1e-6, cold); } if (t % 2 === 0) run.stir(ZONES, close, Q, cold, STIR, flow);
    for (let c = 0; crushed[c] >= 0; c++) crush(crushed[c]);
    // where plates have parted
    run.darn(N, P, nb, own, loc, kinds, stuff, FLOATS.length, MOST, M, C, on, on.length, ...find, gaps, left, now, TORN, SEAFLOOR, s + t * 7919, rest, mark, pick);
    for (const a of [gain, gain, melt, melt, hit]) run.belt(a, old, own, nb, N, kinds, loc, 0); run.belt(more, old, own, nb, N, kinds, loc, LANDCRUST); run.belt(arc, old, own, nb, N, kinds, loc, OCEAN);
    run.once(N, own, loc, first, once, more, gain, arc, melt, hit); run.age(N, P, nb, once, loc, STEP, TERRANE, more, gain, arc, melt, hit, kinds, all.thick, all.fresh, all.volc, all.fold, all.grew, all.stretch, all.old, all.arc, all.clash, MAGMA, PILE, book, now < -25 ? 1 : 0); for (let q = 0; q < 4 && run.sag(N, nb, own, loc, kinds, all.thick, all.grew, THICKEST, STEP, q > 2 ? 1 : 0, book); q++);
    run.bury(N, P, nb, own, loc, STEP, SEACRUST, damp, sunny, gain, kinds, all.thick, all.fresh, all.torn, all.isle, all.cover, all.reef, all.peat, all.salt, all.ooze, all.laid);
    for (const h of hot) { const i = at(...h.at); if (own[i] >= 0) { const pour = (i, v) => { const j = loc[i]; all.volc[j] += h.force * v * Math.max(0, 1 - all.volc[j] / PILE); }; pour(i, 2300); for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] === own[i]) pour(j, 420); } } }
    for (let k = t ? 1 : 12; k; k--) balance(now, t ? 0 : 1);
    // how much has gone down below each plate, km
    for (let k = 0; k < sunk.length; k++) sunk[k] = !t ? (times[k] ? GROWN : 0) : times[k] ? sunk[k] + (went[k] / times[k]) * 3.156e10 * STEP : sunk[k] * 0.5;
    // continents that have met grow together in time
    for (let a = 0; a < MOST; a++) for (let b = a + 1; b < MOST; b++) { const n = rub[a * MOST + b] + 0; if (n > 5 && t < steps && now - Math.max(plates[a].broke, plates[b].broke) >= 30 && plates[a].alive && plates[b].alive && ((rub[b * MOST + a] / n) * 3.156e10 < STILL)) join(plates[a], plates[b]); }
    for (let key = 0; key < met.length; key++) {
      const n = met[key]; if (n < 3) continue; const a = plates[Math.floor(key / MOST)], b = plates[key % MOST]; if (!a.alive || !b.alive) continue;
      a.seam ||= new Map(); const k = (a.seam.get(b.id) || 0) + n; a.seam.set(b.id, k); if (k > SUTURE && t < steps) join(a, b);
    }
    if (tell?.due?.() !== false && tell) { fill(now); tell(-now, { ...out, G }, t / steps); }
    if (t % 4 === 0) for (const p of plates) if (p.alive) measure(p);
    if (t % 2 && t < steps - 3) for (const p of plates.slice()) if (p.alive && p.land > N * 0.045 && now - p.broke >= 20 && plates.length < MOST) { const cut = weakest(p); if (cut.pull > OPENS) rift(p, cut.n, cut.off, now); }
  }
  // The edge of a continent is pushed into what lies behind it
  function crush(j) { const from = Math.floor(j / N) * N, all8 = new Set(); for (let q = 0; q < 8; q++) { const a = from + nb[(j - from) * 8 + q]; if (a !== j && kinds[a] === LANDCRUST) all8.add(a); } const e = all.thick[j] / all8.size; if (!all8.size) book[0] += all.thick[j]; for (const a of all8) { all.thick[a] += e; all.grew[a] += (0.5 * e) / STEP; all.fresh[a] += 1; all.fold[a] += 1; all.arc[a] += all.arc[j] / all8.size; } }
  function under(p, i) { const m = p.m, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return p.from + at(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z); }
  // The turn at which a plate's forces and the mantle's drag are even
  function balance(now, ring) {
    const YEAR = 3.156e13, A = turning.fill(0); for (const p of plates) for (let e = 0; e < 3; e++) spin[p.id * 3 + e] = p.alive ? (p.axis[e] * p.w) / YEAR : 0;
    older.fill(0); rub.fill(0); went.fill(0); times.fill(0); run.push(N, P, nb, own, loc, kinds, all.born, all.old, ROOTED, MOST, dive, older, all.press, YIELDS * STEP * YEAR, rub, pull, ring, sunk, went, times, RESIST, zone, flow, spin, A, now, edge, area, SLAB, RIDGE, DRAG, KEEL, CLASH); decide();
    for (const p of plates) { if (!p.alive) continue; const [a, b, c, d, e, f, x, y, z] = A.subarray(p.id * 9, p.id * 9 + 9), u = d * f - e * e, v = c * e - b * f, w = b * e - c * d, D = a * u + b * v + c * w; if (!(D > 1e-5 * (a + d + f) ** 3)) continue;
      const to = [u * x + v * y + w * z, v * x + (a * f - c * c) * y + (b * c - a * e) * z, w * x + (b * c - a * e) * y + (a * d - b * b) * z].map((k, i) => (0.5 * k * YEAR) / D / 6.371e6 + 0.5 * p.axis[i] * p.w), l = Math.hypot(...to); p.w = Math.min(l, FASTEST / 6371); if (l > 1e-9) p.axis = to.map((k) => k / l); }
  }
  // Which of two plates goes down. It stays so while they meet
  function decide() { for (let a = 0; a < MOST; a++) for (let b = a + 1; b < MOST; b++) { const u = a * MOST + b, v = b * MOST + a; if (!older[u] && !older[v]) dive[u] = dive[v] = 0; else if (!dive[u] && !dive[v]) dive[older[u] > older[v] ? u : v] = 1; } }
  // Puts b's crust onto a
  function join(a, b) {
    const A = a.m, B = b.m, had = crustOf(b), put = []; let lost = 0, sum = 0;
    for (let j = 0; j < N; j++) {
      const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], X = A[0] * x + A[1] * y + A[2] * z, Y = A[3] * x + A[4] * y + A[5] * z, Z = A[6] * x + A[7] * y + A[8] * z, k = at(B[0] * X + B[3] * Y + B[6] * Z, B[1] * X + B[4] * Y + B[7] * Z, B[2] * X + B[5] * Y + B[8] * Z), land = b.kind[k] === LANDCRUST; if (!b.kind[k]) continue;
      if (a.kind[j] === LANDCRUST) { if (land) { a.thick[j] += b.thick[k] * keep; lost += b.thick[k]; } } else if (land || !a.kind[j]) { move(b, k, a, j); if (land) { put.push(j); sum += b.thick[k]; } }
    }
    const f = sum ? clamp((had - lost) / sum, 0.8, 1.25) : 0; for (const j of put) a.thick[j] *= f; book[0] += lost * (1 - keep); book[4] += had - lost - sum * f;
    b.alive = false; for (let k = 0; k < MOST; k++) for (const [u, v] of [[a.id * MOST + k, b.id * MOST + k], [k * MOST + a.id, k * MOST + b.id]]) sunk[u] = Math.max(sunk[u], sunk[v]); b.kind.fill(0); measure(a); for (let i = 0; i < N; i++) if (own[i] === b.id) { loc[i] = under(a, i); own[i] = kinds[loc[i]] ? a.id : -1; } for (const p of plates) p.seam?.delete(b.id);
  }
  function crustOf(p) { let sum = 0; for (let j = 0; j < N; j++) if (p.kind[j] === LANDCRUST) sum += p.thick[j]; return sum; }
  function move(b, k, a, j) { a.kind[j] = b.kind[k]; for (const f of FLOATS) a[f][j] = b[f][k]; }
  // Where a continent is pulled apart hardest, mm a year
  function weakest(p) { run.tear(N, P, pull, own, loc, kinds, all.old, p.id, ROOTED, KEEL, CELL, DRAG * area, STRENGTH, crowd, bins); return { pull: bins[0], n: [bins[1], bins[2], bins[3]], off: bins[4] }; }
  // Tears a plate in two along a ragged line. n, off: a cut
  function rift(p, N0, off, now) {
    const q = make(); q.m = Float64Array.from(p.m); q.axis = [...p.axis]; q.w = p.w; p.broke = q.broke = now; for (const a of [sunk, dive]) for (let k = 0; k < MOST; k++) { a[q.id * MOST + k] = a[p.id * MOST + k]; a[k * MOST + q.id] = a[k * MOST + p.id]; } const m = p.m, n = [m[0] * N0[0] + m[3] * N0[1] + m[6] * N0[2], m[1] * N0[0] + m[4] * N0[1] + m[7] * N0[2], m[2] * N0[0] + m[5] * N0[1] + m[8] * N0[2]];
    aside(() => { const side = lumps(2.2, s + 7000 + p.id * 77 + plates.length * 991, 5); for (let j = 0; j < N; j++) if (p.kind[j]) { const e = P[j * 3] * n[0] + P[j * 3 + 1] * n[1] + P[j * 3 + 2] * n[2] - off + 0.42 * side[j], near = 1 - Math.abs(e) / 0.05; if (near > 0 && p.kind[j] === LANDCRUST) p.torn[j] += near; if (e > 0) { move(p, j, q, j); p.kind[j] = 0; } } });
    measure(p); measure(q);
  }
  function fill(now, names = ['thick', 'fresh', 'volc', 'fold']) { for (let i = 0; i < N; i++) if (own[i] >= 0) { out.kind[i] = kinds[loc[i]]; out.age[i] = Math.max(0, now - all.born[loc[i]]); } for (const k of names) { const a = out[k], b = all[k]; for (let i = 0; i < N; i++) if (own[i] >= 0) a[i] = b[loc[i]]; } }
  fill(0, Object.keys(out).filter((k) => all[k])); const km3 = area / 1e6, [down, arcs, grown, worn, grid] = book; out.book = { start: start * km3, arcs: arcs * km3, grown: grown * km3, down: down * km3, worn: worn * km3, grid: grid * km3, end: plates.reduce((t, p) => t + crustOf(p), 0) * km3 };
  for (let i = 0; i < N; i++) if (out.kind[i] === OCEAN && out.age[i] > 15) for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] !== own[i] && out.fresh[j] > 0.8 && (out.kind[j] === LANDCRUST || out.volc[j] > 1200)) out.trench[i] = 1; }
  return out;
}
