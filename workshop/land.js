import { clamp, smooth, hash, fbm3 } from './noise.js';
import { B, BIOMES } from './climate.js';
import { yields, deposits, GOODS } from './goods.js';

// The land as peoples see it: provinces of about 120 km, bounded by ridges and big rivers, what each has to give, and the ways between them.

export const NOBODY = 65535;
const KM = 6371, WIDE = 3.07; // cells between the hearts of provinces
export const LAND = 0, RIVER = 1, SEA = 2; // kinds of ways

// The nearest first. Places are numbers, each with how far it is
function heap() { let k = new Float64Array(4096), v = new Int32Array(4096), n = 0; return { get size() { return n; }, put(d, i) { if (n === k.length) { const K = new Float64Array(n * 2), V = new Int32Array(n * 2); K.set(k); V.set(v); k = K; v = V; } let q = n++; while (q) { const u = (q - 1) >> 1; if (k[u] <= d) break; k[q] = k[u]; v[q] = v[u]; q = u; } k[q] = d; v[q] = i; }, take() { const i = v[0], d = k[--n], e = v[n]; let q = 0; for (;;) { let c = 2 * q + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= d) break; k[q] = k[c]; v[q] = v[c]; q = c; } k[q] = d; v[q] = e; return i; } }; }

export function lands(P) {
  yields(P, BIOMES); const { g, z, bio, soil, wood, damp, t0, t1, r0, r1, rivers, more } = P, { w, h, dx } = g, n = w * h, s = (P.settings.seed % 100_000) * 31 + 3, dry = dx.map((x) => x / 1000), tall = g.dy / 1000, who = new Uint16Array(n).fill(NOBODY), live = (i) => z[i] > 0 && bio[i] !== B.Ice;
  const river = new Float32Array(n), cell = (x, y) => clamp(Math.round(y), 0, h - 1) * w + (((Math.round(x) % w) + w) % w); for (const l of rivers) for (const [x, y, q] of l) { const i = cell(x, y); if (q > river[i]) river[i] = q; }
  const around = (i, f) => { const y = (i / w) | 0, x = i - y * w; for (let b = -1; b <= 1; b++) { if (y + b < 0 || y + b >= h) continue; for (let a = -1; a <= 1; a++) if (a || b) f((y + b) * w + ((x + a + w) % w), Math.hypot(a * dry[y], b * tall)); } };

  /* hearts: the best place in each stretch of land, which is mostly a valley or a coast. Poor land has fewer */
  const hearts = [], rows = Math.floor(h / WIDE); for (let J = 0; J < rows; J++) {
    const y0 = J * WIDE, lat = (0.5 - (y0 + WIDE / 2) / h) * Math.PI, step = WIDE / Math.max(0.1, Math.cos(lat)), many = Math.max(3, Math.round(w / step)), d = w / many;
    for (let I = 0; I < many; I++) { let best = -1, top = -1, good = 0, c = 0; for (let y = Math.floor(y0); y < Math.min(h, Math.floor(y0 + WIDE)); y++) for (let x = Math.floor(I * d); x < Math.floor((I + 1) * d); x++) { const i = y * w + (x % w); if (!live(i)) continue; c++; good += soil[i]; const v = soil[i] / 100 + 0.5 * smooth(30, 400, river[i]) + 0.45 * hash(x, y, s) - z[i] / 9000; if (v > top) { top = v; best = i; } } if (best < 0 || (good / c <= 7 && hash(I, J, s + 1) > 0.4)) continue; let crowd = false; around(best, (j) => { if (who[j] !== NOBODY) crowd = true; }); if (crowd) continue; who[best] = hearts.length; hearts.push(best); }
  }
  const far = new Float64Array(n).fill(1e9), q = heap(), spread = () => { while (q.size) { const i = q.take(), d = far[i], p = who[i]; if (d < 0) continue; far[i] = -1 - d; around(i, (j, km) => { if (far[j] < 0 || !live(j)) return; const e = d + km * (1 + Math.min(5, Math.abs(z[j] - z[i]) / km / 9) + (z[j] > 2500 ? 1 : 0)) + (river[j] > 900 ? 70 : 0); if (e < far[j]) { far[j] = e; who[j] = p; q.put(e, j); } }); } };
  hearts.forEach((i) => { far[i] = 0; q.put(0, i); }); spread();
  for (let i = 0; i < n; i++) if (live(i) && who[i] === NOBODY) { const all = [i], seen = new Set(all); for (let k = 0; k < all.length && all.length < 40; k++) around(all[k], (j) => { if (live(j) && who[j] === NOBODY && !seen.has(j)) { seen.add(j); all.push(j); } }); let km = 0; for (const j of all) km += dry[(j / w) | 0] * tall; if (km < 1500) continue; const p = hearts.length; hearts.push(i); who[i] = p; far[i] = 0; q.put(0, i); spread(); } // islands

  /* what each has */
  const N = hearts.length, F = () => new Float32Array(N), L = { N, who, at: new Float32Array(N * 3), site: new Float32Array(N * 3), area: F(), soil: F(), wet: F(), graze: F(), rice: F(), tuber: F(), rough: F(), high: F(), cold: F(), desert: F(), forest: F(), jungle: F(), marsh: F(), fish: F(), river: F(), germs: F(), season: F(), warm: F(), ley: F(), quake: F(), timber: F(), harsh: F(), coast: new Uint8Array(N), ore: new Float32Array(N * GOODS.length) }, cells = F(), best = F().fill(-9), spot = hearts.slice();
  for (let i = 0; i < n; i++) {
    const p = who[i]; if (p === NOBODY) continue; const y = (i / w) | 0, km = dry[y] * tall, b = bio[i], mean = (t0[i] + t1[i]) / 2, lo = Math.min(t0[i], t1[i]), hi = Math.max(t0[i], t1[i]), rain = (r0[i] + r1[i]) * 6, good = soil[i] / 100, swing = (hi - lo) / 2 || 0.1; cells[p] += km; L.area[p] += km; if (b === B.Lake) continue;
    let bump = 0, k = 0; around(i, (j, d) => { if (z[j] > 0) { bump += Math.abs(z[j] - z[i]) / d; k++; } else { L.coast[p] = 1; L.fish[p] = Math.max(L.fish[p], soil[j] / 100); } }); const steep = smooth(1.5, 14, bump / (k || 1)), v = 0.7 * smooth(60, 1200, river[i]) + (k < 8 ? 0.35 : 0) + 0.4 * good - 0.6 * steep; if (v > best[p]) { best[p] = v; spot[p] = i; }
    L.soil[p] += good * km; L.wet[p] += (damp[i] < 0.5 && river[i] > 40 ? good : 0) * km; L.rough[p] += steep * km; L.high[p] += z[i] * km; L.warm[p] += mean * km; L.timber[p] += wood[i] * 4 * km;
    L.graze[p] += (b === B.Steppe ? 1 : b === B.Grassland ? 0.9 : b === B.Savanna ? 0.6 : b === B['Cold desert'] ? 0.35 : b === B.Tundra ? 0.25 : b === B['Mediterranean scrub'] || b === B.Alpine ? 0.3 : b === B['Hot desert'] ? 0.1 : 0) * km; if (b === B['Hot desert'] || b === B['Cold desert'] || b === B['Salt flat']) L.desert[p] += km; if (b === B['Boreal forest'] || b === B['Mixed forest'] || b === B['Temperate forest'] || b === B['Temperate rainforest'] || b === B['Dry forest']) L.forest[p] += km; if (b === B['Tropical rainforest']) L.jungle[p] += km; if (b === B.Marsh) L.marsh[p] += km;
    const hot = smooth(17, 22, lo) * smooth(1400, 2200, rain); L.tuber[p] += hot * km; L.rice[p] += smooth(20, 25, hi) * smooth(130, 220, Math.max(r0[i], r1[i])) * (1 - steep) * smooth(0.25, 0.5, good) * km; L.germs[p] += smooth(12, 25, mean) * smooth(500, 1800, rain) * km; L.cold[p] += smooth(4, -8, mean) * km;
    L.season[p] += (Math.acos(clamp((5 - mean) / swing, -1, 1)) / Math.PI) * smooth(0.12, 0.6, damp[i]) * km; if (river[i] > L.river[p]) L.river[p] = river[i];
  }
  const past = more.past, m = more.g; for (let p = 0; p < N; p++) {
    for (const k of ['soil', 'wet', 'graze', 'rice', 'tuber', 'rough', 'high', 'cold', 'desert', 'forest', 'jungle', 'marsh', 'germs', 'season', 'warm', 'timber']) L[k][p] /= k === 'wet' ? 2500 : cells[p]; L.wet[p] = Math.min(1, L.wet[p]); const i = hearts[p], y = (i / w) | 0, x = i - y * w, la = (0.5 - (y + 0.5) / h) * Math.PI, lo = ((x + 0.5) / w) * 2 * Math.PI, X = Math.cos(la) * Math.cos(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.sin(lo); L.at.set([X, Y, Z], p * 3); { const i = spot[p], y = (i / w) | 0, la = (0.5 - (y + 0.5) / h) * Math.PI, lo = ((i - y * w + 0.5) / w) * 2 * Math.PI; L.site.set([Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)], p * 3); } // site: where a town would stand, by the river or the sea
    const j = ((y * m.h) / h | 0) * m.w + ((x * m.w) / w | 0); L.ley[p] = clamp(smooth(0.6, 3, past.clash[j] + past.torn[j] * 2 + past.arc[j] * 0.4) * 0.6 + 1.3 * fbm3(X * 4, Y * 4, Z * 4, s + 9, 3) + 0.15); // magic wells up along old seams of the plates, and where it likes
    L.quake[p] = clamp(smooth(0.4, 3, past.arc[j]) * 0.8 + smooth(0.8, 4, past.clash[j]) * 0.6 + smooth(0.3, 1.5, past.torn[j]) * 0.4); // where the plates still grind
    L.harsh[p] = clamp(0.75 * (1 - L.soil[p]) + 0.35 * L.desert[p] + 0.35 * L.cold[p] - 0.4 * L.jungle[p]);
  }
  for (const d of P.ores || deposits(P)) { const p = who[d.y * w + d.x]; if (p !== NOBODY) L.ore[p * GOODS.length + d.good] += d.size; }

  /* ways: over land, down rivers, over sea. A sea way joins two coasts where ships from both would meet */
  const ways = new Map(), way = (a, b, kind, km, wall) => { if (a > b) [a, b] = [b, a]; const k = (a * 65536 + b) * 4 + kind, o = ways.get(k); if (!o) ways.set(k, { a, b, kind, km, wall, n: 1 }); else { o.n++; o.km = Math.min(o.km, km); o.wall = Math.min(o.wall, wall); } }, gap = (a, b) => Math.acos(clamp(L.at[a * 3] * L.at[b * 3] + L.at[a * 3 + 1] * L.at[b * 3 + 1] + L.at[a * 3 + 2] * L.at[b * 3 + 2], -1, 1)) * KM;
  for (let i = 0; i < n; i++) { const p = who[i]; if (p === NOBODY) continue; const y = (i / w) | 0, x = i - y * w; for (const j of [y * w + ((x + 1) % w), y < h - 1 ? i + w : i]) { const o = who[j]; if (o !== NOBODY && o !== p) way(p, o, LAND, Math.max(25, gap(p, o)), clamp(smooth(600, 3200, Math.max(z[i], z[j])) + 0.5 * smooth(3, 20, Math.abs(z[i] - z[j]) / tall) + (Math.max(river[i], river[j]) > 900 ? 0.3 : 0))); } }
  for (const l of rivers) for (let k = 1; k < l.length; k++) { if (l[k][2] < 120) continue; const a = who[cell(l[k - 1][0], l[k - 1][1])], b = who[cell(l[k][0], l[k][1])]; if (a !== b && a !== NOBODY && b !== NOBODY) way(a, b, RIVER, Math.max(25, gap(a, b)), 0); }
  const W = w / 2, H = h / 2, port = new Int32Array(W * H).fill(-1), sail = new Float64Array(W * H).fill(1e9), open = (I) => { const y = ((I / W) | 0) * 2, x = (I % W) * 2; let c = 0; for (const i of [y * w + x, y * w + x + 1, (y + 1) * w + x, (y + 1) * w + x + 1]) if (z[i] <= 0 && Math.max(t0[i], t1[i]) > 0) c++; return c > 1; }, water = Uint8Array.from({ length: W * H }, (_, I) => (open(I) ? 1 : 0)), ships = heap();
  for (let i = 0; i < n; i++) if (who[i] !== NOBODY && L.coast[who[i]]) around(i, (j) => { if (z[j] > 0) return; const I = ((j / w) >> 1) * W + ((j % w) >> 1); if (water[I] && port[I] < 0) { port[I] = who[i]; sail[I] = 0; ships.put(0, I); } });
  const beside = (I, f) => { const y = (I / W) | 0, x = I - y * W; for (let b = -1; b <= 1; b++) if (y + b >= 0 && y + b < H) for (let a = -1; a <= 1; a++) if (a || b) { const J = (y + b) * W + ((x + a + W) % W); if (water[J]) f(J, Math.hypot(a * dry[y * 2], b * tall) * 2); } }, done = new Uint8Array(W * H);
  while (ships.size) { const I = ships.take(); if (done[I]) continue; done[I] = 1; beside(I, (J, km) => { if (done[J]) { if (port[J] !== port[I]) way(port[I], port[J], SEA, Math.max(40, sail[I] + sail[J] + km), 0); return; } const e = sail[I] + km; if (e < sail[J]) { sail[J] = e; port[J] = port[I]; ships.put(e, J); } }); }
  const list = [...ways.values()], first = new Int32Array(N + 1); for (const e of list) { first[e.a + 1]++; first[e.b + 1]++; } for (let p = 0; p < N; p++) first[p + 1] += first[p]; const M = first[N], to = new Int32Array(M), kind = new Uint8Array(M), km = new Float32Array(M), wall = new Float32Array(M), at = first.slice(); for (const e of list) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) { const k = at[a]++; to[k] = b; kind[k] = e.kind; km[k] = e.km; wall[k] = e.wall; }

  /* the course a road between two neighbors takes: along the valleys, inside their own land */
  const lane = new Int32Array(M + 1), cells2 = [], cost = new Map(), back = new Map(), road = heap(); for (let p = 0, e = 0; p < N; p++) for (; e < first[p + 1]; e++) {
    lane[e] = cells2.length; const o = to[e]; if (p > o || kind[e] !== LAND) continue; cost.clear(); back.clear(); while (road.size) road.take(); const from = spot[p], goal = spot[o]; cost.set(from, 0); road.put(0, from); let left = 400;
    while (road.size && left--) { const i = road.take(); if (i === goal) break; const d = cost.get(i); around(i, (j, len) => { if (z[j] <= 0 || (who[j] !== p && who[j] !== o)) return; const c = d + len * (1 + Math.min(6, Math.abs(z[j] - z[i]) / len / 6)); if (c < (cost.get(j) ?? 1e9)) { cost.set(j, c); back.set(j, i); road.put(c, j); } }); }
    if (!cost.has(goal)) continue; const line = [goal]; while (line.at(-1) !== from) line.push(back.get(line.at(-1))); for (let k = line.length - 1; k >= 0; k--) cells2.push(line[k]);
  } lane[M] = cells2.length;

  /* for the picture, provinces reach a little into the sea, because closer up the coast runs elsewhere */
  let edge = []; for (let i = 0; i < n; i++) if (who[i] !== NOBODY) around(i, (j) => { if (who[j] === NOBODY) edge.push(j, who[i]); }); const wide = who.slice(); for (let k = 0; k < 4; k++) { const next = []; for (let q2 = 0; q2 < edge.length; q2 += 2) { const i = edge[q2]; if (wide[i] !== NOBODY) continue; wide[i] = edge[q2 + 1]; around(i, (j) => { if (wide[j] === NOBODY) next.push(j, wide[i]); }); } edge = next; }
  return Object.assign(L, { who: wide, w, h, first, to, kind, km, wall, lane, course: Uint32Array.from(cells2) });
}
