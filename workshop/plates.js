import { rng, clamp, quantile } from './noise.js';
import { run, cellAt } from './loops.js';
import { blank, copy, aside, own as keep } from './swift.js';

// Plates on a sphere. A supercontinent breaks up and its pieces drift, each plate turning about an axis of its own. Where plates part, new
// ocean floor forms and sinks as it cools. Where they meet, ocean floor dives below and raises a chain of volcanoes, and continents crumple.
// Each plate keeps its crust on a grid that turns with it, so nothing blurs, however long it drifts (as in Cortial et al. 2019).

// Cells of about the same size: rows of latitude, each with as many as fit
let last = null; // it takes a while and never changes
export function sphere(R) {
  if (last?.R === R) return last; const n = new Int32Array(R), first = new Int32Array(R + 1); for (let r = 0; r < R; r++) { n[r] = Math.max(4, Math.round(2 * R * Math.cos(((r + 0.5) / R - 0.5) * Math.PI))); first[r + 1] = first[r] + n[r]; }
  // to find the cell at a place. y points to the south pole's opposite: row 0 is at y = -1
  const N = first[R], rows = new Int32Array(8194), edge = new Float64Array(R + 1); for (let r = 0; r <= R; r++) edge[r] = Math.sin((r / R - 0.5) * Math.PI); for (let i = 0; i < 8194; i++) rows[i] = Math.min(R - 1, ((Math.asin(Math.min(1, i / 4096 - 1)) + Math.PI / 2) * (R / Math.PI)) | 0);
  const P = new Float32Array(N * 3), nb = new Int32Array(N * 8), find = [R, rows, edge, n, first]; run.ball(...find, P, nb); return (last = { R, N, P, nb, find, at: (x, y, z) => cellAt(x, y, z, ...find) });
}

const OCEAN = 1, LANDCRUST = 2, STEP = 5; // millions of years
function turn(m, ax, ay, az, a) { // m turned by a about an axis
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, r = [t * ax * ax + c, t * ax * ay - s * az, t * ax * az + s * ay, t * ax * ay + s * az, t * ay * ay + c, t * ay * az - s * ax, t * ax * az - s * ay, t * ay * az + s * ax, t * az * az + c], o = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = r[i * 3] * m[j] + r[i * 3 + 1] * m[3 + j] + r[i * 3 + 2] * m[6 + j];
  return o;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };

