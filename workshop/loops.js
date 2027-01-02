import { learn, compile, ready } from './swift.js';

// The loops that take the time. They are ordinary JavaScript, but plain enough for swift.js to turn them into WebAssembly, so: only numbers and arrays,
// no objects, no closures. The kinds of the parameters stand in comments (see swift.js). What each step means is told where it is called.
// Grids are always given as w, h (cells), wrap (1: a planet, closed on itself), dy and dx (cell size in m, dx for each row),
// L, R, U, D (steps to the neighbors, 0 where there is none) and far (the way to a diagonal neighbor, for each row).

/* ---------- numbers and noise ---------- */

export function smooth(a, b, x) /*f*/ { const t = (x - a) / (b - a), u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); }
export function clamp(x, a, b) /*f*/ { return x < a ? a : x > b ? b : x; }
export function mix(a, b, t) /*f*/ { return a + (b - a) * t; }
export function within(x /*i*/, a /*i*/, b /*i*/) /*i*/ { return x < a ? a : x > b ? b : x; }
export function hash(x /*i*/, y /*i*/, s /*i*/) /*f*/ { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
export function noise(x, y, s /*i*/) /*f*/ { // -1 to 1
  const i = Math.floor(x) | 0, j = Math.floor(y) | 0, p = x - i, q = y - j, u = p * p * p * (p * (p * 6 - 15) + 10), v = q * q * q * (q * (q * 6 - 15) + 10), a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
// On a sphere, so that it has no seam and no poles. The hash of all eight corners, as in hash(), but what they share is worked out only once: this is where most of the time goes
export function noise3(x, y, z, s /*i*/) /*f*/ {
  const k = Math.floor(z) | 0, i = Math.floor(x) | 0, j = Math.floor(y) | 0, e0 = z - k, p0 = x - i, q0 = y - j, w = e0 * e0 * e0 * (e0 * (e0 * 6 - 15) + 10), u = p0 * p0 * p0 * (p0 * (p0 * 6 - 15) + 10), v = q0 * q0 * q0 * (q0 * (q0 * 6 - 15) + 10), o = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s + k * 7919, 1274126177); let n = 0;
  n = o; n = Math.imul(n ^ (n >>> 13), 1274126177); const a = (n ^ (n >>> 16)) >>> 0; n = o + 374761393; n = Math.imul(n ^ (n >>> 13), 1274126177); const b = (n ^ (n >>> 16)) >>> 0; n = o + 668265263; n = Math.imul(n ^ (n >>> 13), 1274126177); const c = (n ^ (n >>> 16)) >>> 0; n = o + 1043026656; n = Math.imul(n ^ (n >>> 13), 1274126177); const d = (n ^ (n >>> 16)) >>> 0;
  const O = o + Math.imul(7919, 1274126177); n = O; n = Math.imul(n ^ (n >>> 13), 1274126177); const e = (n ^ (n >>> 16)) >>> 0; n = O + 374761393; n = Math.imul(n ^ (n >>> 13), 1274126177); const f = (n ^ (n >>> 16)) >>> 0; n = O + 668265263; n = Math.imul(n ^ (n >>> 13), 1274126177); const g = (n ^ (n >>> 16)) >>> 0; n = O + 1043026656; n = Math.imul(n ^ (n >>> 13), 1274126177); const h = (n ^ (n >>> 16)) >>> 0;
  const p = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v, q = e + (f - e) * u + (g - e) * v + (e - f - g + h) * u * v; return (p + (q - p) * w) * 0.0000000004656612873077393 - 1;
}
export function octaves(x0, y0, z0, s /*i*/, n /*i*/, keep) /*f*/ {
  let x = x0, y = y0, z = z0, t = 0.0, a = 0.5; for (let i = 0; i < n; i++) { t += a * noise3(x, y, z, s + i * 131); const p = 1.6 * x + 1.2 * y, q = -1.2 * x + 1.6 * y; x = p * 0.8 + z * 1.2 + 5.3; const r = -p * 0.6 + z * 1.6; y = q + 1.7; z = r - 2.9; a *= keep; } return t;
}
// Noise at n places on a sphere
export function rough(n /*i*/, P /*F*/, scale, s /*i*/, many /*i*/, out /*F**/) { for (let i = 0; i < n; i++) out[i] = octaves(P[i * 3] * scale, P[i * 3 + 1] * scale, P[i * 3 + 2] * scale, s, many, 0.5); }
export function chance(w /*i*/, h /*i*/, from /*i*/, to /*i*/, s /*i*/, cx /*F*/, sx /*F*/, wx /*F**/, wy /*F**/, wz /*F**/, small /*F**/, big /*F**/, ridge /*F**/, a /*F**/, e /*F**/) {
  for (let y = from; y < to; y++) { const la = (0.5 - (y + 0.5) / h) * Math.PI, c = Math.cos(la), Y = Math.sin(la); for (let x = 0; x < w; x++) {
    const i = (y - from) * w + x, X = c * cx[x], Z = c * sx[x]; wx[i] = 0.05 * octaves(X * 7, Y * 7, Z * 7, s + 11, 3, 0.5); wy[i] = 0.05 * octaves(X * 7, Y * 7, Z * 7, s + 12, 3, 0.5); wz[i] = 0.05 * octaves(X * 7, Y * 7, Z * 7, s + 13, 3, 0.5);
    small[i] = octaves(X * 11, Y * 11, Z * 11, s + 20, 5, 0.5); big[i] = octaves(X * 3.5, Y * 3.5, Z * 3.5, s + 21, 3, 0.5); ridge[i] = 1 - Math.abs(noise3(X * 16, Y * 16, Z * 16, s + 23)); a[i] = octaves(X * 5, Y * 5, Z * 5, s + 24, 4, 0.5); e[i] = octaves(X * 8, Y * 8, Z * 8, s + 25, 3, 0.5);
  } }
}

/* ---------- grids ---------- */

export function sample(a /*F*/, w /*i*/, h /*i*/, wrap /*i*/, x0, y0) /*f*/ {
  let x = x0; const y = clamp(y0, 0, h - 1.0001); if (wrap) { if (x < 0) x += w; else if (x >= w) x -= w; } else x = clamp(x, 0, w - 1.0001);
  const i = x | 0, j = y | 0, f = x - i, k = y - j, I = i + 1 === w ? 0 : i + 1, o = j * w, p = o + w; return (a[o + i] * (1 - f) + a[o + I] * f) * (1 - k) + (a[p + i] * (1 - f) + a[p + I] * f) * k;
}
export function sampleB(a /*B*/, w /*i*/, h /*i*/, wrap /*i*/, x0, y0) /*f*/ { // the same for bytes
  let x = x0; const y = clamp(y0, 0, h - 1.0001); if (wrap) { if (x < 0) x += w; else if (x >= w) x -= w; } else x = clamp(x, 0, w - 1.0001);
  const i = x | 0, j = y | 0, f = x - i, k = y - j, I = i + 1 === w ? 0 : i + 1, o = j * w, p = o + w; return (a[o + i] * (1 - f) + a[o + I] * f) * (1 - k) + (a[p + i] * (1 - f) + a[p + I] * f) * k;
}
export function softly(a /*F*/, w /*i*/, h /*i*/, wrap /*i*/, x, y) /*f*/ { // without creases (quadratic spline)
  const i = Math.round(x) | 0, j = Math.round(y) | 0, f = x - i, k = y - j, Y0 = 0.5 * (0.5 - k) * (0.5 - k), Y1 = 0.75 - k * k, Y2 = 0.5 * (0.5 + k) * (0.5 + k), r0 = within(j - 1, 0, h - 1) * w, r1 = within(j, 0, h - 1) * w, r2 = within(j + 1, 0, h - 1) * w; let t = 0.0;
  for (let q = 0; q < 3; q++) { let c = i - 1 + q; c = wrap ? (c + w) % w : within(c, 0, w - 1); t += (q === 0 ? 0.5 * (0.5 - f) * (0.5 - f) : q === 1 ? 0.75 - f * f : 0.5 * (0.5 + f) * (0.5 + f)) * (a[r0 + c] * Y0 + a[r1 + c] * Y1 + a[r2 + c] * Y2); } return t;
}
export function refine(a /*F*/, w /*i*/, h /*i*/, wrap /*i*/, b /*F**/, W /*i*/, H /*i*/) { const kx = w / W, ky = h / H; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) b[y * W + x] = sample(a, w, h, wrap, (x + 0.5) * kx - 0.5, (y + 0.5) * ky - 0.5); }
export function reduce(a /*F*/, W /*i*/, b /*F**/, w /*i*/, h /*i*/) { const k = (W / w) | 0, part = 1 / (k * k); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0.0; for (let q = 0; q < k; q++) for (let p = 0; p < k; p++) t += a[(y * k + q) * W + x * k + p]; b[y * w + x] = t * part; } }
export function smear(a /*F**/, b /*F**/, s /*D**/, w /*i*/, h /*i*/, wrap /*i*/, r /*i*/, turns /*i*/, dy, dx /*F*/) { // a mean over r cells each way
  for (let t = 0; t < turns; t++) {
    for (let y = 0; y < h; y++) {
      const q = wrap ? Math.min(w >> 2, Math.round((r * dy) / dx[y]) | 0) : r, k = 1 / (2 * q + 1), o = y * w; let m = 0.0; for (let x = -q; x <= q; x++) m += a[o + (wrap ? (x + w) % w : within(x, 0, w - 1))];
      for (let x = 0; x < w; x++) { b[o + x] = m * k; let p = x + q + 1, l = x - q; if (p >= w) p = wrap ? p - w : w - 1; if (l < 0) l = wrap ? l + w : 0; m += a[o + p] - a[o + l]; }
    }
    const k = 1 / (2 * r + 1); for (let x = 0; x < w; x++) s[x] = 0; for (let y = -r; y <= r; y++) { const o = within(y, 0, h - 1) * w; for (let x = 0; x < w; x++) s[x] += b[o + x]; }
    for (let y = 0; y < h; y++) { const o = y * w, p = Math.min(h - 1, y + r + 1) * w, m = Math.max(0, y - r) * w; for (let x = 0; x < w; x++) { a[o + x] = s[x] * k; s[x] += b[p + x] - b[m + x]; } }
  }
}
export function wander(d /*F**/, w /*i*/, h /*i*/, turns /*i*/, dy, dx /*F*/, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { // distances, from those that are 0
  for (let t = 0; t < turns; t++) {
    for (let y = 0; y < h; y++) { const c = dx[y], f = far[y], u = U[y]; for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (v === 0) continue; const l = L[x], r = R[x]; if (l) v = Math.min(v, d[i + l] + c); if (u) { v = Math.min(v, d[i + u] + dy); if (l) v = Math.min(v, d[i + l + u] + f); if (r) v = Math.min(v, d[i + r + u] + f); } d[i] = v; } }
    for (let y = h - 1; y >= 0; y--) { const c = dx[y], f = far[y], u = D[y]; for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (v === 0) continue; const l = L[x], r = R[x]; if (r) v = Math.min(v, d[i + r] + c); if (u) { v = Math.min(v, d[i + u] + dy); if (l) v = Math.min(v, d[i + l + u] + f); if (r) v = Math.min(v, d[i + r + u] + f); } d[i] = v; } }
  }
}
// 0 where a is more than some value (or, the other way around, where it isn't), far away everywhere else
export function start(d /*F**/, a /*F*/, n /*i*/, least, not /*i*/) { for (let i = 0; i < n; i++) d[i] = (a[i] > least ? 1 : 0) === not ? 1000000000.0 : 0; }
export function add(a /*F**/, n /*i*/, x) { for (let i = 0; i < n; i++) a[i] += x; }
export function above(a /*F**/, b /*F*/, n /*i*/, least) { for (let i = 0; i < n; i++) a[i] = b[i] > least ? b[i] : least; } // a: b, but nowhere less than this
export function pickF(a /*F*/, at /*I*/, n /*i*/, out /*F**/) { for (let i = 0; i < n; i++) out[i] = a[at[i]]; }
export function pickB(a /*B*/, at /*I*/, n /*i*/, out /*B**/) { for (let i = 0; i < n; i++) out[i] = a[at[i]]; }
export function putF(a /*F**/, at /*I*/, n /*i*/, b /*F*/) { for (let i = 0; i < n; i++) a[at[i]] = b[i]; }
export function putB(a /*B**/, at /*I*/, n /*i*/, b /*B*/) { for (let i = 0; i < n; i++) a[at[i]] = b[i]; }
export function theirs(teams /*B*/, k /*i*/, m /*i*/, w /*i*/, h /*i*/, x0 /*i*/, y0 /*i*/, mine /*B**/, all /*I**/) /*i*/ { let n = 0; for (let y = 0; y < h; y++) { const o = ((y + y0) >> 1) * m; for (let x = 0; x < w; x++) if (teams[o + (((x + x0) % (m * 2)) >> 1)] === k) { mine[y * w + x] = 1; all[n++] = y * w + x; } } return n; } // a team's cells
export function nowhere(d /*F*/, n /*i*/) /*f*/ { let m = 0.0; for (let i = 0; i < n; i++) if (d[i] > m) m = d[i]; return m; }
export function spots(w /*i*/, h /*i*/, cx /*F*/, sx /*F*/, lat /*F*/, out /*F**/) { for (let y = 0; y < h; y++) { const c = Math.cos(lat[y]), s = Math.sin(lat[y]); for (let x = 0; x < w; x++) { const i = (y * w + x) * 3; out[i] = c * cx[x]; out[i + 1] = s; out[i + 2] = c * sx[x]; } } }

/* ---------- water ---------- */

