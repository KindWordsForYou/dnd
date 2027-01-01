import { blank, aside } from './swift.js';
import { run } from './loops.js';
import { sample } from './water.js';
import { pulls, heavens, slowing } from './orbit.js';

// The tides of the seas. The moons and the sun pull (orbit.js); how the water answers hangs on the shape of the basins: Laplace's tidal equations on the world's own depths, one line of the tide at a time,
//   i om u + 2 spin x u + drag u = -g grad v,   i om (v + f) / soft + div(H u) = 0,   v = soft height - f,   f: the tide the pull asks for, soft = 1 - SELF
// solved at once for the steady swing (no time steps). SELF: the water's own pull and the ground it presses down, as a share of the height (Accad and Pekeris 1978), for which Arbic et al. (2004) found 0.094.
// Drag: on the bottom, BED |u| / H, and where the sea is deep the waves that tides send up inside the sea from a rough floor, REFLECT k h^2 N / 2 H (Jayne and St. Laurent 2001), which only leave
// where the planet turns slower than the tide (Garrett and Kunze 2007). k h^2 / 2 is the one number that is calibrated: on the height of M2 in the open sea, 26.7 cm. It then loses 3.1 TW, where 2.44 are measured (Egbert and Ray 2003).

const GRAV = 9.81, RADIUS = 6.371e6, WATER = 1035, SELF = 0.094, BED = 0.0025, LEAST = 5; // m/s2, m, kg/m3, -, -, m
export const ROUGH = { k: 9e-4, deep: 1000, N: 5.24e-3, fall: 1300 }; // 1/m (calibrated), m, 1/s and m: how firmly the sea lies in layers, N e^(-depth / fall) (Garrett and Munk 1972)

// The order in which the cells leave the equations: halves of halves, the lines between them last
function cuts(w, h, on, live) {
  const n = w * h, turn = new Int32Array(n).fill(-1), T = { own: [], all: [], kids: [], names: [], eFrom: [0], eId: [], eAt: [], toFrom: [], to: [] }, lists = [], place = new Int32Array(n).fill(-1), used = live.slice(); let top = 0, most = 0; const held = [];
  const node = (mine, kids) => { // mine: cells, kids: nodes
    const t = T.own.length, list = mine.slice(); for (const c of mine) turn[c] = t; list.forEach((c, i) => { place[c] = i; }); const add = (c) => { if (c >= 0 && on[c] && place[c] < 0) { place[c] = list.length; list.push(c); } };
    for (const k of kids) { const l = lists[k]; for (let i = T.own[k]; i < l.length; i++) add(l[i]); }
    const mark = T.eId.length; for (const c of mine) { const y = (c / w) | 0, x = c - y * w; for (let b = -1; b < 1; b++) for (let a = -1; a < 1; a++) { const Y = y + b, X = (x + a + w) % w, e = Y * w + X; if (Y < 0 || Y > h - 2 || used[e] !== 1) continue; used[e] = 2; T.eId.push(e); } }
    for (let q = mark; q < T.eId.length; q++) { const e = T.eId[q], y = (e / w) | 0, x = e - y * w, r = x + 1 === w ? e + 1 - w : e + 1, four = [e, r, e + w, r + w]; four.forEach(add); for (const c of four) T.eAt.push(on[c] ? place[c] : -1); } T.eFrom.push(T.eId.length);
    for (const k of kids) { const l = lists[k]; T.toFrom[k] = T.to.length; for (let i = T.own[k]; i < l.length; i++) T.to.push(place[l[i]]); } T.toFrom[t] = 0; for (const c of list) place[c] = -1;
    T.own.push(mine.length); T.all.push(list.length); T.kids.push(kids.length); lists[t] = list; for (const c of list) T.names.push(c); const less = list.length - mine.length; most = Math.max(most, top + list.length * (list.length + 1) * 2); for (let i = 0; i < kids.length; i++) top -= held.pop(); held.push(less * (less + 1) * 2); top += held.at(-1); return t;
  };
  const column = (x, y0, y1) => { const l = []; for (let y = y0, c = y0 * w + (x % w); y < y1; y++, c += w) if (on[c]) l.push(c); return l; }, row = (y, x0, x1) => { const l = []; for (let x = x0; x < x1; x++) if (on[y * w + (x % w)]) l.push(y * w + (x % w)); return l; };
  const part = (x0, y0, x1, y1) => { // gives its node, or -1 where there is no sea
    let count = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) count += on[y * w + (x % w)]; if (!count) return -1; if (count <= 12 || (x1 - x0 < 4 && y1 - y0 < 4)) { const l = []; for (let y = y0; y < y1; y++) l.push(...row(y, x0, x1)); return node(l, []); }
    const wide = x1 - x0 >= y1 - y0, a = wide ? x0 : y0, b = wide ? x1 : y1, slack = Math.floor((b - a) / 5), mid = (a + b) >> 1; let best = null, cost = Infinity; for (let p = mid - slack; p <= mid + slack; p++) { const l = wide ? column(p, y0, y1) : row(p, x0, x1), q = l.length + Math.abs(p - mid) * 0.5; if (q < cost) { cost = q; best = [p, l]; } }
    const [p, l] = best, kids = (wide ? [part(x0, y0, p, y1), part(p + 1, y0, x1, y1)] : [part(x0, y0, x1, p), part(x0, p + 1, x1, y1)]).filter((k) => k >= 0); return node(l, kids);
  };
  // the planet is a belt: two meridians cut it first, where they meet the least sea
  const sea = Array.from({ length: w }, (_, x) => column(x, 0, h)); let best = [0, w >> 1], cost = Infinity; for (let a = 0; a < w; a++) for (let d = Math.round(w * 0.4); d <= w / 2; d++) { const b = (a + d) % w, c = sea[a].length + sea[b].length; if (c < cost) { cost = c; best = [Math.min(a, b), Math.max(a, b)]; } }
  const [a, b] = best; node([...sea[a], ...sea[b]], [part(a + 1, 0, b, h), part(b + 1, 0, a + w, h)].filter((k) => k >= 0));
  return { nodes: T.own.length, most, ...Object.fromEntries(['own', 'all', 'kids', 'names', 'eFrom', 'eId', 'eAt', 'toFrom', 'to'].map((k) => [k, Int32Array.from(T[k])])) };
}

