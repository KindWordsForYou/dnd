import { clamp, mix, smooth, noise, noise3, fbm, rng } from './noise.js';
import { blank, aside, NONE } from './water.js';
import { run } from './loops.js';
import { BIOMES, B, KOPPEN } from './climate.js';
import { yields } from './goods.js';
import { shoreline } from './tides.js';
import { salted } from './deep.js';

// A world as a picture. nature: as from space, lit from the northwest. atlas: parchment with inked coasts, small mountains and trees.
// Others show one thing: biomes, climate (Köppen's map in its usual colors), height, rain, warmth.

const PARCH = { Ice: '#f1eee6', Tundra: '#dbd4bd', 'Boreal forest': '#b4bd96', 'Mixed forest': '#b4be8c', 'Temperate forest': '#b0bb86', 'Temperate rainforest': '#a3b583', Grassland: '#cfcd95', 'Mediterranean scrub': '#d2c790', Steppe: '#dfd09f', 'Cold desert': '#e0d3b0', 'Hot desert': '#ecd6a2', Savanna: '#ddc988', 'Dry forest': '#c0c083', 'Tropical rainforest': '#96ad74', Alpine: '#d3c4a4', Marsh: '#a8b698', Lake: '#a4b8b4', 'Salt flat': '#eee6d2' };
const BIO = { Ice: '#f2f6fa', Tundra: '#a8b0a0', 'Boreal forest': '#3f6a5a', 'Mixed forest': '#5f8c4e', 'Temperate forest': '#3f7f3a', 'Temperate rainforest': '#1f6350', Grassland: '#a9b85a', 'Mediterranean scrub': '#a08a3c', Steppe: '#cdb674', 'Cold desert': '#bfa88e', 'Hot desert': '#ecc77c', Savanna: '#c7ae3e', 'Dry forest': '#849a34', 'Tropical rainforest': '#0f5a24', Alpine: '#9a8f94', Marsh: '#4f8f84', Lake: '#4a86b4', 'Salt flat': '#efe9e0' };
export const BIOME_COLORS = BIO;
const KOP = { Af: '#0000fe', Am: '#0077ff', Aw: '#46a9fa', BWh: '#fe0000', BWk: '#fe9695', BSh: '#f5a301', BSk: '#ffdb63', Csa: '#ffff00', Csb: '#c6c700', Cwa: '#96ff96', Cwb: '#63c764', Cfa: '#c6ff4e', Cfb: '#66ff33', Cfc: '#33c701', Dsa: '#ff00fe', Dsb: '#c600c7', Dsc: '#963295', Dwa: '#abb1ff', Dwb: '#5a77db', Dwc: '#4c51b5', Dwd: '#320087', Dfa: '#00ffff', Dfb: '#38c7ff', Dfc: '#007e7d', Dfd: '#00455e', ET: '#b2b2b2', EF: '#686868', Csc: '#969600', Cwc: '#329632', Dsd: '#966495' };
export const KOPPEN_COLORS = KOP;
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const ramp = (stops) => (v) => { let k = 1; while (k < stops.length - 1 && v > stops[k][0]) k++; const [a, b] = [stops[k - 1], stops[k]], t = clamp((v - a[0]) / (b[0] - a[0])); return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)]; };
const HEIGHT = ramp([[0, 96, 142, 96], [200, 142, 172, 110], [600, 206, 196, 132], [1500, 186, 144, 96], [2800, 144, 112, 98], [4200, 214, 206, 204], [6000, 255, 255, 255]]), RAIN = ramp([[0, 232, 208, 160], [250, 222, 206, 142], [600, 162, 190, 122], [1200, 84, 154, 138], [2200, 40, 96, 150], [4000, 40, 40, 108]]), WARM = ramp([[-35, 236, 240, 248], [-12, 150, 180, 214], [2, 146, 188, 160], [14, 226, 206, 116], [24, 220, 132, 66], [32, 164, 44, 40]]), SOIL = ramp([[0, 206, 188, 160], [25, 218, 202, 130], [50, 168, 182, 74], [75, 92, 142, 54], [100, 42, 92, 32]]), WOOD = ramp([[0, 222, 208, 172], [15, 196, 196, 130], [35, 120, 158, 82], [60, 58, 116, 58], [130, 16, 58, 44]]), FISH = ramp([[0, 172, 190, 200], [30, 120, 172, 190], [60, 50, 140, 160], [100, 10, 96, 120]]);
const SALTY = ramp([[5, 214, 226, 168], [25, 150, 204, 168], [32, 92, 170, 188], [34, 66, 124, 180], [35, 92, 92, 170], [36, 138, 72, 150], [38, 172, 52, 104], [45, 112, 20, 44]]);
const TIDE = ramp([[0, 232, 236, 232], [50, 190, 218, 222], [100, 140, 194, 212], [200, 78, 152, 190], [400, 42, 92, 158], [800, 62, 34, 108], [1500, 34, 10, 48]]), SHORE = [[222, 214, 196], [150, 126, 98], [146, 164, 74], [46, 106, 62]];
const ROCKC = ['#cccccc', '#d98f8f', '#8f9aa8', '#e0bd7a', '#a9c7dc', '#77706a', '#5c5f78', '#c2543c', '#e6dc9c', '#c9a3b4'].map((c) => rgb(c));
export const ROCK_COLORS = ['#cccccc', '#d98f8f', '#8f9aa8', '#e0bd7a', '#a9c7dc', '#77706a', '#5c5f78', '#c2543c', '#e6dc9c', '#c9a3b4'];
export const layered = (style) => style !== 'nature' && style !== 'atlas';