export function put(i /*i*/, v, next /*I**/, head /*I**/, most /*i*/) /*i*/ { let k = (v * 2) | 0; if (k >= most) k = most - 1; next[i] = head[k]; head[k] = i; return k; }
// What the sun could dry up in a year, mm, from the warmth of January, July, April and October; the months between follow from a year's and a half-year's wave. Where the net radiation is known (na to nd: W/m2, the same months):
// Priestley & Taylor 1972 with their 1.26, slope and psychrometer after Allen et al. 1998 (eq. 7, 8, 13). Otherwise Oudin et al. 2005, from warmth and the sun above the air.
// sunny: 36 numbers for the two waves, then 12 months for each row of latitudes (sunshine in world.js). at: where the row begins
export function thirst(ta, tb, tc, td, sunny /*F*/, at /*i*/, na, nb, nc, nd, known /*i*/, high) /*f*/ {
  const mean = (ta + tb + tc + td) / 4, c1 = (ta - tb) / 2, s1 = (tc - td) / 2, c2 = (ta + tb - tc - td) / 4; let sum = 0.0;
  if (known === 0) { for (let q = 0; q < 12; q++) { const t = mean + c1 * sunny[q] + s1 * sunny[12 + q] + c2 * sunny[24 + q] + 5; if (t > 0) sum += sunny[at + q] * t; } return sum; }
  const gas = 0.0673645 * Math.pow((293 - 0.0065 * high) / 293, 5.26); for (let q = 0; q < 12; q++) { const net = (na + nb + nc + nd) / 4 + ((na - nb) / 2) * sunny[q] + ((nc - nd) / 2) * sunny[12 + q] + ((na + nb - nc - nd) / 4) * sunny[24 + q]; if (net <= 0) continue; const t = mean + c1 * sunny[q] + s1 * sunny[12 + q] + c2 * sunny[24 + q], e = t + 237.3, k = (2503.058 * power((17.27 * t) / e)) / (e * e); sum += (net * k) / (k + gas); }
  return sum * 1.32378; // 1.26, and 1.0506 mm in 30.4 days for each W/m2 (2.5 MJ make a kg of vapor), as in the climate (steam)
}
// e to the power of x for x between -30 and 30, without a call out of WebAssembly
export function power(x) /*f*/ { let q = clamp(x, -30, 30) / 64; q = 1 + q * (1 + q * (0.5 + q * (0.16666667 + q * (0.04166667 + q * 0.00833333)))); q = q * q; q = q * q; q = q * q; q = q * q; q = q * q; return q * q; }
// How much of the rain goes back into the air, mm a year: the curve of Turc 1954 and Pike 1964, with the power 2, which takes only a root. Budyko's own is nearest to 1.88 (Yang et al. 2008)
export function spent(rain, sun) /*f*/ { return rain > 0 && sun > 0 ? (rain * sun) / Math.sqrt(rain * rain + sun * sun) : 0.0; }
// For the rivers that shape the land: runoff, and how much more a lake would lose than the land under it, both in 300 mm a year (the Earth's mean runoff). x, y: places on the climate's grid
export function supply(n /*i*/, x /*F*/, y /*F*/, z /*F*/, sw /*i*/, sh /*i*/, T0 /*F*/, T1 /*F*/, T2 /*F*/, T3 /*F*/, R0 /*F*/, R1 /*F*/, R2 /*F*/, R3 /*F*/, keep /*F*/, kept /*i*/, N0 /*F*/, N1 /*F*/, N2 /*F*/, N3 /*F*/, known /*i*/, sunny /*F*/, lapse, rain /*F**/, dry /*F**/) {
  for (let i = 0; i < n; i++) {
    const X = x[i], Y = y[i], high = clamp(z[i], 0, 12000), row = within((Y + 0.5) | 0, 0, sh - 1), cool = high * lapse, fall = Math.max(0, (sample(R0, sw, sh, 1, X, Y) + sample(R1, sw, sh, 1, X, Y) + sample(R2, sw, sh, 1, X, Y) + sample(R3, sw, sh, 1, X, Y)) * 3);
    let na = 0.0, nb = 0.0, nc = 0.0, nd = 0.0; if (known) { na = sample(N0, sw, sh, 1, X, Y); nb = sample(N1, sw, sh, 1, X, Y); nc = sample(N2, sw, sh, 1, X, Y); nd = sample(N3, sw, sh, 1, X, Y); }
    const sun = thirst(sample(T0, sw, sh, 1, X, Y) - cool, sample(T1, sw, sh, 1, X, Y) - cool, sample(T2, sw, sh, 1, X, Y) - cool, sample(T3, sw, sh, 1, X, Y) - cool, sunny, 36 + row * 12, na, nb, nc, nd, known, high), back = Math.min(Math.min(fall, sun), spent(fall, sun) * (kept ? sample(keep, sw, sh, 1, X, Y) : 1)); rain[i] = Math.max(0.01, (fall - back) / 300); dry[i] = Math.max(0, sun - back) / 300;
  }
}
// Which way water runs; gives the number of land cells. pits: hollows where it stays, as the height of their brim (0: none). done: 0 dry so far, 1 reached by the water, 2 settled. O: a small working space
export function flood(z /*F*/, fill /*F**/, down /*I**/, done /*B**/, next /*I**/, pit /*I**/, order /*I**/, head /*I**/, most /*i*/, cells /*I*/, count /*i*/, every /*i*/, w /*i*/, h /*i*/, open /*i*/, dy, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, odds /*F*/, salt /*i*/, O /*I**/, pits /*F*/, some /*i*/) /*i*/ {
  const n = w * h, straight = 1 / dy; let m = 0, a = 0, b = 0, low = most, wait = 0, from = 0;
  for (let i = 0; i < n; i++) { done[i] = 1; down[i] = -1; } for (let k = 0; k < most; k++) head[k] = -1; for (let c = 0; c < count; c++) { const i = every ? c : cells[c]; if (z[i] > 0) done[i] = 0; }
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c]; if (z[i] <= 0) continue; const y = (i / w) | 0, x = i - y * w; if (some && pits[i] > 0) { done[i] = 1; low = Math.min(low, put(i, z[i], next, head, most)); wait++; } if (done[i] === 0 && open && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) { done[i] = 1; low = Math.min(low, put(i, z[i], next, head, most)); wait++; }
    if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && z[i - 1] > 0 && z[i + 1] > 0 && z[i - w] > 0 && z[i + w] > 0 && z[i - w - 1] > 0 && z[i - w + 1] > 0 && z[i + w - 1] > 0 && z[i + w + 1] > 0) continue; // no sea beside it
    for (let k = 0; k < 8; k++) { const j = i + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : k === 3 ? D[y] : k < 6 ? (U[y] === 0 ? 0 : U[y] + (k === 4 ? L[x] : R[x])) : D[y] === 0 ? 0 : D[y] + (k === 6 ? L[x] : R[x])); if (z[j] <= 0 && done[j] !== 2) { done[j] = 2; low = Math.min(low, put(j, 0, next, head, most)); wait++; } }
  }
  O[0] = -1; O[1] = 1; O[2] = -w; O[3] = w; O[4] = -w - 1; O[5] = -w + 1; O[6] = w - 1; O[7] = w + 1;
  for (;;) {
    if (wait === 0 && a >= b) { // land that has no way to the sea drains to its lowest place
      let lo = -1; for (; from < count; from++) { const i = every ? from : cells[from]; if (done[i] === 0) { lo = i; break; } } if (lo < 0) break; let all = 1; pit[0] = lo; done[lo] = 1;
      for (let q = 0; q < all; q++) { const i = pit[q], y = (i / w) | 0, x = i - y * w; if (z[i] < z[lo]) lo = i; for (let k = 0; k < 4; k++) { const j = i + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : D[y]); if (done[j] === 0) { done[j] = 1; pit[all++] = j; } } }
      for (let q = 0; q < all; q++) done[pit[q]] = 0; done[lo] = 1; a = 0; b = 0; low = Math.min(low, put(lo, z[lo], next, head, most)); wait++;
    }
    let i = 0; if (a < b) i = pit[a++]; else { while (head[low] < 0) low++; i = head[low]; head[low] = next[i]; wait--; } if (a === b) { a = 0; b = 0; }
    const f = fill[i], land = f > 0, y = (i / w) | 0, x = i - y * w; let o = 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { const l = L[x], r = R[x], u = U[y], d = D[y]; o = 8; O[8] = l; O[9] = r; O[10] = u; O[11] = d; O[12] = l && u ? l + u : 0; O[13] = r && u ? r + u : 0; O[14] = l && d ? l + d : 0; O[15] = r && d ? r + d : 0; }
    const across = 1 / far[y]; let best = 0.0, to = -1, c = Math.imul(i + salt * 977, 2654435761) >> 20;
    for (let k = 0; k < 8; k++) {
      const j = i + O[o + k], t = done[j]; c = (c + 611) & 4095;
      if (t === 2) { if (land) { const v = fill[j], s = (f - (v > 0 ? v : 0)) * (k < 4 ? straight : across) * odds[c]; if (s > best) { best = s; to = j; } } } // east and west as if cells were square: near the poles they are narrow, and rivers would run along the rows
      else if (t === 0) { const v = fill[j]; done[j] = 1; if (v <= f) { fill[j] = f + 0.002; pit[b++] = j; } else { let l = (v * 2) | 0; if (l >= most) l = most - 1; next[j] = head[l]; head[l] = j; if (l < low) low = l; wait++; } }
    }
    if (land) { down[i] = some && pits[i] > 0 ? -1 : to; done[i] = 2; order[m++] = i; }
  }
  return m;
}
// How far it is over the sea to where d is 0, m; land (z above 0) is in the way
export function offing(d /*F**/, z /*F*/, w /*i*/, h /*i*/, turns /*i*/, dy, dx /*F*/, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let t = 0; t < turns; t++) for (let back = 0; back < 2; back++) for (let q = 0; q < h; q++) { const y = back ? h - 1 - q : q, c = dx[y], f = far[y], u = back ? D[y] : U[y]; for (let p = 0; p < w; p++) {
    const x = back ? w - 1 - p : p, i = y * w + x; if (z[i] > 0) continue; let v = d[i]; if (v === 0) continue; const l = L[x], r = R[x], s = back ? r : l; if (s) v = Math.min(v, d[i + s] + c); if (u) { v = Math.min(v, d[i + u] + dy); if (l) v = Math.min(v, d[i + l + u] + f); if (r) v = Math.min(v, d[i + r + u] + f); } d[i] = v; } }
}
// How high mud may lie in the sea: from the shore, near, down to the edge of the continent, far over the sea, where waves and the rivers of the ice ages have left it (edge, m). 0: sea floor too steep and deep to keep it.
// Further than wide from that edge, or behind land, nothing takes the mud away: the sea silts up to a plain, 5 m higher every 100 km (chosen)
export function berm(top /*F**/, near /*F*/, far /*F*/, cont /*B*/, n /*i*/, edge, wide) { for (let i = 0; i < n; i++) top[i] = !(cont[i] && near[i] > 0) ? 0 : far[i] > wide ? Math.min(15.0, 2 + (far[i] - wide) * 0.00005) : -10 - (edge - 10) * (near[i] / (near[i] + far[i])); }
// Where the sea has come into a plain of mud again, rivers soon close its small holes: shallow cells (above -least) with land on three sides or more. Two turns
export function heal(z /*F**/, top /*F*/, w /*i*/, h /*i*/, least, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { for (let t = 0; t < 2; t++) for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (z[i] <= 0 && z[i] > -least && top[i] !== 0) { let k = 0; if (z[i + L[x]] > 0) k++; if (z[i + R[x]] > 0) k++; if (z[i + U[y]] > 0) k++; if (z[i + D[y]] > 0) k++; if (k > 2) z[i] = 2; } }
// The mud of all rivers (load, at the cells of the sea that they end in, m over the cell). Waves and currents spread it over the drowned rim of the continent, the nearest places first, each up to its top, or up to some height
// (high > 0). Gives what finds no room within reach, in km2 times m: it slides down into the deep sea. 1 m of rock fills 1 m of water: as mud with 40% pores it is 1.78 m thick, and the floor sinks by 0.43 m under each meter of that.
// seen: whose mud a cell has, as the cell of the river's mouth + 1; 0: nobody's. all: the cells to come, by turns from every mouth
export function seabed(z /*F**/, mud /*F**/, fill /*F*/, load /*F**/, top /*F*/, based /*i*/, high, reach, seen /*I**/, all /*I**/, n /*i*/, down /*I*/, order /*I*/, count /*i*/, w /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, mine /*B*/, owned /*i*/) /*f*/ {
  const ky = dy / 1000000.0; let m = 0, rest = 0.0; for (let q = 0; q < count; q++) { const j = down[order[q]]; if (j >= 0 && fill[j] <= 0 && load[j] > 0 && seen[j] === 0) { seen[j] = j + 1; all[m++] = j; } } const mouths = m;
  for (let round = 0; round < 2; round++) for (let q = 0; q < m; q++) { // the second time mud goes on into what other rivers could not fill; cells given back by then belong to none
    const j = all[q], from = seen[j] - 1; if (from < 0) continue; if (load[from] <= 0) { seen[j] = 0; continue; } const y = (j / w) | 0, x = j - y * w, on = (based ? top[j] !== 0 : z[j] > -130) && !(owned && mine[j] === 0); if (!on && j !== from) continue;
    if (j !== from) { const Y = (from / w) | 0, ax = Math.abs(x - (from - Y * w)), px = Math.min(ax, w - ax) * dx[y], py = (y - Y) * dy; if (px * px + py * py > reach * reach) { seen[j] = 0; continue; } }
    if (on) { const size = dx[y] / dx[(from / w) | 0], old = z[j], to = high > 0 ? high : based ? top[j] : old; if (to > old) { let v = Math.min(to, old + load[from] / size); if (v > -1 && v < 1) v = -1; z[j] = v; mud[j] += v - old; load[from] = Math.max(0, load[from] - (v - old) * size); if (load[from] <= 0) { seen[j] = 0; continue; } } }
    for (let k = 0; k < 4; k++) { const o = j + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : D[y]); if (seen[o] === 0 && fill[o] <= 0 && m < n) { seen[o] = from + 1; all[m++] = o; } }
  }
  for (let q = 0; q < mouths; q++) { const j = all[q]; rest += load[j] * dx[(j / w) | 0] * ky; load[j] = 0; } return rest;
}
// The floor of a hollow without a way out rises evenly around its lowest place, as far as the mud goes. Once it is full, mud buries the brim and goes on over the ground behind it,
// until it comes to the sea. Gives what goes into the sea
export function pond(z /*F**/, from /*i*/, much, brim, seen /*I**/, turn /*i*/, all /*I**/, w /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) /*f*/ {
  const ky = dy / 1000000.0; let m = 1, c = 0, size = 0.0, room = 0.0, lo = z[from]; all[0] = from; seen[from] = turn; for (; c < m && room <= 2 * much; c++) { const j = all[c], y = (j / w) | 0, x = j - y * w, a = dx[y] * ky; size += a; room += a * Math.max(0, brim - z[j]); lo = Math.min(lo, z[j]); for (let k = 0; k < 4; k++) { const o = j + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : D[y]); if (seen[o] !== turn && z[o] > 0 && z[o] < brim) { seen[o] = turn; all[m++] = o; } } }
  let sea = 0; for (let t = 0; t < 400 && room < much && sea === 0; t++) {
    brim += clamp((much - room) / size, 1, 50); size = 0; room = 0;
    for (c = 0; c < m && room <= 2 * much; c++) { const j = all[c], y = (j / w) | 0, x = j - y * w, a = dx[y] * ky; size += a; room += a * Math.max(0, brim - z[j]); lo = Math.min(lo, z[j]); for (let k = 0; k < 4; k++) { const o = j + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : D[y]); if (z[o] <= 0) sea = 1; else if (seen[o] !== turn && z[o] < brim) { seen[o] = turn; all[m++] = o; } } }
  }
  const spare = Math.max(0, much - room); much -= spare;
  m = c; let hi = brim; if (much >= room) lo = brim; else for (let k = 0; k < 20; k++) { const at = (lo + hi) / 2; let v = 0.0; for (let q = 0; q < m; q++) v += Math.max(0, at - z[all[q]]) * dx[(all[q] / w) | 0] * ky; if (v > much) hi = at; else lo = at; }
  let v = 0.0; for (let q = 0; q < m; q++) v += Math.max(0, lo - z[all[q]]) * dx[(all[q] / w) | 0] * ky; const more = (much - v) / size; for (let q = 0; q < m; q++) { const j = all[q]; z[j] = Math.max(z[j], lo) + more; } return spare;
}
// The law of the rivers: wear = K * A^0.5 * S (push 0), or K * A * S^2 / 294 m, which gives the same at 100 m a million years. Solved for the height at the end of the step (Braun & Willett 2013)
export function lowered(up, to, force, push) /*f*/ { if (up <= to) return up; const f = force * push, d = up - to; return push <= 0 ? (up + force * to) / (1 + force) : f * d < 0.0001 ? up : to + (Math.sqrt(1 + 4 * f * d) - 1) / (2 * f); }
// A step of the rivers. rise: m a million years. soft: 1 for granite. rain: runoff, 1: 300 mm a year. drop: what could not be settled in the last step. load: mud on its way, m over the cell.
// come: how much mud came in the last step, m a million years, a first guess for this one. silt: mud from the ice, m. mud: how thick loose ground lies. pits: the brims of hollows without a way out. loose: how much faster mud wears than granite.
// W: twelve numbers for each cell, in the order of the water: 0 height without wear, 1 force and 2 push (see lowered), 3 share of its mud that the river leaves here, 4 loose ground, 5 depth of the hollow, 6 how much wider the next cell is,
// 7 mud that came the last turn (in hollows: what they kept), 8 mud that comes, 9 height, 10 how high the steepest slope reaches, 11 soft. next: the cell after it in the same order, -1: none, -2 - j: cell j of the sea
// book, in km2 times m: worn off, laid down on land, built on at the coast, into the deep sea, over the edge of the map, from the ice
export function wear(z /*F**/, rise /*F*/, rises /*i*/, soft /*F*/, rain /*F*/, drop /*F**/, mud /*F**/, come /*F**/, area /*F**/, load /*F**/, was /*F*/, fill /*F**/, down /*I*/, order /*I*/, m /*i*/, size /*i*/, w /*i*/, dy, dx /*F*/, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, mine /*B*/, owned /*i*/, fed /*i*/, silt /*F*/, icy /*i*/, pits /*F*/, shut /*i*/, seen /*I**/, all /*I**/, W /*D**/, next /*I**/, book /*D**/, dt, cut, steep /*i*/, settle, loose, top /*F*/, based /*i*/, high, reach, ends /*i*/, turns /*i*/) {
  const ky = dy / 1000000.0; for (let q = 0; q < m; q++) { const i = order[q], j = down[i]; fill[i] = j >= 0 && fill[j] > was[i] ? fill[j] : was[i]; area[i] += dx[(i / w) | 0] * ky * rain[i]; all[i] = q; } for (let q = m - 1; q >= 0; q--) { const i = order[q], j = down[i]; if (j >= 0) area[j] += area[i]; }
  for (let q = 0; q < m; q++) {
    const i = order[q], j = down[i], y = (i / w) | 0, k = q * 12, own = dx[y] * ky, pool = fill[i] - was[i], c = (settle * own) / Math.max(own * 0.01, area[i]), part = j < 0 || pool > 1 ? 0.0 : c / (1 + c); W[k] = was[i] + drop[i] + (rises ? rise[i] * dt : 0); W[k + 3] = part; W[k + 4] = mud[i]; W[k + 5] = pool; W[k + 7] = part > 0 ? come[i] * dt : 0; W[k + 11] = soft[i]; if (j < 0) { next[q] = -1; continue; }
    const d = i - j, v = (j / w) | 0, long = d === w || d === -w ? dy : v === y ? dx[y] : far[y], root = Math.sqrt(area[i]) * 1000; W[k + 1] = (cut * dt * root * (1 - part)) / long; W[k + 2] = steep === 2 ? root / (294 * long) : 0.0; W[k + 6] = dx[y] / dx[v]; W[k + 10] = long * 0.5; next[q] = fill[j] <= 0 ? -2 - j : all[j];
  }
  for (let t = 0; t < turns; t++) { // wear depends on the mud that comes, and that on the wear upstream
    for (let q = 0; q < m; q++) {
      const k = q * 12, n = next[q], part = W[k + 3], old = W[k], up = old + (part > 0 ? part * W[k + 7] : W[k + 7]); W[k + 8] = icy ? silt[order[q]] : 0; if (n === -1) { W[k + 9] = Math.max(1, fed ? was[order[q]] : up); continue; }
      const to = n >= 0 ? W[n * 12 + 9] : z[-2 - n] > 0 ? z[-2 - n] : 0, floor = old - W[k + 4], force = W[k + 1], push = W[k + 2]; let v = up; // floor: where rock begins
      if (up > floor) v = lowered(up, to, force * loose, push); if (v < floor || up <= floor) v = Math.min(v, lowered(Math.min(up, Math.max(floor, to)), to, force * W[k + 11], push)); v = Math.min(v, to + W[k + 10]); W[k + 9] = v < 1 ? 1 : v;
    }
    for (let q = m - 1; q >= 0; q--) {
      const k = q * 12, n = next[q], part = W[k + 3], old = W[k], worn = Math.max(0, (old + (part > 0 ? part * W[k + 7] : W[k + 7]) - W[k + 9]) / (1 - part)), full = W[k + 8] + worn; let left = n === -1 ? 0.0 : part > 0 ? part * full : Math.min(W[k + 5], full * 0.4); if (t === turns - 1) left += Math.min(full - left, Math.max(0, 1 - (old + left - worn))); const rest = full - left; if (n >= 0) W[n * 12 + 8] += rest * W[k + 6];
      if (t < turns - 1) { W[k + 7] = part > 0 ? W[k + 8] : left; continue; }
      const i = order[q], own = dx[(i / w) | 0] * ky, net = (left - worn) * own; if (n < -1) load[-2 - n] += rest * W[k + 6]; z[i] = W[k + 9]; drop[i] = old + left - worn - W[k + 9]; come[i] = W[k + 8] / dt; mud[i] = Math.max(0, mud[i] + left - worn); if (net < 0) book[0] -= net; else book[1] += net; if (icy) book[5] += silt[i] * own; if (ends) { z[i] = Math.max(1, z[i] + drop[i]); drop[i] = 0; }
      if (n === -1) { if (shut && pits[i] > 0) { book[1] += rest * own; load[i] = rest; } else book[4] += rest * own; }
    }
  }
  let mud0 = 0.0; for (let q = 0; q < m; q++) { const j = down[order[q]]; if (j >= 0 && fill[j] <= 0 && load[j] > 0 && seen[j] === 0) { seen[j] = 1; mud0 += load[j] * dx[(j / w) | 0] * ky; } } for (let q = 0; q < m; q++) { const j = down[order[q]]; if (j >= 0) seen[j] = 0; }
  const rest = seabed(z, mud, fill, load, top, based, high, reach, seen, all, size, down, order, m, w, dy, dx, L, R, U, D, mine, owned); book[2] += mud0 - rest; book[3] += rest;
  if (shut) for (let q = 0; q < m; q++) { const i = order[q]; if (down[i] < 0 && pits[i] > 0 && load[i] > 0) { const out = pond(z, i, load[i] * dx[(i / w) | 0] * ky, pits[i], seen, size + q, all, w, dy, dx, L, R, U, D); book[1] -= out; book[3] += out; } }
}
// The crust floats up where rivers took weight off it and sinks under mud, spread over its stiffness. gone: what the land lost; on: 1 for the land that counts. side, along: how much neighbors share
export function sway(z /*F**/, gone /*F**/, next /*F**/, on /*F*/, order /*I*/, m /*i*/, w /*i*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, side /*F*/, along, turns /*i*/, back, drop /*F*/) {
  for (let t = 0; t < turns; t++) {
    for (let q = 0; q < m; q++) { const i = order[q], y = (i / w) | 0, x = i - y * w, l = i + L[x], r = i + R[x], u = i + U[y], d = i + D[y], e = gone[i]; next[i] = e + side[y] * (on[l] * (gone[l] - e) + on[r] * (gone[r] - e)) + along * (on[u] * (gone[u] - e) + on[d] * (gone[d] - e)); }
    for (let q = 0; q < m; q++) gone[order[q]] = next[order[q]];
  }
  for (let q = 0; q < m; q++) { const i = order[q]; z[i] = Math.max(1, Math.max(1 - drop[i], z[i] + back * gone[i])); }
}
export function mudUp(z /*F**/, fill /*F*/, order /*I*/, m /*i*/, froze /*B*/, some /*i*/) { for (let q = 0; q < m; q++) { const i = order[q], d = fill[i] - z[i]; if (d > 0 && d < 70 && !(some && froze[i])) z[i] = fill[i]; } }
// Sums the runoff down the rivers, m3 a second. What a hollow's brimful lake would lose more than the land under it is taken out where the hollow ends; if the sun can take all, nothing leaves:
// the lake is closed, and its lowest place goes into pits. A closed lake that gets more than the sun can take from its brimful surface is opened for good (-1). Gives how many have changed. On the way a river loses what its surface (7.2 m times the root of its flow wide: Andreadis et al. 2013)
// gives to the air and, in dry lands (rain under 0.75 of what the sun could take), 10 mm a day into the ground (Mueller Schmied et al. 2021 for lakes and wetlands). unit: mm a year in give and dries.
// book: runoff, lost on the way, lost from lakes that overflow, from closed lakes, into the sea, over the edge of the map
export function drain(water /*F**/, need /*F**/, held /*F**/, full /*F**/, low /*I**/, root /*I**/, pits /*F**/, book /*D**/, give /*F*/, dries /*F*/, damp /*F*/, unit, leak /*i*/, fill /*F*/, z /*F*/, down /*I*/, order /*I*/, m /*i*/, w /*i*/, dy, dx /*F*/, far /*F*/) /*i*/ {
  let fresh = 0; for (let k = 0; k < 6; k++) book[k] = 0; for (let q = 0; q < m; q++) { const i = order[q], a = (dx[(i / w) | 0] * dy * unit) / 1000 / 31557600.0; book[0] += water[i] + give[i] * a; water[i] += give[i] * a; held[i] = 0; low[i] = fill[i] > z[i] ? i : -1; need[i] = fill[i] > z[i] ? dries[i] * a : 0; const j = down[i], r = pits[i] > 0 ? i : j >= 0 && z[j] > 0 ? root[j] : -1; root[i] = r; if (r === i) full[i] = 0; if (r >= 0 && z[i] < pits[r]) full[r] += dries[i] * a; }
  for (let q = m - 1; q >= 0; q--) {
    const i = order[q], j = down[i]; if (fill[i] > z[i] && j >= 0) { // in a hollow: all of its water and thirst meet at the pass. There is only one, see flood
      if (fill[j] > z[j] || z[j] <= 0) water[j] += water[i]; else held[j] += water[i]; if (z[j] <= 0) { book[4] += water[i]; continue; } need[j] += need[i]; if (low[i] >= 0 && (low[j] < 0 || z[low[i]] < z[low[j]])) low[j] = low[i]; continue;
    }
    if (low[i] >= 0 && fill[i] <= z[i] && root[i] >= 0 && fill[i] < pits[root[i]]) water[i] += held[i]; // under the brim of a closed lake: its bed
    else if (low[i] >= 0 && fill[i] <= z[i]) { const p = low[i]; let over = held[i] - need[i]; if (over <= 0) { over = 0; if (pits[p] === 0) { fresh++; pits[p] = fill[i]; } } book[2] += held[i] - over; water[i] += over; }
    const have = water[i]; if (j < 0) { if (pits[i] > 0) { book[3] += have; if (have > full[i] * 1.0001) { pits[i] = -1; fresh++; } } else book[5] += have; continue; } let out = have;
    if (leak) { const y = (i / w) | 0, d = i - j, long = d === w || d === -w ? dy : ((j / w) | 0) === y ? dx[y] : far[y]; out = Math.max(0, have - ((7.2 * Math.sqrt(have) * long) / 31557600.0) * ((dries[i] * unit) / 1000 + (damp[i] < 0.68 ? 3.6525 : 0))); book[1] += have - out; }
    water[j] += out; if (z[j] <= 0) book[4] += out;
  } return fresh;
}
export function along(f /*F**/, down /*I*/, order /*I*/, m /*i*/) { for (let q = m - 1; q >= 0; q--) { const i = order[q], j = down[i]; if (j >= 0) f[j] += f[i]; } }
// Hollows that hold water to the brim: 1. They are drawn from three cells and 14 m of depth on
export function lakes(on /*B**/, seen /*B**/, all /*I**/, fill /*F*/, z /*F*/, cells /*I*/, count /*i*/, every /*i*/, w /*i*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let c = 0; c < count; c++) {
    const s = every ? c : cells[c]; if (seen[s] || z[s] <= 0 || fill[s] - z[s] < 6) continue; let m = 1, deep = 0.0; all[0] = s; seen[s] = 1;
    for (let q = 0; q < m; q++) { const j = all[q], y = (j / w) | 0, x = j - y * w; deep = Math.max(deep, fill[j] - z[j]); for (let e = 0; e < 4; e++) { const k = j + (e === 0 ? L[x] : e === 1 ? R[x] : e === 2 ? U[y] : D[y]); if (seen[k] === 0 && z[k] > 0 && fill[k] - z[k] >= 6) { seen[k] = 1; all[m++] = k; } } }
    if (m >= 3 && deep >= 14) for (let q = 0; q < m; q++) on[all[q]] = 1;
  }
}
// Lakes without a way out cover as many of the lowest cells as the sun needs to dry up what flows in. The cells come by height, because order does. 2: salt, in dry lands, on the ground that three times as much water would cover (chosen).
// left and root: working spaces
export function shrink(on /*B**/, left /*F**/, root /*I**/, pits /*F*/, water /*F*/, dries /*F*/, damp /*F*/, fill /*F*/, z /*F*/, down /*I*/, order /*I*/, m /*i*/, w /*i*/, dy, dx /*F*/) {
  for (let q = 0; q < m; q++) {
    const i = order[q], j = down[i], r = pits[i] > 0 ? i : j >= 0 && z[j] > 0 ? root[j] : -1; root[i] = r; if (r < 0) continue; if (i === r) left[r] = water[r];
    const a = (dries[i] * dx[(i / w) | 0] * dy) / 1000 / 31557600.0; if (left[r] > 0 && left[r] >= a * 0.5) { on[i] = 1; left[r] -= a; } else { left[r] = Math.min(left[r], 0) - a; if (damp[i] < 0.3 && z[i] < pits[r] && left[r] > water[r] * -2) on[i] = 2; }
  }
}
export function total(a /*F*/, order /*I*/, m /*i*/, w /*i*/, dy, dx /*F*/) /*f*/ { let t = 0.0; for (let q = 0; q < m; q++) { const i = order[q]; t += a[i] * dx[(i / w) | 0]; } return (t * dy) / 1000 / 31557600.0; } // the rain of a year on land, m3 a second
// Names every sea by its first cell + 1 and gives the name of the widest
export function seas(z /*F*/, name /*I**/, all /*I**/, w /*i*/, h /*i*/, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) /*i*/ {
  let best = 0, most = 0.0; for (let s = 0; s < w * h; s++) {
    if (z[s] > 0 || name[s]) continue; let m = 1, a = 0.0; all[0] = s; name[s] = s + 1;
    for (let q = 0; q < m; q++) { const j = all[q], y = (j / w) | 0, x = j - y * w; a += dx[y]; for (let k = 0; k < 8; k++) { const i = j + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : k === 3 ? D[y] : k < 6 ? (U[y] === 0 ? 0 : U[y] + (k === 4 ? L[x] : R[x])) : D[y] === 0 ? 0 : D[y] + (k === 6 ? L[x] : R[x])); if (z[i] <= 0 && name[i] === 0) { name[i] = s + 1; all[m++] = i; } } }
    if (a > most) { most = a; best = s + 1; }
  } return best;
}
// Pits below the sea's level that have no way to the sea are land, unless they are as big as a sea of their own
export function plug(z /*F**/, seen /*B**/, all /*I**/, w /*i*/, h /*i*/, wrap /*i*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, most /*i*/) {
  const n = w * h; for (let s = 0; s < n; s++) { if (seen[s] || z[s] > 0) continue; let m = 1, open = 0; all[0] = s; seen[s] = 1; for (let q = 0; q < m; q++) { const j = all[q], y = (j / w) | 0, x = j - y * w; if (!wrap && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) open = 1; for (let e = 0; e < 4; e++) { const k = j + (e === 0 ? L[x] : e === 1 ? R[x] : e === 2 ? U[y] : D[y]); if (seen[k] === 0 && z[k] <= 0) { seen[k] = 1; all[m++] = k; } } } if (!open && m < most) for (let q = 0; q < m; q++) z[all[q]] = 2; }
}

/* ---------- plates ---------- */

