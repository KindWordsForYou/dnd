import { rng, clamp, quantile } from './noise.js';
import { run, cellAt } from './loops.js';
import { blank, copy, aside, own as keep } from './swift.js';

// Plates on a sphere. A supercontinent breaks up and its pieces drift, each plate turning about an axis of its own. Where plates part, new
// ocean floor forms and sinks as it cools. Where they meet, ocean floor dives below and raises a chain of volcanoes, and continents crumple.
// Each plate keeps its crust on a grid that turns with it, so nothing blurs, however long it drifts.
// How fast and where to follows from the forces on the plates (Forsyth & Uyeda 1975). No crust gets lost unseen: see book.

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
// went under it and melted), clash (continents met in it), torn (a rift ran through it), peat (My of swamp), salt (My of drying sea), ooze (My of rich warm shelf sea),
// isle (1: it was sea floor once, and volcanoes built it up), cover (m of sediment on it), reef (m of that from warm shallow sea)
export const PAST = ['old', 'arc', 'clash', 'torn', 'peat', 'salt', 'ooze', 'isle', 'cover', 'reef'];
export const SEACRUST = 34; // km: crust this thick floats at the height of the sea
const FLOATS = ['thick', 'born', 'fresh', 'volc', 'fold', 'grew', 'stretch', 'since', 'press', ...PAST], MOST = 40; // plates
const SEAFLOOR = 7.1; // km, crust that forms where plates part (White et al. 1992)
const MAGMA = 0.74; // km of new crust for each km2 of sea floor that goes down: 2.5 km3 a year for all arcs (Stern & Scholl 2010; 3.2 with rifts, hot spots and collisions) over 3.4 km2 a year (Rowley 2002)
const THICKEST = 70; // km, as under the middle of Tibet (Clark et al. 2005)
const TERRANE = 15; // km: arcs with thicker crust are too light to go down and run into what they meet (Cloos 1993)
const YIELDS = 0.25; // where a continent moves toward a trench, its edge gives way by this part of the way and the trench retreats by the rest. Andes: 300 km in the middle and less than half in the south in 50 My, at some 2 cm a year (extracts of the thesis of Pons, Potsdam, and others; calibrated)
const ZONES = 500; // places at which the flow of the mantle is worked out, some 1,000 km apart
const TORN = 24; // km: where thicker crust is pulled apart it stretches first, thinner crust lets the mantle through at once (calibrated)
// N for each m of edge, calibrated within what is published. RIDGE: the push of a ridge, up to 3e12. SLAB: what is left of a sinking slab's pull after the mantle's resistance, for floor of 80 My and more; it grows with the root
// of age. Here three times the push, five in Sekiguchi 1985. The plate above is not pulled at its edge but by the flow of the mantle, see STIR
const SLAB = 1e13, RIDGE = 3e12;
const DRAG = 1e15, KEEL = 2, ROOTED = 0.5; // Pa s/m, calibrated: continents go some 2 cm a year, sea floor some 6. Deep roots hold 2 to 5 times as hard (Conrad & Lithgow-Bertelloni 2006). Roots are below cratons, 18% of the Earth or 44% of its continents (Pearson et al. 2021): as much is older than ROOTED here
const CLASH = 3e22; // Pa s, calibrated: how hard it is to push a continent into another
const FASTEST = 200; // km in a million years (Zahirovic et al. 2015)
const PILE = 4000; // m of lava, the sunken part counted, is the most that one place can carry; the rest stays below. The island of Hawaii: 213,000 km3 (Robinson & Eakins 2006) on a cell of 54,000 km2
const RESIST = 2.5e12; // N for each m: so hard is it to bend a plate and force it down where nothing sinks yet. 2 to 3e12, until 100 to 150 km have gone down (Gurnis, Hall & Lavier 2004)
const GROWN = 660; // km: a slab this long hangs through the whole upper mantle and pulls with all its weight
const SINKS = 185; // My: so long do slabs hang in the lower mantle, 2,200 km at 12 mm a year (van der Meer et al. 2010)
const STIR = 2.65e-18; // m/s for each km2 of slab down there, calibrated on one thing: the drag of the flowing mantle on the plates is to their slabs' pull as 40 to 60 (Conrad & Lithgow-Bertelloni 2004). The slabs alone would stir up an eighth of it, the rest is mantle they take along
const STRENGTH = 1e12; // N for each m: a continent doesn't tear where it is pulled less than this (calibrated)
const OPENS = 8; // mm a year: a slower rift cools, hardens and fails. About 8 in the models of van Wijk & Cloetingh 2002
const STILL = 2; // mm a year: plates of continents that move slower than that against each other are one
const SUTURE = 130; // cells of continent that went under another, 7 million km2: then they have grown together. So much has gone under Asia since India came: 2,400-3,200 km along 2,500 (van Hinsbergen et al. 2011)

