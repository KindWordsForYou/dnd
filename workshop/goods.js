import { clamp, mix, smooth, hash, fbm3 } from './noise.js';
import { blur, sample } from './water.js';
import { B } from './climate.js';

// What a land has to give. Ores and fuels lie where the past of the crust put them (see PAST in plates.js), so a people may have copper at the door and no
// tin for a thousand miles, as in the Bronze Age. Soil, timber and fish follow from rock, ice, rivers and climate.

export const GOODS = [
  { name: 'Iron', mark: 'Fe', color: '#a5492f' }, { name: 'Copper', mark: 'Cu', color: '#c9772c' }, { name: 'Tin', mark: 'Sn', color: '#6f8fa6' }, { name: 'Lead and silver', mark: 'Ag', color: '#8b8f9c' }, { name: 'Gold', mark: 'Au', color: '#c79a12' },
  { name: 'Coal', mark: 'C', color: '#2c2a2e' }, { name: 'Oil and gas', mark: 'O', color: '#51306b' }, { name: 'Salt', mark: 'Sa', color: '#e9e4da', dark: true }, { name: 'Gems', mark: 'Ge', color: '#1f7f86' }, { name: 'Marble', mark: 'Ma', color: '#c9bfcf', dark: true }, { name: 'Sulfur', mark: 'S', color: '#d6c21e', dark: true }, { name: 'Bauxite', mark: 'Al', color: '#b56a5a' },
  { name: 'Mithral', mark: 'Mi', color: '#4fb3c9' }, { name: 'Adamantine', mark: 'Ad', color: '#2f4a3a' }, // these two belong to the worlds of the game
];
const G = Object.fromEntries(GOODS.map((g, i) => [g.name, i])), GRANITE = 1, SLATE = 2, SAND = 3, LIME = 4, SHALE = 5, BASALT = 6, LAVA = 7, MUD = 8;
const bed = (r) => r === SAND || r === LIME || r === SHALE || r === MUD; // laid down in water, and not cooked since