// The cell of the sphere at a place
export function cellAt(x, y, z, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/) /*i*/ {
  let r = rows[((y + 1) * 4096) | 0]; if (r < R - 1 && y >= edge[r + 1]) r++;
  const a = Math.abs(x), b = Math.abs(z), big = a > b, t = big ? b / (a + 0.000000000001) : a / b; let u = t * (0.125 - (t - 1) * (0.0389454 + 0.0105521 * t)); // the angle as a part of a turn, to a thousandth
  if (!big) u = 0.25 - u; if (x < 0) u = 0.5 - u; if (z < 0) u = 1 - u; let k = (u * n[r]) | 0; if (k >= n[r]) k = 0; else if (k < 0) k = n[r] - 1; return first[r] + k;
}
export function ball(R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, P /*F**/, nb /*I**/) {
  for (let r = 0; r < R; r++) { const lat = ((r + 0.5) / R - 0.5) * Math.PI, c = Math.cos(lat), s = Math.sin(lat); for (let k = 0; k < n[r]; k++) { const i = first[r] + k, lon = ((k + 0.5) / n[r]) * 2 * Math.PI; P[i * 3] = c * Math.cos(lon); P[i * 3 + 1] = s; P[i * 3 + 2] = c * Math.sin(lon); } }
  const N = first[R], d = Math.PI / R; for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, u = Math.cos(a) * d * (k & 1 ? 1.35 : 1), v = Math.sin(a) * d * (k & 1 ? 1.35 : 1); for (let i = 0; i < N; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], c0 = Math.sqrt(x * x + z * z), c = c0 > 0 ? c0 : 0.000001, ex = -z / c, ez = x / c, X = x + ex * u - y * ez * v, Y = y + c * v, Z = z + ez * u + y * ex * v, l = Math.sqrt(X * X + Y * Y + Z * Z); nb[i * 8 + k] = cellAt(X / l, Y / l, Z / l, R, rows, edge, n, first); } }
}
// Which plate lies on top at each place, and what happens to the one below; gives the number of gaps. All plates lie one after the other in each array, N cells each. M: how they are turned (9 each), C: their middle and reach (4 each)
export function layers(N /*i*/, P /*F*/, most /*i*/, on /*I*/, count /*i*/, M /*D*/, C /*D*/, rank /*D*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, kind /*B**/, thick /*F*/, born /*F*/, own /*I**/, loc /*I**/, hit /*F**/, more /*F**/, gain /*F**/, melt /*F**/, arc /*F**/, met /*I**/, gaps /*I**/, keep, magma, seen /*I**/, turn /*i*/, book /*D**/, dive /*B*/, press /*F*/, crushed /*I**/) /*i*/ {
  // of two sea floors the one goes down that has done so before (dive), at a first meeting the older one
  let holes = 0, broken = 0; for (let i = 0; i < N; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let top = -1, tj = 0;
    for (let q = 0; q < count; q++) {
      const p = on[q], c = p * 4; if (C[c] * x + C[c + 1] * y + C[c + 2] * z < C[c + 3]) continue;
      const m = p * 9, X = M[m] * x + M[m + 3] * y + M[m + 6] * z, Y = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z, Z = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z; let r = rows[((Y + 1) * 4096) | 0]; if (r < R - 1 && Y >= edge[r + 1]) r++; // the cell as in cellAt; a call for each would take longer than the rest
      const A = Math.abs(X), B = Math.abs(Z), b = A > B, t = b ? B / (A + 0.000000000001) : A / B, w = n[r]; let u = t * (0.125 - (t - 1) * (0.0389454 + 0.0105521 * t)); if (!b) u = 0.25 - u; if (X < 0) u = 0.5 - u; if (Z < 0) u = 1 - u; let g = (u * w) | 0; if (g >= w) g = 0; else if (g < 0) g = w - 1;
      const j = p * N + first[r] + g, k = kind[j]; if (k === 0) continue;
      if (top < 0) { top = p; tj = j; continue; }
      const tk = kind[tj], up = k !== tk ? k > tk : k === 2 ? rank[p] > rank[top] : dive[top * most + p] === 1 || (dive[p * most + top] === 0 && born[j] > born[tj]), over = up ? p : top, wj = up ? j : tj, l = up ? top : p, lj = up ? tj : j;
      if (seen[lj] === turn) { top = over; tj = wj; continue; } // it lies open at another place, so it can't go down yet
      // the cells of two grids overlap a little wherever plates touch. Only where the middle of the lower cell has come below the other plate, it goes
      const a = (lj - l * N) * 3, o = l * 9, qx = P[a], qy = P[a + 1], qz = P[a + 2], wx = M[o] * qx + M[o + 1] * qy + M[o + 2] * qz, wy = M[o + 3] * qx + M[o + 4] * qy + M[o + 5] * qz, wz = M[o + 6] * qx + M[o + 7] * qy + M[o + 8] * qz, v = over * 9;
      const mid = over * N + cellAt(M[v] * wx + M[v + 3] * wy + M[v + 6] * wz, M[v + 1] * wx + M[v + 4] * wy + M[v + 7] * wz, M[v + 2] * wx + M[v + 5] * wy + M[v + 8] * wz, R, rows, edge, n, first); if (kind[mid] === 0) { top = over; tj = wj; continue; }
      if (kind[lj] !== 2 && kind[wj] === 2 && press[wj] >= 1 && seen[wj] !== turn) { kind[wj] = 0; crushed[broken++] = wj; top = l; tj = lj; continue; } // the edge of the continent gives way instead (see push)
      if (kind[lj] === 2) { hit[i] += 1; more[i] += thick[lj] * keep; book[0] += thick[lj] * (1 - keep); gain[i] += 1.5; const key = over < l ? over * most + l : l * most + over; met[key] += 1; } else if (kind[wj] === 2) { gain[i] += 1; more[i] += magma; book[1] += magma; melt[i] += 1; } else arc[i] += 1;
      kind[lj] = 0; top = over; tj = wj;
    }
    if (top >= 0) { own[i] = top; loc[i] = tj; seen[tj] = turn; } else { own[i] = -1; gaps[holes++] = i; }
  } crushed[broken] = -1; return holes;
}
// like: 0, or the only kind of crust that may take it; then a place keeps what it can't hand on, so that no crust gets lost
export function belt(a /*F**/, old /*F**/, own /*I*/, nb /*I*/, N /*i*/, kind /*B*/, loc /*I*/, like /*i*/) { // what happens at an edge happens in a belt, not in single cells
  for (let i = 0; i < N; i++) old[i] = a[i]; for (let i = 0; i < N; i++) { const v = old[i]; if (v === 0) continue; if (!like) a[i] -= v * 0.6; for (let q = i * 8; q < i * 8 + 8; q++) { const j = nb[q]; if (own[j] !== own[i]) continue; if (!like) a[j] += v * 0.075; else if (kind[loc[j]] === like) { a[j] += v * 0.075; a[i] -= v * 0.075; } } }
}
// One step in the life of the crust, and what it will remember of it. loc: where each place's crust lies in the arrays of its plate
export function age(N /*i*/, P /*F*/, nb /*I*/, own /*I*/, loc /*I*/, step, terrane, more /*F*/, gain /*F*/, arcs /*F*/, melt /*F*/, hit /*F*/, kind /*B**/, thick /*F**/, fresh /*F**/, volc /*F**/, fold /*F**/, grew /*F**/, stretch /*F**/, old /*F**/, arc /*F**/, clash /*F**/, magma, pile, book /*D**/, wears /*i*/) {
  for (let i = 0; i < N; i++) {
    if (own[i] < 0) continue; const j = loc[i]; grew[j] *= 0.5; // km in a million years, mostly of this step and the last
    if (kind[j] === 2) {
      thick[j] += more[i]; grew[j] += 0.5 * more[i] / step; fresh[j] += gain[i]; fold[j] += gain[i]; arc[j] += melt[i]; clash[j] += hit[i]; if (gain[i] > 0.4) { old[j] *= 0.8; stretch[j] = 0; }
    } else if (arcs[i] > 0.05) { volc[j] += arcs[i] * 1500 * Math.max(0.0, 1 - volc[j] / pile); fresh[j] += arcs[i] * 0.6; thick[j] += arcs[i] * magma; grew[j] += 0.5 * arcs[i] * magma / step; if (thick[j] > terrane) { kind[j] = 2; arc[j] += 2; book[2] += thick[j]; } }
    fresh[j] *= 0.8; volc[j] *= 0.955; if (wears && kind[j] === 2 && thick[j] > 42) { const e = (thick[j] - 42) * 0.0056 * step; thick[j] -= e; book[3] += e; } // rivers wear high land down: 180 My for a root. Both calibrated on the heights of the Earth's land
  }
}
// laid: the part of it that lifts the ground, by 0.27 m per m (1 - 2400 / 3300, densities of sediment, chosen, and mantle); it fills up to 100 m, as high as the sea stood for long times in the last 100 My (100 +- 50 m, Miller et al. 2005, abstract only).
// What lies on the old rock: sediment, in m. It gathers on low ground and in shallow seas and is worn off high ground; where it is gone, the old rock shows, and a cover below 0 says how much of that is gone too.
// The height follows from the thickness of the crust: level km float at the sea, each km more lifts it by 142 m (see lay). Nothing here presses the crust down, and what is worn off in one place is not what gathers in another
export function bury(N /*i*/, P /*F*/, nb /*I*/, own /*I*/, loc /*I*/, step, level, damp /*F*/, sunny /*F*/, gain /*F*/, kind /*B*/, thick /*F*/, fresh /*F*/, torn /*F*/, isle /*F**/, cover /*F**/, reef /*F**/, peat /*F**/, salt /*F**/, ooze /*F**/, laid /*F**/) {
  for (let i = 0; i < N; i++) {
    if (own[i] < 0) continue; const j = loc[i]; if (kind[j] !== 2) { isle[j] = 1; cover[j] = 0; reef[j] = 0; laid[j] = 0; continue; } const h = (thick[j] - level) * 142 + 0.27 * laid[j];
    if (h > 200) { cover[j] = Math.max(-20000, cover[j] - step * 0.0056 * h); laid[j] = Math.max(0, laid[j] - step * 0.0056 * h); continue; } if (gain[i] > 0.6) continue; // as fast as rivers wear down thick crust (see age): 180 My, calibrated. 2.8 m in a million years at 500 m; bare rock loses 5 (median, Portenga & Bierman 2011)
    let near = 0.0; for (let q = i * 8; q < i * 8 + 8; q++) if (own[nb[q]] >= 0) near = Math.max(near, fresh[loc[nb[q]]]); const sink = Math.min(1, 0.15 + near * 0.8 + torn[j] * 0.5); // by a young range or in a rift the ground sinks and keeps what falls on it. The shares are calibrated
    const more = step * 60 * sink; cover[j] = Math.max(0, cover[j]) + more; laid[j] += Math.max(0, Math.min(more, (100 - h) / 0.27)); if (h < 0 && Math.abs(P[i * 3 + 1]) < 0.64) reef[j] += more; // m. Quiet platforms 9 m in a million years (7 in the Sahara's basins, 5 to 50 where they sink, Perron et al. 2018), at most 60: basins by mountains fill with 90 to 845 (Vinyoles et al. 2021), but are narrower than a cell. Reefs up to 40 degrees
    if (h > -100) peat[j] += step * damp[i] * sink; if (h < 70) { salt[j] += step * sunny[i] * (0.1 + 0.9 * Math.min(1, torn[j])) * sink; ooze[j] += step * (Math.abs(P[i * 3 + 1]) < 0.707 ? 1 : 0.35) * (0.3 + 0.7 * sink); } // swamps by the sea; seas that dry up; mud rich in life
  }
}
// Crust thicker than most is too warm and soft below to hold itself up and flows out under its surroundings (Clark & Royden 2000)
export function sag(N /*i*/, nb /*I*/, own /*I*/, loc /*I*/, kind /*B*/, thick /*F**/, grew /*F**/, most, step, last /*i*/, book /*D**/) /*i*/ { // what finds no room breaks off and sinks
  let done = 0;
  for (let i = 0; i < N; i++) {
    const j = loc[i]; if (own[i] < 0 || kind[j] !== 2 || thick[j] <= most + 0.5) continue; done++; const t = thick[j]; let m = 0; if (!last) for (let q = i * 8; q < i * 8 + 8; q++) { const a = nb[q]; if (own[a] === own[i] && kind[loc[a]] === 2 && thick[loc[a]] < t) m++; }
    const e = t - most, g = 0.5 * e / step; thick[j] -= e; grew[j] = Math.max(0.0, grew[j] - g); let left = e; if (m > 0) for (let q = i * 8; q < i * 8 + 8; q++) { const a = nb[q], b = loc[a]; if (own[a] === own[i] && kind[b] === 2 && thick[b] < t && b !== j) { thick[b] += e / m; grew[b] += g / m; left -= e / m; } } book[0] += left;
  } return done;
}
// Two places can show the same cell. What happened at the second counts at the first, and only that one is left in to
export function once(N /*i*/, own /*I*/, loc /*I*/, at /*I**/, to /*I**/, more /*F**/, gain /*F**/, arcs /*F**/, melt /*F**/, hit /*F**/) {
  for (let i = 0; i < N; i++) if (own[i] >= 0) at[loc[i]] = -1;
  for (let i = 0; i < N; i++) {
    to[i] = own[i]; if (own[i] < 0) continue; const j = loc[i], k = at[j]; if (k < 0) { at[j] = i; continue; } to[i] = -1;
    more[k] += more[i]; more[i] = 0; arcs[k] += arcs[i]; arcs[i] = 0; gain[k] = Math.max(gain[k], gain[i]); melt[k] = Math.max(melt[k], melt[i]); hit[k] = Math.max(hit[k], hit[i]);
  }
}
export function near(N /*i*/, P /*F*/, m /*i*/, Q /*D*/, zone /*I**/) { // which of m places is nearest to each cell. They come by latitude, and none is further than 0.14 from the next one
  const far = (m * 0.07 + 2) | 0; for (let i = 0; i < N; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], at = ((1 - y) * 0.5 * m) | 0, to = Math.min(m, at + far); let best = -2.0, k = 0; for (let a = Math.max(0, at - far); a < to; a++) { const c = x * Q[a * 3] + y * Q[a * 3 + 1] + z * Q[a * 3 + 2]; if (c > best) { best = c; k = a; } } zone[i] = k; }
}
// How the upper mantle flows, m/s, at each of m places: toward the slabs that sink below, while it rises evenly everywhere else, so that as much comes up as goes down (flow of a sheet on a sphere from its sinks)
export function stir(m /*i*/, close /*F*/, Q /*D*/, cold /*D*/, much, flow /*D**/) { // close: 1 / (1 - cosine between two places)
  for (let a = 0; a < m; a++) {
    const x = Q[a * 3], y = Q[a * 3 + 1], z = Q[a * 3 + 2], o = a * m; let u = 0.0, v = 0.0, w = 0.0; for (let b = 0; b < m; b++) { const f = cold[b] * close[o + b]; u += f * Q[b * 3]; v += f * Q[b * 3 + 1]; w += f * Q[b * 3 + 2]; }
    const up = u * x + v * y + w * z; flow[a * 3] = (u - up * x) * much; flow[a * 3 + 1] = (v - up * y) * much; flow[a * 3 + 2] = (w - up * z) * much; // only what runs along the sphere
  }
}
export function fallen(N /*i*/, zone /*I*/, arc /*F*/, melt /*F*/, size, cold /*D**/) { for (let i = 0; i < N; i++) cold[zone[i]] += (arc[i] + melt[i]) * size; }
// Gaps between the plates. mark: 1 a gap, 2 looked at, 3 continent on all sides that tears. Fields of stuff (see FLOATS in plates.js), most * N numbers each: 0 thick, 1 born, 6 stretch, 7 since
export function underAt(p /*i*/, x, y, z, N /*i*/, M /*D*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/) /*i*/ { const m = p * 9; return p * N + cellAt(M[m] * x + M[m + 3] * y + M[m + 6] * z, M[m + 1] * x + M[m + 4] * y + M[m + 7] * z, M[m + 2] * x + M[m + 5] * y + M[m + 8] * z, R, rows, edge, n, first); } // the cell of plate p at a place
export function alone(p /*i*/, j /*i*/, N /*i*/, P /*F*/, kind /*B*/, M /*D*/, C /*D*/, on /*I*/, count /*i*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/) /*i*/ { // no other plate covers the middle of cell j of plate p
  const k = (j - p * N) * 3, m = p * 9, a = P[k], b = P[k + 1], c = P[k + 2], x = M[m] * a + M[m + 1] * b + M[m + 2] * c, y = M[m + 3] * a + M[m + 4] * b + M[m + 5] * c, z = M[m + 6] * a + M[m + 7] * b + M[m + 8] * c;
  for (let q = 0; q < count; q++) { const o = on[q]; if (o === p || C[o * 4] * x + C[o * 4 + 1] * y + C[o * 4 + 2] * z < C[o * 4 + 3]) continue; if (kind[underAt(o, x, y, z, N, M, R, rows, edge, n, first)]) return 0; } return 1;
}
export function darn(N /*i*/, P /*F*/, nb /*I*/, own /*I**/, loc /*I**/, kind /*B**/, stuff /*F**/, fields /*i*/, most /*i*/, M /*D*/, C /*D*/, on /*I*/, count /*i*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, gaps /*I**/, holes /*i*/, now, tears, floor, salt /*i*/, rest /*I**/, mark /*I**/, pick /*I**/) {
  const F = N * most; let m = 0; for (let c = 0; c < holes; c++) mark[gaps[c]] = 1;
  for (let c = 0; c < holes; c++) { // gaps with the same plate all around are no rift. They take the crust beside them; on a continent the neighbors give up as much
    if (mark[gaps[c]] !== 1) continue; let len = 1, one = -1, many = 0; const at = m; rest[at] = gaps[c]; mark[gaps[c]] = 2;
    for (let q = 0; q < len; q++) for (let e = 0; e < 8; e++) { const b = nb[rest[at + q] * 8 + e]; if (own[b] >= 0) { if (one < 0) one = own[b]; else if (one !== own[b]) many = 1; } else if (mark[b] === 1) { mark[b] = 2; rest[at + len] = b; len++; } }
    if (many || one < 0) { m += len; continue; }
    while (len > 0) {
      let wait = 0; for (let q = 0; q < len; q++) {
        const i = rest[at + q], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let from = -1, near = 0, sum = 0.0; for (let e = 0; e < 8; e++) { const a = nb[i * 8 + e]; if (own[a] === one && (from < 0 || kind[loc[a]] < kind[from])) from = loc[a]; } if (from < 0) { rest[at + wait] = i; wait++; continue; }
        const j = underAt(one, x, y, z, N, M, R, rows, edge, n, first); if (kind[j] === 0) { kind[j] = kind[from]; for (let f = 0; f < fields; f++) stuff[f * F + j] = stuff[f * F + from]; if (kind[j] === 2) {
          for (let e = 0; e < 8; e++) { const a = nb[i * 8 + e]; let twice = own[a] === one ? 0 : 1; for (let g = 0; g < e; g++) if (own[nb[i * 8 + g]] === one && loc[nb[i * 8 + g]] === loc[a]) twice = 1; pick[e] = twice ? -1 : loc[a]; if (!twice) near++; }
          for (let e = 0; e < 8; e++) if (pick[e] >= 0) { const give = stuff[pick[e]] / (near + 1); stuff[pick[e]] -= give; sum += give; } stuff[j] = sum; } }
        own[i] = one; loc[i] = j;
      } if (wait === len) break; len = wait;
    }
  }
  for (let c = 0; c < holes; c++) mark[gaps[c]] = 0;
  for (let c = 0; c < m; c++) { const i = rest[c]; let all = 1; for (let e = 0; e < 8; e++) { const a = nb[i * 8 + e]; if (own[a] >= 0 && (kind[loc[a]] !== 2 || stuff[loc[a]] <= tears)) all = 0; } gaps[c] = i; if (all) mark[i] = 3; } const torn = m; for (let c = 0; c < m; c++) rest[c] = gaps[c];
  for (let turn = 0; m > 0 && turn < 40; turn++) { // where plates have parted
    for (let c = 0; c < m; c++) { // the plate that gets a gap: the one with most of the cells around it, so that ridges stay smooth, if no other plate covers the middle of its cell there (+ N in pick); else the gap is one of the grids and not of the plates
      const i = rest[c], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let got = -1, some = -1, tried = -1, least = 999; pick[c] = -1;
      while (got < 0) { let b1 = -1, n1 = 0; for (let e = 0; e < 8; e++) { const a = nb[i * 8 + e], o = own[a]; if (o < 0) continue; let k = 0, old = 0; for (let g = 0; g < 8; g++) if (own[nb[i * 8 + g]] === o) { if (g < e) old = 1; k += 16; } if (old) continue; k += (hash(i, o, salt) * 15.0) | 0; if (k < least && k > n1) { n1 = k; b1 = a; } } // chance decides between plates with as many
        if (b1 < 0) break; if (some < 0) some = b1; least = n1; tried = own[b1]; const j = underAt(tried, x, y, z, N, M, R, rows, edge, n, first); if (kind[j] || alone(tried, j, N, P, kind, M, C, on, count, R, rows, edge, n, first)) got = b1; }
      if (got >= 0) pick[c] = got + N; else pick[c] = some;
    }
    let wait = 0; for (let c = 0; c < m; c++) {
      const i = rest[c]; let a = pick[c]; if (a < 0) { rest[wait] = i; wait++; continue; } const free = a >= N; if (free) a -= N; const p = own[a], from = loc[a]; own[i] = p; if (!free) { loc[i] = from; continue; } const j = underAt(p, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N, M, R, rows, edge, n, first); loc[i] = j; if (kind[j]) continue;
      // between two continents the crust stretches first, before it breaks: one cell of it becomes two, thinned evenly from all to nothing, so 3/4 and 1/4 of it is left in them. Else new ocean floor
      if (mark[i] === 3 && stuff[from] > tears) { kind[j] = kind[from]; for (let f = 0; f < fields; f++) stuff[f * F + j] = stuff[f * F + from]; const was = Math.max(1, stuff[6 * F + from]); stuff[j] *= 0.25; stuff[from] *= 0.75; stuff[6 * F + j] = was * 4; stuff[6 * F + from] = (was * 4) / 3; stuff[7 * F + j] = now; stuff[7 * F + from] = now; }
      else { kind[j] = 1; for (let f = 0; f < fields; f++) stuff[f * F + j] = 0; stuff[F + j] = now; stuff[j] = floor; }
    } if (wait === m) break; m = wait;
  }
  for (let c = 0; c < torn; c++) mark[gaps[c]] = 0;
}
// What pushes and pulls on each plate. out: nine numbers for each, how hard it is to turn (xx, xy, xz, yy, yz, zz) and the turning force; spin: how it turns now (radians a second);
// len: the length of an edge between two cells, cell: the area of one, in m; the forces in N for a meter of edge
export function push(N /*i*/, P /*F*/, nb /*I*/, own /*I*/, loc /*I*/, kind /*B*/, born /*F*/, age /*F*/, rooted, most /*i*/, dive /*B*/, older /*D**/, press /*F**/, yields, rub /*D**/, pull /*F**/, ring /*i*/, sunk /*D*/, went /*D**/, times /*D**/, resist, zone /*I*/, flow /*D*/, spin /*D*/, out /*D**/, now, len, cell, slab, ridge, drag, keel, clash) {
  const R = 6371000.0; for (let i = 0; i < N; i++) {
    const p = own[i]; if (p < 0) continue; const o = p * 9, s = p * 3, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], li = loc[i], c = kind[li] === 2, root = c && age[li] > rooted ? keel : 1.0; let stiff = root * drag * cell; // the mantle holds it back, more so below the deep roots of old continents
    pull[i * 3] = 0; pull[i * 3 + 1] = 0; pull[i * 3 + 2] = 0; const ux = (spin[s + 1] * z - spin[s + 2] * y) * R, uy = (spin[s + 2] * x - spin[s] * z) * R, uz = (spin[s] * y - spin[s + 1] * x) * R;
    for (let q = 0; q < 8; q += 2) {
      const j = nb[i * 8 + q], k = own[j]; if (j === i || k === p || k < 0) continue; const a = k * 3, X = P[j * 3], Y = P[j * 3 + 1], Z = P[j * 3 + 2], dx = X - x, dy = Y - y, dz = Z - z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const vx = (spin[a + 1] * z - spin[a + 2] * y) * R, vy = (spin[a + 2] * x - spin[a] * z) * R, vz = (spin[a] * y - spin[a + 1] * x) * R; let away = ((vx - ux) * dx + (vy - uy) * dy + (vz - uz) * dz)/ l, lj = loc[j], C = kind[lj] === 2; let F = 0.0; if (ring && c !== C) away = -0.00000000001; // at the start all coasts are trenches
      if (c && C && p < k) { rub[p * most + k] += 1; rub[k * most + p] += Math.sqrt((vx - ux) * (vx - ux) + (vy - uy) * (vy - uy) + (vz - uz) * (vz - uz)); }
      if (away > 0.00000000003) F = -ridge; else if (away < 0) {
        if (c && C) { const f = clash * len; pull[i * 3] += f * (vx - ux); pull[i * 3 + 1] += f * (vy - uy); pull[i * 3 + 2] += f * (vz - uz); }
        if (c && C) { const g = clash * len; stiff += g; out[o + 6] += g * (y * vz - z * vy); out[o + 7] += g * (z * vx - x * vz); out[o + 8] += g * (x * vy - y * vx); continue; } // two continents hold each other fast
        const ai = clamp(now - born[li], 0, 80), sinks = c !== C ? !c : dive[p * most + k] === 1 || (dive[k * most + p] === 0 && born[li] < born[lj]); if (!c && !C) { older[p * most + k] += born[lj] - born[li] + 0.001; } const s2 = sinks ? p * most + k : k * most + p, far = sunk[s2]; if (sinks) { went[s2] -= away; times[s2] += 1; }
        // a young slab has to be bent and forced down; it pulls once 130 km of it are below, and the more the longer it gets, down to the lower mantle at 660 km
        if (far < 130) { const g = resist * len / Math.max(0.0000000001, -away); stiff += g; out[o + 6] += g * (y * vz - z * vy); out[o + 7] += g * (z * vx - x * vz); out[o + 8] += g * (x * vy - y * vx); pull[i * 3] += g * (vx - ux); pull[i * 3 + 1] += g * (vy - uy); pull[i * 3 + 2] += g * (vz - uz); continue; }
        if (c && !C) press[li] += Math.max(0.0, ux * dx + uy * dy + uz * dz) / l * yields * len / cell; F = sinks ? slab * Math.sqrt(ai / 80) * Math.min(1, (far - 130) / 530) : 0.0;
      }
      F *= len / l; out[o + 6] += F * (y * dz - z * dy); out[o + 7] += F * (z * dx - x * dz); out[o + 8] += F * (x * dy - y * dx); pull[i * 3] += F * dx; pull[i * 3 + 1] += F * dy; pull[i * 3 + 2] += F * dz;
    }
    const hold = root * drag * cell, f = zone[i] * 3, mx = flow[f], my = flow[f + 1], mz = flow[f + 2]; out[o + 6] += hold * (y * mz - z * my); out[o + 7] += hold * (z * mx - x * mz); out[o + 8] += hold * (x * my - y * mx); // the mantle flows, and takes along what lies on it
    pull[i * 3] += hold * (mx - ux); pull[i * 3 + 1] += hold * (my - uy); pull[i * 3 + 2] += hold * (mz - uz); // N on this cell, with the drag below it
    out[o] += stiff * (1 - x * x); out[o + 1] -= stiff * x * y; out[o + 2] -= stiff * x * z; out[o + 3] += stiff * (1 - y * y); out[o + 4] -= stiff * y * z; out[o + 5] += stiff * (1 - z * z);
  }
}
// Of 60 straight cuts through the continent of plate p, the one along which its halves would part fastest. Out: how fast (mm a year, 0: none tears), the cut's normal and how far it lies from the middle. list: to work in, 8 for each cell of the plate: its place, how the forces there turn it, how hard the mantle holds it, 1 on a continent
export function tear(N /*i*/, P /*F*/, pull /*F*/, own /*I*/, loc /*I*/, kind /*B*/, age /*F*/, p /*i*/, rooted, keel, cell, held, strength, list /*F**/, out /*D**/) {
  let m = 0, a = 0.0, b = 0.0, c = 0.0; for (let i = 0; i < N; i++) if (own[i] === p) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], u = pull[i * 3], v = pull[i * 3 + 1], w = pull[i * 3 + 2], j = loc[i]; list[m] = x; list[m + 1] = y; list[m + 2] = z; list[m + 3] = y * w - z * v; list[m + 4] = z * u - x * w; list[m + 5] = x * v - y * u; list[m + 6] = 1; list[m + 7] = 0; if (kind[j] === 2) { a += x; b += y; c += z; list[m + 7] = 1; if (age[j] > rooted) list[m + 6] = keel; } m += 8; }
  out[0] = 0; const l = Math.sqrt(a * a + b * b + c * c); if (!(l > 0)) return; a /= l; b /= l; c /= l; let ax = -c, ay = 0.0, az = a; if (Math.abs(b) >= 0.9) { ax = 0; ay = c; az = -b; } const s = Math.sqrt(ax * ax + ay * ay + az * az); ax /= s; ay /= s; az /= s; const bx = b * az - c * ay, by = c * ax - a * az, bz = a * ay - b * ax;
  for (let k = 0; k < 12; k++) {
    const u = Math.cos((k * Math.PI) / 12), v = Math.sin((k * Math.PI) / 12), nx = (u * ax + v * bx) / 0.15, ny = (u * ay + v * by) / 0.15, nz = (u * az + v * bz) / 0.15, hx = b * nz - c * ny, hy = c * nx - a * nz, hz = a * ny - b * nx, wide = cell / 0.3; for (let q = 8; q < 32; q++) out[q] = 0;
    for (let q = 0; q < m; q += 8) { // in six strips between the five cuts of this direction: 8 force, 14 hold, 20 continent; 26 length of each cut
      const x = list[q], y = list[q + 1], z = list[q + 2], e = x * nx + y * ny + z * nz + 2.0; let g = 0; if (e > 0) { g = (e | 0) + 1; if (g > 5) g = 5; } const r = (e + 0.5) | 0;
      out[8 + g] += list[q + 3] * hx + list[q + 4] * hy + list[q + 5] * hz; out[14 + g] += list[q + 6]; out[20 + g] += list[q + 7]; if (r < 5 && e > -wide && Math.abs(e - r) < wide) out[26 + r] += Math.max(0, x * a + y * b + z * c);
    }
    for (let r = 0; r < 5; r++) { let force = 0.0, other = 0.0, hold = 0.0, back = 0.0, land = 0.0, far = 0.0; for (let g = 0; g < 6; g++) if (g > r) { force += out[8 + g] * 0.15; hold += out[14 + g]; land += out[20 + g]; } else { other -= out[8 + g] * 0.15; back += out[14 + g]; far += out[20 + g]; }
      if (Math.min(land, far) <= N * 0.01 || Math.min(force, other) / (out[26 + r] * cell * 6371000.0) <= strength) continue; const fast = (Math.max(0, force) / hold + Math.max(0, other) / back) / held * 31560000000.0; if (fast > out[0]) { out[0] = fast; out[1] = nx * 0.15; out[2] = ny * 0.15; out[3] = nz * 0.15; out[4] = r * 0.15 - 0.3; } }
  }
}
export function extent(N /*i*/, P /*F*/, kind /*B*/, o /*i*/, out /*D**/) { // the middle and the reach of a plate
  let a = 0.0, b = 0.0, c = 0.0, n = 0, land = 0; for (let j = 0; j < N; j++) if (kind[o + j]) { a += P[j * 3]; b += P[j * 3 + 1]; c += P[j * 3 + 2]; n++; if (kind[o + j] === 2) land++; } const l0 = Math.sqrt(a * a + b * b + c * c), l = l0 > 0 ? l0 : 1; a /= l; b /= l; c /= l; let d = 1.0; for (let j = 0; j < N; j++) if (kind[o + j]) d = Math.min(d, a * P[j * 3] + b * P[j * 3 + 1] + c * P[j * 3 + 2]); out[0] = a; out[1] = b; out[2] = c; out[3] = d; out[4] = n; out[5] = land;
}