export function tones(D, style) {
  if (D.tone?.style === style) return D.tone.c;
  if (style === 'soil' || style === 'wood') yields(D, BIOMES); if (style === 'tides') shoreline(D); if (style === 'salt') salted(D); D.wash = ['warmth', 'soil', 'tides', 'salt'].includes(style); // these show the sea in color too
  const n = D.z.length, { cells, sea } = D, count = cells ? cells.length : n, c = [blank(n, 'b'), blank(n, 'b'), blank(n, 'b')], parch = BIOMES.map((b) => rgb(PARCH[b] || '#cfcd95')), bio = BIOMES.map((b) => rgb(BIO[b] || '#a9b85a')), kop = KOPPEN.map((k) => rgb(KOP[k] || '#cccccc')), SEA = [150, 172, 184];
  if (style === 'nature' && !sea) run.green(cells || NONE.i, count, cells ? 0 : 1, ...c, D.z, D.bio, B.Lake, B['Salt flat'], D.t0, D.t1, D.damp); else if (sea && style !== 'warmth' && style !== 'tides' && style !== 'salt') c.forEach((a, k) => a.fill(SEA[k]));
  else for (let q = 0; q < count; q++) {
    const i = cells ? cells[q] : q; let x; const land = D.z[i] > 0;
    if (style === 'tides') x = D.shore[i] || land ? SHORE[D.shore[i]] : TIDE(D.tide[i]); else if (style === 'salt') x = land ? SHORE[0] : SALTY(D.salt[i] / 100); else if (style === 'atlas') x = parch[land ? D.bio[i] : B.Grassland]; else if (!land) x = style === 'warmth' ? WARM((D.t0[i] + D.t1[i]) / 2).map((q, k) => mix(q, SEA[k], 0.25)) : style === 'soil' ? FISH(D.soil[i]) : SEA; else if (D.bio[i] === B.Lake && (style === 'soil' || style === 'wood')) x = SEA; else if (style === 'soil') x = SOIL(D.soil[i]); else if (style === 'wood') x = WOOD(D.wood[i]); else if (style === 'biomes') x = bio[D.bio[i]]; else if (style === 'climate') x = kop[D.kop[i]]; else if (style === 'rock') x = ROCKC[D.rock[i]]; else if (style === 'rain') x = RAIN(D.rain[i]); else if (style === 'warmth') x = WARM((D.t0[i] + D.t1[i]) / 2); else x = HEIGHT(D.z[i]);
    c[0][i] = x[0] + 0.5; c[1][i] = x[1] + 0.5; c[2][i] = x[2] + 0.5;
  }
  const hot = (D.hot = blank(n, 'b')), pos = D.pos, s = (D.settings.seed % 100_000) * 7; for (let q = 0; q < count; q++) { const i = cells ? cells[q] : q; let t = Math.max(D.t0[i], D.t1[i]); if (pos && t < 6 && t > -12 && D.z[i] <= 0) { const x = pos[i * 3], y = pos[i * 3 + 1], v = pos[i * 3 + 2]; t += noise3(x * 3.6, y * 3.6, v * 3.6, s + 13) * 4.5 + noise3(x * 11.7, y * 11.7, v * 11.7, s + 12) * 1.8; } hot[i] = clamp(t * 3, -120, 120) + 128.5; } D.tone = { style, c }; return c; // hot: the warmer season's °C times 3, plus 128; uneven at sea, so that the edge of the ice is ragged
}
// What a team does for the picture: the colors of its cells
export const dress = (style) => (W) => { if (!style) return []; [W.red, W.green, W.blue] = tones(W, style); return ['red', 'green', 'blue', 'hot']; };
// The ground as pixels: {data, x, y, w, h}. S: pixels for each cell. box: only this part of the grid
export function part(D, y0, y1) { // what is needed to draw these rows of cells, and no more
  const { w, h, wrap, dx, dy } = D.g, a = Math.max(0, Math.floor(y0) - 6), b = Math.min(h, Math.ceil(y1) + 6), cut = (q) => q && q.slice(a * w, b * w); return { g: { w, h: b - a, wrap, dx: dx.slice(a, b), dy }, skip: a, z: cut(D.z), lakes: cut(D.lakes), hot: cut(D.hot), wash: D.wash, settings: { seed: D.settings.seed }, tone: { style: D.tone.style, c: D.tone.c.map(cut) } };
}
export function ground(D, S, style = 'nature', box = null) {
  const { z, g: G } = D, { w, h } = G, c = tones(D, style), atlas = style === 'atlas', flat = layered(style), b0 = box || [0, 0, w, h], x0 = Math.max(0, Math.floor(b0[0] * S)), y0 = Math.max(0, Math.floor(b0[1] * S)), X = Math.min(Math.round(w * S), Math.ceil(b0[2] * S)) - x0, Y = Math.min(Math.round((h + (D.skip || 0)) * S), Math.ceil(b0[3] * S)) - y0; if (X <= 0 || Y <= 0) return null;
  const K = Math.max(1, w / 1024) * 1.4, fine = Math.min(1, G.dy / 3900), bump = G.wrap ? 30 : 14 * fine ** 0.7, data = new Uint8ClampedArray(X * Y * 4), light = (atlas ? 3.2 : flat ? 3 : 6.5) * 1.15 * fine ** 0.4 * Math.max(1, G.dy / 3900) ** 0.115 * S;
  aside(() => { const V = blank((X + 4) * (Y + 4), 'f', false), grit = blank((X + 4) * (Y + 4), 'f', false); run.paint(data, V, grit, X, Y, x0, y0, S, atlas ? 2 : flat ? 1 : 0, D.wash ? 1 : 0, z, D.lakes || blank(w * h, 'b'), ...c, D.hot, w, h, G.wrap ? 1 : 0, G.dy, G.dx, K, bump, light, (D.settings.seed % 100_000) * 7, D.skip || 0); }); return { data, x: x0, y: y0, w: X, h: Y };
}

