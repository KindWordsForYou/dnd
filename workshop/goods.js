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
const G = Object.fromEntries(GOODS.map((g, i) => [g.name, i])), GRANITE = 1, SLATE = 2, SAND = 3, LIME = 4, SHALE = 5, BASALT = 6, LAVA = 7, LOOSE = 8, GNEISS = 9;
const bed = (r) => r === SAND || r === LIME || r === SHALE || r === LOOSE, deep = (r) => r === GRANITE || r === GNEISS; // bed: laid down in water, and not cooked since. deep: from far down in the crust

// How big they are. The metal in the deposits of one kind spreads like a bell curve over its logarithm, and very widely: the largest tenth of the world's known deposits holds 84% of their copper, 86% of the gold,
// 79% of the silver and 73% of the lead (Singer 1995). spread: the width that gives this, in natural logs; for copper the kinds differ among themselves, so each is narrower. show: how many a planet like Earth has here, the largest of those known
const METAL = { Copper: { show: 230, spread: 1.9 }, Gold: { show: 155, spread: 2.36 }, 'Lead and silver': { show: 200, spread: 1.89 } };
// How each kind comes about. known: how many are known on Earth, and mid: how much more metal the middle one holds than that of other kinds (natural log). A list of the largest then has few of a kind that is common but small.
// Or, where there are no such numbers, most: how many a planet has, and size: from, to. Both made up. rich: how strongly they crowd into a few provinces, calibrated.
// fit(c): how well a place suits, 0 or more; c: its rock, biome, height, past. Weights without a source are estimates
const WAYS = [
  { good: 'Iron', most: 45, size: [0.45, 1], rich: 2.2, why: 'Bands of rust from the first seas, in rock that has lain still ever since', fit: (c) => (c.rock === BASALT || c.rock === LAVA ? 0 : deep(c.rock) ? 1 : 0.5) * smooth(0.86, 1, c.old) }, // Bekker et al. 2010
  { good: 'Iron', most: 130, size: [0.1, 0.6], rich: 1.2, why: 'Hot water from melted rock left iron in the limestone and slate of old mountains', fit: (c) => (c.rock === LIME || c.rock === SLATE ? 1 : 0.15) * smooth(0.3, 1.5, c.arc + c.clash) },
  { good: 'Iron', most: 220, size: [0.02, 0.16], rich: 0.5, why: 'Bog iron: lumps that grow in wet ground and are easy to smelt', fit: (c) => (c.bio === B.Marsh ? 3 : c.bio === B['Boreal forest'] || c.bio === B['Mixed forest'] || c.bio === B['Temperate forest'] ? (c.high < 350 ? 0.5 : 0) + c.iced * 1.2 : 0) },
  { good: 'Copper', known: 690, mid: 0, rich: 1.4, why: 'Sea floor sank under these mountains and melted; the melt brought copper up', fit: (c) => smooth(0.5, 3, c.arc) * (c.volc > 900 ? 0.4 : 1) * (1 - 0.7 * smooth(2000, 5000, -c.cover)) }, // porphyries: 690 known (Singer et al. 2008). They form some 2 km down (Yanites & Kesler 2015): still hidden under a young volcano, gone where much more has been worn off
  { good: 'Copper', known: 170, mid: -1, rich: 2.4, why: 'Salty water from a rift soaked copper into the beds beside old rock', fit: (c) => (bed(c.rock) ? 1 : 0) * smooth(0.05, 0.5, c.torn) * (0.3 + smooth(0.2, 2, c.salt)) }, // 170 in the database of USGS 2010-5090-J; how: Hitzman et al. 2010; mid is an estimate
  { good: 'Copper', known: 1090, mid: -4, rich: 0.8, why: 'Hot springs on a former sea floor, now lifted onto land', fit: (c) => c.isle * smooth(0.5, 2, c.arc) + 0.1 * smooth(0.9, 1, c.old) * (deep(c.rock) || c.rock === SLATE ? 1 : 0) }, // 1,090 known (Mosier et al. 2009), 0.12 million t of copper on average; in old island arcs and the oldest cores, not under young volcanoes (Shanks & Thurston 2012)
  { good: 'Tin', most: 48, size: [0.08, 1], rich: 3.4, why: 'Continents met and melted at the bottom; the last of that granite holds tin', fit: (c) => smooth(0.8, 2.5, c.clash) * (c.rock === GRANITE ? 1 : c.rock === SLATE || c.rock === GNEISS ? 0.4 : 0) }, // Romer & Kroner 2016
  { good: 'Lead and silver', known: 113, mid: 0, rich: 1.8, why: 'Mountains pushed warm brine out into the plains before them; it left lead and silver in the limestone', fit: (c) => (c.rock === LIME ? 1 : 0) * smooth(0.05, 0.3, c.range) * (1 - smooth(1, 2.5, c.fold)) }, // Mississippi Valley type: 113 known (Taylor et al. 2009); limestone before a mountain belt, (Leach et al. 2010, USGS 2010-5070-A); that it is itself hardly folded is our guess
  { good: 'Lead and silver', known: 121, mid: 0.5, rich: 1.8, why: 'Hot brine rose through the floor of a rift and left lead and silver in its black mud', fit: (c) => (c.rock === SHALE ? 1 : c.rock === SLATE ? 0.5 : 0) * smooth(0.05, 0.5, c.torn) }, // 121 known (Taylor et al. 2009); mid is an estimate
  { good: 'Lead and silver', known: 100, mid: 0, rich: 1.7, why: 'Silver veins from hot springs under volcanoes', fit: (c) => smooth(150, 700, c.volc) + 0.3 * smooth(1.5, 5, c.arc) }, // the number is an estimate
  { good: 'Gold', known: 313, mid: 0, rich: 1.8, why: 'Quartz veins in the cracks of folded slate', fit: (c) => (c.rock === SLATE ? 1 : deep(c.rock) ? 0.3 : 0) * smooth(0.5, 2.5, c.clash + c.arc) }, // 313 in the model of Bliss 1986; how: Groves et al. 1998
  { good: 'Gold', known: 130, mid: 0.7, rich: 2.6, why: 'Veins and old river gravel from the first ages of the world', fit: (c) => (c.rock === BASALT || c.rock === LAVA ? 0 : smooth(0.8, 1, c.old)) }, // Frimmel 2018; number and mid are estimates
  { good: 'Coal', most: 260, size: [0.05, 1], rich: 1.3, why: 'Swamps grew here when this land lay in the wet belts, and sank under mud', fit: (c) => (c.rock === SHALE ? 1 : c.rock === SAND || c.rock === LOOSE ? 0.5 : c.rock === SLATE ? 0.35 : c.rock === LIME ? 0.1 : 0) * smooth(4, 22, c.peat) },
  { good: 'Oil and gas', most: 180, size: [0.05, 1], rich: 1.8, sea: 350, why: 'Life from a warm shallow sea, buried and trapped under tight rock', fit: (c) => (bed(c.rock) || c.high <= 0 ? 1 : 0) * smooth(8, 60, c.ooze) * smooth(500, 2500, c.cover) * (c.high > 1200 ? 0 : 1) * (0.25 + smooth(0.2, 2, c.salt) + 0.6 * smooth(0.1, 0.8, c.side)) },
  { good: 'Salt', most: 110, size: [0.15, 1], rich: 1.5, why: 'A sea dried up here, over and over', fit: (c) => (bed(c.rock) ? 1 : 0) * smooth(0.25, 2.5, c.salt) },
  { good: 'Salt', most: 70, size: [0.05, 0.4], rich: 0.6, why: 'A salt lake: the river ends here and the sun takes the water', fit: (c) => (c.bio === B['Salt flat'] ? 1 : 0) },
  { good: 'Salt', most: 80, size: [0.03, 0.2], rich: 0.5, why: 'Pans by the sea, dried by the sun', fit: (c) => (c.coast && c.high < 120 && c.damp < 0.45 && c.warm > 14 ? 1 : 0) },
  { good: 'Gems', most: 22, size: [0.1, 1], rich: 2.4, why: 'Diamonds: old volcano pipes that came from very deep, through the thickest rock', fit: (c) => smooth(0.95, 1, c.old) * (1 - smooth(0.05, 0.3, c.torn)) * (0.15 + smooth(0.01, 0.12, c.split)) }, // only through the oldest cores (Janse & Sheahan 1995), some 30 My after a rift and well inland of it (Gernon et al. 2023); nearly all rifts here are older than that
  { good: 'Gems', most: 45, size: [0.05, 0.7], rich: 1.8, why: 'Rubies, emeralds and garnets, baked in the roots of a mountain range', fit: (c) => smooth(1.5, 5, c.clash) * (c.rock === SLATE || deep(c.rock) ? 1 : 0) },
  { good: 'Marble', most: 90, size: [0.05, 0.8], rich: 0.9, why: 'Limestone, pressed and heated under mountains', fit: (c) => (c.rock === LIME ? 1 : c.rock === SLATE || c.rock === GNEISS ? 0.25 : 0) * smooth(0.2, 1.2, c.fold) },
  { good: 'Sulfur', most: 70, size: [0.05, 0.7], rich: 0.6, why: 'Yellow crusts around volcanic vents', fit: (c) => smooth(500, 1100, c.volc) },
  { good: 'Bauxite', most: 69, size: [0.1, 1], rich: 1.4, why: 'Rain and heat washed all but the aluminum out of flat old land', fit: (c) => tropics(c) * (c.high > 40 && c.high < 900 && c.flat ? 1 : 0) * (c.old > 0.5 || deep(c.rock) || c.rock === BASALT ? 1 : 0.2) }, // above 22 °C and 1,200 mm (Bardossy & Aleva 1990, second hand)
  { good: 'Bauxite', most: 11, size: [0.05, 0.6], rich: 1.4, why: 'Red clay, washed into the hollows of old limestone', fit: (c) => tropics(c) * (c.rock === LIME ? 1 : 0) }, // 14% of all
  { good: 'Mithral', most: 16, size: [0.08, 1], rich: 3, why: 'True silver, pressed up from the roots of the highest mountains, where two continents met', fit: (c) => smooth(1.2, 4, c.clash) * smooth(500, 2200, c.high) * (c.rock === GRANITE || c.rock === SLATE ? 1 : 0.25) },
  { good: 'Adamantine', most: 12, size: [0.08, 1], rich: 0.8, why: 'A star fell here in the first ages, and its metal still lies in the worn-down crater', fit: (c) => (c.high > 0 ? 0.05 + smooth(0.4, 1, c.old) : 0) },
];
const tropics = (c) => smooth(21, 23, c.warm) * smooth(1100, 1300, c.rain);
export const WHY = [...WAYS.map((w) => w.why), 'Gold in the gravel, washed down from the mountains upstream', 'Tin in the gravel, washed down from the granite upstream'];
// The bell curve: the share above x, and the x above which there is a share p (Abramowitz & Stegun 1964, 26.2.17 and 26.2.23)
const above = (x) => { if (x < 0) return 1 - above(-x); const t = 1 / (1 + 0.2316419 * x); return 0.3989423 * Math.exp((-x * x) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); };
const beyond = (p) => { if (p > 0.5) return -beyond(1 - p); const t = Math.sqrt(-2 * Math.log(p)); return t - (2.515517 + t * (0.802853 + t * 0.010328)) / (1 + t * (1.432788 + t * (0.189269 + t * 0.001308))); };
// Where the list of a metal ends (least) and how much the largest known one holds (top), and from that how many of each kind are in it
for (const good in METAL) { const M = METAL[good], of = WAYS.filter((w) => w.good === good), number = (x) => of.reduce((t, w) => t + w.known * above((x - w.mid) / M.spread), 0), where = (n) => { let a = -20, b = 20; for (let k = 0; k < 50; k++) { const c = (a + b) / 2; if (number(c) > n) a = c; else b = c; } return a; }; M.least = where(M.show); M.top = where(1); for (const w of of) { w.part = above((M.least - w.mid) / M.spread); w.most = w.known * w.part; } }