/* ---------- from plates to land ---------- */

// How deep sea floor lies that is t million years old, in m, without the mud on it. Plate model of Richards et al. 2018: this curve keeps within 30 m of their table
export function floorAt(t) /*f*/ { return t < 20 ? 2500 + 180 * Math.pow(t, 0.682) : 6280 - 3412 * Math.exp(-t / 56.3); }
// Crust floats on the mantle. 142.4 m: how far 1 km more of it lifts the land, 1000 * (1 - 2830 / 3300), crust (Christensen & Mooney 1995) and mantle in kg/m3.
// 1.454: see drown. 34 km of crust float at the level of the sea: from the 36 km and the mean height of the Earth's continents, the drowned parts counted (Cogley 1984).

export function lay(w /*i*/, h /*i*/, cx /*F*/, sx /*F*/, lat /*F*/, wx /*F*/, wy /*F*/, wz /*F*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, kind /*B*/, thick /*F*/, fresh0 /*F*/, volc0 /*F*/, fold0 /*F*/, grew /*F*/, volc /*F**/, fresh /*F**/, fold /*F**/, rate /*F**/, deep /*F**/, cont /*B**/, from /*I**/) {
  for (let y = 0; y < h; y++) { const cy = Math.cos(lat[y]), Y = Math.sin(lat[y]); for (let x = 0; x < w; x++) {
    const i = y * w + x, a = cy * cx[x] + wx[i], b = Y + wy[i], d = cy * sx[x] + wz[i], l = Math.sqrt(a * a + b * b + d * d), j = cellAt(a / l, b / l, d / l, R, rows, edge, n, first); from[i] = j; volc[i] = volc0[j]; deep[i] = thick[j]; rate[i] = grew[j] * 142.4;
    if (kind[j] === 2) { fresh[i] = fresh0[j]; fold[i] = fold0[j]; cont[i] = 1; } else { fresh[i] = 0; fold[i] = 0; cont[i] = 0; }
  } }
}
// A continent's crust gets thinner and thicker evenly and not in steps from one of the plates' cells to the next. a: it, already blurred (times b: where there is continent, blurred); each cell keeps its crust
export function share(n /*i*/, N /*i*/, w /*i*/, lat /*F*/, from /*I*/, cont /*B*/, thick /*F*/, a /*F**/, b /*F*/, sum /*D**/, much /*D**/) {
  for (let i = 0; i < n; i++) a[i] = cont[i] ? a[i] / Math.max(0.001, b[i]) : thick[i];
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < N; j++) { sum[j] = 0; much[j] = 0; }
    for (let i = 0; i < n; i++) if (cont[i]) { const c = Math.cos(lat[(i / w) | 0]), j = from[i]; sum[j] += c * (thick[i] - a[i]); much[j] += c; }
    for (let i = 0; i < n; i++) if (cont[i]) a[i] = Math.max(2.0, a[i] + sum[from[i]] / much[from[i]]);
  }
}
// Height of the crust in m, as if the sea stood where the Earth's does and bore down on what is below it. Continent: by its thickness, and where it was torn the mantle below is still hot and cools (McKenzie 1978).
// 2200 m: his 3.2 km under the sea over 1.454; 62.8 My: how fast it cools (his equations 10 to 12). The other 2200: how much deeper a trench lies than the floor beside it, kept from before (calibrated)
export function settle(n /*i*/, from /*I*/, cont /*B*/, thick /*F*/, years /*F*/, trench /*B*/, stretch /*F*/, since /*F*/, laid /*F*/, base /*F**/) {
  for (let i = 0; i < n; i++) {
    const j = from[i]; if (cont[i] === 0) { base[i] = (thick[i] - 7.1) * 142.4 * 1.454 - floorAt(years[j]) - (trench[j] ? 2200 : 0); continue; }
    const B = stretch[j]; let e = (thick[i] - 34) * 142.4 + 0.27 * laid[j]; if (B > 1) e += 2200 * (B / Math.PI) * Math.sin(Math.PI / B) * Math.exp(since[j] / 62.8); base[i] = e < 0 ? e * 1.454 : e;
  }
}
// Heights as the crust floats today, before rivers touch it, as if the sea were air (see drown), and what the ground is made of: it follows from what happened to it. Rocks: 1 granite, 2 slate, 3 sandstone, 4 limestone, 5 shale and coal, 6 basalt (above hot spots and below the sea), 7 andesite and ash (above sunken sea floor), 9 gneiss. cover, reef: see bury; arcs: how much sea floor sank below
export function bedrock(n /*i*/, base /*F*/, volc /*F*/, fresh /*F*/, fold /*F*/, cont /*B*/, small /*F*/, big /*F*/, ridge /*F*/, fa /*F*/, fe /*F*/, hardness /*F*/, yields /*F*/, iso /*F**/, hard /*F**/, soft /*F**/, rock /*B**/, cover /*F*/, reef /*F*/, arcs /*F*/) {
  // 300 and 900 m of noise: what thickness does not explain, as crust is lighter here and there and the mantle pushes and pulls. It is chance, 220 m on average; on the Earth the largest swells reach 500 m at the longest waves and 1 km at 1,000 km (Hoggard et al. 2016). Volcanoes sink in by half (Robinson & Eakins 2006)
  // 1.1: how rugged young ranges are, calibrated; 0.67 is the mean of ridge, so that ridges and valleys leave the mean height alone
  for (let i = 0; i < n; i++) {
    const m = small[i], up = smooth(0.15, 1.6, fresh[i]), f = base[i] < 0 ? base[i] / 1.454 : base[i]; iso[i] = f + 300 * m + 900 * big[i] + 0.5 * volc[i]; if (cont[i] === 0 && base[i] < -3000 && volc[i] < 300) { rock[i] = 6; hard[i] = hardness[6]; soft[i] = yields[6]; continue; }
    const a = fa[i], e = fe[i], bent = fold[i]; let k = e > 0.25 - 0.35 * smooth(0, 800, reef[i]) ? 4 : e < -0.08 ? 5 : 3; // limestone where reefs grew for long. These numbers and the next ones are fitted to the shares of the rocks on Earth (Dürr et al. 2005)
    if (cont[i] === 0) k = 6; else if (volc[i] > 900) k = arcs[i] > 0.3 ? 7 : 6; else if (cover[i] + 1200 * a < 0) k = bent > 1.3 + 2.5 * e && bent < 5.5 + 6 * e ? 2 : arcs[i] + 6 * e > 1.1 ? 1 : 9; // no cover left: folded slate, granite that rose above sunken sea floor or by chance, or gneiss
    rock[i] = k; hard[i] = hardness[k]; soft[i] = yields[k] * Math.exp(0.7 * a);
  }
}
export function tally(z /*F*/, w /*i*/, h /*i*/, lat /*F*/, lo, k, bins /*D**/, n /*i*/) /*f*/ { let all = 0.0; for (let y = 0; y < h; y++) { const a = Math.cos(lat[y]); for (let x = 0; x < w; x++) { bins[within(((z[y * w + x] - lo) / k) | 0, 0, n - 1)] += a; all += a; } } return all; }
// The sea over the floating crust: what lies under it bears the water too and floats that much lower. 1.454: 3300 / (3300 - 1030), mantle and sea water in kg/m3
export function drown(z /*F**/, n /*i*/, sea) { for (let i = 0; i < n; i++) { const v = z[i] - sea; z[i] = v < 0 ? v * 1.454 : v; } }
export function highest(a /*F*/, n /*i*/) /*f*/ { let t = 0.0; for (let i = 0; i < n; i++) if (a[i] > t) t = a[i]; return t; }
export function whole(a /*F**/, n /*i*/) { for (let i = 0; i < n; i++) if (a[i] < 1 && a[i] > -1) a[i] = a[i] < 0 ? -1 : 1; }
// The land before it grew: low and uneven, so that rivers find their ways like the branches of a tree. rate: how fast it rises to where the crust floats (z), in m a million years
export function lowLand(z /*F**/, rate /*F**/, lumps /*F*/, n /*i*/, years, s /*i*/) { for (let i = 0; i < n; i++) { const v = z[i]; if (v <= 0) continue; z[i] = Math.max(1, v * clamp(0.3 + 0.6 * lumps[i] + 0.4 * (hash(i, 5, s) - 0.3), 0.05, 1)); rate[i] = (v - z[i]) / years; } }
// On to a finer grid: the crust's own shape there, and what rivers have done to it since was. Some meters of chance (at most 15, and less on low plains, chosen), or rivers would run straight
export function blend(z /*F**/, iso /*F*/, was /*F*/, n /*i*/, s /*i*/) { for (let i = 0; i < n; i++) { const v = iso[i], d = z[i] - was[i]; z[i] = v > 0 ? Math.max(2, v + d + Math.min(30, 0.3 * Math.max(0, v + d)) * (hash(i, 6, s) - 0.5)) : Math.min(-1, v + Math.max(0, d)); } }

/* ---------- warmth ---------- */

export function table(a /*D*/, t) /*f*/ { const x = clamp(t + 90, 0, 298.9), i = x | 0; return a[i] + (a[i + 1] - a[i]) * (x - i); } // one value for each °C from -90 on
// Energy in, out and across for one year in steps of some days: C dT/dt = sun (1 - a) - (A + B T) + div(K grad T) + what the sea brings.
// Implicit, one direction after the other (Beam & Warming's factoring), so that large steps are safe and the end does not hang on them
export function balance(T /*D**/, out /*F**/, kept /*F**/, got /*F**/, year /*F**/, from /*I*/, land /*F*/, high /*F*/, bring /*F*/,  Q /*D*/, hold /*D*/, w /*i*/, h /*i*/, steps /*i*/, last /*i*/, period, A, B, base, air, sea, below, seep, thinly, S /*D**/, U /*D**/, left /*D**/, H /*D**/, K /*D**/, C /*D**/, d /*D**/, e /*D**/, p /*D**/, q /*D**/, ce /*D**/, cs /*D**/, sn /*D**/) {
  const n = w * h, dl = (2 * Math.PI) / w, df = Math.PI / h, dt = period / steps; for (let y = 0; y < h; y++) { const l = (0.5 - (y + 0.5) / h) * Math.PI; cs[y] = Math.cos(l); sn[y] = Math.sin(l); ce[y] = y ? Math.cos((0.5 - y / h) * Math.PI) : 0.0; } ce[h] = 0; for (let i = 0; i < n; i++) left[i] = 0; // left: what a year leaves in a place, W/m2. Zero once the seasons repeat
  for (let s = 0; s < steps; s++) {
    const span = Math.max(1, (steps / 12) | 0), share = 1 / span;
    for (let y = 0; y < h; y++) { const P = 0.5 * (3 * sn[y] * sn[y] - 1); for (let x = 0; x < w; x++) {
      const i = y * w + x, t = T[i], L = land[i], cold = t - high[i], snow = clamp(-cold / 25, 0, 1) * (S[i] / (S[i] + thinly)), ice = clamp((-2 - t) / 13, 0, 1), white = L * mix(0.32 + 0.05 * P, 0.7, snow) + (1 - L) * mix(0.289 + 0.08 * P, 0.6, ice);
      const days = dt / 86400; S[i] = cold < 0 ? Math.min(300, S[i] + (days * 0.6 * 1.2 * depth(cold) * hydro(cold)) / 8.5) : Math.max(0, S[i] - days * 4 * cold); // snow on the ground, mm of water. Cold air holds little, so little can fall: air 60% full, renewed every 8.5 days (van der Ent & Tuinenburg 2017). 4 mm melt a day and degree
      C[i] = air + L * mix(1870000, 1520000, snow) + (1 - L) * mix(sea, 4830000, ice); H[i] = base * (t + 1992 * table(hold, t)); K[i] = base * (1 + 1992 * (table(hold, t + 0.5) - table(hold, t - 0.5))); const sun = Q[s * h + y] * (1 - white); d[i] = sun - A - B * t + bring[i]; if (last) for (let m = 0; m < 4; m++) if ((s - from[m] + steps) % steps < span) got[m * n + i] += sun * share;
    } }
    for (let y = 0; y < h; y++) { const kx = 1 / (dl * dl * cs[y] * cs[y]), ky = ce[y + 1] / (df * df); for (let x = 0; x < w; x++) {
      const i = y * w + x, r = y * w + (x + 1 === w ? 0 : x + 1), F = (H[r] - H[i]) * kx; d[i] += F; d[r] -= F;
      if (y + 1 < h) { const G = (H[i + w] - H[i]) * ky; d[i] += G / cs[y]; d[i + w] -= G / cs[y + 1]; }
    } }
    for (let y = 0; y < h; y++) { // around the planet: a closed chain (Sherman & Morrison)
      const o = y * w, kx = 1 / (dl * dl * cs[y] * cs[y]); let b0 = 0.0, first = 0.0, wrap = 0.0;
      for (let x = 0; x < w; x++) { const i = o + x, c = dt / C[i], a = -c * K[o + (x ? x - 1 : w - 1)] * kx, z = -c * K[o + (x + 1 === w ? 0 : x + 1)] * kx; let b = 1 + c * (B + 2 * K[i] * kx); if (x === 0) { b0 = b; first = a; b = b + b0; } if (x === w - 1) { wrap = z; b += (first * z) / b0; }
        const g = x ? 1 / (b - a * e[x - 1]) : 1 / b; e[x] = z * g; p[x] = (c * d[i] - (x ? a * p[x - 1] : 0)) * g; q[x] = ((x === 0 ? -b0 : x === w - 1 ? wrap : 0) - (x ? a * q[x - 1] : 0)) * g; }
      for (let x = w - 2; x >= 0; x--) { p[x] -= e[x] * p[x + 1]; q[x] -= e[x] * q[x + 1]; }
      const g = (p[0] - (first * p[w - 1]) / b0) / (1 + q[0] - (first * q[w - 1]) / b0); for (let x = 0; x < w; x++) d[o + x] = p[x] - g * q[x];
    }
    for (let y = 0; y < h; y++) { const up = ce[y], dn = ce[y + 1]; for (let x = 0; x < w; x++) { const i = y * w + x, c = dt / (C[i] * df * df * cs[y]), a = y ? -c * K[i - w] * up : 0.0, z = y + 1 < h ? -c * K[i + w] * dn : 0.0, g = 1 / (1 + c * K[i] * (up + dn) - (y ? a * e[i - w] : 0)); e[i] = z * g; d[i] = (d[i] - (y ? a * d[i - w] : 0)) * g; } }
    for (let i = n - 1; i >= 0; i--) { if (i < n - w) d[i] -= e[i] * d[i + w]; const t0 = T[i], open = below * (1 - land[i]), c = C[i]; T[i] += d[i]; let down = 0.0;
      if (open > 0) { const m = (c * open) / (c + open), gap = T[i] - U[i]; down = clamp((t0 + 15) / 13, 0, 1) * m * gap * (gap < 0 ? 1.0 : 1 - Math.exp((-dt * seep * (1 - land[i])) / m)); T[i] -= down / c; U[i] += down / open; } left[i] += ((c - air) * (T[i] - t0) + down) / period; // the sea's top layer over its store: a colder top sinks and stirs both, a warmer one floats and leaks little. Ice keeps them apart
      if (last) { for (let m = 0; m < 4; m++) if ((s - from[m] + steps) % steps < span) { out[m * n + i] += T[i] * share; kept[m * n + i] += (((c - air) * (T[i] - t0) + down) / dt) * share; } year[i] += T[i] / steps; } }
  }
}

/* ---------- air ---------- */