function curve(l) { for (let k = 0; k < 2; k++) { const o = [l[0]]; for (let i = 0; i < l.length - 1; i++) { const [a, b] = [l[i], l[i + 1]]; for (const t of [0.25, 0.75]) o.push([mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]); } o.push(l.at(-1)); l = o; } return l; }
// Rivers run from cell to cell, but shouldn't look like it: each point moves a little, always the same way, so that rivers still meet
const wind = ([x, y, q], w) => { const u = ((x % w) + w) % w; return [x + 0.9 * noise(u * 0.23, y * 0.23, 41) + 0.5 * noise(u * 0.7, y * 0.7, 42), y + 0.9 * noise(u * 0.23, y * 0.23, 43) + 0.5 * noise(u * 0.7, y * 0.7, 44), q]; };
export function paintRivers(c, D, S, style = 'nature') {
  const { w, dy } = D.g, k = (S * w) / 2048, least = (dy / 39_000) ** 1.1 * 420; c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = style === 'atlas' ? 'rgb(86,114,120)' : style === 'nature' ? 'rgb(52,92,124)' : 'rgb(70,110,150)';
  for (const line of D.rivers) { const l = curve(line.filter(([x, y], i) => i === line.length - 1 || D.bio[y * w + (((x % w) + w) % w)] !== B.Ice).map((q) => wind(q, w))); for (const off of D.g.wrap && l.some((q) => q[0] < 0 || q[0] > w - 1) ? [0, w, -w] : [0]) for (let i = 1; i < l.length; i += 3) { const q0 = l[i]; if (D.bio[clamp(Math.round(q0[1]), 0, D.g.h - 1) * w + (((Math.round(q0[0]) % w) + w) % w)] === B.Lake) continue; c.lineWidth = k * clamp(0.5 + 0.42 * Math.log2(Math.max(1, l[i][2] / least)), 0.5, 5.5); c.beginPath(); c.moveTo((l[i - 1][0] + off + 0.5) * S, (l[i - 1][1] + 0.5) * S); for (let q = i; q < Math.min(l.length, i + 3); q++) c.lineTo((l[q][0] + off + 0.5) * S, (l[q][1] + 0.5) * S); c.stroke(); } }
  c.restore();
}
export function paintSigns(c, D, S) { // small mountains and trees
  const { z, bio, g } = D, { w, h, dy } = g, U = g.wrap ? 640 : 512, H = (h * U) / w, r = rng(D.settings.seed + 31), marks = [], taken = new Map(), cell = (x, y) => Math.min(h - 1, ((y / H) * h) | 0) * w + Math.min(w - 1, ((x / U) * w) | 0);
  const free = (x, y, d) => { const X = Math.floor(x / 8), Y = Math.floor(y / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of taken.get((X + a) * 999 + Y + b) || []) if (Math.hypot(q[0] - x, (q[1] - y) * 1.5) < Math.min(d, q[2])) return false; const k = X * 999 + Y; taken.set(k, [...(taken.get(k) || []), [x, y, d]]); return true; };
  const peaks = [], R = Math.max(1, Math.round((g.wrap ? 40_000 : 9000) / dy)), steep = g.wrap ? 520 : 420; // how far the land falls around a place makes a mountain, not its height
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < U - 1; x++) { const i = cell(x, y); if (z[i] <= 0 || bio[i] === B.Ice && g.wrap && Math.abs(y / H - 0.5) > 0.42) continue; const cx = i % w, cy = (i / w) | 0; let lo = z[i]; for (const [a, b] of [[-R, 0], [R, 0], [0, -R], [0, R], [-R, -R], [R, R], [-R, R], [R, -R]]) lo = Math.min(lo, Math.max(0, z[clamp(cy + b, 0, h - 1) * w + clamp(cx + a, 0, w - 1)])); const f = z[i] - lo; if (f > steep) peaks.push([x, y, f, z[i]]); }
  peaks.sort((a, b) => b[2] - a[2]); for (const [x, y, f, high] of peaks) { const s = 2.6 + Math.min(1, f / 2200) * 5.2; if (free(x, y, s * 1.5)) marks.push(['m', x, y + s * 0.4, s, high, bio[cell(x, y)] === B.Ice]); }
  const TREE = { [B['Boreal forest']]: 'p', [B['Mixed forest']]: 'p', [B['Temperate forest']]: 't', [B['Temperate rainforest']]: 't', [B['Dry forest']]: 't', [B['Tropical rainforest']]: 't', [B.Marsh]: 'r', [B['Hot desert']]: 'd' };
  for (let k = 0; k < U * H * 0.13; k++) { const x = r() * U, y = r() * H, i = cell(x, y); let t = z[i] > 0 && TREE[bio[i]]; if (!t) continue; if (bio[i] === B['Mixed forest'] && r() < 0.5) t = 't'; if (free(x, y, t === 'r' ? 5 : t === 'd' ? 9 : 2.9)) marks.push([t, x, y, 1.6 + r() * 0.5]); }
  marks.sort((a, b) => a[2] - b[2]); c.save(); c.scale((w * S) / U, (w * S) / U); c.lineCap = c.lineJoin = 'round';
  for (const [k, x, y, s, high, white] of marks) {
    c.strokeStyle = 'rgba(62,40,24,.82)'; c.lineWidth = 0.3; c.beginPath();
    if (k === 'm') { const q = s * 0.2 * (r() - 0.5), top = y - s * 1.05, right = () => c.quadraticCurveTo(x + s * 0.32, y - s * 0.5, x + s * 0.85, y); c.moveTo(x - s * 0.85, y); c.quadraticCurveTo(x - s * 0.3, y - s * 0.55, x + q, top); right(); c.fillStyle = high > 3200 || white ? '#f1ebdc' : '#d8c79c'; c.fill(); c.stroke(); c.beginPath(); c.moveTo(x + q, top); right(); c.lineTo(x + s * 0.14, y); c.quadraticCurveTo(x + s * 0.24, y - s * 0.4, x + q, top); c.fillStyle = 'rgba(80,52,30,.4)'; c.fill(); }
    else if (k === 'p') { c.moveTo(x - s * 0.42, y); c.lineTo(x, y - s * 1.25); c.lineTo(x + s * 0.42, y); c.closePath(); c.fillStyle = '#8d9a6c'; c.fill(); c.stroke(); } else if (k === 'r') { for (const d of [-0.7, 0, 0.7]) { c.moveTo(x + d, y); c.lineTo(x + d * 1.4, y - 1.1); } c.stroke(); }
    else if (k === 'd') { c.moveTo(x - 2, y); c.quadraticCurveTo(x - 0.8, y - 1.3, x, y - 0.1); c.quadraticCurveTo(x + 0.9, y - 1, x + 2, y); c.stroke(); } else { c.arc(x, y - s * 0.62, s * 0.5, 0, 6.3); c.fillStyle = '#93a266'; c.fill(); c.stroke(); c.beginPath(); c.moveTo(x, y - s * 0.12); c.lineTo(x, y + s * 0.2); c.stroke(); }
  }
  c.restore();
}
// The whole picture on a canvas, W pixels wide
export function paint(canvas, D, style, W) { const S = W / D.g.w; canvas.width = W; canvas.height = Math.round(D.g.h * S); const c = canvas.getContext('2d'), p = ground(D, S, style); c.putImageData(new ImageData(p.data, p.w, p.h), 0, 0); if (!layered(style) || style === 'height') paintRivers(c, D, S, style); if (style === 'atlas') paintSigns(c, D, S); }