// All the deposits of a planet, the largest first: {good, way, size, at (direction), x, y (cell)}. size: the logarithm of what it holds, from 0 (the smallest one listed) to 1 (as much as the largest on Earth)
export function deposits(P) {
  const { g, z, bio, rock, damp, rain, t0, t1, froze, rivers, more } = P, m = more.g, k = g.w / m.w, s = ((P.settings.seed % 100_000) * 7919 + 5) % 1_000_003, list = [], c = {}, past = more.past; let land = 0, all = 0;
  const iced = froze ? blur(Float32Array.from(froze, (v) => (v ? 1 : 0)), g, 6, 2) : null, range = blur(Float32Array.from(more.fold, (v) => smooth(1.3, 4, v)), m, 4, 2), split = blur(Float32Array.from(past.torn, (v) => Math.min(1, v)), m, 6, 2), spots = [], fits = WAYS.map(() => []), sums = WAYS.map(() => 0); // range, split: mountains and rifts within some 500 km
  for (let y = 0; y < m.h; y++) { const wide = Math.max(1, Math.round(m.dy / m.dx[y])); for (let x = 0; x < m.w; x += wide) {
    const i = y * m.w + x, px = Math.min(g.w - 1, Math.floor((x + wide * hash(x, y, s)) * k)), py = Math.min(g.h - 1, Math.floor((y + hash(x, y, s + 1)) * k)), j = py * g.w + px; all++; if (z[j] > 0) land++; if (z[j] < -400) continue;
    c.high = z[j]; c.rock = rock[j] && rock[j] !== LOOSE ? rock[j] : more.rock[i]; c.bio = bio[j]; c.damp = damp[j]; c.rain = rain[j]; c.warm = (t0[j] + t1[j]) / 2; c.iced = iced ? smooth(0.02, 0.3, iced[j]) * (1 - smooth(0.6, 0.9, iced[j])) : 0; c.volc = more.volc[i]; c.fold = more.fold[i]; c.fresh = more.fresh[i]; c.range = range[i]; c.split = split[i]; for (const q in past) c[q] = past[q][i];
    const e = j + (px < g.w - 1 ? 1 : 0), u = j - (px ? 1 : 0), a = py ? j - g.w : j, b = py < g.h - 1 ? j + g.w : j; c.coast = z[e] <= 0 || z[u] <= 0 || z[a] <= 0 || z[b] <= 0; c.flat = Math.abs(z[e] - z[u]) + Math.abs(z[a] - z[b]) < 160; c.side = Math.min(1, more.fold[i] * 0.4 + c.torn);
    const la = (0.5 - (py + hash(x, y, s + 2)) / g.h) * Math.PI, lo = ((px + hash(x, y, s + 3)) / g.w) * 2 * Math.PI, X = Math.cos(la) * Math.cos(lo), Y = Math.sin(la), Z = Math.cos(la) * Math.sin(lo); const n = spots.length; let any = false;
    for (let w = 0; w < WAYS.length; w++) { const W = WAYS[w]; if (z[j] <= -(W.sea || 0)) continue; const f = W.fit(c); if (!(f > 0.02)) continue; const v = f * Math.exp(W.rich * 1.6 * fbm3(X * 3.2, Y * 3.2, Z * 3.2, s + 40 + w * 17, 3)); fits[w].push(n, v); sums[w] += v; any = true; }
    if (any) spots.push([X, Y, Z, px, py]);
  } }
  const share = land / all / 0.3; WAYS.forEach((W, w) => { const f = fits[w], per = (W.most * share) / (sums[w] || 1), M = METAL[W.good]; for (let q = 0; q < f.length; q += 2) {
    const o = spots[f[q]], p = Math.min(0.5, per * f[q + 1]); if (hash(o[3], o[4], s + 100 + w) >= p) continue; const u = hash(o[3], o[4], s + 200 + w), size = W.known ? clamp((W.mid + M.spread * beyond(Math.max(1e-6, u * W.part)) - M.least) / (M.top - M.least)) : mix(W.size[0], W.size[1], u ** 2.6); list.push({ good: G[W.good], way: w, size, at: [o[0], o[1], o[2]], x: o[3], y: o[4] }); } });
  /* rivers carry gold and tin out of the hills, but not far: placers lie within some 8 km of the vein (tin, USGS Bulletin 1693), which is the next cell. Their size is an estimate */
  const veins = new Map(); for (const d of list) if (d.size > 0.05 && (d.good === G.Gold || d.good === G.Tin)) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) veins.set((d.y + b) * g.w + d.x + a, d); const taken = new Set();
  for (const line of rivers) for (const [x0, y] of line) { const x = ((Math.round(x0) % g.w) + g.w) % g.w, i = Math.round(y) * g.w + x, d = veins.get(i); if (!d || taken.has(d) || z[i] <= 0 || (d.x === x && d.y === Math.round(y))) continue; taken.add(d); const la = (0.5 - (y + 0.5) / g.h) * Math.PI, lo = ((x + 0.5) / g.w) * 2 * Math.PI; list.push({ good: d.good, way: WAYS.length + (d.good === G.Tin ? 1 : 0), size: d.size * 0.6, at: [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)], x, y: Math.round(y) }); }
  return list.sort((a, b) => b.size - a.size);
}