// How each kind comes about. most: how many a planet like Earth has (large and small, only a share of the real ones). size: from, to. rich: how strongly they crowd into a few provinces.
// fit(c): how well a place suits, 0 or more; c: its rock, biome, height, past
const WAYS = [
  { good: 'Iron', most: 45, size: [0.45, 1], rich: 2.2, why: 'Bands of rust from the first seas, in rock that has lain still ever since', fit: (c) => (c.rock === BASALT || c.rock === LAVA ? 0 : smooth(0.86, 1, c.old)) },
  { good: 'Iron', most: 130, size: [0.1, 0.6], rich: 1.2, why: 'Hot water from melted rock left iron in the limestone and slate of old mountains', fit: (c) => (c.rock === LIME || c.rock === SLATE ? 1 : 0.15) * smooth(0.3, 1.5, c.arc + c.clash) },
  { good: 'Iron', most: 220, size: [0.02, 0.16], rich: 0.5, why: 'Bog iron: lumps that grow in wet ground and are easy to smelt', fit: (c) => (c.bio === B.Marsh ? 3 : c.bio === B['Boreal forest'] || c.bio === B['Mixed forest'] || c.bio === B['Temperate forest'] ? (c.high < 350 ? 0.5 : 0) + c.iced * 1.2 : 0) },
  { good: 'Copper', most: 120, size: [0.15, 1], rich: 1.4, why: 'Sea floor sank under these mountains and melted; the melt brought copper up', fit: (c) => smooth(0.5, 3, c.arc) * (c.fresh > 0.15 ? 1 : 0.35) },
  { good: 'Copper', most: 50, size: [0.3, 1], rich: 2.4, why: 'Salty water from a rift soaked copper into the beds beside old rock', fit: (c) => (bed(c.rock) ? 1 : 0) * smooth(0.05, 0.5, c.torn) * (0.3 + smooth(0.2, 2, c.salt)) },
  { good: 'Copper', most: 60, size: [0.04, 0.35], rich: 0.8, why: 'Hot springs on a former sea floor, now lifted onto land', fit: (c) => (c.rock === BASALT || c.rock === LAVA ? 1 : 0) },
  { good: 'Tin', most: 48, size: [0.08, 1], rich: 3.4, why: 'Continents met and melted at the bottom; the last of that granite holds tin', fit: (c) => smooth(0.8, 2.5, c.clash) * (c.rock === GRANITE ? 1 : c.rock === SLATE ? 0.4 : 0) },
  { good: 'Lead and silver', most: 110, size: [0.08, 0.8], rich: 1.8, why: 'Warm brine from a basin left lead and silver in the limestone at the edge of old rock', fit: (c) => (c.rock === LIME ? 1 : c.rock === SHALE ? 0.3 : 0) * smooth(0.12, 0.35, c.old) * (1 - smooth(0.75, 0.95, c.old)) },
  { good: 'Lead and silver', most: 90, size: [0.05, 1], rich: 1.7, why: 'Silver veins from hot springs under volcanoes', fit: (c) => smooth(150, 700, c.volc) + 0.3 * smooth(1.5, 5, c.arc) },
  { good: 'Gold', most: 110, size: [0.05, 0.8], rich: 1.8, why: 'Quartz veins in the cracks of folded slate', fit: (c) => (c.rock === SLATE ? 1 : c.rock === GRANITE ? 0.3 : 0) * smooth(0.5, 2.5, c.clash + c.arc) },
  { good: 'Gold', most: 45, size: [0.15, 1], rich: 2.6, why: 'Veins and old river gravel from the first ages of the world', fit: (c) => (c.rock === BASALT || c.rock === LAVA ? 0 : smooth(0.8, 1, c.old)) },
  { good: 'Coal', most: 260, size: [0.05, 1], rich: 1.3, why: 'Swamps grew here when this land lay in the wet belts, and sank under mud', fit: (c) => (bed(c.rock) ? 1 : c.rock === SLATE ? 0.35 : 0) * smooth(4, 22, c.peat) },
  { good: 'Oil and gas', most: 180, size: [0.05, 1], rich: 1.8, sea: 350, why: 'Life from a warm shallow sea, buried and trapped under tight rock', fit: (c) => (bed(c.rock) || c.high <= 0 ? 1 : 0) * smooth(8, 60, c.ooze) * (c.high > 1200 ? 0 : 1) * (0.25 + smooth(0.2, 2, c.salt) + 0.6 * smooth(0.1, 0.8, c.side)) },
  { good: 'Salt', most: 110, size: [0.15, 1], rich: 1.5, why: 'A sea dried up here, over and over', fit: (c) => (bed(c.rock) ? 1 : 0) * smooth(0.25, 2.5, c.salt) },
  { good: 'Salt', most: 70, size: [0.05, 0.4], rich: 0.6, why: 'A salt lake: the river ends here and the sun takes the water', fit: (c) => (c.bio === B['Salt flat'] ? 1 : 0) },
  { good: 'Salt', most: 80, size: [0.03, 0.2], rich: 0.5, why: 'Pans by the sea, dried by the sun', fit: (c) => (c.coast && c.high < 120 && c.damp < 0.45 && c.warm > 14 ? 1 : 0) },
  { good: 'Gems', most: 22, size: [0.1, 1], rich: 2.4, why: 'Diamonds: old volcano pipes that came from very deep, through the thickest rock', fit: (c) => smooth(0.95, 1, c.old) * (1 - smooth(0.05, 0.3, c.torn)) },
  { good: 'Gems', most: 45, size: [0.05, 0.7], rich: 1.8, why: 'Rubies, emeralds and garnets, baked in the roots of a mountain range', fit: (c) => smooth(1.5, 5, c.clash) * (c.rock === SLATE || c.rock === GRANITE ? 1 : 0) },
  { good: 'Marble', most: 90, size: [0.05, 0.8], rich: 0.9, why: 'Limestone, pressed and heated under mountains', fit: (c) => (c.rock === LIME ? 1 : c.rock === SLATE ? 0.25 : 0) * smooth(0.2, 1.2, c.fold) },
  { good: 'Sulfur', most: 70, size: [0.05, 0.7], rich: 0.6, why: 'Yellow crusts around volcanic vents', fit: (c) => smooth(500, 1100, c.volc) },
  { good: 'Bauxite', most: 80, size: [0.1, 1], rich: 1.4, why: 'Rain and heat washed all but the aluminum out of flat old land', fit: (c) => (c.bio === B['Tropical rainforest'] || c.bio === B.Savanna || c.bio === B['Dry forest'] ? 1 : 0) * (c.high > 40 && c.high < 900 && c.flat ? 1 : 0) * (c.old > 0.5 || c.rock === GRANITE || c.rock === BASALT ? 1 : 0.2) },
  { good: 'Mithral', most: 16, size: [0.08, 1], rich: 3, why: 'True silver, pressed up from the roots of the highest mountains, where two continents met', fit: (c) => smooth(1.2, 4, c.clash) * smooth(500, 2200, c.high) * (c.rock === GRANITE || c.rock === SLATE ? 1 : 0.25) },
  { good: 'Adamantine', most: 12, size: [0.08, 1], rich: 0.8, why: 'A star fell here in the first ages, and its metal still lies in the worn-down crater', fit: (c) => (c.high > 0 ? 0.05 + smooth(0.4, 1, c.old) : 0) },
];
export const WHY = [...WAYS.map((w) => w.why), 'Gold in the gravel, washed down from the mountains upstream', 'Tin in the gravel, washed down from the granite upstream'];