// {G, kind, thick (km), age (My, of ocean floor), fresh (how much it was raised lately), volc (m of volcano), grew (km thicker in a million years, lately), stretch (how many times as wide as before it was torn: beta), since (when, in My), trench, book} and its PAST
// keep: how much of the crust stays when continents collide; the rest goes down into the mantle. Half to all of it under Tibet (Ingalls et al. 2016, Yakovlev & Clark 2014)
export function drift(o = {}, R = 140, tell = null) { const G = sphere(R); return { ...aside(() => keep(drifting(o, G, tell))), G }; }
function drifting({ seed = 1, years = 200, count = 12, crust = 0.43, keep = 0.75 }, G, tell) { // 0.43 and the thickness below are calibrated: about the Earth's 41% of continent, 36 km thick (Cogley 1984), come out at the end
  const { R, N, find, at } = G, P = copy(G.P), nb = copy(G.nb, 'i'), r = rng(seed), s = (seed % 100_000) * 13 + 7, lumps = (scale, z, many) => { const a = blank(N, 'f', false); run.rough(N, P, scale, z, many, a); return a; };
  const spot = () => { const y = r() * 2 - 1, a = r() * 6.2832, c = Math.sqrt(1 - y * y); return [c * Math.cos(a), y, c * Math.sin(a)]; };

  /* the supercontinent */
  const mid = unit([Math.cos(r() * 6.28), (r() - 0.5) * 0.9, Math.sin(r() * 6.28)]), score = lumps(1.7, s, 5); for (let i = 0; i < N; i++) score[i] = (P[i * 3] * mid[0] + P[i * 3 + 1] * mid[1] + P[i * 3 + 2] * mid[2]) * 1.1 + 1.25 * score[i];
  const line = quantile(score, 1 - crust);

  /* plates. What they are made of lies in one block for all of them, one plate after the other */
  const all = Object.fromEntries(FLOATS.map((k) => [k, blank(N * MOST)])), kinds = blank(N * MOST, 'b'), plates = [], M = new Float64Array(9 * MOST), C = new Float64Array(4 * MOST), rank = new Float64Array(MOST), sum = new Float64Array(6);
  const make = () => { const id = plates.length, from = id * N, p = { id, from, kind: kinds.subarray(from, from + N), m: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), axis: [0, 1, 0], w: 0, local: [0, 1, 0], alive: true, broke: -1e9 }; for (const k of FLOATS) p[k] = all[k].subarray(from, from + N); rank[id] = r(); plates.push(p); return p; };
  const seeds = []; while (seeds.length < count) { const p = spot(); if (seeds.every((q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.8)) seeds.push(p); else if (r() < 0.02) seeds.push(p); }
  seeds.forEach(make); const [n1, n2, n3, cores, thick, olds, floor] = [[2, 1000, 4], [2, 2000, 4], [2, 3000, 4], [2.6, 4000, 3], [3, 5000, 4], [2.3, 8000, 3], [2, 6000, 3]].map(([f, z, n]) => lumps(f, s + z, n));
  const spread = blank(N), dive = blank(MOST * MOST, 'b'), older = new Float64Array(MOST * MOST), rub = new Float64Array(MOST * MOST), Q = new Float64Array(3 * ZONES), zone = blank(N, 'i'), cold = new Float64Array(ZONES), flow = new Float64Array(3 * ZONES), sunk = new Float64Array(MOST * MOST).fill(GROWN), went = new Float64Array(MOST * MOST), times = new Float64Array(MOST * MOST), pull = blank(N * 3), CELL = Math.PI / R, crushed = blank(N + 1, 'i'), splits = new Uint8Array(N), first = blank(N * MOST, 'i'), once = blank(N, 'i'), sorted = Array.from({ length: N }, (_, i) => i).filter((i) => score[i] <= line).sort((a, b) => floor[a] - floor[b] || a - b); sorted.forEach((i, k) => { spread[i] = k / sorted.length; }); // sea floor of each age: the older, the less, and none beyond 180 My (Coltice et al. 2012)
  // the supercontinent is one plate at first and lies in a ring of trenches, as Pangaea did, at least for the most part. A full ring is our simplification. The sea around it has the others
  for (let i = 0; i < N; i++) {
    const a = P[i * 3] + 0.3 * n1[i], b = P[i * 3 + 1] + 0.3 * n2[i], c = P[i * 3 + 2] + 0.3 * n3[i]; const land = score[i] > line; let best = 0, d = -9; for (let k = 0; k < seeds.length; k++) { if ((k === 0) !== land) continue; const q = seeds[k], e = a * q[0] + b * q[1] + c * q[2]; if (e > d) { d = e; best = k; } }
    const j = best * N + i; kinds[j] = land ? LANDCRUST : OCEAN; if (land) { const old = Math.max(0, 1 - Math.abs(cores[i]) * 7); all.thick[j] = Math.min(36.5, 28.5 + (score[i] - line) * 34) + 22 * thick[i] + 6 * old; // 22: so that it varies by some 6 km, as on Earth (standard deviation 6.2, Mooney 2007)
      all.old[j] = clamp(0.9 * (score[i] - line) + 1.5 * olds[i] + 0.25 - 0.8 * old, 0, 1); all.cover[j] = 1300 * Math.max(0, 1 + 1.5 * floor[i] - 0.7 * old) * (1.7 - 1.3 * all.old[j]); /* m, fitted to how much bare old rock there is. Least on old mountain belts and on the oldest cores, which have stood high ever since */ } else { all.born[j] = -years - 180 * (1 - Math.sqrt(1 - spread[i])); all.thick[j] = SEAFLOOR; }
  }
  const place = ({ m, local: q }) => [m[0] * q[0] + m[1] * q[1] + m[2] * q[2], m[3] * q[0] + m[4] * q[1] + m[5] * q[2], m[6] * q[0] + m[7] * q[1] + m[8] * q[2]]; // where its middle is now
  const measure = (p) => { run.extent(N, P, kinds, p.from, sum); p.size = sum[4]; p.land = sum[5]; if (!p.size) { p.alive = false; return; } p.local = [sum[0], sum[1], sum[2]]; p.reach = Math.cos(Math.min(Math.PI, Math.acos(clamp(sum[3], -1, 1)) + 0.04)); };
  for (const p of plates) measure(p);
  // hotspots: where they are is chance, as nothing here moves the deep mantle. Each brings 0.05 km3 of lava a year on average, 1.6 m3 a second; Hawaii 8 today, 4 or less over most of its life (Van Ark & Lin 2004). 16: between the Earth's 7 deep ones and all 49 (Courtillot et al. 2003)
  const hot = Array.from({ length: 16 }, () => ({ at: spot(), force: 0.35 + r() * 0.9 }));

  const out = { kind: blank(N, 'b'), trench: blank(N, 'b'), age: blank(N), ...Object.fromEntries(FLOATS.filter((k) => k !== 'born').map((k) => [k, blank(N)])) }, own = blank(N, 'i'), loc = blank(N, 'i'), gaps = blank(N, 'i'), met = blank(MOST * MOST, 'i'), [gain, more, arc, melt, hit, old, damp, sunny] = Array.from({ length: 8 }, () => blank(N)), steps = Math.round(years / STEP), seen = blank(N * MOST, 'i').fill(-1), book = new Float64Array(6), turning = new Float64Array(9 * MOST), spin = new Float64Array(3 * MOST), area = 5.101e14 / N, edge = (20_015_000 / R) * (Math.PI / 4); // m2, m: a coast at any angle runs along more sides of cells than it is long
  for (let a = 0; a < ZONES; a++) { const y = 1 - (2 * a + 1) / ZONES, c = Math.sqrt(1 - y * y), o = a * 2.399963; Q[a * 3] = c * Math.cos(o); Q[a * 3 + 1] = y; Q[a * 3 + 2] = c * Math.sin(o); } run.near(N, P, ZONES, Q, zone);
  let start = 0; for (const p of plates) start += crustOf(p);
  for (let i = 0; i < N; i++) { const lat = Math.abs(Math.asin(P[i * 3 + 1])) * 57.3; damp[i] = Math.exp(-((lat / 11) ** 2)) + 0.75 * Math.exp(-(((lat - 52) / 11) ** 2)); sunny[i] = Math.exp(-(((lat - 24) / 9) ** 2)); }
  for (let t = 0; t <= steps; t++) {
    const now = -years + t * STEP; for (const a of [gain, more, arc, melt, hit, met]) a.fill(0); if (t) for (const p of plates) if (p.alive) p.m = turn(p.m, ...p.axis, p.w * STEP);
    const on = Int32Array.from(plates.filter((p) => p.alive), (p) => p.id); for (const k of on) { const p = plates[k]; M.set(p.m, k * 9); C.set(place(p), k * 4); C[k * 4 + 3] = p.reach; }
    let left = gaps.slice(0, run.layers(N, P, MOST, on, on.length, M, C, rank, ...find, kinds, all.thick, all.born, own, loc, hit, more, gain, melt, arc, met, gaps, keep, MAGMA, seen, t, book, dive, all.press, crushed));
    // the slabs in the deep mantle: what has gone down lately, less what has reached the bottom. Before the first day as much had gone down in the first trenches as is down there on Earth
    if (!t) { const ring = []; for (let i = 0; i < N; i++) for (let q = 0; q < 8; q += 2) { const k = own[nb[i * 8 + q]]; if (k >= 0 && k !== own[i] && kinds[loc[i]] === OCEAN && kinds[loc[nb[i * 8 + q]]] === LANDCRUST) { ring.push(i); break; } } for (const i of ring) cold[zone[i]] += (3.4e6 * SINKS) / ring.length; }
    else { for (let b = 0; b < ZONES; b++) cold[b] *= 1 - STEP / SINKS; for (let i = 0; i < N; i++) cold[zone[i]] += (arc[i] + melt[i]) * area * 1e-6; } run.stir(ZONES, Q, cold, STIR, flow);
    for (let c = 0; crushed[c] >= 0; c++) crush(crushed[c]); left = mend(left);
    // where plates have parted. Between two continents the crust stretches first, before it breaks: one cell of it becomes two, thinned evenly from all to nothing, so 3/4 and 1/4 of it is left in them. Else new ocean floor
    const pulled = left.filter(torn); for (const i of pulled) splits[i] = 1;
    for (let k = 0; left.length && k < 40; k++) {
      const made = left.map(between), rest = left.filter((i, c) => !made[c]);
      left.forEach((i, c) => {
        if (!made[c]) return; const [q, free] = made[c], p = plates[own[q]], from = loc[q], j = under(p, i); own[i] = p.id; if (!free) { loc[i] = from; return; } loc[i] = j; if (kinds[j]) return;
        if (splits[i] && all.thick[from] > TORN) { move(p, from - p.from, p, j - p.from); const was = Math.max(1, all.stretch[from]); all.thick[j] *= 0.25; all.thick[from] *= 0.75; all.stretch[j] = was * 4; all.stretch[from] = (was * 4) / 3; all.since[j] = all.since[from] = now; } else { kinds[j] = OCEAN; for (const k of FLOATS) all[k][j] = 0; all.born[j] = now; all.thick[j] = SEAFLOOR; }
      }); left = rest;
    } for (const i of pulled) splits[i] = 0;
    for (const a of [gain, gain, melt, melt, hit]) run.belt(a, old, own, nb, N, kinds, loc, 0); run.belt(more, old, own, nb, N, kinds, loc, LANDCRUST); run.belt(arc, old, own, nb, N, kinds, loc, OCEAN);
    run.once(N, own, loc, first, once, more, gain, arc, melt, hit); run.age(N, P, nb, once, loc, STEP, TERRANE, more, gain, arc, melt, hit, kinds, all.thick, all.fresh, all.volc, all.fold, all.grew, all.stretch, all.old, all.arc, all.clash, MAGMA, PILE, book, now < -25 ? 1 : 0); for (let q = 0; q < 4 && run.sag(N, nb, own, loc, kinds, all.thick, all.grew, THICKEST, STEP, q > 2 ? 1 : 0, book); q++);
    run.bury(N, P, nb, own, loc, STEP, SEACRUST, damp, sunny, gain, kinds, all.thick, all.fresh, all.torn, all.isle, all.cover, all.reef, all.peat, all.salt, all.ooze);
    for (const h of hot) { const i = at(...h.at); if (own[i] >= 0) { const pour = (i, v) => { const j = loc[i]; all.volc[j] += h.force * v * Math.max(0, 1 - all.volc[j] / PILE); }; pour(i, 2300); for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] === own[i]) pour(j, 420); } } }
    for (let k = t ? 1 : 12; k; k--) balance(now, t ? 0 : 1);
    // how much has gone down below each plate, in km. The trenches of the first day are old ones; where nothing goes down any more, the slab breaks off
    for (let k = 0; k < sunk.length; k++) sunk[k] = !t ? (times[k] ? GROWN : 0) : times[k] ? sunk[k] + (went[k] / times[k]) * 3.156e10 * STEP : sunk[k] * 0.5;
    // continents that have met grow together once they hardly move against each other, or have met for long
    for (let a = 0; a < MOST; a++) for (let b = a + 1; b < MOST; b++) { const n = rub[a * MOST + b] + 0; if (n > 5 && t < steps && now - Math.max(plates[a].broke, plates[b].broke) >= 30 && plates[a].alive && plates[b].alive && ((rub[b * MOST + a] / n) * 3.156e10 < STILL)) join(plates[a], plates[b]); }
    for (let key = 0; key < met.length; key++) {
      const n = met[key]; if (n < 3) continue; const a = plates[Math.floor(key / MOST)], b = plates[key % MOST]; if (!a.alive || !b.alive) continue;
      a.seam ||= new Map(); const k = (a.seam.get(b.id) || 0) + n; a.seam.set(b.id, k); if (k > SUTURE && t < steps) join(a, b);
    }
    if (tell?.due?.() !== false && tell) { fill(now); tell(-now, { ...out, G }, t / steps); }
    if (t % 4 === 0) for (const p of plates) if (p.alive) measure(p);
    if (t < steps - 3) for (const p of plates.slice()) if (p.alive && p.land > N * 0.045 && now - p.broke >= 20 && plates.length < MOST) { const cut = weakest(p); if (cut.pull > OPENS) rift(p, cut.n, cut.off, now); }
  }
  // The plate that gets a gap: the one with most of the cells around it, so that ridges stay smooth. free: no other plate covers the middle of its cell there; else the gap is one of the grids and not of the plates
  function between(i) {
    const sides = new Map(); for (let q = 0; q < 8; q++) { const a = nb[i * 8 + q], o = own[a]; if (o >= 0) { const s = sides.get(o); if (s) s[0]++; else sides.set(o, [1, a]); } } if (!sides.size) return null; const list = [...sides].sort((a, b) => b[1][0] - a[1][0] || a[0] - b[0]); if (list.length > 1 && list[0][1][0] === list[1][1][0] && r() < 0.5) list.reverse();
    for (const [o, [, a]] of list) { const p = plates[o], j = under(p, i); if (kinds[j] || alone(p, j)) return [a, true]; } return [list[0][1][1], false];
  }
  function alone(p, j) { const m = p.m, k = (j - p.from) * 3, a = P[k], b = P[k + 1], c = P[k + 2], x = m[0] * a + m[1] * b + m[2] * c, y = m[3] * a + m[4] * b + m[5] * c, z = m[6] * a + m[7] * b + m[8] * c; for (const q of plates) if (q.alive && q !== p) { const n = q.m; if (kinds[q.from + at(n[0] * x + n[3] * y + n[6] * z, n[1] * x + n[4] * y + n[7] * z, n[2] * x + n[5] * y + n[8] * z)]) return false; } return true; }
  // The edge of a continent is pushed into what lies behind it, which takes up all its crust
  function crush(j) { const from = Math.floor(j / N) * N, all8 = new Set(); for (let q = 0; q < 8; q++) { const a = from + nb[(j - from) * 8 + q]; if (a !== j && kinds[a] === LANDCRUST) all8.add(a); } const e = all.thick[j] / all8.size; if (!all8.size) book[0] += all.thick[j]; for (const a of all8) { all.thick[a] += e; all.grew[a] += (0.5 * e) / STEP; all.fresh[a] += 1; all.fold[a] += 1; all.arc[a] += all.arc[j] / all8.size; } }
  function torn(i) { for (let q = 0; q < 8; q++) { const a = nb[i * 8 + q]; if (own[a] >= 0 && (kinds[loc[a]] !== LANDCRUST || all.thick[loc[a]] <= TORN)) return false; } return true; } // continent on all sides of a gap
  function under(p, i) { const m = p.m, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; return p.from + at(m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z); } // the cell of p at a place
  // Gaps with the same plate all around are no rift. They take the crust beside them; on a continent the neighbors give up as much. Returns the other gaps
  function mend(left) {
    const todo = new Set(left), rest = []; for (const i of left) {
      if (!todo.delete(i)) continue; const hole = [i], around = new Set(); for (const a of hole) for (let q = 0; q < 8; q++) { const b = nb[a * 8 + q]; if (own[b] >= 0) around.add(own[b]); else if (todo.delete(b)) hole.push(b); } if (around.size !== 1) { rest.push(...hole); continue; }
      const [p] = around, id = p * N; for (let wait = hole; wait.length; ) wait = wait.filter((i) => {
        const near = new Set(); let from = -1; for (let q = 0; q < 8; q++) { const a = nb[i * 8 + q]; if (own[a] !== p) continue; near.add(loc[a]); if (from < 0 || kinds[loc[a]] < kinds[from]) from = loc[a]; } if (from < 0) return true;
        const j = under(plates[p], i); if (!kinds[j]) { move(plates[p], from - id, plates[p], j - id); if (kinds[j] === LANDCRUST) { let sum = 0; for (const a of near) { const give = all.thick[a] / (near.size + 1); all.thick[a] -= give; sum += give; } all.thick[j] = sum; } } own[i] = p; loc[i] = j; return false;
      });
    } return rest;
  }
  // The turn at which the forces on a plate and the drag of the mantle below it are even. It gets there in some million years, as the mantle has to follow
  function balance(now, ring) {
    const YEAR = 3.156e13, A = turning.fill(0); for (const p of plates) for (let e = 0; e < 3; e++) spin[p.id * 3 + e] = p.alive ? (p.axis[e] * p.w) / YEAR : 0; // radians a second
    older.fill(0); rub.fill(0); went.fill(0); times.fill(0); run.push(N, P, nb, own, loc, kinds, all.born, all.old, ROOTED, MOST, dive, older, all.press, YIELDS * STEP * YEAR, rub, pull, ring, sunk, went, times, RESIST, zone, flow, spin, A, now, edge, area, SLAB, RIDGE, DRAG, KEEL, CLASH); decide();
    for (const p of plates) { if (!p.alive) continue; const [a, b, c, d, e, f, x, y, z] = A.subarray(p.id * 9, p.id * 9 + 9), u = d * f - e * e, v = c * e - b * f, w = b * e - c * d, D = a * u + b * v + c * w; if (!(D > 1e-5 * (a + d + f) ** 3)) continue;
      const to = [u * x + v * y + w * z, v * x + (a * f - c * c) * y + (b * c - a * e) * z, w * x + (b * c - a * e) * y + (a * d - b * b) * z].map((k, i) => (0.5 * k * YEAR) / D / 6.371e6 + 0.5 * p.axis[i] * p.w), l = Math.hypot(...to); p.w = Math.min(l, FASTEST / 6371); if (l > 1e-9) p.axis = to.map((k) => k / l); }
  }
  // Which of two plates goes down below the other: once it does, its slab pulls it further down, so it stays so for as long as they meet. At first it is the one with the older sea floor there
  function decide() { for (let a = 0; a < MOST; a++) for (let b = a + 1; b < MOST; b++) { const u = a * MOST + b, v = b * MOST + a; if (!older[u] && !older[v]) dive[u] = dive[v] = 0; else if (!dive[u] && !dive[v]) dive[older[u] > older[v] ? u : v] = 1; } }
  // Puts b's crust onto a. Where both have a continent they collide, as in layers; on the other grid the rest covers a few cells more or less, so its thickness is set right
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
  function rooted(i) { const j = loc[i]; return kinds[j] === LANDCRUST && all.old[j] > ROOTED ? KEEL : 1; }
  // Where a continent is pulled apart hardest: of some straight cuts through it, the one along which the halves would part fastest, in mm a year. What turns one side away and isn't held by the mantle there, the cut has to bear
  function weakest(p) {
    const c = [0, 0, 0], on = []; for (let i = 0; i < N; i++) if (own[i] === p.id) { on.push(i); if (kinds[loc[i]] === LANDCRUST) for (let e = 0; e < 3; e++) c[e] += P[i * 3 + e]; } const mid = unit(c), a = unit(cross(mid, Math.abs(mid[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), b = cross(mid, a); let best = { pull: 0 };
    for (let k = 0; k < 12; k++) for (let off = -0.3; off < 0.31; off += 0.15) {
      const u = Math.cos((k * Math.PI) / 12), v = Math.sin((k * Math.PI) / 12), n = [0, 1, 2].map((e) => u * a[e] + v * b[e]), h = cross(mid, n); let force = 0, other = 0, land = 0, far = 0, long = 0, hold = 0, back = 0;
      for (const i of on) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], e = x * n[0] + y * n[1] + z * n[2] - off, X = h[1] * z - h[2] * y, Y = h[2] * x - h[0] * z, Z = h[0] * y - h[1] * x, f = pull[i * 3] * X + pull[i * 3 + 1] * Y + pull[i * 3 + 2] * Z, l = kinds[loc[i]] === LANDCRUST; if (e > 0) { force += f; hold += rooted(i); if (l) land++; } else { other -= f; back += rooted(i); if (l) far++; } if (Math.abs(e) < CELL / 2) long += Math.max(0, X * n[0] + Y * n[1] + Z * n[2]); }
      const T = Math.min(force, other) / (long * CELL * 6.371e6); const fast = (Math.max(0, force) / hold + Math.max(0, other) / back) / (DRAG * area) * 3.156e10; if (Math.min(land, far) > N * 0.01 && T > STRENGTH && fast > best.pull) best = { pull: fast, n, off };
    } return best;
  }
  // Tears a plate in two along a ragged line. n, off: a cut, in the plate's place on the sphere
  function rift(p, N0, off, now) {
    const q = make(); q.m = Float64Array.from(p.m); q.axis = [...p.axis]; q.w = p.w; p.broke = q.broke = now; for (const a of [sunk, dive]) for (let k = 0; k < MOST; k++) { a[q.id * MOST + k] = a[p.id * MOST + k]; a[k * MOST + q.id] = a[k * MOST + p.id]; } const m = p.m, n = [m[0] * N0[0] + m[3] * N0[1] + m[6] * N0[2], m[1] * N0[0] + m[4] * N0[1] + m[7] * N0[2], m[2] * N0[0] + m[5] * N0[1] + m[8] * N0[2]];
    aside(() => { const side = lumps(2.2, s + 7000 + p.id * 77 + plates.length * 991, 5); for (let j = 0; j < N; j++) if (p.kind[j]) { const e = P[j * 3] * n[0] + P[j * 3 + 1] * n[1] + P[j * 3 + 2] * n[2] - off + 0.42 * side[j], near = 1 - Math.abs(e) / 0.05; if (near > 0 && p.kind[j] === LANDCRUST) p.torn[j] += near; if (e > 0) { move(p, j, q, j); p.kind[j] = 0; } } });
    measure(p); measure(q);
  }
  function fill(now, names = ['thick', 'fresh', 'volc', 'fold']) { for (let i = 0; i < N; i++) if (own[i] >= 0) { out.kind[i] = kinds[loc[i]]; out.age[i] = Math.max(0, now - all.born[loc[i]]); } for (const k of names) { const a = out[k], b = all[k]; for (let i = 0; i < N; i++) if (own[i] >= 0) a[i] = b[loc[i]]; } }
  fill(0, Object.keys(out).filter((k) => all[k])); const km3 = area / 1e6, [down, arcs, grown, worn, grid] = book; out.book = { start: start * km3, arcs: arcs * km3, grown: grown * km3, down: down * km3, worn: worn * km3, grid: grid * km3, end: plates.reduce((t, p) => t + crustOf(p), 0) * km3 }; // km3 of continent: start + arcs + grown (arcs that became land) - down - worn - grid = end; grid: what doesn't fit when two grids become one
  for (let i = 0; i < N; i++) if (out.kind[i] === OCEAN && out.age[i] > 15) for (let q = 0; q < 8; q++) { const j = nb[i * 8 + q]; if (own[j] !== own[i] && out.fresh[j] > 0.8 && (out.kind[j] === LANDCRUST || out.volc[j] > 1200)) out.trench[i] = 1; }
  return out;
}
