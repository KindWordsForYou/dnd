// Chance that is the same for the same seed
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = (seed) => { let a = (seed ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const hash = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const fade = (f) => f * f * f * (f * (f * 6 - 15) + 10);
export function noise(x, y, s) { // -1 to 1
  const i = Math.floor(x), j = Math.floor(y), u = fade(x - i), v = fade(y - j), a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function noise3(x, y, z, s) { // on a sphere, so that it has no seam and no poles
  const k = Math.floor(z), w = fade(z - k), i = Math.floor(x), j = Math.floor(y), u = fade(x - i), v = fade(y - j), S = s + k * 7919, Q = S + 7919;
  const a = hash(i, j, S), b = hash(i + 1, j, S), c = hash(i, j + 1, S), d = hash(i + 1, j + 1, S), e = hash(i, j, Q), f = hash(i + 1, j, Q), g = hash(i, j + 1, Q), h = hash(i + 1, j + 1, Q);
  const p = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v, q = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v;
  return (p + (q - p) * w) * 2 - 1;
}
export const fbm = (x, y, s, n = 5) => { let t = 0, a = 0.5; for (let i = 0; i < n; i++) { t += a * noise(x, y, s + i * 17); const q = x * 1.62 - y * 1.18; y = x * 1.18 + y * 1.62; x = q; a *= 0.5; } return t; };
export const fbm3 = (x, y, z, s, n = 5, keep = 0.5) => { let t = 0, a = 0.5; for (let i = 0; i < n; i++) { t += a * noise3(x, y, z, s + i * 131); const p = 1.6 * x + 1.2 * y, q = -1.2 * x + 1.6 * y; x = p * 0.8 + z * 1.2 + 5.3; const r = -p * 0.6 + z * 1.6; y = q + 1.7; z = r - 2.9; a *= keep; } return t; };
export const quantile = (arr, q) => { const s = Float32Array.from(arr).sort(); return s[clamp(Math.floor(q * s.length), 0, s.length - 1)]; };