// The equations for one world on a grid w cells around. z: heights, W x W / 2
function basin(z, W, spin, w) {
  const h = w / 2, n = w * h, K = blank(n * 4, 'd'), rough = blank(n, 'd'), wet = blank(n, 'd'); run.soundings(z, W, W / w, w, h, LEAST, K, rough, wet);
  const on = new Uint8Array(n), live = new Uint8Array(n), depth = blank(n, 'd'), step = (2 * Math.PI) / w, mass = blank(n, 'd'), lat = (y) => Math.PI * (0.5 - y / h);
  for (let y = 0, c = 0; y < h; y++) for (let x = 0; x < w; x++, c++) { mass[c] = (wet[c] * (step * RADIUS) ** 2 * Math.cos(lat(y + 0.5))) / (1 - SELF); const a = K[c * 4], b = K[c * 4 + 1], l = K[c * 4 + 2], e = K[c * 4 + 3], r = x + 1 === w ? c + 1 - w : c + 1; if (!(a + b + l + e)) continue; live[c] = 1; depth[c] = (a + b + l + e) / 4; if (a) on[c] = on[r] = 1; if (b) on[c + w] = on[r + w] = 1; if (l) on[c] = on[c + w] = 1; if (e) on[r] = on[r + w] = 1; }
  const C = cuts(w, h, on, live); let links = 0; for (let t = 0; t < C.nodes; t++) links += C.own[t] * (2 * C.all[t] - C.own[t] + 1);
  const tree = ['own', 'all', 'kids', 'names', 'eFrom', 'eId', 'eAt', 'toFrom', 'to'].map((q) => { const a = blank(C[q].length, 'i', false); a.set(C[q]); return a; }), [E, drag, base, fr, fi, vr, vi, speed, loss] = [n * 12, n, n, n, n, n, n, n, n].map((q) => blank(q, 'd')), A = blank(C.most, 'd', false), U = blank(links, 'd', false), hold = blank(C.nodes, 'i', false);
  const bed = (mix, u2 = speed) => { for (let c = 0; c < n; c++) { const b = depth[c] > 0 ? (BED * (mix ? Math.max(0.01, (8 / (3 * Math.PI)) * Math.sqrt(u2[c])) : Math.min(1, 80 / depth[c]))) / depth[c] : 0; base[c] += (b - base[c]) * (mix || 1); } speed.fill(0); loss.fill(0); }; bed(0); // BED |u| u as a drag in proportion, for a swing of this size
  const solve = (l) => { // one line: height against the pull in vr, vi; its power is the work that the pull does on the water
    for (let y = 0, c = 0; y < h; y++) { const la = lat(y + 0.5), g = l.size * l.soft * (l.kind === 2 ? Math.cos(la) ** 2 : Math.sin(2 * la)), f = 2 * spin * Math.sin(lat(y + 1)), leave = Math.sqrt(Math.max(0, 1 - (f / l.om) ** 2)); for (let x = 0; x < w; x++, c++) { const o = l.kind * ((x + 0.5) * step - Math.PI); fr[c] = g * Math.cos(o); fi[c] = g * Math.sin(o); drag[c] = base[c] + (rough[c] > 0 && depth[c] > ROUGH.deep ? ((ROUGH.k * rough[c] * ROUGH.N * Math.exp(-depth[c] / ROUGH.fall)) / depth[c]) * leave : 0); } }
    run.turning(E, K, drag, w, h, l.om, spin * 2, GRAV, RADIUS); run.solveTide(C.nodes, ...tree, E, mass, l.om, fr, fi, vr, vi, A, U, hold); const was = loss.slice(); run.racing(speed, loss, vr, vi, E, K, drag, w, h, GRAV, RADIUS);
    let work = 0; l.lost = l.deep = 0; for (let c = 0; c < n; c++) { work += (mass[c] * (vr[c] * fi[c] - vi[c] * fr[c])) / (1 - SELF); const d = loss[c] - was[c]; l.lost += d; if (depth[c] > ROUGH.deep) l.deep += d; } l.power = 0.5 * GRAV * WATER * (1 - SELF) * l.om * work;
    l.re = new Float32Array(n); l.im = new Float32Array(n); for (let c = 0; c < n; c++) if (on[c]) { l.re[c] = (vr[c] + fr[c]) / (1 - SELF); l.im[c] = (vi[c] + fi[c]) / (1 - SELF); } return l;
  };
  return { w, h, n, on, wet, depth, speed, bed, solve, rough };
}

