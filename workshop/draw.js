import { clamp, mix, noise, noise3, fbm, rng } from './noise.js';
import { blank, aside, NONE } from './water.js';
import { run } from './loops.js';
import { BIOMES, B, KOPPEN } from './climate.js';
import { yields } from './goods.js';
import { shoreline } from './tides.js';
import { salted } from './deep.js';

// A world as a picture. nature: as from space, lit from the northwest. atlas: parchment with inked coasts, small mountains and trees

const PARCH = { Ice: '#f1eee6', Tundra: '#dbd4bd', 'Boreal forest': '#b4bd96', 'Mixed forest': '#b4be8c', 'Temperate forest': '#b0bb86', 'Temperate rainforest': '#a3b583', Grassland: '#cfcd95', 'Mediterranean scrub': '#d2c790', Steppe: '#dfd09f', 'Cold desert': '#e0d3b0', 'Hot desert': '#ecd6a2', Savanna: '#ddc988', 'Dry forest': '#c0c083', 'Tropical rainforest': '#96ad74', Alpine: '#d3c4a4', Marsh: '#a8b698', Lake: '#a4b8b4', 'Salt flat': '#eee6d2' };
export const BIOME_COLORS = { Ice: '#f2f6fa', Tundra: '#a8b0a0', 'Boreal forest': '#3f6a5a', 'Mixed forest': '#5f8c4e', 'Temperate forest': '#3f7f3a', 'Temperate rainforest': '#1f6350', Grassland: '#a9b85a', 'Mediterranean scrub': '#a08a3c', Steppe: '#cdb674', 'Cold desert': '#bfa88e', 'Hot desert': '#ecc77c', Savanna: '#c7ae3e', 'Dry forest': '#849a34', 'Tropical rainforest': '#0f5a24', Alpine: '#9a8f94', Marsh: '#4f8f84', Lake: '#4a86b4', 'Salt flat': '#efe9e0' };
export const KOPPEN_COLORS = { Af: '#0000fe', Am: '#0077ff', Aw: '#46a9fa', BWh: '#fe0000', BWk: '#fe9695', BSh: '#f5a301', BSk: '#ffdb63', Csa: '#ffff00', Csb: '#c6c700', Cwa: '#96ff96', Cwb: '#63c764', Cfa: '#c6ff4e', Cfb: '#66ff33', Cfc: '#33c701', Dsa: '#ff00fe', Dsb: '#c600c7', Dsc: '#963295', Dwa: '#abb1ff', Dwb: '#5a77db', Dwc: '#4c51b5', Dwd: '#320087', Dfa: '#00ffff', Dfb: '#38c7ff', Dfc: '#007e7d', Dfd: '#00455e', ET: '#b2b2b2', EF: '#686868', Csc: '#969600', Cwc: '#329632', Dsd: '#966495' };
export const ROCK_COLORS = ['#cccccc', '#d98f8f', '#8f9aa8', '#e0bd7a', '#a9c7dc', '#77706a', '#5c5f78', '#c2543c', '#e6dc9c', '#c9a3b4'];
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), rgbOf = (names, colors, other) => names.map((k) => rgb(colors[k] || other));
const ramp = (stops) => (v) => { let k = 1; while (k < stops.length - 1 && v > stops[k][0]) k++; const a = stops[k - 1], b = stops[k], t = clamp((v - a[0]) / (b[0] - a[0])); return [1, 2, 3].map((c) => mix(a[c], b[c], t)); };
const HEIGHT = ramp([[0, 96, 142, 96], [200, 142, 172, 110], [600, 206, 196, 132], [1500, 186, 144, 96], [2800, 144, 112, 98], [4200, 214, 206, 204], [6000, 255, 255, 255]]), RAIN = ramp([[0, 232, 208, 160], [250, 222, 206, 142], [600, 162, 190, 122], [1200, 84, 154, 138], [2200, 40, 96, 150], [4000, 40, 40, 108]]), WARM = ramp([[-35, 236, 240, 248], [-12, 150, 180, 214], [2, 146, 188, 160], [14, 226, 206, 116], [24, 220, 132, 66], [32, 164, 44, 40]]);
const SOIL = ramp([[0, 206, 188, 160], [25, 218, 202, 130], [50, 168, 182, 74], [75, 92, 142, 54], [100, 42, 92, 32]]), WOOD = ramp([[0, 222, 208, 172], [15, 196, 196, 130], [35, 120, 158, 82], [60, 58, 116, 58], [130, 16, 58, 44]]), FISH = ramp([[0, 172, 190, 200], [30, 120, 172, 190], [60, 50, 140, 160], [100, 10, 96, 120]]);
const SALTY = ramp([[5, 214, 226, 168], [25, 150, 204, 168], [32, 92, 170, 188], [34, 66, 124, 180], [35, 92, 92, 170], [36, 138, 72, 150], [38, 172, 52, 104], [45, 112, 20, 44]]);
const TIDE = ramp([[0, 232, 236, 232], [50, 190, 218, 222], [100, 140, 194, 212], [200, 78, 152, 190], [400, 42, 92, 158], [800, 62, 34, 108], [1500, 34, 10, 48]]), SHORE = [[222, 214, 196], [150, 126, 98], [146, 164, 74], [46, 106, 62]], SEA = [150, 172, 184];
const parch = rgbOf(BIOMES, PARCH, '#cfcd95'), bio = rgbOf(BIOMES, BIOME_COLORS, '#a9b85a'), kop = rgbOf(KOPPEN, KOPPEN_COLORS, '#cccccc'), rock = ROCK_COLORS.map(rgb);
export const layered = (style) => style !== 'nature' && style !== 'atlas';