// All the deposits of a planet, the largest first: {good, way, size (0 to 1), at (direction), x, y (cell)}
export function deposits(P) {
  const { g, z, bio, rock, damp, t0, t1, froze, rivers, more } = P, m = more.g, k = g.w / m.w, s = ((P.settings.seed % 100_000) * 7919 + 5) % 1_000_003, list = [], c = {}, past = more.past; let land = 0, all = 0;
  const iced = froze ? blur(Float32Array.from(froze, (v) => (v ? 1 : 0)), g, 6, 2) : null, spots = [], fits = WAYS.map(() => []), sums = WAYS.map(() => 0);
  for (let y = 0; y < m.h; y++) { const wide = Math.max(1, Math.round(m.dy / m.dx[y])); for (let x = 0; x < m.w; x += wide) {
    const i = y * m.w + x, px = Math.min(g.w - 1, Math.floor((x + wide * hash(x, y, s)) * k)), py = Math.min(g.h - 1, Math.floor((y + hash(x, y, s + 1)) * k)), j = py * g.w + px; all++; if (z[j] > 0) land++; if (z[j] < -400) continue;
    c.high = z[j]; c.rock = rock[j] || more.rock[i]; c.bio = bio[j]; c.damp = damp[j]; c.warm = (t0[j] + t1[j]) / 2; c.iced = iced ? smooth(0.02, 0.3, iced[j]) * (1 - smooth(0.6, 0.9, iced[j])) : 0; c.volc = more.volc[i]; c.fold = more.fold[i]; c.fresh = more.fresh[i]; for (const q in past) c[q] = past[q][i];
    const e = j + (px < g.w - 1 ? 1 : 0), u = j - (px ? 1 : 0), a = py ? j - g.w : j, b = py < g.h - 1 ? j + g.w : j; c.coast = z[e] <= 0 || z[u] <= 0 || z[a] <= 0 || z[b] <= 0; c.flat = Math.abs(z[e] - z[u]) + Math.abs(z[a] - z[b]) < 160; c.side = Math.min(1, more.fold[i] * 0.4 + c.torn);
    const la = (0.5 - (py + hash(x, y, s + 2)) / g.h) * Math.PI, lo = ((px + hash(x, y, s + 3)) / g.w) * 2 * Math.PI, X = Math.cos(la) * Math.cos(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.sin(lo); const n = spots.length; let any = false;
    for (let w = 0; w < WAYS.length; w++) { const W = WAYS[w]; if (z[j] <= -(W.sea || 0)) continue; const f = W.fit(c); if (!(f > 0.02)) continue; const v = f * Math.exp(W.rich * 1.6 * fbm3(X * 3.2, Y * 3.2, Z * 3.2, s + 40 + w * 17, 3)); fits[w].push(n, v); sums[w] += v; any = true; }
    if (any) spots.push([X, Y, Z, px, py]);
  } }
  const share = land / all / 0.3; WAYS.forEach((W, w) => { const f = fits[w], per = (W.most * share) / (sums[w] || 1); for (let q = 0; q < f.length; q += 2) { const o = spots[f[q]], p = Math.min(0.5, per * f[q + 1]); if (hash(o[3], o[4], s + 100 + w) >= p) continue; const u = hash(o[3], o[4], s + 200 + w), size = mix(W.size[0], W.size[1], u ** 2.6); list.push({ good: G[W.good], way: w, size, at: [o[0], o[1], o[2]], x: o[3], y: o[4] }); } });
  /* rivers carry gold and tin out of the hills and drop them where they slow down */
  const veins = new Map(); for (const d of list) if (d.size > 0.12 && (d.good === G.Gold || d.good === G.Tin)) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) veins.set((d.y + b) * g.w + d.x + a, d); const taken = new Set();
  for (const line of rivers) { let from = null, far = 0; for (const [x0, y] of line) { const x = ((Math.round(x0) % g.w) + g.w) % g.w, i = Math.round(y) * g.w + x, d = veins.get(i); if (d) { from = d; far = 0; } else if (from && ++far > 2 && far < 14 && !taken.has(from) && z[i] > 0 && z[i] < 700) { taken.add(from); const la = (0.5 - (y + 0.5) / g.h) * Math.PI, lo = ((x + 0.5) / g.w) * 2 * Math.PI; list.push({ good: from.good, way: WAYS.length + (from.good === G.Tin ? 1 : 0), size: from.size * 0.6, at: [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)], x, y: Math.round(y) }); } } }
  return list.sort((a, b) => b.size - a.size);
}