// What the crust remembers of its past, for the ores and fuels in it: old (a core from the first ages of the world, never broken since), arc (sea floor
// went under it and melted), clash (continents met in it), torn (a rift ran through it), peat (My of swamp), salt (My of drying sea), ooze (My of rich warm shelf sea)
export const PAST = ['old', 'arc', 'clash', 'torn', 'peat', 'salt', 'ooze'];
const FLOATS = ['thick', 'born', 'fresh', 'volc', 'fold', ...PAST], MOST = 40; // plates
// {G, kind, thick (km), age (My, of ocean floor), fresh (how much it was raised lately), volc (m of volcano), plate} and its PAST
export function drift(o = {}, R = 140, tell = null) { const G = sphere(R); return { ...aside(() => keep(drifting(o, G, tell))), G }; }
function drifting({ seed = 1, years = 200, count = 12, crust = 0.5 }, G, tell) {
  const { R, N, find, at } = G, P = copy(G.P), nb = copy(G.nb, 'i'), r = rng(seed), s = (seed % 100_000) * 13 + 7, lumps = (scale, z, many) => { const a = blank(N, 'f', false); run.rough(N, P, scale, z, many, a); return a; };
  const spot = () => { const y = r() * 2 - 1, a = r() * 6.2832, c = Math.sqrt(1 - y * y); return [c * Math.cos(a), y, c * Math.sin(a)]; };

  /* the supercontinent */
  const mid = unit([Math.cos(r() * 6.28), (r() - 0.5) * 0.9, Math.sin(r() * 6.28)]), score = lumps(1.7, s, 5); for (let i = 0; i < N; i++) score[i] = (P[i * 3] * mid[0] + P[i * 3 + 1] * mid[1] + P[i * 3 + 2] * mid[2]) * 0.5 + 1.25 * score[i];
  const line = quantile(score, 1 - crust);

  /* plates. What they are made of lies in one block for all of them, one plate after the other */
  const all = Object.fromEntries(FLOATS.map((k) => [k, blank(N * MOST)])), kinds = blank(N * MOST, 'b'), plates = [], M = new Float64Array(9 * MOST), C = new Float64Array(4 * MOST), rank = new Float64Array(MOST), sum = new Float64Array(6);
  const make = () => { const id = plates.length, from = id * N, p = { id, from, kind: kinds.subarray(from, from + N), m: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), axis: [0, 1, 0], w: 0, local: [0, 1, 0], alive: true }; for (const k of FLOATS) p[k] = all[k].subarray(from, from + N); rank[id] = r(); plates.push(p); return p; };
  const seeds = []; while (seeds.length < count) { const p = spot(); if (seeds.every((q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.8)) seeds.push(p); else if (r() < 0.02) seeds.push(p); }
  seeds.forEach(make); const [n1, n2, n3, cores, thick, olds, floor] = [[2, 1000, 4], [2, 2000, 4], [2, 3000, 4], [2.6, 4000, 3], [3, 5000, 4], [2.3, 8000, 3], [2, 6000, 3]].map(([f, z, n]) => lumps(f, s + z, n));
  for (let i = 0; i < N; i++) {
    const a = P[i * 3] + 0.3 * n1[i], b = P[i * 3 + 1] + 0.3 * n2[i], c = P[i * 3 + 2] + 0.3 * n3[i]; let best = 0, d = -9; for (let k = 0; k < seeds.length; k++) { const q = seeds[k], e = a * q[0] + b * q[1] + c * q[2]; if (e > d) { d = e; best = k; } }
    const j = best * N + i, land = score[i] > line; kinds[j] = land ? LANDCRUST : OCEAN; if (land) { const old = Math.max(0, 1 - Math.abs(cores[i]) * 7); all.thick[j] = Math.min(35.5, 27 + (score[i] - line) * 34) + 7 * thick[i] + 6 * old; all.old[j] = clamp(1.6 * (score[i] - line) + 1.5 * olds[i] + 0.25 - 0.8 * old, 0, 1); } else all.born[j] = -years - 20 - 130 * clamp(0.5 + floor[i]);
  }
  const drive = (p, from, speed) => { // sets p moving away from a place, with some chance in it
    const c = place(p), away = unit([c[0] - from[0] + (r() - 0.5) * 0.9, c[1] - from[1] + (r() - 0.5) * 0.9, c[2] - from[2] + (r() - 0.5) * 0.9]); p.axis = unit(cross(c, away)); p.w = speed / 6371; // km in a million years to an angle
  };
  const place = ({ m, local: q }) => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]]; // where its middle is now
  const measure = (p) => { run.extent(N, P, kinds, p.from, sum); p.size = sum[4]; p.land = sum[5]; if (!p.size) { p.alive = false; return; } p.local = [sum[0], sum[1], sum[2]]; p.reach = Math.cos(Math.min(Math.PI, Math.acos(clamp(sum[3], -1, 1)) + 0.04)); };
  for (const p of plates) { measure(p); if (p.alive) { if (p.land > p.size * 0.25) drive(p, mid, 22 + 38 * r()); else drive(p, spot(), 40 + 55 * r()); } }
  const hot = Array.from({ length: 16 }, () => ({ at: spot(), force: 0.35 + r() * 0.9 }));

  const out = { kind: blank(N, 'b'), trench: blank(N, 'b'), age: blank(N), ...Object.fromEntries(FLOATS.filter((k) => k !== 'born').map((k) => [k, blank(N)])) }, own = blank(N, 'i'), loc = blank(N, 'i'), gaps = blank(N, 'i'), met = blank(MOST * MOST, 'i'), [gain, more, arc, melt, hit, old, damp, sunny] = Array.from({ length: 8 }, () => blank(N)), steps = Math.round(years / STEP);
  for (let i = 0; i < N; i++) { const lat = Math.abs(Math.asin(P[i * 3 + 1])) * 57.3; damp[i] = Math.exp(-((lat / 11) ** 2)) + 0.75 * Math.exp(-(((lat - 52) / 11) ** 2)); sunny[i] = Math.exp(-(((lat - 24) / 9) ** 2)); } let nextRift = 2 + Math.floor(r() * 3);
  for (let t = 0; t <= steps; t++) {
    const now = -years + t * STEP; for (const a of [gain, more, arc, melt, hit, met]) a.fill(0); if (t) for (const p of plates) if (p.alive) p.m = turn(p.m, ...p.axis, p.w * STEP);
    const on = Int32Array.from(plates.filter((p) => p.alive), (p) => p.id); for (const k of on) { const p = plates[k]; M.set(p.m, k * 9); C.set(place(p), k * 4); C[k * 4 + 3] = p.reach; }
    let left = gaps.slice(0, run.layers(N, P, MOST, on, on.length, M, C, rank, ...find, kinds, all.thick, all.born, own, loc, hit, more, gain, melt, arc, met, gaps));
    // new ocean floor where plates have parted
    for (let k = 0; left.length && k < 40; k++) {
      const rest = [], made = []; for (const i of left) { let q = -1; const o = Math.floor(r() * 8); for (let a = 0; a < 8 && q < 0; a++) q = own[nb[i * 8 + ((a + o) & 7)]]; if (q < 0) rest.push(i); else made.push(i, q); }
      for (let a = 0; a < made.length; a += 2) { const i = made[a], p = plates[made[a + 1]], m = p.m, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], j = p.from + at(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z); own[i] = p.id; loc[i] = j; if (!kinds[j]) { kinds[j] = OCEAN; all.born[j] = now; all.thick[j] = all.fresh[j] = all.volc[j] = all.fold[j] = 0; } } left = rest;
    }
    for (const a of [gain, gain, more, arc, melt, melt, hit]) run.belt(a, old, own, nb, N);
    run.age(N, P, nb, own, loc, STEP, damp, sunny, more, gain, arc, melt, hit, kinds, all.thick, all.fresh, all.volc, all.fold, all.old, all.arc, all.clash, all.torn, all.peat, all.salt, all.ooze);
    for (const h of hot) { const i = at(...h.at); if (own[i] >= 0) { all.volc[loc[i]] += h.force * 2300; for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] === own[i]) all.volc[loc[j]] += h.force * 420; } } }
    // continents that meet slow down and in the end grow together
    for (let key = 0; key < met.length; key++) {
      const n = met[key]; if (n < 3) continue; const a = plates[Math.floor(key / MOST)], b = plates[key % MOST]; if (!a.alive || !b.alive) continue; const A = a.size, B = b.size, f = Math.min(0.3, n / 160), va = a.axis.map((x) => x * a.w), vb = b.axis.map((x) => x * b.w), v = va.map((x, i) => (x * A + vb[i] * B) / (A + B));
      for (const [p, u] of [[a, va], [b, vb]]) { const q = u.map((x, i) => x + (v[i] - x) * f), l = Math.hypot(...q); p.w = l; if (l > 1e-6) p.axis = q.map((x) => x / l); }
      a.seam ||= new Map(); const k = (a.seam.get(b.id) || 0) + n; a.seam.set(b.id, k); if (k > 420) join(a, b);
    }
    if (tell?.due?.() !== false && tell) { fill(now); tell(-now, { ...out, G }, t / steps); }
    if (t % 4 === 0) for (const p of plates) if (p.alive) { measure(p); if (p.alive && r() < 0.3) { p.axis = unit(p.axis.map((x) => x + (r() - 0.5) * 0.5)); p.w = Math.max(p.w, 14 / 6371) * (0.85 + r() * 0.35); } }
    if (t === nextRift && t < steps - 3) { nextRift += 4 + Math.floor(r() * 7); const big = plates.filter((p) => p.alive).sort((a, b) => b.land - a.land)[0]; if (big && big.land > N * 0.045 && plates.length < MOST) rift(big); }
  }
  // Puts b's crust onto a
  function join(a, b) {
    const A = a.m, B = b.m; for (let j = 0; j < N; j++) { if (a.kind[j]) continue; const x = P[j * 3], y = P[j * 3 + 1], z = P[j * 3 + 2], X = A[0] * x + A[1] * y + A[2] * z, Y = A[3] * x + A[4] * y + A[5] * z, Z = A[6] * x + A[7] * y + A[8] * z, k = at(B[0] * X + B[3] * Y + B[6] * Z, B[1] * X + B[4] * Y + B[7] * Z, B[2] * X + B[5] * Y + B[8] * Z); if (b.kind[k]) move(b, k, a, j); }
    b.alive = false; b.kind.fill(0); measure(a); for (const p of plates) p.seam?.delete(b.id);
  }
  function move(b, k, a, j) { a.kind[j] = b.kind[k]; for (const f of FLOATS) a[f][j] = b[f][k]; }
  // Tears a plate in two along a ragged line. The crust along it is stretched thin: the shelves of the coasts to come
  function rift(p) {
    const q = make(); q.m = Float64Array.from(p.m); const c = [0, 0, 0]; for (let j = 0; j < N; j++) if (p.kind[j] === LANDCRUST) for (let e = 0; e < 3; e++) c[e] += P[j * 3 + e]; const n = unit(cross(unit(c), spot())), off = (r() - 0.5) * 0.16;
    aside(() => { const side = lumps(2.2, s + 7000 + p.id * 77 + plates.length * 991, 5); for (let j = 0; j < N; j++) if (p.kind[j]) { const e = P[j * 3] * n[0] + P[j * 3 + 1] * n[1] + P[j * 3 + 2] * n[2] - off + 0.42 * side[j], near = 1 - Math.abs(e) / 0.05; if (near > 0 && p.kind[j] === LANDCRUST) { p.thick[j] = Math.max(24, p.thick[j] - 7 * near); p.torn[j] += near; } if (e > 0) { move(p, j, q, j); p.kind[j] = 0; } } });
    measure(p); measure(q); if (!q.alive || !p.alive) return; const v = 18 + 25 * r(), from = place(p), to = place(q); drive(q, from, v); drive(p, to, v);
  }
  function fill(now, names = ['thick', 'fresh', 'volc', 'fold']) { for (let i = 0; i < N; i++) if (own[i] >= 0) { out.kind[i] = kinds[loc[i]]; out.age[i] = Math.max(0, now - all.born[loc[i]]); } for (const k of names) { const a = out[k], b = all[k]; for (let i = 0; i < N; i++) if (own[i] >= 0) a[i] = b[loc[i]]; } }
  fill(0, Object.keys(out).filter((k) => all[k]));
  for (let i = 0; i < N; i++) if (out.kind[i] === OCEAN && out.age[i] > 15) for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] !== own[i] && out.fresh[j] > 0.8 && (out.kind[j] === LANDCRUST || out.volc[j] > 1200)) out.trench[i] = 1; }
  return out;
}