/* ---------- while it grows ---------- */

function soften(a, w, h, keep) { const b = keep.soft || (keep.soft = new Uint8ClampedArray(a.length)); for (let y = 0, o = 0; y < h; y++) { const u = (y ? -w : 0) * 4, d = (y < h - 1 ? w : 0) * 4; for (let x = 0; x < w; x++, o += 4) { const l = (x ? -1 : w - 1) * 4, r = (x < w - 1 ? 1 : 1 - w) * 4; for (let c = o; c < o + 3; c++) b[c] = (a[c] * 4 + (a[c + l] + a[c + r] + a[c + u] + a[c + d]) * 2 + a[c + l + u] + a[c + r + u] + a[c + l + d] + a[c + r + d]) / 16; b[o + 3] = 255; } } return b; }

// The middle of the land, so that the globe can turn to it
export function face(x) { let a = 0, b = 0, c = 0; if (x.what === 'plates') { const { G, kind } = x.crust; for (let i = 0; i < G.N; i += 3) if (kind[i] === 2) { a += G.P[i * 3]; b += G.P[i * 3 + 1]; c += G.P[i * 3 + 2]; } } else { const { w, h } = x.g; for (let y = 4; y < h; y += 8) { const la = (0.5 - y / h) * Math.PI, k = Math.cos(la); for (let q = 4; q < w; q += 8) if (x.z[y * w + q] > 0) { const lo = (q / w) * 2 * Math.PI; a += k * k * Math.cos(lo); b += k * Math.sin(la); c += k * k * Math.sin(lo); } } } const l = Math.hypot(a, b, c) || 1; return [Math.asin(b / l), Math.atan2(c, a)]; }
// Small and quick pictures of what is going on. x: what world.js tells. keep: a place to keep things between them
export function scene(x, keep) {
  const wrap = x.what === 'plates' || x.g.wrap, w = wrap ? 512 : 480, h = wrap ? 256 : 300, out = keep.data && keep.w === w ? keep.data : (keep.data = new Uint8ClampedArray(w * h * 4)); keep.w = w;
  if (x.what === 'plates') {
    const { G, kind, thick, age, fresh, volc } = x.crust; if (!keep.index) { keep.index = new Int32Array(w * h); for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const la = (0.5 - (y + 0.5) / h) * Math.PI, lo = ((q + 0.5) / w) * 2 * Math.PI, c = Math.cos(la), X = c * Math.cos(lo) + 0.03 * fbm(q * 0.09, y * 0.09, 5, 4), Y = Math.sin(la) + 0.03 * fbm(q * 0.09, y * 0.09, 6, 4), Z = c * Math.sin(lo) + 0.03 * fbm(q * 0.09, y * 0.09, 7, 4), l = Math.hypot(X, Y, Z); keep.index[y * w + q] = G.at(X / l, Y / l, Z / l); } }
    const C = keep.colors || (keep.colors = new Uint8Array(G.N * 3)); for (let i = 0; i < G.N; i++) { let r, g, b; if (kind[i] === 2) { const e = clamp((thick[i] - 26) / 22), f = clamp(fresh[i] / 5); r = mix(112, 176, e) + 46 * f; g = mix(98, 142, e) - 22 * f; b = mix(78, 104, e) - 34 * f; if (thick[i] < 29) { r = 74; g = 122; b = 138; } } else { const a = clamp(Math.sqrt(age[i] / 150)); r = mix(64, 10, a); g = mix(112, 34, a); b = mix(146, 74, a); if (age[i] < 4) { r = 196; g = 98; b = 52; } if (volc[i] > 2600) { r = 214; g = 104; b = 58; } } C[i * 3] = r; C[i * 3 + 1] = g; C[i * 3 + 2] = b; }
    for (let i = 0, o = 0; i < w * h; i++, o += 4) { const j = keep.index[i] * 3; out[o] = C[j]; out[o + 1] = C[j + 1]; out[o + 2] = C[j + 2]; out[o + 3] = 255; } return { data: soften(out, w, h, keep), w, h };
  }
  const { g, z } = x, kx = g.w / w, ky = g.h / h, fall = x.fall || 0, light = 0.9 / (g.dy / 1000 * kx) * (g.wrap ? 0.05 : 0.022) * 60;
  for (let y = 0, o = 0; y < h; y++) { const Y = Math.min(g.h - 1, (y * ky) | 0) * g.w, N = Math.max(0, ((y - 1) * ky) | 0) * g.w, lat = g.wrap ? Math.abs(y / h - 0.5) * 2 : 0; for (let q = 0; q < w; q++, o += 4) { const X = Math.min(g.w - 1, (q * kx) | 0), i = Y + X, v = z[i] + fall; let r, gg, b;
    if (x.ice && x.ice[i] > x.from) { r = 236; gg = 242; b = 248; const l = 1 - 0.1 * Math.exp(-(x.ice[i] - x.from) / 1e5); r *= l; gg *= l; }
    else if (v > 0) { const e = clamp(v / 4200), west = z[Y + Math.max(0, X - Math.ceil(kx))] + fall, up = z[N + X] + fall, l = clamp(1 + (v - Math.max(0, west) + v - Math.max(0, up)) * light * 0.02, 0.45, 1.5); r = mix(150, 196, e) * l; gg = mix(126, 172, e) * l; b = mix(92, 150, e) * l; if (x.what === 'plants' || x.what === 'melt') { const t = x.what === 'plants' ? 0.55 : 0.2; r = mix(r, 74, t); gg = mix(gg, 100, t); b = mix(b, 54, t); } if (e > 0.8 || lat > 0.9) { r = mix(r, 240, 0.7); gg = mix(gg, 243, 0.7); b = mix(b, 246, 0.7); } } else { const d = clamp(-v / 5600), sh = Math.exp(v / 170); r = mix(30, 8, d) + sh * 60; gg = mix(74, 26, d) + sh * 84; b = mix(118, 62, d) + sh * 50; }
    out[o] = r; out[o + 1] = gg; out[o + 2] = b; out[o + 3] = 255; } }
  return { data: out, w, h };
}