export function hydro(T) /*f*/ { const t = clamp(T, -60, 45); return 0.003767 * Math.exp((17.27 * t) / (t + 237.3)); } // water in full air at the ground, kg/kg (Tetens' formula at 1,010 hPa)
export function depth(T) /*f*/ { const t = clamp(T, -25, 45); return 1707 + 30.5 * t + 0.56 * t * t; } // m, water in a column as full as it can be, over that at the ground: worked out along the moist adiabat (column.mjs). Warm air is full much higher up
export function patch(T /*F**/, w /*i*/, h /*i*/, land /*F*/, coarse /*F*/, gap /*D*/) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; T[i] += (land[i] - coarse[i]) * gap[y]; } } // coasts sharper than the energy balance sees them
export function press(P /*F**/, up /*F**/, T /*F*/, w /*i*/, h /*i*/, base /*D*/, low /*F*/, heavy, above) { for (let y = 0; y < h; y++) { let t = 0.0; for (let x = 0; x < w; x++) t += T[y * w + x]; t /= w; for (let x = 0; x < w; x++) { const i = y * w + x; P[i] = base[y] + low[i] - heavy * (T[i] - t); up[i] = P[i] + above * T[i]; } } }
export function blowing(u /*F**/, v /*F**/, P /*F*/, drag, across, most, w /*i*/, h /*i*/, dy, dx /*F*/, lat /*F*/, spin, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { // pressure falls: air follows, bent by the spin, held by the ground. across: how much of what runs straight into the low counts
  for (let y = 0; y < h; y++) { const f = 2 * spin * Math.sin(lat[y]), q = drag * drag + f * f; for (let x = 0; x < w; x++) { const i = y * w + x, px = ((P[i + R[x]] - P[i + L[x]]) * 100) / (dx[y] * 2) / 1.2, py = ((P[i + U[y]] - P[i + D[y]]) * 100) / (dy * 2) / 1.2, a = (-drag * across * px - f * py) / q, b = (-drag * across * py + f * px) / q, m = Math.sqrt(a * a + b * b), k = m > most ? most / m : 1; u[i] = a * k; v[i] = b * k; } }
}
// Where the air over a place gains more energy than it sends out, it rises, and the surplus leaves aloft: the low below it draws in air, bent by the spin and held by the ground as in "blowing" (a steady answer to heat after Gill 1980, with the energy of moist air in place of rain: Neelin & Held 1987).
// div((rise r/q + storms) grad s) - (rise f/q)' ds/dx = -gain, with q = r2 + f2. Worked out wave by wave around the planet, so it is exact. s: how much warmer the air aloft is, K
export function draw(s /*F**/, gain /*F*/, w /*i*/, h /*i*/, rise, drag, spin, storms /*D*/, lose, wave /*D**/, A /*D**/, a /*D**/, b /*D**/, c /*D**/, d /*D**/) {
  const df = Math.PI / h, many = (w / 3) | 0; for (let x = 0; x < w; x++) { wave[x] = Math.cos((2 * Math.PI * x) / w); wave[w + x] = Math.sin((2 * Math.PI * x) / w); } for (let i = 0; i < w * h; i++) s[i] = 0;
  for (let y = 0; y <= h; y++) { const l = (0.5 - y / h) * Math.PI, f = 2 * spin * Math.sin(l); A[y] = y > 0 && y < h ? ((rise * drag) / (drag * drag + f * f) + (storms[y - 1] + storms[y]) / 2) * Math.cos(l) : 0.0; A[h + 1 + y] = (rise * f) / (drag * drag + f * f); }
  for (let k = 0; k <= many; k++) { const part = (k ? 2 : 1) / w; for (let y = 0; y < h; y++) { // real and imaginary part side by side
    const l = (0.5 - (y + 0.5) / h) * Math.PI, cs = Math.cos(l), f = 2 * spin * Math.sin(l), m = (rise * drag) / (drag * drag + f * f) + storms[y], up = A[y] / (df * df * cs), dn = A[y + 1] / (df * df * cs), turn = (-k * (A[h + 1 + y] - A[h + 2 + y])) / (df * cs), hold = up + dn + (m * k * k) / (cs * cs) + lose; let p = 0.0, q = 0.0;
    for (let x = 0; x < w; x++) { const j = (k * x) % w, v = gain[y * w + x] * part; p += v * wave[j]; q -= v * wave[w + j]; }
    let br = hold, bi = -turn; if (y) { br -= up * a[y - 1]; bi -= up * b[y - 1]; p += up * c[y - 1]; q += up * d[y - 1]; } const g = 1 / (br * br + bi * bi); a[y] = dn * br * g; b[y] = -dn * bi * g; c[y] = (p * br + q * bi) * g; d[y] = (q * br - p * bi) * g; }
    for (let y = h - 1; y >= 0; y--) { if (y < h - 1) { const p = c[y + 1], q = d[y + 1]; c[y] += a[y] * p - b[y] * q; d[y] += a[y] * q + b[y] * p; } for (let x = 0; x < w; x++) { const j = (k * x) % w; s[y * w + x] += c[y] * wave[j] - d[y] * wave[w + j]; } } }
}
export function steam(full /*F**/, sun /*F**/, thin /*F**/, T /*F*/, hill /*F*/, net /*F*/, n /*i*/, lapse) { // how much water the air over a cell can hold, mm; how much the sun can dry up, mm/s (Priestley & Taylor)
  for (let i = 0; i < n; i++) { const t = T[i] - hill[i] * lapse, q = hydro(t), b = clamp(t, -60, 45) + 237.3, s = (q * 4098.2) / (b * b); full[i] = Math.max(0.05, 1.2 * depth(t) * q); thin[i] = full[i] / Math.max(0.05, 1.2 * depth(T[i]) * hydro(T[i])); sun[i] = Math.max(0, (((1.26 * s) / (s + 0.000402)) * net[i]) / 2500000); }
}
export function trade(part /*F**/, out /*F**/, u /*F*/, v /*F*/, thin /*F*/, mixes /*D*/, w /*i*/, h /*i*/, dy, dx /*F*/) { // what flows through the sides of each cell, as shares of the water a second: first the wind, upstream, then the storms' mixing. What leaves one cell enters the next
  for (let i = 0; i < w * h; i++) out[i] = 0;
  for (let y = 0; y < h; y++) { const X = mixes[y] / (dx[y] * dx[y]), low = y + 1 < h, mid = low ? (dx[y] + dx[y + 1]) / 2 : 0.0, Y = low ? (((mixes[y] + mixes[y + 1]) / 2) * mid) / (dy * dy) : 0.0; for (let x = 0; x < w; x++) {
    const i = y * w + x, r = y * w + (x + 1 === w ? 0 : x + 1), U = (u[i] + u[r]) / (2 * dx[y]), k = X * Math.min(thin[i], thin[r]), a = Math.max(0, U) + k / thin[i], b = Math.max(0, -U) + k / thin[r]; out[i] += a; part[r * 4] = a; out[r] += b; part[i * 4 + 1] = b;
    if (low) { const j = i + w, V = ((v[i] + v[j]) * mid) / (2 * dy), m = Y * Math.min(thin[i], thin[j]), n = Math.max(0, -V) + m / thin[i], s = Math.max(0, V) + m / thin[j]; out[i] += n / dx[y]; part[j * 4 + 2] = n / dx[y + 1]; out[j] += s / dx[y + 1]; part[i * 4 + 3] = s / dx[y]; } else part[i * 4 + 3] = 0; if (!y) part[i * 4 + 2] = 0;
  } }
}
// The water in the air when as much comes as goes in every cell: in + evaporation = out + rain. Rain grows steeply with how full the air is (Bretherton et al. 2004), land gives back what Budyko's curve says. Cell after cell, back and forth, until no cell is more than close (mm a day) off. Gives the sweeps it took
export function raining(W /*F**/, rain /*F**/, back /*F**/, part /*F*/, out /*F*/, full /*F*/, sun /*F*/, land /*F*/, soil /*F*/, w /*i*/, h /*i*/, turns /*i*/, close, steep, half, ground, sink) /*i*/ {
  const least = close / 86400; for (let k = 0; k < turns; k++) { let worst = 0.0; const down = k % 2 < 1, right = k % 4 < 2; for (let a = 0; a < h; a++) { const y = down ? a : h - 1 - a; for (let b = 0; b < w; b++) {
    const x = right ? b : w - 1 - b, i = y * w + x, l = x ? i - 1 : i + w - 1, r = x + 1 === w ? i - w + 1 : i + 1, come = W[l] * part[i * 4] + W[r] * part[i * 4 + 1] + (y ? W[i - w] * part[i * 4 + 2] : 0) + (y + 1 < h ? W[i + w] * part[i * 4 + 3] : 0), F = full[i], S = sun[i], L = land[i], at = half + (ground - half) * L + sink * Math.max(0, out[i] - part[i * 4] - part[i * 4 + 1] - part[i * 4 + 2] - part[i * 4 + 3]); let t = W[i], p = 0.0, e = 0.0;
    { p = power(steep * (t / F - at)) / 86400; let de = 0.0; e = (1 - L) * S; if (L > 0 && S > 0) { const m = p + soil[i], c = S / Math.sqrt(S * S + m * m); e += L * m * c; de = L * c * c * c; } const g = t * out[i] + p - e - come; const d = Math.abs(g); if (d > worst) worst = d; t += clamp(-g / (out[i] + (p * steep * (1 - de)) / F), -0.15 * F, 0.15 * F); if (t < 0) t = 0; }
    W[i] = t; rain[i] = p; back[i] = e;
  } } if (worst < least) return k + 1; } return turns;
}

// The same places read again and again: where each cell's four neighbors are and how much each counts
export function links(at /*I**/, part /*F**/, X /*F*/, Y /*F*/, w /*i*/, h /*i*/) {
  for (let i = 0; i < w * h; i++) { let x = X[i]; const y = clamp(Y[i], 0, h - 1.0001); if (x < 0) x += w; else if (x >= w) x -= w; x = clamp(x, 0, w - 0.0001); const c = x | 0, j = y | 0, f = x - c, k = y - j; at[i * 2] = j * w + c; at[i * 2 + 1] = j * w + (c + 1 === w ? 0 : c + 1); part[i * 4] = (1 - f) * (1 - k); part[i * 4 + 1] = f * (1 - k); part[i * 4 + 2] = (1 - f) * k; part[i * 4 + 3] = f * k; }
}
export function through(at /*I*/, part /*F*/, w /*i*/, a /*F*/, i /*i*/) /*f*/ { const p = at[i * 2], q = at[i * 2 + 1], o = i * 4; return a[p] * part[o] + a[q] * part[o + 1] + a[p + w] * part[o + 2] + a[q + w] * part[o + 3]; }

/* ---------- sea ---------- */

export function drag(tx /*F**/, ty /*F**/, u /*F*/, v /*F*/, n /*i*/, k) { for (let i = 0; i < n; i++) { const m = (Math.sqrt(u[i] * u[i] + v[i] * v[i]) + 6) * k; tx[i] = u[i] * m; ty[i] = v[i] * m; } } // 6: passing storms and gusts
export function masses(id /*I**/, queue /*I**/, land /*F*/, w /*i*/, h /*i*/) /*i*/ { // numbers the sea cells from east to west, the way the planet's spin sends its news, and after them every land mass as a whole. queue[0]: how many sea cells
  let m = 0; for (let x = w - 1; x >= 0; x--) for (let y = 0; y < h; y++) { const i = y * w + x; id[i] = -1; if (land[i] <= 0) { id[i] = m; m++; } } const first = m;
  for (let s = 0; s < w * h; s++) { if (id[s] >= 0) continue; let a = 0, b = 1; queue[0] = s; id[s] = m; while (a < b) { const i = queue[a], y = Math.floor(i / w) | 0, x = i - y * w; a++; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const c = y + q; if (c < 0 || c >= h) continue; const j = c * w + (x + p < 0 ? w - 1 : x + p >= w ? 0 : x + p); if (id[j] < 0) { id[j] = m; queue[b] = j; b++; } } } m++; }
  queue[0] = first; return m;
}
// The circulation around every cell, and around every land mass: what friction takes, what the spin does and what the wind gives. Each row of the equation: dia x - sum of val x[col] = b
export function knit(id /*I*/, start /*I**/, col /*I**/, val /*D**/, dia /*D**/, b /*D**/, tx /*F*/, ty /*F*/, beta /*D*/, edge /*D*/, w /*i*/, h /*i*/, n /*i*/, dy, dx /*F*/, slow, L /*I*/, R /*I*/) {
  for (let k = 0; k <= n; k++) { start[k] = 0; if (k < n) { dia[k] = 0.0; b[k] = 0.0; } }
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) { const up = edge[y], low = edge[y + 1], by = beta[y] * dy / 2, rx = Math.max(slow, beta[y] * dx[y] / 2) * dy / dx[y]; for (let x = 0; x < w; x++) { const i = y * w + x, k = id[i], e = i + R[x], v = i + L[x];
      if (pass) { let c = (ty[e] - ty[v]) / 2 * dy; if (y > 0) c -= (tx[i] + tx[i - w]) / 2 * up; if (y < h - 1) c += (tx[i] + tx[i + w]) / 2 * low; b[k] = b[k] - c / 1025; }
      for (let q = 0; q < 4; q++) { if (q === 2 && y === 0) continue; if (q === 3 && y === h - 1) continue; const j = id[q === 0 ? e : q === 1 ? v : q === 2 ? i - w : i + w]; if (j === k) continue; if (pass) { const a = q === 0 ? rx + by : q === 1 ? rx - by : q === 2 ? slow * up / dy : slow * low / dy, o = start[k]; col[o] = j; val[o] = a; start[k] = o + 1; dia[k] = dia[k] + a; } else start[k] = start[k] + 1; } } }
    if (pass) { for (let k = n; k > 0; k--) start[k] = start[k - 1]; start[0] = 0; } else { let t = 0; for (let k = 0; k <= n; k++) { const c = start[k]; start[k] = t; t += c; } } }
}
export function pairs(to /*I**/, start /*I*/, col /*I*/, val /*D*/, n /*i*/, whole /*i*/) /*i*/ { // joins every cell with the neighbor it is tied to most; land masses, from `whole` on, stay alone
  let m = 0; for (let i = 0; i < n; i++) to[i] = -1;
  for (let i = 0; i < n; i++) { if (to[i] >= 0) continue; let best = -1, most = 0.0; if (i < whole) for (let k = start[i]; k < start[i + 1]; k++) { const j = col[k]; if (j >= whole || to[j] >= 0) continue; let a = val[k]; for (let q = start[j]; q < start[j + 1]; q++) if (col[q] === i) a += val[q]; if (a > most) { most = a; best = j; } } to[i] = m; if (best >= 0) to[best] = m; m++; }
  return m;
}
export function lump(to /*I*/, start /*I*/, col /*I*/, val /*D*/, n /*i*/, m /*i*/, S /*I**/, C /*I**/, A /*D**/, dia /*D**/, kids /*I**/, seen /*I**/) { // the same equation for the joined ones
  for (let k = 0; k < m; k++) { kids[k] = -1; seen[k] = -1; } for (let i = n - 1; i >= 0; i--) { kids[m + i] = kids[to[i]]; kids[to[i]] = i; } let o = 0;
  for (let k = 0; k < m; k++) { const from = o; let s = 0.0; S[k] = o; for (let i = kids[k]; i >= 0; i = kids[m + i]) for (let q = start[i]; q < start[i + 1]; q++) { const j = to[col[q]]; if (j === k) continue; s += val[q]; if (seen[j] >= from) A[seen[j]] = A[seen[j]] + val[q]; else { seen[j] = o; C[o] = j; A[o] = val[q]; o++; } } dia[k] = s; } S[m] = o;
}
export function sweep(x /*D**/, b /*D*/, start /*I*/, col /*I*/, val /*D*/, dia /*D*/, n /*i*/) { for (let i = 0; i < n; i++) { let t = b[i]; for (let k = start[i]; k < start[i + 1]; k++) t += val[k] * x[col[k]]; x[i] = t / dia[i]; } }
export function rest(r /*D**/, b /*D*/, x /*D*/, start /*I*/, col /*I*/, val /*D*/, dia /*D*/, n /*i*/, how) { for (let i = 0; i < n; i++) { let t = b[i] * how - dia[i] * x[i]; for (let k = start[i]; k < start[i + 1]; k++) t += val[k] * x[col[k]]; r[i] = how ? t : -t; } } // how 1: what is still missing, 0: the equation applied to x
export function gather(b /*D**/, r /*D*/, to /*I*/, n /*i*/, m /*i*/) { for (let i = 0; i < m; i++) b[i] = 0.0; for (let i = 0; i < n; i++) b[to[i]] = b[to[i]] + r[i]; }
export function spread(x /*D**/, c /*D*/, to /*I*/, n /*i*/) { for (let i = 0; i < n; i++) x[i] = x[i] + c[to[i]]; }
export function dot(a /*D*/, b /*D*/, n /*i*/) /*f*/ { let s = 0.0, t = 0.0, u = 0.0, v = 0.0; const m = n - (n & 3); for (let i = 0; i < m; i += 4) { s += a[i] * b[i]; t += a[i + 1] * b[i + 1]; u += a[i + 2] * b[i + 2]; v += a[i + 3] * b[i + 3]; } for (let i = m; i < n; i++) s += a[i] * b[i]; return s + t + u + v; } // four at once: quicker
export function shift(a /*D**/, b /*D*/, k, n /*i*/) { for (let i = 0; i < n; i++) a[i] = a[i] + b[i] * k; }
export function halves(M /*D**/, n /*i*/) { for (let p = 0; p < n; p++) for (let i = p + 1; i < n; i++) { const f = M[i * n + p] / M[p * n + p]; if (f === 0) continue; M[i * n + p] = f; for (let j = p + 1; j < n; j++) M[i * n + j] = M[i * n + j] - f * M[p * n + j]; } } // Gauss
export function exact(x /*D**/, b /*D*/, M /*D*/, n /*i*/) { for (let i = 0; i < n; i++) { let t = b[i]; for (let j = 0; j < i; j++) t -= M[i * n + j] * x[j]; x[i] = t; } for (let i = n - 1; i >= 0; i--) { let t = x[i]; for (let j = i + 1; j < n; j++) t -= M[i * n + j] * x[j]; x[i] = t / M[i * n + i]; } }
// Water through the east and the north side of every cell, m3/s: gx, gy the gyres, ex, ey the layer the wind pushes. The corners lie between four cells; a corner that touches land is land, so nothing flows through a coast and nothing gets lost
export function corner(psi /*D*/, land /*F*/, a /*i*/, b /*i*/, w /*i*/) /*f*/ { if (land[a] > 0) return psi[a]; if (land[b] > 0) return psi[b]; if (land[a + w] > 0) return psi[a + w]; if (land[b + w] > 0) return psi[b + w]; return (psi[a] + psi[b] + psi[a + w] + psi[b + w]) / 4; }
export function streams(gx /*F**/, gy /*F**/, ex /*F**/, ey /*F**/, cu /*F**/, cv /*F**/, well /*F**/, mx /*F**/, my /*F**/, psi /*D*/, land /*F*/, tx /*F*/, ty /*F*/, spin, hold, part, deep, w /*i*/, h /*i*/, dy, dx /*F*/, lat /*F*/, edge /*D*/, L /*I*/, R /*I*/) {
  for (let y = 0; y < h; y++) { const f = 2 * spin * Math.sin(lat[y]), q = 1025 * (f * f + hold * hold); for (let x = 0; x < w; x++) { const i = y * w + x; mx[i] = (hold * tx[i] + f * ty[i]) / q; my[i] = (hold * ty[i] - f * tx[i]) / q; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, e = i + R[x], v = i + L[x]; gx[i] = 0; gy[i] = 0; ex[i] = 0; ey[i] = 0; if (land[i] > 0) continue;
    if (land[e] <= 0) { ex[i] = (mx[i] + mx[e]) / 2 * dy; gx[i] = (y < h - 1 ? corner(psi, land, i, e, w) : psi[w * h - 1]) - (y > 0 ? corner(psi, land, i - w, e - w, w) : psi[0]); }
    if (y > 0) if (land[i - w] <= 0) { ey[i] = (my[i] + my[i - w]) / 2 * edge[y]; gy[i] = corner(psi, land, i - w, e - w, w) - corner(psi, land, v - w, i - w, w); } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = i + L[x]; cu[i] = 0; cv[i] = 0; well[i] = 0; if (land[i] > 0) continue; const s = y < h - 1 ? ey[i + w] : 0.0, g = y < h - 1 ? gy[i + w] : 0.0; well[i] = (ex[i] - ex[v] + ey[i] - s) / (dy * (edge[y] + edge[y + 1]) / 2); cu[i] = clamp((part * (gx[i] + gx[v]) + ex[i] + ex[v]) / (2 * dy * deep), -3, 3); cv[i] = clamp((part * (gy[i] + g) + ey[i] + s) / (2 * dx[y] * deep), -3, 3); }
}
// Three layers in balance: the air over sea and land, the water the wind stirs, and the water below it. Everything in W/K. Through each side of a cell flow qx, qy above and px, py below, and each layer takes the warmth of where its water comes from
export function dense(t, s) /*f*/ { const a = t - 10; return 0.76554 * (s - 35) - 0.1655 * (1 + 0.02976 * a) * a; } // kg/m3 more than sea water of 10 °C and 35 g/kg: NEMO's simple equation of state (after Roquet et al. 2015), at the surface. Cold water hardly gets denser when it cools further
export function winter(rho /*D**/, low /*D**/, drop /*D**/, T /*D*/, B /*D*/, S /*D*/, Z /*D*/, cold /*D*/, sea /*D*/, n /*i*/, high, deep) { // how heavy the surface gets in winter, how heavy the water below is, and by how much the water that sinks is colder than that is in the yearly mean
  for (let i = 0; i < n; i++) { if (sea[i] <= 0) continue; const t = Math.max(-1.8, T[i] - cold[i]), under = dense(B[i], Z[i]); let r = dense(t, S[i]), d = 0.0;
    if (r > under) { let a = t, b = Math.max(t, T[i]); for (let q = 0; q < 8; q++) { const e = (a + b) / 2; if (dense(e, S[i]) > under) a = e; else b = e; } const k = high / (high + deep), end = Math.max(-1.8, k * b + (1 - k) * B[i] - (b - t) * k); r = dense(end, k * S[i] + (1 - k) * Z[i]); d = Math.max(0, B[i] - end); }
    rho[i] = r; low[i] = under; drop[i] = d; }
}
export function mingle(T /*D**/, B /*D**/, air /*D**/, S /*D**/, Z /*D**/, by /*D*/, sea /*D*/, all /*D*/, gain /*D*/, qx /*D*/, qy /*D*/, px /*D*/, py /*D*/, kx /*D*/, ky /*D*/, up /*D*/, down /*D*/, cold /*D*/, edge /*D*/, w /*i*/, h /*i*/, dy, touch, lose, mix, stir, high, low, Td, Sd, over /*D**/, C /*D**/, turns /*i*/) /*f*/ {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // C: what comes in through the four sides above and below, and both sums. It stays the same in all turns
    const i = y * w + x, o = i * 10, v = x > 0 ? i - 1 : i + w - 1, j = y < h - 1 ? i + w : i, t = y > 0 ? 1.0 : 0.0, b = y < h - 1 ? 1.0 : 0.0; if (sea[i] <= 0) continue;
    C[o] = Math.max(0, qx[v]) + kx[v] * high; C[o + 1] = Math.max(0, -qx[i]) + kx[i] * high; C[o + 2] = t * (Math.max(0, -qy[i]) + ky[i] * high); C[o + 3] = b * (Math.max(0, qy[j]) + ky[j] * high); C[o + 4] = Math.max(0, px[v]) + kx[v] * low; C[o + 5] = Math.max(0, -px[i]) + kx[i] * low; C[o + 6] = t * (Math.max(0, -py[i]) + ky[i] * low); C[o + 7] = b * (Math.max(0, py[j]) + ky[j] * low); C[o + 8] = C[o] + C[o + 1] + C[o + 2] + C[o + 3]; C[o + 9] = C[o + 4] + C[o + 5] + C[o + 6] + C[o + 7]; }
  let change = 0.0; for (let turn = 0; turn < turns; turn++) { change = 0.0; for (let a = 0; a < h; a++) { const y = turn & 1 ? h - 1 - a : a, k = mix * dy * dy / all[y * w], north = y > 0 ? mix * edge[y] / dy : 0.0, south = y < h - 1 ? mix * edge[y + 1] / dy : 0.0; for (let c = 0; c < w; c++) {
    const x = turn & 2 ? w - 1 - c : c, i = y * w + x, v = x > 0 ? i - 1 : i + w - 1, e = x < w - 1 ? i + 1 : i - w + 1, s = sea[i] * touch; let m = lose * all[i] + 2 * k + north + south + s, g = k * (air[v] + air[e]); if (y > 0) g += north * air[i - w]; if (y < h - 1) g += south * air[i + w];
    if (s <= 0) { air[i] = g / m; continue; }
    const o4 = i * 10, j = y > 0 ? i - w : i, l4 = y < h - 1 ? i + w : i, f0 = C[o4], f1 = C[o4 + 1], f2 = C[o4 + 2], f3 = C[o4 + 3], r0 = C[o4 + 4], r1 = C[o4 + 5], r2 = C[o4 + 6], r3 = C[o4 + 7], p = C[o4 + 8], q = C[o4 + 9], t = f0 * T[v] + f1 * T[e] + f2 * T[j] + f3 * T[l4], st = f0 * S[v] + f1 * S[e] + f2 * S[j] + f3 * S[l4]; let b = r0 * B[v] + r1 * B[e] + r2 * B[j] + r3 * B[l4], sb = r0 * Z[v] + r1 * Z[e] + r2 * Z[j] + r3 * Z[l4];
    over[i] = over[i] + 0.3 * (400 * Math.min(1, 20 * Math.max(0, dense(T[i], S[i]) - dense(B[i], Z[i]))) - over[i]); const rise = (qx[i] - qx[v] + qy[i] - (y < h - 1 ? qy[i + w] : 0.0)), o = sea[i] * (stir + over[i]), u = Math.max(0, rise) + o, z = Math.max(0, -rise) + o, still = 0.001 * sea[i], below = q + z + still + up[i]; b += still * B[i] + up[i] * Td + down[i] * (B[i] - Math.max(-1.8, B[i] - cold[i])); sb += still * Z[i] + up[i] * Sd; // rise: what the wind drives apart above must come from below. Dense water above light water turns over
    const n = (s * by[i] + t + (s * (g - s * by[i])) / m + (u * b) / below) / (s + p + u - (s * s) / m - (u * z) / below); change = Math.max(change, Math.abs(n - T[i])); T[i] = n; B[i] = (b + z * n) / below; air[i] = (s * (n - by[i]) + g) / m;
    const l = Math.max(0, (st + gain[i] + still * S[i] + (u * sb) / below) / (p + u + still - (u * z) / below)); change = Math.max(change, Math.abs(l - S[i])); S[i] = l; Z[i] = (sb + z * l) / below;
  } } } return change;
}
export function brought(Q /*D**/, T /*D*/, B /*D*/, qx /*D*/, qy /*D*/, px /*D*/, py /*D*/, kx /*D*/, ky /*D*/, up /*D*/, down /*D*/, cold /*D*/, high, low, deep, w /*i*/, h /*i*/) { // W the water brings to each cell: what leaves one cell enters the next, so the sum is zero
  for (let i = 0; i < w * h; i++) Q[i] = up[i] * deep - down[i] * (cold[i] > 0 ? Math.max(-1.8, B[i] - cold[i]) : B[i]); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, e = x < w - 1 ? i + 1 : i - w + 1, a = qx[i] * (qx[i] > 0 ? T[i] : T[e]) + px[i] * (px[i] > 0 ? B[i] : B[e]) + kx[i] * (high * (T[i] - T[e]) + low * (B[i] - B[e])); Q[i] = Q[i] - a; Q[e] = Q[e] + a; if (y > 0) { const j = i - w, c = qy[i] * (qy[i] > 0 ? T[i] : T[j]) + py[i] * (py[i] > 0 ? B[i] : B[j]) + ky[i] * (high * (T[i] - T[j]) + low * (B[i] - B[j])); Q[i] = Q[i] - c; Q[j] = Q[j] + c; } }
}