// How much wood stands there in m3 per hectare, before anybody cut any. Means of forests today: 217 in South America, 197 in West and Central Africa, 174 in Europe (FAO 2025); the rest is calibrated
const WOOD = { 'Boreal forest': 130, 'Mixed forest': 210, 'Temperate forest': 240, 'Temperate rainforest': 520, 'Mediterranean scrub': 45, Savanna: 25, 'Dry forest': 110, 'Tropical rainforest': 260, Alpine: 30, Marsh: 60, Grassland: 10 };
export const TREES = { 'Boreal forest': 'spruce and larch', 'Mixed forest': 'pine, birch and oak', 'Temperate forest': 'oak and beech', 'Temperate rainforest': 'giant conifers', 'Mediterranean scrub': 'olive, cedar and cork oak', Savanna: 'scattered acacia', 'Dry forest': 'teak', 'Tropical rainforest': 'ebony and mahogany', Alpine: 'mountain pine', Marsh: 'alder and willow', Grassland: 'few trees' };
// How well a soil suits crops, 0 to 1, from the warmth of the growing season, the share of the thirst of the air that rain meets, and the acid in the soil (Lehner & Philippe 2025, after Ramankutty et al. 2002; fitted in Europe).
// Rain washes the lime out: where more falls than can dry up, the soil is sour, pH 5.1, elsewhere 8.2 (Slessarev et al. 2016). The width of the step between them is an estimate
const COS = Float64Array.from({ length: 6 }, (_, k) => Math.cos(((k + 0.5) * Math.PI) / 6));
export function fertile(t0, t1, wet, lime) {
  const mean = (t0 + t1) / 2, e = (t0 - t1) / 2; let sum = 0; for (const c of COS) sum += Math.max(0, mean + e * c - 5) + Math.max(0, mean - e * c - 5); if (!sum) return 0; sum *= 30.44; // °C times days above 5 °C
  const ph = Math.max(lime ? 6.5 : 0, 5.1 + 3.1 / (1 + Math.exp(6 * (wet - 1)))), a = ph < 6.53 ? -1.12 + 0.325 * ph : ph <= 7.09 ? 1 : 5.194 - 0.591 * ph; return clamp(a) / (1 + Math.exp(0.0079 * (982.75 - sum))) / (1 + Math.exp(22.95 * (0.237 - wet))); // limestone keeps a soil from going sour: an estimate
}
// Fills D.soil (0 to 100; at sea: fishing) and D.wood (m3 per hectare / 4)
export function yields(D, names) {
  if (D.soil) return D; const { g, z, bio, rock, damp, t0, t1, sg, sky } = D, { w, h, dy } = g, n = w * h, soil = (D.soil = new Uint8Array(n)), wood = (D.wood = new Uint8Array(n)), stand = names.map((b) => WOOD[b] || 0), sea = sky.sea;
  const dust = sky.dust, river = new Float32Array(n); for (const l of D.rivers) for (const [x, y, v] of l) if (v > 60) { const a = ((Math.round(x) % w) + w) % w, b = clamp(Math.round(y), 0, h - 1); river[b * w + a] = Math.min(6, v / 250); } blur(river, g, Math.max(1, Math.round(12_000 / dy)), 2); const wet = dy > 20_000 ? 6 : 14, K = Math.sqrt(dy / 39_000);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const X = D.at ? D.at[i * 2] : ((x + 0.5) * sg.w) / w - 0.5, Y = D.at ? D.at[i * 2 + 1] : ((y + 0.5) * sg.h) / h - 0.5;
    if (z[i] <= 0) { if (sea) { const shelf = Math.exp(z[i] / 260), up = sample(sea.well, sg, X, Y), cool = clamp((24 - (t0[i] + t1[i]) / 2) / 14, 0.25, 1); soil[i] = 100 * clamp(0.62 * shelf * cool + Math.min(0.75, up * 1.1e6) + 0.06 * cool); } continue; } // shallow water and cold water from below feed the fish
    const b = bio[i]; if (b === B.Lake || b === B.Ice || b === B['Salt flat']) continue; const r = rock[i], e = z[Math.min(n - 1, i + 1)] - z[Math.max(0, i - 1)], q = z[Math.min(n - 1, i + w)] - z[Math.max(0, i - w)], steep = smooth(0.006, 0.03, (Math.hypot(Math.max(-2e3, e), q) / 2 / dy) * K ** 0.6), mean = (t0[i] + t1[i]) / 2, water = Math.min(1, river[i] * wet * 0.2), fire = r === LAVA || r === BASALT;
    let a = fertile(t0[i], t1[i], damp[i] + water, r === LIME); if (!fire) a *= 1 - (r === LOOSE ? 0.35 : 0.7) * smooth(19, 23, mean) * smooth(0.79, 1.12, damp[i]); // millions of years of warm rain leave little to feed on: two thirds of the soils of the wet tropics are poor (Oxisols and Ultisols). Only young mud and young rock are better. How much they lose is calibrated, as are the next factors
    a *= r === LOOSE || fire ? 1.15 : r === SAND || r === GRANITE || r === GNEISS ? 0.85 : 1; if (dust) a += 0.25 * a * smooth(0.1, 0.3, sample(dust, sg, X, Y)) * smooth(0.3, 0.6, damp[i]); // dust blown off the outwash makes deep loam
    a *= (1 - 0.75 * steep) * (b === B.Marsh ? 0.4 : 1); soil[i] = 100 * clamp(a); // steep ground loses its soil, a marsh drowns the roots
    wood[i] = clamp((stand[b] * (0.55 + 0.45 * smooth(0.5, 1.4, damp[i])) * (1 - 0.3 * steep) * (r === GRANITE || r === GNEISS || r === SAND ? 0.92 : 1.06)) / 4, 0, 255);
  } return D;
}