const warmth = (D, i) => WARM((D.t0[i] + D.t1[i]) / 2), dry = (D, i) => D.bio[i] !== B.Lake;
// By style: on land, and in the sea where it has a color of its own
const LAND = {
  atlas: (D, i) => parch[D.bio[i]], biomes: (D, i) => bio[D.bio[i]], climate: (D, i) => kop[D.kop[i]], rock: (D, i) => rock[D.rock[i]], height: (D, i) => HEIGHT(D.z[i]), rain: (D, i) => RAIN(D.rain[i]), warmth,
  soil: (D, i) => (dry(D, i) ? SOIL(D.soil[i]) : SEA), wood: (D, i) => (dry(D, i) ? WOOD(D.wood[i]) : SEA), tides: (D, i) => SHORE[D.shore[i]], salt: () => SHORE[0],
};
const WATER = { atlas: () => parch[B.Grassland], warmth: (D, i) => warmth(D, i).map((q, k) => mix(q, SEA[k], 0.25)), soil: (D, i) => FISH(D.soil[i]), tides: (D, i) => (D.shore[i] ? SHORE[D.shore[i]] : TIDE(D.tide[i])), salt: (D, i) => SALTY(D.salt[i] / 100) };
export function tones(D, style) {
  if (D.tone?.style === style) return D.tone.c;
  if (style === 'soil' || style === 'wood') yields(D, BIOMES); if (style === 'tides') shoreline(D); if (style === 'salt') salted(D); D.wash = ['warmth', 'soil', 'tides', 'salt'].includes(style);
  const { cells, sea, pos, z, t0, t1 } = D, n = z.length, count = cells ? cells.length : n, c = [blank(n, 'b'), blank(n, 'b'), blank(n, 'b')];
  if (sea && !D.wash) c.forEach((a, k) => a.fill(SEA[k])); else if (style === 'nature') run.green(cells || NONE.i, count, cells ? 0 : 1, ...c, z, D.bio, B.Lake, B['Salt flat'], t0, t1, D.damp);
  else { const land = LAND[style], water = WATER[style] || (() => SEA); for (let q = 0; q < count; q++) { const i = cells ? cells[q] : q, x = (z[i] > 0 ? land : water)(D, i); for (let k = 0; k < 3; k++) c[k][i] = x[k] + 0.5; } }
  const hot = (D.hot = blank(n, 'b')), s = (D.settings.seed % 100_000) * 7; // °C of the warmer season times 3, plus 128
  for (let q = 0; q < count; q++) { const i = cells ? cells[q] : q; let t = Math.max(t0[i], t1[i]); if (pos && t < 6 && t > -12 && z[i] <= 0) { const x = pos[i * 3], y = pos[i * 3 + 1], v = pos[i * 3 + 2]; t += noise3(x * 3.6, y * 3.6, v * 3.6, s + 13) * 4.5 + noise3(x * 11.7, y * 11.7, v * 11.7, s + 12) * 1.8; } hot[i] = clamp(t * 3, -120, 120) + 128.5; }
  D.tone = { style, c }; return c;
}
export const dress = (style) => (W) => { if (!style) return []; [W.red, W.green, W.blue] = tones(W, style); return ['red', 'green', 'blue', 'hot']; };
export function part(D, y0, y1) { // no more than these rows need
  const { w, h, wrap, dx, dy } = D.g, a = Math.max(0, Math.floor(y0) - 6), b = Math.min(h, Math.ceil(y1) + 6), cut = (q) => q?.slice(a * w, b * w);
  return { g: { w, h: b - a, wrap, dx: dx.slice(a, b), dy }, skip: a, z: cut(D.z), lakes: cut(D.lakes), hot: cut(D.hot), wash: D.wash, settings: { seed: D.settings.seed }, tone: { style: D.tone.style, c: D.tone.c.map(cut) } };
}
// {data, x, y, w, h}. S: pixels for each cell. box: only this part of the grid
export function ground(D, S, style = 'nature', box = [0, 0, D.g.w, D.g.h]) {
  const { z, skip = 0, g: { w, h, wrap, dx, dy } } = D, c = tones(D, style), atlas = style === 'atlas', flat = layered(style), x0 = Math.max(0, Math.floor(box[0] * S)), y0 = Math.max(0, Math.floor(box[1] * S)), X = Math.min(Math.round(w * S), Math.ceil(box[2] * S)) - x0, Y = Math.min(Math.round((h + skip) * S), Math.ceil(box[3] * S)) - y0; if (X <= 0 || Y <= 0) return null;
  const K = Math.max(1, w / 1024) * 1.4, fine = Math.min(1, dy / 3900), bump = wrap ? 30 : 14 * fine ** 0.7, data = new Uint8ClampedArray(X * Y * 4), light = (atlas ? 3.2 : flat ? 3 : 6.5) * 1.15 * fine ** 0.4 * Math.max(1, dy / 3900) ** 0.115 * S;
  aside(() => { const V = blank((X + 4) * (Y + 4), 'f', false), grit = blank((X + 4) * (Y + 4), 'f', false); run.paint(data, V, grit, X, Y, x0, y0, S, atlas ? 2 : flat ? 1 : 0, D.wash ? 1 : 0, z, D.lakes || blank(w * h, 'b'), ...c, D.hot, w, h, wrap ? 1 : 0, dy, dx, K, bump, light, (D.settings.seed % 100_000) * 7, skip); }); return { data, x: x0, y: y0, w: X, h: Y };
}