// How good the soil is by biome (black earth of the steppes first, washed-out jungle soil and deserts last), and how much wood stands there in m3 per hectare
const SOIL = { Tundra: 0.03, 'Boreal forest': 0.16, 'Mixed forest': 0.5, 'Temperate forest': 0.66, 'Temperate rainforest': 0.45, Grassland: 0.86, 'Mediterranean scrub': 0.5, Steppe: 0.55, 'Cold desert': 0.08, 'Hot desert': 0.04, Savanna: 0.42, 'Dry forest': 0.48, 'Tropical rainforest': 0.24, Alpine: 0.05, Marsh: 0.3 };
const WOOD = { 'Boreal forest': 130, 'Mixed forest': 210, 'Temperate forest': 240, 'Temperate rainforest': 520, 'Mediterranean scrub': 45, Savanna: 25, 'Dry forest': 110, 'Tropical rainforest': 260, Alpine: 30, Marsh: 60, Grassland: 10 };
export const TREES = { 'Boreal forest': 'spruce and larch', 'Mixed forest': 'pine, birch and oak', 'Temperate forest': 'oak and beech', 'Temperate rainforest': 'giant conifers', 'Mediterranean scrub': 'olive, cedar and cork oak', Savanna: 'scattered acacia', 'Dry forest': 'teak', 'Tropical rainforest': 'ebony and mahogany', Alpine: 'mountain pine', Marsh: 'alder and willow', Grassland: 'few trees' };
// Fills D.soil (0 to 100; at sea: fishing) and D.wood (m3 per hectare / 4)
export function yields(D, names) {
  if (D.soil) return D; const { g, z, bio, rock, damp, t0, t1, sg, sky } = D, { w, h, dy } = g, n = w * h, soil = (D.soil = new Uint8Array(n)), wood = (D.wood = new Uint8Array(n)), by = names.map((b) => SOIL[b] || 0), stand = names.map((b) => WOOD[b] || 0), few = Math.max(1, Math.round(200_000 / dy / 3)), s = (D.settings.seed % 100_000) * 7 + 400, sea = sky.sea;
  const dust = D.froze ? blur(Float32Array.from(D.froze, (v) => (v ? 1 : 0)), g, few, 2) : null, river = new Float32Array(n); for (const l of D.rivers) for (const [x, y, v] of l) if (v > 60) { const a = ((Math.round(x) % w) + w) % w, b = clamp(Math.round(y), 0, h - 1); river[b * w + a] = Math.min(6, v / 250); } blur(river, g, Math.max(1, Math.round(12_000 / dy)), 2); const wet = dy > 20_000 ? 6 : 14, K = Math.sqrt(dy / 39_000);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const X = D.at ? D.at[i * 2] : ((x + 0.5) * sg.w) / w - 0.5, Y = D.at ? D.at[i * 2 + 1] : ((y + 0.5) * sg.h) / h - 0.5;
    if (z[i] <= 0) { if (sea) { const shelf = Math.exp(z[i] / 260), up = sample(sea.well, sg, X, Y), cool = clamp((24 - (t0[i] + t1[i]) / 2) / 14, 0.25, 1); soil[i] = 100 * clamp(0.62 * shelf * cool + Math.min(0.75, up * 1.1e6) + 0.06 * cool); } continue; } // shallow water and cold water from below feed the fish
    const b = bio[i]; if (b === B.Lake || b === B.Ice || b === B['Salt flat']) continue; const r = rock[i], e = z[Math.min(n - 1, i + 1)] - z[Math.max(0, i - 1)], q = z[Math.min(n - 1, i + w)] - z[Math.max(0, i - w)], steep = smooth(0.006, 0.03, (Math.hypot(Math.max(-2e3, e), q) / 2 / dy) * K ** 0.6), mean = (t0[i] + t1[i]) / 2, water = Math.min(1, river[i] * wet * 0.2);
    let a = by[b]; a += (r === MUD ? 0.24 : r === LAVA ? 0.26 : r === LIME ? 0.05 : r === BASALT ? 0.08 : r === GRANITE ? -0.12 : r === SAND ? -0.06 : 0) * smooth(0.12, 0.5, damp[i] + water); if (dust) a += 0.22 * smooth(0.01, 0.12, dust[i]) * (1 - smooth(0.2, 0.55, dust[i])) * smooth(0.3, 0.6, damp[i]); // dust blown off the ice makes deep loam
    if (damp[i] < 0.5) a = mix(a, 0.9, water * smooth(8, 16, mean)); a *= (1 - 0.75 * steep) * smooth(-3, 7, mean); soil[i] = 100 * clamp(a);
    wood[i] = clamp((stand[b] * (0.55 + 0.45 * smooth(0.5, 1.4, damp[i])) * (1 - 0.3 * steep) * (r === GRANITE || r === SAND ? 0.92 : 1.06)) / 4, 0, 255);
  } return D;
}