// Gives for a grid w x w / 2: lines: [{name, kind, om, size, power (W), deep (W, lost where the sea is over 1000 m deep), re, im (m: height = re cos(om t) - im sin(om t))}], on: 1 where there is sea
export const tides = (z, W, settings, w = 256, tell = null) => aside(() => {
  const { spin } = heavens(settings), lines = pulls(settings).filter((l) => l.size > 0 && Math.abs(l.om) > 0.02 * spin).sort((a, b) => b.size - a.size), main = lines.slice(0, 1); if (!lines.length) return null;
  const rough = aside(() => { const B = basin(z, W, spin, w / 2); for (let turn = 0; turn < 3; turn++) { if (turn) B.bed(turn > 1 ? 0.6 : 0.8); B.solve({ ...main[0] }); } return { u2: Float64Array.from(B.speed), depth: Float64Array.from(B.depth) }; }); // how fast the water runs, on a coarser grid
  const B = basin(z, W, spin, w), u2 = new Float64Array(B.n); for (let y = 0, c = 0; y < B.h; y++) for (let x = 0; x < w; x++, c++) { const q = (y >> 1) * (w >> 1) + (x >> 1); u2[c] = rough.u2[q] * (rough.depth[q] > 0 && B.depth[c] > 0 ? Math.min(4, rough.depth[q] / B.depth[c]) ** 2 : 1); } B.bed(1, u2); B.solve({ ...main[0] }); B.bed(0.7);
  for (const l of lines) { const like = lines.find((q) => q.re && q.kind === l.kind && Math.abs(q.om / l.om - 1) < 0.02); if (!like) { if (l.size < 0.01 * lines[0].size) continue; B.solve(l); tell?.(l); continue; } const k = (l.size * l.soft) / (like.size * like.soft); l.re = like.re.map((v) => v * k); l.im = like.im.map((v) => v * k); l.power = like.power * k * k; l.deep = like.deep * k * k; } // what swings at nearly the same pace answers the same way
  return { w, h: B.h, spin, lines: lines.filter((l) => l.re), on: B.on, depth: Float32Array.from(B.depth), rough: Float32Array.from(B.rough) };
});