export function ashore(a /*F**/, land /*F*/, w /*i*/, h /*i*/) { // cells of land take the mean of the sea beside them, so that reading between cells at a coast doesn't thin it out
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (land[i] <= 0) continue; let t = 0.0, m = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const Y = y + q; if (Y < 0 || Y >= h) continue; const j = Y * w + (x + p < 0 ? w - 1 : x + p >= w ? 0 : x + p); if (land[j] <= 0) { t += a[j]; m++; } } a[i] = m ? t / m : 0; }
}
// What mingle can't reach quickly is the warmth of whole regions. M: how blocks of 8 by 8 cells trade it, when all three layers of a block warm together
export function regions(M /*D**/, all /*D*/, qx /*D*/, qy /*D*/, px /*D*/, py /*D*/, kx /*D*/, ky /*D*/, edge /*D*/, w /*i*/, h /*i*/, dy, lose, mix, thick, size /*i*/) {
  const W = Math.floor(w / size) | 0, n = (W * Math.floor(h / size)) | 0; for (let i = 0; i < n * n; i++) M[i] = 0.0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = ((Math.floor(y / size) * W) | 0) + (Math.floor(x / size) | 0); M[a * n + a] = M[a * n + a] + lose * all[i];
    for (let d = 0; d < 2; d++) { if (d && y === 0) continue; const X = d ? x : x < w - 1 ? x + 1 : 0, Y = d ? y - 1 : y, b = ((Math.floor(Y / size) * W) | 0) + (Math.floor(X / size) | 0); if (a === b) continue; const q = d ? qy[i] : qx[i], p = d ? py[i] : px[i], k = (d ? mix * edge[y] / dy : (mix * dy * dy) / all[i]) + (d ? ky[i] : kx[i]) * thick, go = k + Math.max(0, q) + Math.max(0, p), come = k + Math.max(0, -q) + Math.max(0, -p); M[b * n + b] = M[b * n + b] + go; M[b * n + a] = M[b * n + a] - go; M[a * n + a] = M[a * n + a] + come; M[a * n + b] = M[a * n + b] - come; } }
}
export function missing(b /*D**/, Q /*D*/, air /*D*/, all /*D*/, edge /*D*/, w /*i*/, h /*i*/, dy, lose, mix, size /*i*/) { // W that each block still gets too much
  const W = Math.floor(w / size) | 0, n = (W * Math.floor(h / size)) | 0; for (let i = 0; i < n; i++) b[i] = 0.0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = ((Math.floor(y / size) * W) | 0) + (Math.floor(x / size) | 0), k = (mix * dy * dy) / all[i]; let t = Q[i] - lose * all[i] * air[i] + k * (air[x ? i - 1 : i + w - 1] + air[x < w - 1 ? i + 1 : i - w + 1] - 2 * air[i]); if (y > 0) t += ((mix * edge[y]) / dy) * (air[i - w] - air[i]); if (y < h - 1) t += ((mix * edge[y + 1]) / dy) * (air[i + w] - air[i]); b[a] = b[a] + t; }
}
export function lift(T /*D**/, B /*D**/, air /*D**/, up /*D*/, w /*i*/, h /*i*/, size /*i*/) { const W = Math.floor(w / size) | 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, t = up[((Math.floor(y / size) * W) | 0) + (Math.floor(x / size) | 0)]; T[i] = T[i] + t; B[i] = B[i] + t; air[i] = air[i] + t; } }

/* ---------- ice ---------- */

// An ice sheet that flows, snows and melts on ground that sinks under it, for as long as it takes. Grid: w x h, closed in x; wide: how wide the cells of a row are (m),
// rim: the same along the borders between rows. Years and m. What each step means is told in ice.js
export function tail(x) /*f*/ { const a = Math.abs(x), t = 1 / (1 + 0.2316419 * a), p = 0.3989422804 * Math.exp(-a * a / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x > 0 ? 1 - p : p; } // share of a bell curve below x (Abramowitz & Stegun 26.2.17)
// For every mean (-60 to 40, each degree) and half range (0 to 40, every two) of the year: degree days above 0, the share of the year with snow, and the same weighted by the season.
// Days scatter by 5 degrees around the season (the example of Calov & Greve 2005); it snows on days below 2
export function degrees(warm /*D**/, white /*D**/, when /*D**/) {
  for (let a = 0; a <= 100; a++) for (let e = 0; e <= 20; e++) { let p = 0.0, s = 0.0, c = 0.0; for (let m = 0; m < 12; m++) { const q = Math.cos(((m + 0.5) / 12) * Math.PI), T = a - 60 + 2 * e * q, x = T / 5, f = tail((2 - T) / 5); p += 5 * 0.3989422804 * Math.exp(-x * x / 2) + T * tail(x); s += f; c += f * q; } const i = a * 21 + e; warm[i] = p * 365.25 / 12; white[i] = s / 12; when[i] = c / 12; }
}
export function look(a /*D*/, o /*i*/, f, k) /*f*/ { return (a[o] * (1 - f) + a[o + 21] * f) * (1 - k) + (a[o + 1] * (1 - f) + a[o + 22] * f) * k; }
// How large the sheet is that each cell belongs to, in m2
export function sheets(H /*F*/, size /*F**/, all /*I**/, w /*i*/, h /*i*/, wide /*D*/, dy) {
  const n = w * h; for (let i = 0; i < n; i++) size[i] = H[i] > 10 ? -1 : 0;
  for (let s = 0; s < n; s++) { if (size[s] >= 0) continue; let m = 1, a = 0.0; all[0] = s; size[s] = 0; for (let q = 0; q < m; q++) { const i = all[q], y = (i / w) | 0, x = i - y * w; a += wide[y] * dy; for (let k = 0; k < 4; k++) { const j = k === 0 ? (x > 0 ? i - 1 : i + w - 1) : k === 1 ? (x < w - 1 ? i + 1 : i + 1 - w) : k === 2 ? (y > 0 ? i - w : i) : y < h - 1 ? i + w : i; if (size[j] < 0) { size[j] = 0; all[m++] = j; } } } for (let q = 0; q < m; q++) size[all[q]] = a; }
}
// What a year adds or takes, in m of ice. T, e: mean and half range of the year at today's ground b0, rain, more: mm in a mean month and how much more in the warmest. chill: how much colder the ice itself makes it. now: today's ice, which today's climate knows already. share: of today's snow that the air still brings, see shadow. dry: 2.2% less snow a degree over a sheet of 14 million km2 (Abe-Ouchi et al. 2007)
export function feed(gain /*F**/, H /*F*/, ground /*F*/, b0 /*F*/, T /*F*/, e /*F*/, rain /*F*/, more /*F*/, chill /*F*/, size /*F*/, share /*F*/, warm /*D*/, white /*D*/, when /*D*/, n /*i*/, lapse, deep) {
  for (let i = 0; i < n; i++) {
    if (b0[i] <= 0 && -b0[i] > deep) { gain[i] = -1; continue; } // ice breaks off here anyway, see calve
    const up = ground[i] + H[i] - Math.max(0, b0[i]); const d = chill[i] - lapse * up, dry = Math.min(1, 0.022 * size[i] / 14000000000000.0);
    const t = T[i] + d; if (t > 10) { gain[i] = -10; continue; } const X = clamp(t + 60, 0, 99.999), Y = clamp(e[i] / 2, 0, 19.999), I = X | 0, J = Y | 0, o = I * 21 + J, f = X - I, k = Y - J, pdd = look(warm, o, f, k), snow = Math.max(0, rain[i] * look(white, o, f, k) + more[i] * look(when, o, f, k)) * 0.012 * (dry > 0 ? Math.exp(Math.log(1 + dry) * Math.min(0, d)) : 1) * share[i], melt = pdd * 0.003;
    gain[i] = (melt <= snow ? snow - Math.max(0, melt - 0.6 * snow) : 0.6 * snow - (pdd - snow / 0.003) * 0.008) / 0.91; // degree days first melt the snow, of which 0.6 freezes again, then the ice
  }
}
// The water in the air while ice sheets stand, as a share q of today's, when as much comes as goes. Wind and storms carry it from cell to cell (part, out: see trade), rate: 1/s, how fast it falls and is given back. Ice gives nothing back (lost), and air that must climb a sheet can only hold less (holds): the rest falls within 1/fast. give: what today's balance needs besides; turns 0 finds it
export function shadow(q /*F**/, give /*F**/, part /*F*/, out /*F*/, lost /*F*/, holds /*F*/, rate, fast, w /*i*/, h /*i*/, turns /*i*/) {
  if (!turns) for (let i = 0; i < w * h; i++) { const y = (i / w) | 0; give[i] = out[i] + rate - part[i * 4] - part[i * 4 + 1] - (y ? part[i * 4 + 2] : 0) - (y + 1 < h ? part[i * 4 + 3] : 0); q[i] = 1; }
  for (let k = 0; k < turns; k++) for (let a = 0; a < w * h; a++) { const i = k & 1 ? w * h - 1 - a : a, y = (i / w) | 0, x = i - y * w, l = x ? i - 1 : i + w - 1, r = x + 1 === w ? i - w + 1 : i + 1, come = Math.max(0, q[l] * part[i * 4] + q[r] * part[i * 4 + 1] + (y ? q[i - w] * part[i * 4 + 2] : 0) + (y + 1 < h ? q[i + w] * part[i * 4 + 3] : 0) + give[i] - lost[i]), t = come / (out[i] + rate); q[i] = t > holds[i] ? (come + fast * holds[i]) / (out[i] + rate + fast) : t; }
}
// For shadow: where new ice lies, and how much vapor the air above it holds: half of it lies below 1.4 km, as in climate.js
export function topped(ice /*F**/, up /*F**/, H /*F*/, now /*F*/, ground /*F*/, b0 /*F*/, n /*i*/) { for (let i = 0; i < n; i++) { const on = H[i] > 10 && now[i] <= 10; ice[i] = on ? 1 : 0; up[i] = on ? Math.exp(-Math.max(0, ground[i] + H[i] - Math.max(0, b0[i])) / 2000) : 1; } }
// Where the sea has left its floor and no ice lies; and what more land around does to the year: a wider half range e, and with it less cooling (inland, see ice.js)
export function dried(more /*F**/, b0 /*F*/, H /*F*/, n /*i*/, sea) /*i*/ { let some = 0; for (let i = 0; i < n; i++) { more[i] = 0; if (b0[i] <= 0 && b0[i] > sea && H[i] <= 10) { more[i] = 1; some++; } } return some; }
export function widen(mean /*F**/, e /*F**/, half /*F*/, more /*F*/, slope /*D*/, w /*i*/, n /*i*/, cold) { for (let i = 0; i < n; i++) if (more[i] > 0.01) { const a = slope[(i / w) | 0] * more[i]; e[i] += a; mean[i] += cold * (clamp((half[i] + a - 15) / 15, 0, 1) - clamp((half[i] - 15) / 15, 0, 1)); } }
export function between(a /*F**/, p /*F*/, q /*F*/, n /*i*/, t) { for (let i = 0; i < n; i++) a[i] = p[i] + (q[i] - p[i]) * t; }
// How much of the bed is thawed, 0 to 1: the heat of the ground against the cold that the snow carries down (Robin 1955), and the melting point under the load. Under the sea and where the ice only melts it always is
export function basal(thaw /*F**/, H /*F*/, ground /*F*/, gain /*F*/, b0 /*F*/, T /*F*/, chill /*F*/, n /*i*/, lapse, heat) {
  for (let i = 0; i < n; i++) { if (H[i] <= 10) { thaw[i] = 0; continue; } if (b0[i] < 0 || gain[i] <= 0) { thaw[i] = 1; continue; }
    const deep = Math.sqrt(2 * 36.2 * H[i] / gain[i]), x = H[i] / deep, erf = 2 * tail(x * 1.41421356) - 1, top = Math.min(0, T[i] - lapse * (ground[i] + H[i] - Math.max(0, b0[i])) + chill[i]); thaw[i] = clamp((top + (heat / 2.1) * deep * 0.88622693 * erf + 0.00087 * H[i]) / 2 + 1, 0, 1); }
}
// Where the ice lies: on the ground, or afloat
// White ice throws the sun back: how much colder that makes the air over each sheet, by its size: 4 to 13 K, after the climate model of Abe-Ouchi et al. 2007. now: today's ice, which today's climate knows already
export function glare(chill /*F**/, H /*F*/, now /*F*/, size /*F*/, n /*i*/) { for (let i = 0; i < n; i++) chill[i] = H[i] > 10 && now[i] <= 10 ? Math.max(-13, -4 - 0.00000000000047 * size[i]) : 0; }
export function footing(ground /*F**/, H /*F*/, bed /*F*/, live /*I*/, every /*i*/, w /*i*/, h /*i*/, sea) { for (let y = 0; y < h; y++) if (every || live[y]) for (let i = y * w; i < (y + 1) * w; i++) { const deep = sea - bed[i]; ground[i] = H[i] * 910 >= deep * 1028 ? Math.max(bed[i], H[i] > 0 ? bed[i] : sea) : sea - H[i] * (910 / 1028); } }
export function creep(H /*F**/, b0 /*F*/, deep, ground /*F*/, gain /*F*/, X /*F**/, Y /*F**/, c /*D**/, d /*D**/, u /*D**/, thaw /*F*/, live /*I**/, w /*i*/, h /*i*/, wide /*D*/, rim /*D*/, dy, dt, soft, slip) {
  for (let y = 0; y < h; y++) live[y] = 0; // rows without ice or new snow, here and next door, stay as they are
  for (let y = 0; y < h; y++) for (let i = y * w; i < (y + 1) * w; i++) if (H[i] > 0 || gain[i] > 0) { live[y] = 1; if (y > 0) live[y - 1] = 1; if (y < h - 1) live[y + 1] = 1; break; }
  for (let y = 0; y < h; y++) { if (!live[y]) continue; const U = y > 0 ? -w : 0, D = y < h - 1 ? w : 0, a = wide[y], a2 = D > 0 ? (a + wide[y + 1]) / 2 : a; for (let x = 0; x < w; x++) {
    const i = y * w + x, r = x < w - 1 ? i + 1 : i + 1 - w, l = x > 0 ? i - 1 : i + w - 1, s = ground[i] + H[i]; X[i] = 0; Y[i] = 0;
    if (H[i] + H[r] > 0) { const t = ground[r] + H[r], gx = (t - s) / a; if ((s > t ? H[i] : H[r]) > 0) { const gy = (ground[i + U] + H[i + U] + ground[r + U] + H[r + U] - ground[i + D] - H[i + D] - ground[r + D] - H[r + D]) / (4 * dy), q = (H[i] + H[r]) / 2; X[i] = q * q * (soft * q * q * q * (gx * gx + gy * gy) + slip * (thaw[i] + thaw[r]) / 2); } }
    if (D > 0 && H[i] + H[i + D] > 0) { const t = ground[i + D] + H[i + D], gy = (t - s) / dy; if ((s > t ? H[i] : H[i + D]) > 0) { const gx = (ground[r] + H[r] - ground[l] - H[l] + ground[r + D] + H[r + D] - ground[l + D] - H[l + D]) / (4 * a2), q = (H[i] + H[i + D]) / 2; Y[i] = q * q * (soft * q * q * q * (gx * gx + gy * gy) + slip * (thaw[i] + thaw[i + D]) / 2); } }
  } }
  for (let y = 0; y < h; y++) { if (!live[y]) continue; // along the rows
    const o = y * w, k = dt / (wide[y] * wide[y]); let from = -1, some = 0; for (let x = 0; x < w; x++) if (X[o + x] > 0) some = 1; else if (from < 0) from = x + 1 === w ? 0 : x + 1;
    if (!some) { for (let x = 0; x < w; x++) H[o + x] = Math.max(0, H[o + x] + gain[o + x] * dt / 2); continue; }
    if (from < 0) for (let x = 0; x < w; x++) if (b0[o + x] < 0 && -b0[o + x] > deep) { from = x + 1 === w ? 0 : x + 1; break; } // ice breaks off there, so the ring is open
    const ring = from < 0 ? 1 : 0; if (ring) from = 0; const last = -Math.min(100000, k * X[o + w - 1]), g0 = -(1 - last + Math.min(100000, k * X[o])); // at the poles the cells are so narrow that larger numbers would lose all digits; a row is even long before that
    let p = 1.0; // ring: ice all the way around (Sherman & Morrison)
    // where the sea is deeper than deep, ice breaks off at once: held at zero within the step, or it would dam up the flow behind it, more so the longer the step
    for (let q = 0, x = from; q < w; q++) { const i = o + x, r = x < w - 1 ? i + 1 : o, l = x > 0 ? i - 1 : o + w - 1, A = Math.min(100000, k * X[i]), B = Math.min(100000, k * X[l]); x = x < w - 1 ? x + 1 : 0; if (b0[i] < 0 && -b0[i] > deep) { c[q] = 0; d[q] = 0; continue; } if (A + B === 0) { c[q] = 0; d[q] = H[i] + gain[i] * dt / 2; continue; }
      const b = H[i] + gain[i] * dt / 2 + A * (ground[r] - ground[i]) + B * (ground[l] - ground[i]); let m = 1 + A + B; if (ring) { if (q === 0) m -= g0; if (q === w - 1) m -= last * last / g0; } if (q > 0) m += B * c[q - 1]; m = 1 / m; c[q] = -A * m; d[q] = (b + (q > 0 ? B * d[q - 1] : 0)) * m; if (ring) u[q] = ((q === 0 ? g0 : q === w - 1 ? last : 0) + (q > 0 ? B * u[q - 1] : 0)) * m; }
    for (let q = w - 2; q >= 0; q--) d[q] -= c[q] * d[q + 1]; if (ring) { for (let q = w - 2; q >= 0; q--) u[q] -= c[q] * u[q + 1]; const v = last / g0; p = (d[0] + v * d[w - 1]) / (1 + u[0] + v * u[w - 1]); } for (let q = 0, x = from; q < w; q++) { H[o + x] = Math.max(0, ring ? d[q] - p * u[q] : d[q]); x = x < w - 1 ? x + 1 : 0; }
  }
  const k = dt / (dy * dy); for (let y = 0; y < h; y++) { if (!live[y]) continue; const P = y > 0 && live[y - 1] ? (k * rim[y] * dy) / wide[y] : 0, Q = (k * rim[y + 1] * dy) / wide[y]; for (let x = 0; x < w; x++) { const i = y * w + x, B = P > 0 ? P * Y[i - w] : 0, A = Q * Y[i]; if (b0[i] < 0 && -b0[i] > deep) { c[i] = 0; d[i] = 0; continue; } if (A + B === 0) { c[i] = 0; d[i] = H[i] + gain[i] * dt / 2; continue; } const b = H[i] + gain[i] * dt / 2 + (A > 0 ? A * (ground[i + w] - ground[i]) : 0) + (B > 0 ? B * (ground[i - w] - ground[i]) : 0), m = 1 / (1 + A + B + (B > 0 ? B * c[i - w] : 0)); c[i] = -A * m; d[i] = (b + (B > 0 ? B * d[i - w] : 0)) * m; } } // and the columns, all at once
  for (let y = h - 1; y >= 0; y--) if (live[y]) for (let x = 0; x < w; x++) { const i = y * w + x; if (y < h - 1 && live[y + 1]) d[i] -= c[i] * d[i + w]; H[i] = Math.max(0, d[i]); }
}
// Ice breaks off where the sea of today is deeper than this. Gives the ice above what floats, in m3
export function calve(H /*F**/, b0 /*F*/, live /*I*/, w /*i*/, h /*i*/, wide /*D*/, dy, deep) /*f*/ { let v = 0.0; for (let y = 0; y < h; y++) { if (!live[y]) continue; const a = wide[y] * dy; for (let x = 0; x < w; x++) { const i = y * w + x; if (H[i] <= 0) continue; if (b0[i] < 0 && -b0[i] > deep) H[i] = 0; else v += a * Math.max(0, H[i] + Math.min(0, b0[i]) * (1028 / 910)); } } return v; }
export function sink(bed /*F**/, b0 /*F*/, load /*F*/, n /*i*/, part) { for (let i = 0; i < n; i++) bed[i] += part * (b0[i] - load[i] * (910 / 3300) - bed[i]); }

// How much rock the ice wears off, in m: by how fast it slides (Cook et al. 2020), nothing where it is frozen to the ground or afloat. Slopes over the same distance everywhere: near the poles the cells are narrow
export function rub(cut /*F**/, H /*F*/, ground /*F*/, bed /*F*/, thaw /*F*/, w /*i*/, h /*i*/, wide /*D*/, dy, slip, hardness, most) {
  for (let y = 0; y < h; y++) { const U = y > 0 ? -w : 0, D = y < h - 1 ? w : 0, far = Math.min(w >> 2, Math.max(1, Math.round(dy / wide[y]))) | 0; for (let x = 0; x < w; x++) { const i = y * w + x; cut[i] = 0; if (H[i] <= 10 || thaw[i] <= 0 || ground[i] > bed[i] + 1) continue; const r = x + far < w ? i + far : i + far - w, l = x >= far ? i - far : i + w - far, gx = (ground[r] + H[r] - ground[l] - H[l]) / (2 * far * wide[y]), gy = (ground[i + U] + H[i + U] - ground[i + D] - H[i + D]) / (2 * dy); const E = hardness * Math.pow(slip * thaw[i] * H[i] * Math.sqrt(gx * gx + gy * gy), 0.65); cut[i] = most * (1 - Math.exp(-E / most)); } }
}
// Dust off the outwash before the ice, carried by the wind (u east, v north), thinning by 1/e over far metres
export function blown(dust /*F**/, from /*F*/, give /*F*/, at /*I*/, part /*F*/, w /*i*/, n /*i*/, keep) { for (let i = 0; i < n; i++) dust[i] = Math.min(1, give[i] + keep * through(at, part, w, from, i)); }
export function upwind(X /*F**/, Y /*F**/, u /*F*/, v /*F*/, w /*i*/, h /*i*/, dy, dx /*F*/) { // the place one cell up the wind
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, m = Math.max(0.1, Math.sqrt(u[i] * u[i] + v[i] * v[i])); X[i] = x - u[i] / m * Math.min(3, dy / dx[y]); Y[i] = y + v[i] / m; }
}
// Deep ice slides faster, with the cube of its pull: what a place gets of the wear around it, by how deep the ice is there and there on average
export function valleys(out /*F**/, sheet /*B*/, high /*F*/, z /*F*/, thick /*F*/, n /*i*/) { for (let i = 0; i < n; i++) out[i] = sheet[i] ? valley(high[i] - z[i], thick[i]) : 0; }
export function valley(deep, H) /*f*/ { const q = clamp(deep / Math.max(50, H), 0, 1.6); return q > 0 ? Math.pow(q, 1.95) : 0; }
// What the ice has done to the ground, closer up than it was worked out. high: surface of the ice over ground that has not sunk, thick: its thickness, cut: worn off, till: left behind, left: what the ground still has to rise; all on the middle grid (m wide).
// Deep ice slides faster, so valleys get more than their share (Kessler et al. 2008), and joints and weak rock make hollows, most of them typically 200 to 300 m deep (Patton et al. 2016). base 0: all of it; 1: only what the coarser grid, where the ground was old, could not show. where: as in weather. silt: go of what is worn off land, for the rivers; mud: loose ground, which goes first. Gives the rock that is gone from the sea's floor in the first of the cells (mine), in m times m of the rows' width
export function grind(z /*F**/, cells /*I*/, count /*i*/, mine /*i*/, every /*i*/, w /*i*/, dx /*F*/, x0 /*i*/, y0 /*i*/, full /*i*/, where /*F*/, region /*i*/, sw /*i*/, pos /*F*/, m /*i*/, high /*F*/, thick /*F*/, cut /*F*/, till /*F*/, left /*F*/, old /*F*/, silt /*F**/, mud /*F**/, book /*i*/, go, A, base, s /*i*/) /*f*/ {
  let gone = 0.0; const mh = m >> 1, k = m / full, q = m / sw; for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c], y = (i / w) | 0; let a = region ? (where[i * 2] + 0.5) * q - 0.5 : (i - y * w + x0 + 0.5) * k - 0.5; const b = region ? (where[i * 2 + 1] + 0.5) * q - 0.5 : (y + y0 + 0.5) * k - 0.5; if (a >= m) a -= m;
    const ya = clamp(b, 0, mh - 1.0001), xa = a < 0 ? a + m : a, j = ya | 0, c0 = Math.min(m - 1, xa | 0) | 0, fx = xa - c0, fy = ya - j, A0 = j * m + c0, A1 = c0 + 1 === m ? j * m : A0 + 1, p0 = (1 - fx) * (1 - fy), p1 = fx * (1 - fy), p2 = (1 - fx) * fy, p3 = fx * fy; // the same four cells for all
    const E = cut[A0] * p0 + cut[A1] * p1 + cut[A0 + m] * p2 + cut[A1 + m] * p3, G = till[A0] * p0 + till[A1] * p1 + till[A0 + m] * p2 + till[A1 + m] * p3, down = left[A0] * p0 + left[A1] * p1 + left[A0 + m] * p2 + left[A1 + m] * p3; if (E < 0.05 && G < 0.05 && down < 0.05) continue;
    const X = pos[i * 3] * A, Y = pos[i * 3 + 1] * A, Q = pos[i * 3 + 2] * A, rough = noise3(X, Y, Q, s + 5) + 0.5 * noise3(X * 2.65, Y * 2.65, Q * 2.65, s + 6), top = high[A0] * p0 + high[A1] * p1 + high[A0 + m] * p2 + high[A1 + m] * p3, H = thick[A0] * p0 + thick[A1] * p1 + thick[A0 + m] * p2 + thick[A1 + m] * p3, deep = valley(top - z[i], H), had = base > 0 ? valley(top - old[i], H) : 0;
    const laid = G * (Math.max(0, 1 + 1.5 * rough) - base), worn = Math.max(0, E * deep - Math.min(1.5 * E, 170) * rough) - E * had; z[i] += laid - worn - down * (1 - base); if (book) { mud[i] = Math.max(0, mud[i] - worn) + laid; if (z[i] > 0) silt[i] = worn * go; }
    if (c < mine && z[i] <= 0) gone += worn * dx[y]; if (z[i] < 1 && z[i] > -1) z[i] = z[i] < 0 ? -1 : 1;
  }
  return gone;
}
// Today's ice on the land: what one sees is its surface, not the valleys below. skin: that surface, now: how thick the ice is, both m wide. Peaks stay out of it, and toward its edge it fills hollows (!) no deeper than twice its thickness there. where: as in weather
export function cover(z /*F**/, cells /*I*/, count /*i*/, every /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, full /*i*/, where /*F*/, region /*i*/, sw /*i*/, m /*i*/, skin /*F*/, now /*F*/) {
  const mh = m >> 1, k = m / full, q = m / sw; for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c], y = (i / w) | 0; if (z[i] <= 0) continue; let a = region ? (where[i * 2] + 0.5) * q - 0.5 : (i - y * w + x0 + 0.5) * k - 0.5; const b = region ? (where[i * 2 + 1] + 0.5) * q - 0.5 : (y + y0 + 0.5) * k - 0.5; if (a >= m) a -= m;
    const H = sample(now, m, mh, 1, a, b); if (H > 10) z[i] = Math.max(z[i], Math.min(sample(skin, m, mh, 1, a, b), z[i] + 2 * H));
  }
}