function curve(l) { for (let k = 0; k < 2; k++) l = [l[0], ...l.slice(1).flatMap((b, i) => [0.25, 0.75].map((t) => b.map((v, c) => mix(l[i][c], v, t)))), l.at(-1)]; return l; }
const turned = (x, w) => ((x % w) + w) % w;
// Rivers shouldn't follow the grid: each point moves a little, always the same way
const wind = ([x, y, q], w) => { const u = turned(x, w), off = (s) => 0.9 * noise(u * 0.23, y * 0.23, s), more = (s) => 0.5 * noise(u * 0.7, y * 0.7, s); return [x + off(41) + more(42), y + off(43) + more(44), q]; };
export function paintRivers(c, D, S, style) {
  const { w, h, dy, wrap } = D.g, k = (S * w) / 2048, least = (dy / 39_000) ** 1.1 * 420; c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = style === 'atlas' ? 'rgb(86,114,120)' : style === 'nature' ? 'rgb(52,92,124)' : 'rgb(70,110,150)';
  for (const line of D.rivers) {
    const l = curve(line.filter(([x, y], i) => i === line.length - 1 || D.bio[y * w + turned(x, w)] !== B.Ice).map((q) => wind(q, w)));
    for (const off of wrap && l.some((q) => q[0] < 0 || q[0] > w - 1) ? [0, w, -w] : [0]) for (let i = 1; i < l.length; i += 3) {
      const [x, y, water] = l[i]; if (D.bio[clamp(Math.round(y), 0, h - 1) * w + turned(Math.round(x), w)] === B.Lake) continue;
      c.lineWidth = k * clamp(0.5 + 0.42 * Math.log2(Math.max(1, water / least)), 0.5, 5.5); c.beginPath(); for (const [q, p] of l.slice(i - 1, i + 3).entries()) c[q ? 'lineTo' : 'moveTo']((p[0] + off + 0.5) * S, (p[1] + 0.5) * S); c.stroke();
    }
  }
  c.restore();
}
export function paintSigns(c, D, S) { // small mountains and trees
  const { z, bio, g } = D, { w, h, dy } = g, U = g.wrap ? 640 : 512, H = (h * U) / w, r = rng(D.settings.seed + 31), marks = [], taken = new Map(), cell = (x, y) => Math.min(h - 1, ((y / H) * h) | 0) * w + Math.min(w - 1, ((x / U) * w) | 0);
  const free = (x, y, d) => { const X = Math.floor(x / 8), Y = Math.floor(y / 8), k = X * 999 + Y; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of taken.get(k + a * 999 + b) || []) if (Math.hypot(q[0] - x, (q[1] - y) * 1.5) < Math.min(d, q[2])) return false; taken.set(k, [...(taken.get(k) || []), [x, y, d]]); return true; };
  const peaks = [], R = Math.max(1, Math.round((g.wrap ? 40_000 : 9000) / dy)), steep = g.wrap ? 520 : 420, around = [[-R, 0], [R, 0], [0, -R], [0, R], [-R, -R], [R, R], [-R, R], [R, -R]]; // how far the land falls around it
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < U - 1; x++) {
    const i = cell(x, y); if (z[i] <= 0 || (bio[i] === B.Ice && g.wrap && Math.abs(y / H - 0.5) > 0.42)) continue;
    const cx = i % w, cy = (i / w) | 0; let low = z[i]; for (const [a, b] of around) low = Math.min(low, Math.max(0, z[clamp(cy + b, 0, h - 1) * w + clamp(cx + a, 0, w - 1)])); const f = z[i] - low; if (f > steep) peaks.push([x, y, f, z[i]]);
  }
  peaks.sort((a, b) => b[2] - a[2]); for (const [x, y, f, high] of peaks) { const s = 2.6 + Math.min(1, f / 2200) * 5.2; if (free(x, y, s * 1.5)) marks.push(['peak', x, y + s * 0.4, s, high > 3200 || bio[cell(x, y)] === B.Ice]); }
  const PLANTS = { 'Boreal forest': 'fir', 'Mixed forest': 'fir', 'Temperate forest': 'tree', 'Temperate rainforest': 'tree', 'Dry forest': 'tree', 'Tropical rainforest': 'tree', Marsh: 'reed', 'Hot desert': 'dune' }, room = { fir: 2.9, tree: 2.9, reed: 5, dune: 9 };
  for (let k = 0; k < U * H * 0.13; k++) { const x = r() * U, y = r() * H, i = cell(x, y), name = BIOMES[bio[i]]; let t = z[i] > 0 && PLANTS[name]; if (!t) continue; if (name === 'Mixed forest' && r() < 0.5) t = 'tree'; if (free(x, y, room[t])) marks.push([t, x, y, 1.6 + r() * 0.5]); }
  marks.sort((a, b) => a[2] - b[2]); c.save(); c.scale((w * S) / U, (w * S) / U); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = 'rgba(62,40,24,.82)'; c.lineWidth = 0.3;
  const fill = (color) => { c.fillStyle = color; c.fill(); }, drawn = {
    peak(x, y, s, white) { const q = s * 0.2 * (r() - 0.5), top = y - s * 1.05, right = () => c.quadraticCurveTo(x + s * 0.32, y - s * 0.5, x + s * 0.85, y); c.moveTo(x - s * 0.85, y); c.quadraticCurveTo(x - s * 0.3, y - s * 0.55, x + q, top); right(); fill(white ? '#f1ebdc' : '#d8c79c'); c.stroke(); c.beginPath(); c.moveTo(x + q, top); right(); c.lineTo(x + s * 0.14, y); c.quadraticCurveTo(x + s * 0.24, y - s * 0.4, x + q, top); fill('rgba(80,52,30,.4)'); },
    fir(x, y, s) { c.moveTo(x - s * 0.42, y); c.lineTo(x, y - s * 1.25); c.lineTo(x + s * 0.42, y); c.closePath(); fill('#8d9a6c'); c.stroke(); },
    reed(x, y) { for (const d of [-0.7, 0, 0.7]) { c.moveTo(x + d, y); c.lineTo(x + d * 1.4, y - 1.1); } c.stroke(); },
    dune(x, y) { c.moveTo(x - 2, y); c.quadraticCurveTo(x - 0.8, y - 1.3, x, y - 0.1); c.quadraticCurveTo(x + 0.9, y - 1, x + 2, y); c.stroke(); },
    tree(x, y, s) { c.arc(x, y - s * 0.62, s * 0.5, 0, 6.3); fill('#93a266'); c.stroke(); c.beginPath(); c.moveTo(x, y - s * 0.12); c.lineTo(x, y + s * 0.2); c.stroke(); },
  };
  for (const [kind, ...at] of marks) { c.beginPath(); drawn[kind](...at); } c.restore();
}