// What the page gets. big: m between high and low water when all pulls add up (spring tide), small: when they work against one another (neap tide), for the kind of tide that is the larger one; with facts
// about the whole planet. Lone cells that swing far more than all around them are bays too narrow for this grid, whose swing it can't know: they are held to 1.5 times the second highest neighbor
export function shores(z, W, settings) {
  const T = tides(z, W, settings) || { w: 8, h: 4, lines: [], on: new Uint8Array(32) }, { w, h, on, lines } = T, n = w * h, moons = lines.some((l) => l.body?.moon), sums = [1, 2].map((kind) => lines.filter((l) => l.kind === kind && (kind === 2 ? l.body : !moons || !l.name.startsWith('sun')))), big = new Float32Array(n), small = new Float32Array(n);
  for (let c = 0; c < n; c++) if (on[c]) for (const some of sums) { let sum = 0, top = 0; for (const l of some) { const a = Math.hypot(l.re[c], l.im[c]); sum += a; top = Math.max(top, a); } if (2 * sum > big[c]) { big[c] = 2 * sum; small[c] = 2 * Math.max(0, 2 * top - sum); } }
  const near = (c, f) => { const y = (c / w) | 0, x = c - y * w; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if ((a || b) && y + b >= 0 && y + b < h) f((y + b) * w + ((x + a + w) % w)); }, was = big.slice(), edge = []; let area = 0;
  for (let c = 0; c < n; c++) if (on[c]) { let a = 0, b = 0, land = false; near(c, (q) => { if (!on[q]) { land = true; return; } const v = was[q]; if (v > a) { b = a; a = v; } else if (v > b) b = v; }); if (was[c] > 1.5 * b && b) { big[c] = 1.5 * b; small[c] *= big[c] / was[c]; } if (land) { const s = Math.cos(Math.PI * (0.5 - (((c / w) | 0) + 0.5) / h)); edge.push([big[c], s]); area += s; } }
  const full = on.slice(); for (let k = 0; k < 4; k++) { const now = full.slice(); for (let c = 0; c < n; c++) if (!now[c]) { let m = 0, a = 0, b = 0; near(c, (q) => { if (now[q]) { m++; a += big[q]; b += small[q]; } }); if (m) { big[c] = a / m; small[c] = b / m; full[c] = 1; } } } // on over the land, so that every shore finds its tide
  edge.sort((p, q) => p[0] - q[0]); const share = (p) => { let s = 0; for (const [v, a] of edge) { s += a; if (s >= p * area) return v; } return 0; }, all = (k) => lines.reduce((s, l) => s + (l[k] || 0), 0) / 1e12;
  return { w, h, big, small, facts: { usual: share(0.5), high: share(0.95), power: all('power'), deep: all('deep'), ...slowing(settings, lines) } };
}
// The tide for every cell of a planet or a window. shore: 1 falls dry twice a day, 2 salt marsh, 3 mangroves: ground between low and high water of spring tides that the sea reaches within REACH, below its middle bare, above
// it green. Mangroves mostly need seas that stay at 20 °C in winter (Duke et al. 1998; Quisthoudt et al. 2012 found no one limit that holds everywhere). Only where the cells are small enough to show it.
// dry: how wide the strip between high and low water is at a shore cell, from the slope of the ground between it and the land beside it
const REACH = 10_000, SMALL = 4000; // m
export function shoreline(D) {
  const { z, g } = D, pos = D.kind === 'planet' ? null : D.pos, T = D.sky.tide, n = z.length, big = new Uint16Array(n), small = new Uint16Array(n), shore = new Uint8Array(n), dry = new Uint16Array(n); // cm, dry: m
  const o = { w: T.w, h: T.h, wrap: true }; for (let i = 0; i < n; i++) { let u, v; if (pos) { u = Math.atan2(pos[i * 3 + 2], pos[i * 3]) / (2 * Math.PI); v = 0.5 - Math.asin(Math.max(-1, Math.min(1, pos[i * 3 + 1]))) / Math.PI; } else { u = ((i % g.w) + 0.5) / g.w; v = (((i / g.w) | 0) + 0.5) / g.h; } const x = (u < 0 ? u + 1 : u) * T.w - 0.5, y = v * T.h - 0.5; big[i] = Math.min(65_535, 100 * sample(T.big, o, x, y) + 0.5); small[i] = Math.min(65_535, 100 * sample(T.small, o, x, y) + 0.5); }
  if (g.dy <= SMALL) { let front = []; for (let i = 0; i < n; i++) if (z[i] <= 0) { if (z[i] * -200 < big[i]) shore[i] = 1; front.push(i); const x = i % g.w, up = Math.max(x ? z[i - 1] : 0, x < g.w - 1 ? z[i + 1] : 0, i >= g.w ? z[i - g.w] : 0, i < n - g.w ? z[i + g.w] : 0); if (up > 0) dry[i] = Math.min(65_535, (big[i] / 100 / (up - z[i])) * g.dy); }
    const seen = new Uint8Array(n); for (let k = Math.ceil(REACH / g.dy); k > 0 && front.length; k--) { const next = []; for (const i of front) { const x = i % g.w; for (const q of [x ? i - 1 : -1, x < g.w - 1 ? i + 1 : -1, i - g.w, i + g.w]) if (q >= 0 && q < n && !seen[q] && z[q] > 0 && z[q] * 200 < big[q]) { seen[q] = 1; shore[q] = Math.min(D.t0[q], D.t1[q]) >= 20 ? 3 : 2; next.push(q); } } front = next; } }
  Object.assign(D, { tide: big, neap: small, shore, dry });
}