/* ---------- close up ---------- */

// The length of (a, b), to the last bit as Math.hypot of Chrome and Edge has it: windows painted earlier must come out of their files the same
export function length(a, b) /*f*/ { const x = Math.abs(a), y = Math.abs(b), m = x > y ? x : y; if (!(m > 0)) return 0; const p = x / m, q = y / m; return Math.sqrt(p * p + q * q) * m; }
// Where the cells of a window lie on the sphere, rows from to to. M: how the window lies (see lie in world.js)
export function lying(w /*i*/, h /*i*/, from /*i*/, to /*i*/, M /*D*/, pos /*F**/) {
  const k = M[0], ca = M[1], sa = M[2], co = M[3], so = M[4], R = 6371.0; for (let y = from; y < to; y++) for (let x = 0; x < w; x++) {
    const X = (x + 0.5 - w / 2) * k, Y = (h / 2 - y - 0.5) * k, q = length(X, Y) / R, s = q < 0.000000001 ? 1 / R : Math.sin(q) / q / R, c = Math.cos(q), a = X * s, b = Y * s, i = ((y - from) * w + x) * 3; pos[i] = c * ca * co - a * so - b * sa * co; pos[i + 1] = c * sa + b * ca; pos[i + 2] = c * ca * so + a * co - b * sa * so;
  }
}
// The place of a direction on a grid, as frame().at in world.js has it: on a window (flat; M: how it lies) or on the planet
export function acrossOf(X, Y, Z, flat /*i*/, M /*D*/, w /*i*/) /*f*/ { if (flat) { const ca = M[1], sa = M[2], co = M[3], so = M[4], a = Z * co - X * so, b = Y * ca - (X * co + Z * so) * sa, c = Y * sa + (X * co + Z * so) * ca, l = length(a, b), q = l < 0.000000001 ? 6371.0 : (Math.atan2(l, c) / l) * 6371; return (a * q) / M[0] + w / 2 - 0.5; } let u = Math.atan2(Z, X) / (2 * Math.PI); if (u < 0) u += 1; return u * w - 0.5; }
export function downOf(X, Y, Z, flat /*i*/, M /*D*/, h /*i*/) /*f*/ { if (flat) { const ca = M[1], sa = M[2], co = M[3], so = M[4], a = Z * co - X * so, b = Y * ca - (X * co + Z * so) * sa, c = Y * sa + (X * co + Z * so) * ca, l = length(a, b), q = l < 0.000000001 ? 6371.0 : (Math.atan2(l, c) / l) * 6371; return h / 2 - 0.5 - (b * q) / M[0]; } return (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * h - 0.5; }
// The first shape of a window out of the coarser grid around it (fw by fh; M: how it lies, flat: 1 for a window, 0 for the planet). crust, weak: how hard and how weak its rock is, mw by mh. x0, y0: places on the climate's grid, sw by sh
export function sprout(from /*i*/, to /*i*/, w /*i*/, pos /*F*/, s /*i*/, K, wide, rise, fz /*F*/, fw /*i*/, fh /*i*/, flat /*i*/, M /*D*/, crust /*F*/, weak /*F*/, mw /*i*/, mh /*i*/, sw /*i*/, sh /*i*/, z /*F**/, soft /*F**/, hard /*F**/, x0 /*F**/, y0 /*F**/, was /*F**/) {
  for (let i = from * w; i < to * w; i++) {
    const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], ax = X * K, ay = Y * K, az = Z * K, A = X + wide * octaves(ax, ay, az, s + 1, 4, 0.5), B = Y + wide * octaves(ax, ay, az, s + 2, 4, 0.5), C = Z + wide * octaves(ax, ay, az, s + 3, 4, 0.5), px = acrossOf(A, B, C, flat, M, fw), py = downOf(A, B, C, flat, M, fh); // coasts wind more than the coarse grid can show
    let v = softly(fz, fw, fh, flat ? 0 : 1, px, py); was[i] = v; const r = octaves(ax * 2.5, ay * 2.5, az * 2.5, s + 4, 4, 0.5), hills = 0.35 + 0.65 * smooth(-0.2, 0.3, octaves(X * 15, Y * 15, Z * 15, s + 5, 3, 0.5)), x = Math.atan2(Z, X) / (2 * Math.PI), mx = (x < 0 ? x + 1 : x) * mw - 0.5, my = (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * mh - 0.5;
    if (v > -600) v += r * rise * (v > 0 ? Math.min(900, 70 * hills + v * 0.4) : 90 * Math.exp(v / 300)); hard[i] = sample(crust, mw, mh, 1, mx, my); soft[i] = sample(weak, mw, mh, 1, mx, my) * Math.exp(0.9 * octaves(X * 70, Y * 70, Z * 70, s + 6, 3, 0.5));
    z[i] = v; x0[i] = (mx + 0.5) * (sw / mw) - 0.5; y0[i] = (my + 0.5) * (sh / mh) - 0.5;
  }
}
// Hills of its own for a window at full size, and where its cells lie on the climate's grid
export function roughen(n /*i*/, rises /*D*/, z /*F**/) { for (let i = 0; i < n; i++) { const v = z[i]; if (v < -80) continue; const e = rises[i]; z[i] = v > 60 ? v + e * Math.min(260, 20 + v * 0.16) : v + e * 55; } }
// All that is known of a window's cells before there is any land: the small hills (rises), where they lie on the climate's grid (at), how the rain differs from one valley to the next (near), the rock far below (under) and whether ice lay there, from the coarser grid around (fw by fh, M: how it lies)
export function grain(n /*i*/, pos /*F*/, k, low, s /*i*/, sw /*i*/, sh /*i*/, s1 /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/, ice /*B*/, icy /*i*/, fw /*i*/, fh /*i*/, flat /*i*/, M /*D*/, rises /*D**/, at /*F**/, near /*D**/, under /*B**/, froze /*B**/) {
  for (let i = 0; i < n; i++) {
    const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], u = Math.atan2(Z, X) / (2 * Math.PI); rises[i] = low * octaves(X * k, Y * k, Z * k, s + 8, 3, 0.5); at[i * 2] = (u < 0 ? u + 1 : u) * sw - 0.5; at[i * 2 + 1] = (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * sh - 0.5;
    near[i] = differ(X, Y, Z, s1, many); under[i] = below(X, Y, Z, s1, 4, rock, mw, mh); if (icy) { const a = within(Math.floor(acrossOf(X, Y, Z, flat, M, fw) + 0.5) | 0, 0, fw - 1), b = within(Math.floor(downOf(X, Y, Z, flat, M, fh) + 0.5) | 0, 0, fh - 1); froze[i] = ice[b * fw + a]; }
  }
}

// A team's cells at full size, from the middle grid (m wide): heights with hills and hollows of their own, what the ground is like, and where they are on the sphere
export function unfold(cells /*I*/, count /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, size /*i*/, lat /*F*/, cx /*F*/, sx /*F*/, s /*i*/, m /*i*/, mz /*F*/, mrate /*F*/, msoft /*F*/, mrain /*F*/, mmud /*F*/, mtop /*F*/, sheet /*B*/, cold /*i*/, z /*F**/, rate /*F**/, soft /*F**/, rain /*F**/, mud /*F**/, top /*F**/, froze /*B**/, pos /*F**/) {
  const mh = m >> 1; for (let c = 0; c < count; c++) {
    const i = cells[c], y = (i / w) | 0, x = (i - y * w + x0) % size, a = (x + 0.5) / 2 - 0.5, b = (y + y0 + 0.5) / 2 - 0.5, co = Math.cos(lat[y]), X = co * cx[x], Y = Math.sin(lat[y]), Z = co * sx[x]; pos[i * 3] = X; pos[i * 3 + 1] = Y; pos[i * 3 + 2] = Z;
    let v = sample(mz, m, mh, 1, a, b); if (v > -1200) { const q = noise3(X * 60, Y * 60, Z * 60, s + 30) * 0.7 + noise3(X * 120, Y * 120, Z * 120, s + 31) * 0.4; if (v < 150 && v > -150) { const Y0 = (y + y0) >> 1, X0 = x >> 1, o = Y0 * m, k = o + X0, u = mz[k]; v += q * Math.min(80, Math.max(Math.abs(mz[o + (X0 + 1 === m ? 0 : X0 + 1)] - u), Math.abs(mz[o + (X0 === 0 ? m - 1 : X0 - 1)] - u), Math.abs(mz[Y0 > 0 ? k - m : k] - u), Math.abs(mz[Y0 < mh - 1 ? k + m : k] - u))); } // no rougher than what lies around: plains stay flat
      else if (v > 0) v += q * Math.min(260, v * 0.16); }
    if (v < 1 && v > -1) v = v < 0 ? -1 : 1; z[i] = v; rate[i] = sample(mrate, m, mh, 1, a, b); mud[i] = sample(mmud, m, mh, 1, a, b); top[i] = v > 0 ? -10 : mtop[((y + y0) >> 1) * m + (x >> 1)]; soft[i] = sample(msoft, m, mh, 1, a, b); rain[i] = sample(mrain, m, mh, 1, a, b); froze[i] = cold && sheet[((y + y0) >> 1) * m + (x >> 1)] ? 1 : 0;
  }
}
export function bed(cells /*I*/, count /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, m /*i*/, mz /*F*/, z /*F**/) { for (let c = 0; c < count; c++) { const i = cells[c], y = (i / w) | 0; z[i] = Math.min(-1, sample(mz, m, m >> 1, 1, (i - y * w + x0 + 0.5) / 2 - 0.5, (y + y0 + 0.5) / 2 - 0.5)); } }
export function lean(H /*F*/, east /*F**/, north /*F**/, w /*i*/, h /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; east[i] = (H[i + R[x]] - H[i + L[x]]) / (2 * dx[y]); north[i] = (H[i + U[y]] - H[i + D[y]]) / (2 * dy); } }
// The climates of Köppen's map by the rules of Peel, Finlayson & McMahon 2007 (table 1), the dry ones first. °C and mm a month in January, July, April, October; the other months
// follow from a year's and a half-year's wave through these four. Right for 93% of 1,040 real places, where January and July alone are for 80%. Numbers: places in KOPPEN (climate.js)
export function koppen(t0, t1, t2, t3, r0, r1, r2, r3) /*i*/ {
  const tm = (t0 + t1 + t2 + t3) / 4, tc = (t0 - t1) / 2, ts = (t2 - t3) / 2, td = (t0 + t1 - t2 - t3) / 4, rm = (r0 + r1 + r2 + r3) / 4, rc = (r0 - r1) / 2, rs = (r2 - r3) / 2, rd = (r0 + r1 - r2 - r3) / 4, north = ts - 3.7320508 * tc >= 0; // north: April to September is the warmer half
  let hot = -99.0, cold = 99.0, warm = 0, year = 0.0, sum = 0.0, sd = 9999.0, sw = 0.0, wd = 9999.0, ww = 0.0, x = 1.0, y = 0.0;
  for (let m = 0; m < 12; m++) { // x, y: cosine and sine of the month
    const e = 2 * x * x - 1, t = tm + tc * x + ts * y + td * e, r = Math.max(0, rm + rc * x + rs * y + rd * e), summer = north === (m > 2 && m < 9); hot = Math.max(hot, t); cold = Math.min(cold, t); if (t >= 10) warm++; year += r; if (summer) { sum += r; sd = Math.min(sd, r); sw = Math.max(sw, r); } else { wd = Math.min(wd, r); ww = Math.max(ww, r); }
    const a = x * 0.8660254 - y * 0.5; y = y * 0.8660254 + x * 0.5; x = a;
  }
  const need = 20 * tm + (sum >= 0.7 * year ? 280 : sum <= 0.3 * year ? 0 : 140); if (year < need) return year < need / 2 ? (tm >= 18 ? 4 : 5) : tm >= 18 ? 6 : 7; if (hot < 10) return hot <= 0 ? 27 : 26;
  const least = Math.min(sd, wd); if (cold >= 18) return least >= 60 ? 1 : least >= 100 - year / 25 ? 2 : 3; let s = sd < 40 && sd < ww / 3 ? 0 : 2; if (wd < sw / 10 && (s === 2 || sum > year / 2)) s = 1; const c = hot >= 22 ? 0 : warm >= 4 ? 1 : cold < -38 ? 3 : 2;
  if (cold > 0) return s === 2 ? 12 + Math.min(c, 2) : c > 1 ? 28 + s : 8 + s * 2 + c; return s === 0 ? (c === 3 ? 30 : 15 + c) : 18 + (s - 1) * 4 + c;
}
export function four(a /*F*/, p /*i*/, q /*i*/, w /*i*/, f, k) /*f*/ { return (a[p] * (1 - f) + a[q] * f) * (1 - k) + (a[p + w] * (1 - f) + a[q + w] * f) * k; }
// Chance: no two valleys get the same rain. It stands for showers and slopes too small for the grid; its mean is 1 (measured)
export function differ(X, Y, Z, s /*i*/, many /*i*/) /*f*/ { return Math.exp(0.55 * octaves(X * 18, Y * 18, Z * 18, s + 60, many, 0.6) - 0.0065); }
// Warmth, rain and climate of every cell. near, if given: how the rain differs. where: places on the climate's grid, for a region; a planet's follow from x0, y0 and full
export function weather(cells /*I*/, count /*i*/, every /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, full /*i*/, where /*F*/, region /*i*/, z /*F*/, pos /*F*/, s /*i*/, many /*i*/, sw /*i*/, sh /*i*/, lapse, lift, T0 /*F*/, T1 /*F*/, T2 /*F*/, T3 /*F*/, R0 /*F*/, R1 /*F*/, R2 /*F*/, R3 /*F*/, u0 /*F*/, u1 /*F*/, u2 /*F*/, u3 /*F*/, v0 /*F*/, v1 /*F*/, v2 /*F*/, v3 /*F*/, E0 /*F*/, N0 /*F*/, keep /*F*/, kept /*i*/, M0 /*F*/, M1 /*F*/, M2 /*F*/, M3 /*F*/, known /*i*/, sunny /*F*/, gw /*i*/, gh /*i*/, wrap /*i*/, east /*F*/, north /*F*/, near /*D*/, given /*i*/, t0 /*F**/, t1 /*F**/, r0 /*F**/, r1 /*F**/, fall /*F**/, kop /*B**/, damp /*F**/, give /*F**/, dries /*F**/) {
  const kx = sw / full, kg = gw / full; for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c], y = (i / w) | 0, x = i - y * w + x0, Y = y + y0; let sx = region ? where[i * 2] : (x + 0.5) * kx - 0.5; const sy = clamp(region ? where[i * 2 + 1] : (Y + 0.5) * kx - 0.5, 0, sh - 1.0001); if (sx < 0) sx += sw; else if (sx >= sw) sx -= sw;
    const a = sx | 0, b = sy | 0, f = sx - a, k = sy - b, p = b * sw + a, q = b * sw + (a + 1 === sw ? 0 : a + 1), high = clamp(z[i], 0, 12000) * lapse, ta = four(T0, p, q, sw, f, k) - high, tb = four(T1, p, q, sw, f, k) - high; t0[i] = ta; t1[i] = tb; if (z[i] <= 0) continue;
    const X = (x + 0.5) * kg - 0.5, Z = (Y + 0.5) * kg - 0.5, gx = lift * (sample(east, gw, gh, wrap, X, Z) - four(E0, p, q, sw, f, k)), gy = lift * (sample(north, gw, gh, wrap, X, Z) - four(N0, p, q, sw, f, k)); // how much steeper it is here than in the climate's whole cell, whose slope has had its rain already: mountains move rain about, but make none
    const local = given ? near[i] : differ(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], s, many);
    const ra = four(R0, p, q, sw, f, k) * local * power(clamp(four(u0, p, q, sw, f, k) * gx + four(v0, p, q, sw, f, k) * gy, -1.5, 1.5)), rb = four(R1, p, q, sw, f, k) * local * power(clamp(four(u1, p, q, sw, f, k) * gx + four(v1, p, q, sw, f, k) * gy, -1.5, 1.5)); r0[i] = ra; r1[i] = rb;
    const rc = four(R2, p, q, sw, f, k) * local * power(clamp(four(u2, p, q, sw, f, k) * gx + four(v2, p, q, sw, f, k) * gy, -1.5, 1.5)), rd = four(R3, p, q, sw, f, k) * local * power(clamp(four(u3, p, q, sw, f, k) * gx + four(v3, p, q, sw, f, k) * gy, -1.5, 1.5)), tc = four(T2, p, q, sw, f, k) - high, td = four(T3, p, q, sw, f, k) - high;
    let na = 0.0, nb = 0.0, nc = 0.0, nd = 0.0; if (known) { na = four(M0, p, q, sw, f, k); nb = four(M1, p, q, sw, f, k); nc = four(M2, p, q, sw, f, k); nd = four(M3, p, q, sw, f, k); }
    const grow = thirst(ta, tb, tc, td, sunny, 36 + ((sy + 0.5) | 0) * 12, na, nb, nc, nd, known, clamp(z[i], 0, 12000)), rain = (ra + rb + rc + rd) * 3, back = Math.min(Math.min(rain, grow), spent(rain, grow) * (kept ? four(keep, p, q, sw, f, k) : 1));
    damp[i] = rain / Math.max(60, grow); fall[i] = rain; kop[i] = koppen(ta, tb, tc, td, ra, rb, rc, rd); give[i] = Math.max(0, rain - back); dries[i] = Math.max(0, grow - back);
  }
}
// What grows there, by climate and by d, the share of the thirst of the air that rain can meet. Grass gives way to forest where rain can just about meet it (0.95), savanna to dry forest at 1 and to rainforest at 1.2, and forests of needles begin
// below 1 °C: fitted to 30 well known places in the Americas, with their real climate. B: the numbers of ice, alpine, tundra, hot desert, cold desert, savanna, steppe, rainforest, dry forest, scrub, temperate rainforest, grassland, temperate forest, boreal forest, mixed forest, marsh, lake, salt flat
export function plants(cells /*I*/, count /*i*/, every /*i*/, bio /*B**/, B /*I*/, z /*F*/, down /*I*/, lake /*B*/, kop /*B*/, damp /*F*/, t0 /*F*/, t1 /*F*/, rain /*F*/, water /*F*/, dy, flat) {
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c]; if (z[i] <= 0) continue; if (lake[i]) { bio[i] = lake[i] === 1 ? B[16] : B[17]; continue; } const k = kop[i], d = damp[i], j = down[i], slope = j >= 0 ? (z[i] - Math.max(0, z[j])) / dy : 0; let b = 14;
    if (k === 27) b = 0; else if (k === 26) b = z[i] > 1500 ? 1 : 2; else if (k === 4) b = 3; else if (k === 5) b = 4; else if (k === 6) b = d > 0.39 ? 5 : 6; else if (k === 7) b = 6; else if (k < 3) b = 7; else if (k === 3) b = d > 1.12 ? 7 : d > 0.92 ? 8 : 5; else if (k < 10) b = 9; else if (k < 15 || k === 28 || k === 29) b = rain[i] > 1900 && (t0[i] + t1[i]) / 2 < 16 ? 10 : d < 0.81 ? 11 : 12; else if (k === 17 || k === 20 || k === 21 || k > 23 || (t0[i] + t1[i]) / 2 < 1) b = 13; else if (d < 0.81) b = 11; else if (k === 15 || k === 18 || k === 22) b = 12;
    if (slope < flat && z[i] < 400 && k < 26 && (d > 0.86 || water[i] > 300)) b = 15; bio[i] = B[b]; // marsh: flat ground that stays wet, or by a large river. Calibrated on the Earth's real heights and climate: 5% of its land; older maps say 3 to 10, the newest up to 13 (Lehner et al. 2025)
  }
}
// The rock at a place, with ragged edges
export function below(X, Y, Z, s /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/) /*i*/ { const a = 0.016 * octaves(X * 45, Y * 45, Z * 45, s + 90, many, 0.5), b = 0.016 * octaves(X * 45, Y * 45, Z * 45, s + 91, many, 0.5), u = Math.atan2(Z - a, X + a) / (2 * Math.PI) + 1, v = 0.5 - Math.asin(clamp(Y + b, -1, 1)) / Math.PI, k = rock[within((v * mh) | 0, 0, mh - 1) * mw + (((u * mw) | 0) % mw)]; return k ? k : 3; }
// The rock under each cell (under, if it is known). Loose sand, gravel and mud cover it where rivers have been wide and slow, and wherever the land is flat: slope below flat, which on the real heights of the Earth gives the 30% of the land they cover there (Dürr et al. 2005)
export function stone(cells /*I*/, count /*i*/, every /*i*/, out /*B**/, z /*F*/, down /*I*/, area /*F*/, big, flat, dy, pos /*F*/, s /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/, under /*B*/, known /*i*/) {
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c]; if (z[i] <= 0) continue; const j = down[i], fall = j >= 0 ? (z[i] - Math.max(0, z[j])) / dy : 0; if (fall < flat || (area[i] > big && z[i] < 350)) { out[i] = 8; continue; }
    out[i] = known ? under[i] : below(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], s, many, rock, mw, mh);
  }
}