// ---- while it grows

function soften(a, w, h, keep) {
  const b = (keep.soft ||= new Uint8ClampedArray(a.length)); for (let y = 0, o = 0; y < h; y++) { const u = (y ? -w : 0) * 4, d = (y < h - 1 ? w : 0) * 4; for (let x = 0; x < w; x++, o += 4) { const l = (x ? -1 : w - 1) * 4, r = (x < w - 1 ? 1 : 1 - w) * 4; for (let c = o; c < o + 3; c++) b[c] = (a[c] * 4 + (a[c + l] + a[c + r] + a[c + u] + a[c + d]) * 2 + a[c + l + u] + a[c + r + u] + a[c + l + d] + a[c + r + d]) / 16; b[o + 3] = 255; } } return b;
}
// So that the globe can turn to the land
export function face({ what, crust, g, z }) {
  let a = 0, b = 0, c = 0;
  if (what === 'plates') { const { G, kind } = crust; for (let i = 0; i < G.N; i += 3) if (kind[i] === 2) { a += G.P[i * 3]; b += G.P[i * 3 + 1]; c += G.P[i * 3 + 2]; } }
  else for (let y = 4; y < g.h; y += 8) { const la = (0.5 - y / g.h) * Math.PI, k = Math.cos(la); for (let q = 4; q < g.w; q += 8) if (z[y * g.w + q] > 0) { const lo = (q / g.w) * 2 * Math.PI; a += k * k * Math.cos(lo); b += k * Math.sin(la); c += k * k * Math.sin(lo); } }
  return [Math.asin(b / (Math.hypot(a, b, c) || 1)), Math.atan2(c, a)];
}
// Small pictures of what is going on. x: what world.js tells. keep: what stays between them
export const FILM = [512, 256];
export function scene(x, keep) {
  const [w, h] = FILM, out = (keep.data ||= new Uint8ClampedArray(w * h * 4));
  if (x.what === 'plates') {
    const { G, kind, thick, age, fresh, volc } = x.crust, C = (keep.colors ||= new Uint8Array(G.N * 3));
    if (!keep.index) { keep.index = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const la = (0.5 - (y + 0.5) / h) * Math.PI, lo = ((q + 0.5) / w) * 2 * Math.PI, c = Math.cos(la), rough = (s) => 0.03 * fbm(q * 0.09, y * 0.09, s, 4), X = c * Math.cos(lo) + rough(5), Y = Math.sin(la) + rough(6), Z = c * Math.sin(lo) + rough(7), l = Math.hypot(X, Y, Z); keep.index[y * w + q] = G.at(X / l, Y / l, Z / l); } }
    for (let i = 0; i < G.N; i++) {
      let r, g, b; if (kind[i] === 2) { const e = clamp((thick[i] - 26) / 22), f = clamp(fresh[i] / 5); r = mix(112, 176, e) + 46 * f; g = mix(98, 142, e) - 22 * f; b = mix(78, 104, e) - 34 * f; if (thick[i] < 29) { r = 74; g = 122; b = 138; } }
      else { const a = clamp(Math.sqrt(age[i] / 150)); r = mix(64, 10, a); g = mix(112, 34, a); b = mix(146, 74, a); if (age[i] < 4) { r = 196; g = 98; b = 52; } if (volc[i] > 2600) { r = 214; g = 104; b = 58; } }
      C[i * 3] = r; C[i * 3 + 1] = g; C[i * 3 + 2] = b;
    }
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = C[keep.index[i] * 3 + k]; return soften(out, w, h, keep);
  }
  const { what, g, z, ice, fall = 0 } = x, kx = g.w / w, ky = g.h / h, light = 0.9 / (g.dy / 1000 * kx) * 0.05 * 60, green = what === 'plants' ? 0.55 : what === 'melt' ? 0.2 : 0;
  for (let y = 0, o = 0; y < h; y++) {
    const Y = ((y * ky) | 0) * g.w, N = Math.max(0, ((y - 1) * ky) | 0) * g.w, lat = Math.abs(y / h - 0.5) * 2;
    for (let q = 0; q < w; q++, o += 4) {
      const X = (q * kx) | 0, i = Y + X, v = z[i] + fall; let r, k, b;
      if (ice && ice[i] > x.from) { const l = 1 - 0.1 * Math.exp(-(ice[i] - x.from) / 1e5); r = 236 * l; k = 242 * l; b = 248; }
      else if (v > 0) {
        const e = clamp(v / 4200), west = z[Y + Math.max(0, X - Math.ceil(kx))] + fall, up = z[N + X] + fall, l = clamp(1 + (v - Math.max(0, west) + v - Math.max(0, up)) * light * 0.02, 0.45, 1.5); r = mix(150, 196, e) * l; k = mix(126, 172, e) * l; b = mix(92, 150, e) * l;
        if (green) { r = mix(r, 74, green); k = mix(k, 100, green); b = mix(b, 54, green); } if (e > 0.8 || lat > 0.9) { r = mix(r, 240, 0.7); k = mix(k, 243, 0.7); b = mix(b, 246, 0.7); }
      } else { const d = clamp(-v / 5600), shallow = Math.exp(v / 170); r = mix(30, 8, d) + shallow * 60; k = mix(74, 26, d) + shallow * 84; b = mix(118, 62, d) + shallow * 50; }
      out[o] = r; out[o + 1] = k; out[o + 2] = b; out[o + 3] = 255;
    }
  }
  return out;
}