/* ---------- pictures ---------- */

export function byte(x) /*i*/ { return x <= 0 ? 0 : x >= 255 ? 255 : (x + 0.5) | 0; }
// What grows there, seen from above: from bare ground over grass to closed forest, by warmth and by how much stays damp
export function green(cells /*I*/, count /*i*/, every /*i*/, r /*B**/, g /*B**/, b /*B**/, z /*F*/, bio /*B*/, lake /*i*/, salt /*i*/, t0 /*F*/, t1 /*F*/, damp /*F*/) {
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c], land = z[i] > 0; if (land && bio[i] === lake) { r[i] = 70; g[i] = 110; b[i] = 134; continue; } if (land && bio[i] === salt) { r[i] = 226; g[i] = 216; b[i] = 196; continue; }
    const hot = Math.max(t0[i], t1[i]), cold = Math.min(t0[i], t1[i]), wet = land ? damp[i] : 0.6, w = smooth(4, 24, (hot + cold) / 2), j = smooth(20, 25, cold) * smooth(0.9, 1.4, wet) * 0.6, m = smooth(0.1, 0.42, wet), f = smooth(0.42, 1.05, wet) * smooth(9, 14, hot) * 0.92, t = 1 - smooth(6, 12, hot), ice = 1 - smooth(-1.5, 2.5, hot);
    r[i] = byte(mix(mix(mix(mix(mix(mix(170, 216, w), mix(136, 164, w), m), mix(44, 44, w), f), 30, j), 132, t), 240, ice)); g[i] = byte(mix(mix(mix(mix(mix(mix(156, 184, w), mix(136, 148, w), m), mix(66, 84, w), f), 70, j), 126, t), 244, ice)); b[i] = byte(mix(mix(mix(mix(mix(mix(130, 134, w), mix(92, 84, w), m), mix(46, 36, w), f), 28, j), 104, t), 248, ice));
  }
}
export function grit(x, y, s /*i*/) /*f*/ { return noise(x * 1.3, y * 1.3, s + 201) * 0.6 + noise(x * 3.1, y * 3.1, s + 202) * 0.4; }
// The ground as pixels: X by Y from (x0, y0), S for each cell. how: 0 nature, 1 one thing in color, 2 atlas. V: heights with a rim of 2, G: grit, both (X + 4) by (Y + 4). skip: rows of the grid that are missing at the top. hot: °C times 3, plus 128
export function paint(data /*B**/, V /*F**/, G /*F**/, X /*i*/, Y /*i*/, x0 /*i*/, y0 /*i*/, S, how /*i*/, wash /*i*/, z /*F*/, lake /*B*/, r0 /*B*/, g0 /*B*/, b0 /*B*/, hot /*B*/, w /*i*/, h /*i*/, wrap /*i*/, dy, dx /*F*/, K, bump, light, s /*i*/, skip /*i*/) {
  const Q = X + 4, close = S > 2.4; for (let y = -2; y < Y + 2; y++) for (let x = -2; x < X + 2; x++) {
    const px = (x + x0 + 0.5) / S - 0.5, py = (y + y0 + 0.5) / S - 0.5 - skip, e = close ? softly(z, w, h, wrap, px, py) : sample(z, w, h, wrap, px, py), t = grit(px / K, (py + skip) / K, s), at = (y + 2) * Q + x + 2; let v = e + bump * t; if (v < 1 && (e > 3 || lake[within(Math.round(py) | 0, 0, h - 1) * w + ((Math.round(px) | 0) + w) % w])) v = 1; V[at] = v; G[at] = t;
  }
  for (let y = 0; y < Y; y++) {
    const py = (y + y0 + 0.5) / S - 0.5 - skip, up = py + skip, wide = dx[within(Math.round(py) | 0, 0, h - 1)]; for (let x = 0; x < X; x++) {
      const px = (x + x0 + 0.5) / S - 0.5, at = (y + 2) * Q + x + 2, v = V[at], o = (y * X + x) * 4; let r = 0.0, g = 0.0, b = 0.0;
      if (v > 0) {
        const t = G[at], jx = px + t * 1.3 * K, jy = py + t * 1.3 * K; r = sampleB(r0, w, h, wrap, jx, jy); g = sampleB(g0, w, h, wrap, jx, jy); b = sampleB(b0, w, h, wrap, jx, jy);
        const a = ((Math.max(0, V[at + 1]) - Math.max(0, V[at - 1])) / 2 / wide) * light, q = ((Math.max(0, V[at + Q]) - Math.max(0, V[at - Q])) / 2 / dy) * light, steep = Math.sqrt(a * a + q * q), l = (0.64 + 0.6 * a + 0.6 * q) / Math.sqrt(1 + a * a + q * q) / 0.64, f = how === 2 ? 0.74 + 0.26 * l : how === 1 ? 0.6 + 0.4 * l : 0.34 + 0.66 * l;
        if (how === 0) { const rock = smooth(0.5, 1.5, steep) * 0.45, n = 1 + t * 0.12; r = mix(r, 128, rock) * n; g = mix(g, 116, rock) * n; b = mix(b, 104, rock) * n; }
        r *= f; g *= f; b *= f; if (how === 2 && (V[at - 1] <= 0 || V[at + 1] <= 0 || V[at - Q] <= 0 || V[at + Q] <= 0)) { r = mix(r, 62, 0.75); g = mix(g, 40, 0.75); b = mix(b, 24, 0.75); }
      } else if (how === 2) { const d = clamp(-v / 4200, 0, 1), e = -v, wave = e < 260 && Math.sin(e * 0.095) > 0.75 ? 12 * (1 - e / 260) : 0; r = mix(199, 156, d) - wave; g = mix(207, 176, d) - wave; b = mix(189, 170, d) - wave; }
      else {
        const e = -v, shelf = Math.exp(-e / 160), d = clamp(e / 5600, 0, 1), sh = clamp(1 + ((V[at + 1] - V[at - 1]) / wide + (V[at + Q] - V[at - Q]) / dy) * light * 0.09, 0.8, 1.2); r = (mix(30, 8, d) + shelf * 62) * sh; g = (mix(74, 26, d) + shelf * 86) * sh; b = (mix(118, 62, d) + shelf * 52) * sh;
        if (how === 1 && wash) { r = mix(r, sampleB(r0, w, h, wrap, px, py), 0.82); g = mix(g, sampleB(g0, w, h, wrap, px, py), 0.82); b = mix(b, sampleB(b0, w, h, wrap, px, py), 0.82); } else if (how === 1) { r = mix(r, 164, 0.72); g = mix(g, 184, 0.72); b = mix(b, 196, 0.72); }
        else { const heat = (sampleB(hot, w, h, wrap, px, py) - 128) / 3; if (heat < 0) { const ice = 1 - smooth(-4, -2, heat + grit(px / K / 2, up / K / 2, s + 9) * 1.1); r = mix(r, 226, ice); g = mix(g, 234, ice); b = mix(b, 240, ice); } }
      }
      const grain = how === 2 ? noise(px / K * 6, up / K * 6, 7) * 3 + noise(px / K / 10, up / K / 10, 8) * 5 : 0; data[o] = byte(r + grain); data[o + 1] = byte(g + grain); data[o + 2] = byte(b + grain * 0.8); data[o + 3] = v > 0 ? 255 : 252; /* the view tells sea from land by this */
    }
  }
}

/* ---------- tides (see tides.js) ---------- */

// The sea between the middles of four neighbor cells. K: how much water fits through each of its four ways (m; north, south, west, east way: shallow places in a row hold it back,
// places side by side help one another), rough: what is left of the sea floor's heights after a tilted plane (m2), wet: the sea's share of every cell. k: cells of z in one of the coarse ones
export function soundings(z /*F*/, W /*i*/, k /*i*/, w /*i*/, h /*i*/, least, K /*D**/, rough /*D**/, wet /*D**/) {
  const q = k >> 1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) if (z[(y * k + b) * W + x * k + a] < 0) n++; wet[y * w + x] = n / (k * k); }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) {
    const c = y * w + x, X = x * k + q, Y = y * k + q; let m = 0.0, t = 0.0, sx = 0.0, sy = 0.0;
    for (let way = 0; way < 4; way++) { let all = 0.0; for (let r = 0; r < q; r++) { let s = 0.0, open = 1; for (let e = 0; e < k; e++) { const a = way === 0 || way === 1 ? e : way === 2 ? r : q + r, b = way === 0 ? r : way === 1 ? q + r : e, v = z[(Y + b) * W + ((X + a) % W)]; if (v >= 0) open = 0; else s += 1 / Math.max(least, -v); } if (open) all += k / s; } K[c * 4 + way] = all / q; }
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const v = z[(Y + b) * W + ((X + a) % W)], p = a - (k - 1) / 2, o = b - (k - 1) / 2; if (v < 0) { m += 1; t += v; sx += v * p; sy += v * o; } }
    rough[c] = 0; if (m === k * k) { const s2 = (k * k * (k * k - 1.0)) / 12; t /= m; sx /= s2; sy /= s2; let d = 0.0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const u = z[(Y + b) * W + ((X + a) % W)] - t - sx * (a - (k - 1) / 2) - sy * (b - (k - 1) / 2); d += u * u; } rough[c] = d / m; }
  }
}
// Laplace's equations at every such corner, solved for the flow (m2/s for each m/s2 of push): E, 12 numbers a corner: what the ways north, south, west, east and the turning do (complex), and the
// weights of the two ways along x and along y. om: 1/s, drag: 1/s, spin: 2 x the planet's turn, 1/s
export function turning(E /*D**/, K /*D*/, drag /*D*/, w /*i*/, h /*i*/, om, spin, grav, radius) {
  const step = (2 * Math.PI) / w; for (let y = 0; y < h - 1; y++) { const la = Math.PI * (0.5 - (y + 1) / h), dx = radius * step * Math.cos(la), dy = (radius * Math.PI) / h, f = spin * Math.sin(la); for (let x = 0; x < w; x++) {
    const c = y * w + x, e = c * 12, n = K[c * 4], s = K[c * 4 + 1], l = K[c * 4 + 2], r = K[c * 4 + 3], X = (n + s) / 2, Y = (l + r) / 2; for (let i = 0; i < 12; i++) E[e + i] = 0; if (X + Y <= 0) continue;
    const H = (X + Y) / 2, q = (X * Y) / (H * H), a = drag[c], re = a * a - om * om + f * f * q, im = 2 * a * om, m = grav / (re * re + im * im), p = (a * re + om * im) * m, u = (om * re - a * im) * m, kx = (0.5 * dy) / dx, ky = (0.5 * dx) / dy, t = f * q * H * m;
    E[e] = p * n * kx; E[e + 1] = u * n * kx; E[e + 2] = p * s * kx; E[e + 3] = u * s * kx; E[e + 4] = p * l * ky; E[e + 5] = u * l * ky; E[e + 6] = p * r * ky; E[e + 7] = u * r * ky; E[e + 8] = t * re; E[e + 9] = -t * im; E[e + 10] = X > 0 ? n / (n + s) : 0.5; E[e + 11] = Y > 0 ? l / (l + r) : 0.5;
  } }
}
// Gauss's elimination for one front of the tree: a has n rows of n + 1 complex numbers (the last is the right side), the first m unknowns go out, two at a time
export function eliminate(a /*D**/, at /*i*/, n /*i*/, m /*i*/) {
  const wide = (n + 1) * 2; for (let k = 0; k < m; k += 2) {
    const two = k + 1 < m ? 1 : 0, p = at + k * wide, q = p + wide; for (let t = 0; t <= two; t++) { const o = p + t * wide, c = (k + t) * 2; if (t) { const x = a[o + c - 2], y = a[o + c - 1]; for (let j = c; j < wide; j += 2) { const r = a[p + j], i = a[p + j + 1]; a[o + j] -= x * r - y * i; a[o + j + 1] -= x * i + y * r; } }
      const r = a[o + c], i = a[o + c + 1], d = 1 / (r * r + i * i), u = r * d, v = -i * d; for (let j = c + 2; j < wide; j += 2) { const x = a[o + j], y = a[o + j + 1]; a[o + j] = x * u - y * v; a[o + j + 1] = x * v + y * u; } }
    const from = (k + 1 + two) * 2, hr = a[p + k * 2 + 2], hi = a[p + k * 2 + 3]; for (let t = k + 1 + two; t < n; t++) { const o = at + t * wide, r = a[o + k * 2], i = a[o + k * 2 + 1];
      if (two) { const e = a[o + k * 2 + 2] - r * hr + i * hi, f = a[o + k * 2 + 3] - r * hi - i * hr; for (let j = from; j < wide; j += 2) { const x = a[p + j], y = a[p + j + 1], z = a[q + j], w = a[q + j + 1]; a[o + j] = a[o + j] - r * x + i * y - e * z + f * w; a[o + j + 1] = a[o + j + 1] - r * y - i * x - e * w - f * z; } }
      else for (let j = from; j < wide; j += 2) { const x = a[p + j], y = a[p + j + 1]; a[o + j] -= r * x - i * y; a[o + j + 1] -= r * y + i * x; } } }
}
// The whole sea at once: (i om / soft) M v + S v = -(i om / soft) M f, where v is the surface's height against the one the pull asks for. The unknowns leave in an order that cuts the sea into halves
// again and again (nested dissection, George 1973). Every node has: own (how many it takes out), all (with those it passes on), its corners (eAt, four places each) and where its leftover goes in the next node (to)
export function solveTide(nodes /*i*/, own /*I*/, all /*I*/, kids /*I*/, names /*I*/, eFrom /*I*/, eId /*I*/, eAt /*I*/, toFrom /*I*/, to /*I*/, E /*D*/, mass /*D*/, om, fr /*D*/, fi /*D*/, vr /*D**/, vi /*D**/, a /*D**/, U /*D**/, hold /*I**/) {
  let top = 0, deep = 0, u = 0, nm = 0; for (let t = 0; t < nodes; t++) {
    const n = all[t], m = own[t], wide = (n + 1) * 2, A = top; for (let i = A; i < A + n * wide; i++) a[i] = 0;
    let base = A; for (let c = 0; c < kids[t]; c++) { const kid = hold[deep - 1 - c], less = all[kid] - own[kid], row = (less + 1) * 2, f = toFrom[kid]; base -= less * row; for (let i = 0; i < less; i++) { const o = A + to[f + i] * wide, s = base + i * row; for (let j = 0; j < less; j++) { const p = o + to[f + j] * 2; a[p] += a[s + j * 2]; a[p + 1] += a[s + j * 2 + 1]; } a[o + n * 2] += a[s + less * 2]; a[o + n * 2 + 1] += a[s + less * 2 + 1]; } }
    for (let q = eFrom[t]; q < eFrom[t + 1]; q++) { const e = eId[q] * 12, gx = E[e + 10], gy = E[e + 11]; for (let i = 0; i < 4; i++) { const r = eAt[q * 4 + i]; if (r < 0) continue; const xi = i === 0 ? -gx : i === 1 ? gx : i === 2 ? gx - 1 : 1 - gx, yi = i === 0 ? gy : i === 1 ? 1 - gy : i === 2 ? -gy : gy - 1; for (let j = 0; j < 4; j++) {
      const s = eAt[q * 4 + j]; if (s < 0) continue; const xj = j === 0 ? -gx : j === 1 ? gx : j === 2 ? gx - 1 : 1 - gx, yj = j === 0 ? gy : j === 1 ? 1 - gy : j === 2 ? -gy : gy - 1, z = xi * yj - yi * xj, p = A + r * wide + s * 2; let x = E[e + 8] * z, y = E[e + 9] * z;
      const side = i < 2 ? 0 : 2, edge = (i & 1) ? 6 : 4; if (i === j) { x += E[e + side] + E[e + edge]; y += E[e + side + 1] + E[e + edge + 1]; } else if ((i ^ j) === 1) { x -= E[e + side]; y -= E[e + side + 1]; } else if ((i ^ j) === 2) { x -= E[e + edge]; y -= E[e + edge + 1]; } a[p] += x; a[p + 1] += y; } } }
    for (let i = 0; i < m; i++) { const c = names[nm + i], k = om * mass[c], p = A + i * wide; a[p + i * 2 + 1] += k; a[p + n * 2] += k * fi[c]; a[p + n * 2 + 1] -= k * fr[c]; }
    eliminate(a, A, n, m); for (let i = 0; i < m; i++) { const p = A + i * wide; for (let j = (i + 1) * 2; j < wide; j++) { U[u] = a[p + j]; u++; } }
    deep -= kids[t]; hold[deep] = t; deep++; const less = n - m, row = (less + 1) * 2; let o = base; for (let i = m; i < n; i++) { const p = A + i * wide + m * 2; for (let j = 0; j < row; j++) { a[o] = a[p + j]; o++; } } top = o; nm += n;
  }
  for (let t = nodes - 1; t >= 0; t--) { const n = all[t], m = own[t]; nm -= n; for (let i = m - 1; i >= 0; i--) { u -= (n - i) * 2; let x = U[u + (n - i - 1) * 2], y = U[u + (n - i - 1) * 2 + 1]; for (let j = i + 1; j < n; j++) { const c = names[nm + j], p = u + (j - i - 1) * 2; x -= U[p] * vr[c] - U[p + 1] * vi[c]; y -= U[p] * vi[c] + U[p + 1] * vr[c]; } const c = names[nm + i]; vr[c] = x; vi[c] = y; } }
}
// What the flow at the corners loses to the drag, as the equations have it: loss adds W for every corner, speed the square of the greatest speed (m2/s2) that loses as much
export function racing(speed /*D**/, loss /*D**/, vr /*D*/, vi /*D*/, E /*D*/, K /*D*/, drag /*D*/, w /*i*/, h /*i*/, grav, radius) {
  const step = (2 * Math.PI) / w, dy = (radius * Math.PI) / h; for (let y = 0; y < h - 1; y++) { const dx = radius * step * Math.cos(Math.PI * (0.5 - (y + 1) / h)); for (let x = 0; x < w; x++) {
    const c = y * w + x, e = c * 12, i = c * 4, H = (K[i] + K[i + 1] + K[i + 2] + K[i + 3]) / 4; if (H <= 0) continue; const b = y * w + (x + 1 === w ? 0 : x + 1), l = c + w, r = b + w, gx = E[e + 10], gy = E[e + 11];
    const nr = vr[b] - vr[c], ni = vi[b] - vi[c], sr = vr[r] - vr[l], si = vi[r] - vi[l], wr = vr[c] - vr[l], wi = vi[c] - vi[l], er = vr[b] - vr[r], ei = vi[b] - vi[r], xr = gx * nr + (1 - gx) * sr, xi = gx * ni + (1 - gx) * si, yr = gy * wr + (1 - gy) * er, yi = gy * wi + (1 - gy) * ei;
    const q = 0.5 * 1035 * grav * (E[e] * (nr * nr + ni * ni) + E[e + 2] * (sr * sr + si * si) + E[e + 4] * (wr * wr + wi * wi) + E[e + 6] * (er * er + ei * ei) - 2 * E[e + 9] * (xr * yi - xi * yr)); loss[c] += q; speed[c] += Math.max(0, q) / (0.5 * 1035 * drag[c] * H * dx * dy); } }
}

export const LOOPS = [smooth, clamp, mix, within, hash, noise, noise3, octaves, rough, chance, sample, sampleB, softly, refine, reduce, smear, wander, start, add, above, pickF, pickB, putF, putB, theirs, nowhere, spots, put, flood, berm, seabed, pond, lowered, wear, sway, mudUp, drain, along, lakes, shrink, total, seas, thirst, spent, supply, plug, cellAt, ball, layers, belt, age, bury, extent, once, near, stir, sag, push, floorAt, lay, share, settle, bedrock, tally, drown, whole, lowLand, blend, press, blowing, links, through, raining, drag, masses, knit, pairs, lump, sweep, rest, gather, spread, dot, shift, halves, exact, corner, streams, dense, winter, mingle, brought, regions, missing, lift, tail, degrees, look, sheets, feed, shadow, topped, dried, widen, glare, between, basal, footing, creep, calve, sink, rub, upwind, blown, valley, valleys, grind, cover, unfold, bed, lean, koppen, four, weather, plants, stone, byte, green, grit, paint, table, balance, hydro, depth, patch, steam, trade, ashore, soundings, turning, eliminate, solveTide, racing, highest, length, lying, sprout, acrossOf, downOf, roughen, differ, below, grain, power, draw];
export const wake = async (module = null) => ready(module || await compile(), run, 96);
LOOPS.push(offing, heal, tear, fallen, underAt, alone, darn);
export const run = learn(LOOPS); // run.flood(...) and so on: as WebAssembly once that is ready
