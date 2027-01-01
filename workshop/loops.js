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
// Which way water runs; gives the number of land cells. done: 0 dry so far, 1 reached by the water, 2 settled. O: a small working space
export function flood(z /*F*/, fill /*F**/, down /*I**/, done /*B**/, next /*I**/, pit /*I**/, order /*I**/, head /*I**/, most /*i*/, cells /*I*/, count /*i*/, every /*i*/, w /*i*/, h /*i*/, open /*i*/, dy, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, odds /*F*/, salt /*i*/, O /*I**/) /*i*/ {
  const n = w * h, straight = 1 / dy; let m = 0, a = 0, b = 0, low = most, wait = 0, from = 0;
  for (let i = 0; i < n; i++) { done[i] = 1; down[i] = -1; } for (let k = 0; k < most; k++) head[k] = -1; for (let c = 0; c < count; c++) { const i = every ? c : cells[c]; if (z[i] > 0) done[i] = 0; }
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c]; if (z[i] <= 0) continue; const y = (i / w) | 0, x = i - y * w; if (open && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) { done[i] = 1; low = Math.min(low, put(i, z[i], next, head, most)); wait++; }
    for (let k = 0; k < 4; k++) { const j = i + (k === 0 ? L[x] : k === 1 ? R[x] : k === 2 ? U[y] : D[y]); if (z[j] <= 0 && done[j] !== 2) { done[j] = 2; low = Math.min(low, put(j, 0, next, head, most)); wait++; } }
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
    if (land) { down[i] = to; done[i] = 2; order[m++] = i; }
  }
  return m;
}
export function spill(z /*F**/, i0 /*i*/, load0, w /*i*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, mine /*B*/, owned /*i*/, salt /*i*/) {
  let i = i0, load = load0; for (let k = 0; k < 12 && load > 0; k++) { if (z[i] < -400) return; const need = 3 - z[i]; if (z[i] <= 0) { if (load < need || (owned && mine[i] === 0)) { z[i] = Math.min(-0.5, z[i] + load); return; } z[i] = 3; load -= need; } const y = (i / w) | 0, x = i - y * w, d = (hash(i, k, salt) * 4) | 0; i += d === 0 ? L[x] : d === 1 ? R[x] : d === 2 ? U[y] : D[y]; }
}
export function wear(z /*F**/, iso /*F*/, soft /*F*/, rain /*F*/, drop /*F**/, area /*F**/, load /*F**/, was /*F*/, fill /*F*/, down /*I*/, order /*I*/, m /*i*/, w /*i*/, dy, dx /*F*/, far /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, mine /*B*/, owned /*i*/, fed /*i*/, dt, cut, tau, settle, delta, lift, salt /*i*/) {
  const back = dt / tau, ky = dy / 1000000.0; for (let q = 0; q < m; q++) { const i = order[q]; area[i] += dx[(i / w) | 0] * ky * rain[i]; } for (let q = m - 1; q >= 0; q--) { const i = order[q], j = down[i]; if (j >= 0) area[j] += area[i]; }
  for (let q = 0; q < m; q++) {
    const i = order[q], j = down[i], y = (i / w) | 0, up = (z[i] + drop[i] + back * Math.max(iso[i], 0) + lift * dt) / (1 + back); if (j < 0) { z[i] = Math.max(1, fed ? z[i] : up); continue; }
    const d = i - j, long = d === w || d === -w ? dy : ((j / w) | 0) === y ? dx[y] : far[y], to = z[j] > 0 ? z[j] : 0, F = (soft[i] * cut * 1000 * dt * Math.sqrt(area[i])) / long; let v = up <= to ? up : (up + F * to) / (1 + F); const top = to + long * 0.5; if (v > top) v = top; z[i] = v < 1 ? 1 : v;
  }
  for (let q = m - 1; q >= 0; q--) {
    const i = order[q], j = down[i], own = dx[(i / w) | 0] * ky, full = load[i] + Math.max(0, was[i] - z[i]), pool = fill[i] - was[i], left = Math.min(full, pool > 1 ? Math.min(pool, full * 0.4) : Math.min((settle * full * own) / area[i], 40 * dt)), rest = full - left; drop[i] = left; load[i] = rest;
    if (j >= 0) { if (z[j] <= 0) spill(z, j, rest * delta, w, L, R, U, D, mine, owned, salt); else load[j] += rest; }
  }
}
export function mudUp(z /*F**/, fill /*F*/, order /*I*/, m /*i*/, froze /*B*/, some /*i*/) { for (let q = 0; q < m; q++) { const i = order[q], d = fill[i] - z[i]; if (d > 0 && d < 70 && !(some && froze[i])) z[i] = fill[i]; } }
export function drain(water /*F**/, give /*F*/, dries /*F*/, down /*I*/, order /*I*/, m /*i*/, w /*i*/, dy, dx /*F*/) { // m3 a second
  for (let q = 0; q < m; q++) { const i = order[q]; water[i] += (give[i] * dx[(i / w) | 0] * dy) / 1000 / 31500000.0; } const dry = 0.000000022 * Math.sqrt(dy); for (let q = m - 1; q >= 0; q--) { const i = order[q], j = down[i]; if (j >= 0) water[j] += Math.max(0, water[i] - dries[i] * dry * Math.sqrt(water[i])); }
}
export function along(f /*F**/, down /*I*/, order /*I*/, m /*i*/) { for (let q = m - 1; q >= 0; q--) { const i = order[q], j = down[i]; if (j >= 0) f[j] += f[i]; } }
// Hollows that hold water: 1, or 2 where it dries up and leaves salt. A lake is as large as what flows into it can keep up against the sun, and at most as large as the
// Caspian Sea: larger ones have long cut their way out. water: m3 a second, dries: mm a year
export function lakes(on /*B**/, seen /*B**/, all /*I**/, fill /*F*/, z /*F*/, damp /*F*/, water /*F*/, dries /*F*/, cells /*I*/, count /*i*/, every /*i*/, w /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let c = 0; c < count; c++) {
    const s = every ? c : cells[c]; if (seen[s] || z[s] <= 0 || fill[s] - z[s] < 6) continue; let m = 1, deep = 0.0, d = 0.0, sun = 0.0, flow = 0.0, lo = 100000.0, hi = -100000.0; all[0] = s; seen[s] = 1;
    for (let q = 0; q < m; q++) { const j = all[q], y = (j / w) | 0, x = j - y * w; deep = Math.max(deep, fill[j] - z[j]); d += damp[j]; sun += dries[j]; flow = Math.max(flow, water[j]); lo = Math.min(lo, z[j]); hi = Math.max(hi, z[j]); for (let e = 0; e < 4; e++) { const k = j + (e === 0 ? L[x] : e === 1 ? R[x] : e === 2 ? U[y] : D[y]); if (seen[k] === 0 && z[k] > 0 && fill[k] - z[k] >= 6) { seen[k] = 1; all[m++] = k; } } }
    if (m < 3 || deep < 14) continue; const cell = dy * dx[(s / w) | 0], most = Math.min(320000000000.0, flow * 31500000000.0 / (120 + sun / m)) / cell; let line = hi; // how many cells it can fill; then the level that covers so many
    if (most < m) { let a = lo, b = hi; for (let k = 0; k < 14; k++) { line = (a + b) / 2; let n = 0; for (let q = 0; q < m; q++) if (z[all[q]] <= line) n++; if (n > most) b = line; else a = line; } line = a; }
    const salt = d / m < 0.3 && most < m * 0.5; for (let q = 0; q < m; q++) { const j = all[q]; if (z[j] <= line) on[j] = 1; else if (salt && z[j] < lo + (hi - lo) * 0.25) on[j] = 2; }
  }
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
export function layers(N /*i*/, P /*F*/, most /*i*/, on /*I*/, count /*i*/, M /*D*/, C /*D*/, rank /*D*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, kind /*B**/, thick /*F*/, born /*F*/, own /*I**/, loc /*I**/, hit /*F**/, more /*F**/, gain /*F**/, melt /*F**/, arc /*F**/, met /*I**/, gaps /*I**/) /*i*/ {
  let holes = 0; for (let i = 0; i < N; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let top = -1, tj = 0;
    for (let q = 0; q < count; q++) {
      const p = on[q], c = p * 4; if (C[c] * x + C[c + 1] * y + C[c + 2] * z < C[c + 3]) continue;
      const m = p * 9, X = M[m] * x + M[m + 3] * y + M[m + 6] * z, Y = M[m + 1] * x + M[m + 4] * y + M[m + 7] * z, Z = M[m + 2] * x + M[m + 5] * y + M[m + 8] * z; let r = rows[((Y + 1) * 4096) | 0]; if (r < R - 1 && Y >= edge[r + 1]) r++; // the cell as in cellAt; a call for each would take longer than the rest
      const A = Math.abs(X), B = Math.abs(Z), b = A > B, t = b ? B / (A + 0.000000000001) : A / B, w = n[r]; let u = t * (0.125 - (t - 1) * (0.0389454 + 0.0105521 * t)); if (!b) u = 0.25 - u; if (X < 0) u = 0.5 - u; if (Z < 0) u = 1 - u; let g = (u * w) | 0; if (g >= w) g = 0; else if (g < 0) g = w - 1;
      const j = p * N + first[r] + g, k = kind[j]; if (k === 0) continue;
      if (top < 0) { top = p; tj = j; continue; }
      const tk = kind[tj], up = k !== tk ? k > tk : k === 2 ? rank[p] > rank[top] : born[j] + rank[p] * 60 > born[tj] + rank[top] * 60, over = up ? p : top, wj = up ? j : tj, l = up ? top : p, lj = up ? tj : j;
      if (kind[lj] === 2) { hit[i] += 1; more[i] += thick[lj] * 0.42; gain[i] += 1.5; const key = over < l ? over * most + l : l * most + over; met[key] += 1; } else if (kind[wj] === 2) { gain[i] += 1; more[i] += 2.6; melt[i] += 1; } else arc[i] += 1;
      kind[lj] = 0; top = over; tj = wj;
    }
    if (top >= 0) { own[i] = top; loc[i] = tj; } else { own[i] = -1; gaps[holes++] = i; }
  } return holes;
}
export function belt(a /*F**/, old /*F**/, own /*I*/, nb /*I*/, N /*i*/) { // what happens at an edge happens in a belt, not in single cells
  for (let i = 0; i < N; i++) old[i] = a[i]; for (let i = 0; i < N; i++) { const v = old[i]; if (v === 0) continue; a[i] -= v * 0.6; for (let q = i * 8; q < i * 8 + 8; q++) { const j = nb[q]; if (own[j] === own[i]) a[j] += v * 0.075; } }
}
// One step in the life of the crust, and what it will remember of it. loc: where each place's crust lies in the arrays of its plate
export function age(N /*i*/, P /*F*/, nb /*I*/, own /*I*/, loc /*I*/, step, damp /*F*/, sunny /*F*/, more /*F*/, gain /*F*/, arcs /*F*/, melt /*F*/, hit /*F*/, kind /*B**/, thick /*F**/, fresh /*F**/, volc /*F**/, fold /*F**/, old /*F**/, arc /*F**/, clash /*F**/, torn /*F*/, peat /*F**/, salt /*F**/, ooze /*F**/) {
  for (let i = 0; i < N; i++) {
    if (own[i] < 0) continue; const j = loc[i];
    if (kind[j] === 2) {
      thick[j] = Math.min(70, thick[j] + more[i]); fresh[j] += gain[i]; fold[j] += gain[i]; arc[j] += melt[i]; clash[j] += hit[i]; if (gain[i] > 0.4) old[j] *= 0.8; const t = thick[j];
      if (t >= 26 && t <= 36.5 && gain[i] <= 0.6) { // only low land and shallow seas gather things. By a young range or in a rift the ground sinks and keeps what falls on it
        let near = 0.0; for (let q = i * 8; q < i * 8 + 8; q++) if (own[nb[q]] >= 0) near = Math.max(near, fresh[loc[nb[q]]]); const sink = Math.min(1, 0.15 + near * 0.8 + torn[j] * 0.5);
        if (t > 30.5 && t < 34.5) peat[j] += step * damp[i] * sink; if (t < 32) { salt[j] += step * sunny[i] * (0.1 + 0.9 * Math.min(1, torn[j])) * sink; ooze[j] += step * (Math.abs(P[i * 3 + 1]) < 0.707 ? 1 : 0.35) * (0.3 + 0.7 * sink); }
      }
    } else if (arcs[i] > 0.05) { volc[j] += arcs[i] * 1500; fresh[j] += arcs[i] * 0.6; thick[j] += arcs[i] * 3.2; if (thick[j] > 21) { kind[j] = 2; thick[j] = 27.5; arc[j] += 2; } }
    fresh[j] *= 0.8; volc[j] *= 0.955; if (thick[j] > 38) thick[j] -= (thick[j] - 38) * 0.028;
  }
}
export function extent(N /*i*/, P /*F*/, kind /*B*/, o /*i*/, out /*D**/) { // the middle and the reach of a plate
  let a = 0.0, b = 0.0, c = 0.0, n = 0, land = 0; for (let j = 0; j < N; j++) if (kind[o + j]) { a += P[j * 3]; b += P[j * 3 + 1]; c += P[j * 3 + 2]; n++; if (kind[o + j] === 2) land++; } const l0 = Math.sqrt(a * a + b * b + c * c), l = l0 > 0 ? l0 : 1; a /= l; b /= l; c /= l; let d = 1.0; for (let j = 0; j < N; j++) if (kind[o + j]) d = Math.min(d, a * P[j * 3] + b * P[j * 3 + 1] + c * P[j * 3 + 2]); out[0] = a; out[1] = b; out[2] = c; out[3] = d; out[4] = n; out[5] = land;
}

/* ---------- from plates to land ---------- */

export function lay(w /*i*/, h /*i*/, cx /*F*/, sx /*F*/, lat /*F*/, wx /*F*/, wy /*F*/, wz /*F*/, R /*i*/, rows /*I*/, edge /*D*/, n /*I*/, first /*I*/, kind /*B*/, thick /*F*/, years /*F*/, fresh0 /*F*/, volc0 /*F*/, fold0 /*F*/, trench /*B*/, high, base /*F**/, volc /*F**/, fresh /*F**/, fold /*F**/, cont /*B**/, from /*I**/) {
  for (let y = 0; y < h; y++) { const cy = Math.cos(lat[y]), Y = Math.sin(lat[y]); for (let x = 0; x < w; x++) {
    const i = y * w + x, a = cy * cx[x] + wx[i], b = Y + wy[i], d = cy * sx[x] + wz[i], l = Math.sqrt(a * a + b * b + d * d), j = cellAt(a / l, b / l, d / l, R, rows, edge, n, first); from[i] = j; volc[i] = volc0[j];
    if (kind[j] === 2) { const t = thick[j]; base[i] = (t - 31.5) * (t > 36 ? high : 150); fresh[i] = fresh0[j]; fold[i] = fold0[j]; cont[i] = 1; } else { base[i] = Math.max(-5900, -2600 - 350 * Math.sqrt(years[j])) - (trench[j] ? 2200 : 0); fresh[i] = 0; fold[i] = 0; cont[i] = 0; }
  } }
}
// Heights as the crust would float, and what the ground is made of: it follows from what happened to it. Rocks: 1 granite, 2 slate, 3 sandstone, 4 limestone, 5 shale and coal, 6 basalt, 7 volcanic
export function bedrock(n /*i*/, base /*F*/, volc /*F*/, fresh /*F*/, fold /*F*/, cont /*B*/, small /*F*/, big /*F*/, ridge /*F*/, fa /*F*/, fe /*F*/, peaks, hardness /*F*/, iso /*F**/, hard /*F**/, soft /*F**/, rock /*B**/) {
  for (let i = 0; i < n; i++) {
    const m = small[i], up = smooth(0.15, 1.6, fresh[i]); iso[i] = base[i] + m * (base[i] > -1200 ? 620 : 260) + big[i] * 420 + up * (0.35 + 0.65 * ridge[i]) * peaks + volc[i] * (0.8 + 0.5 * m); if (cont[i] === 0 && base[i] < -3000 && volc[i] < 300) { rock[i] = 6; hard[i] = 0.7; soft[i] = 1; continue; }
    const a = fa[i], e = fe[i], t = base[i] + 900 * a, k = volc[i] > 900 ? (cont[i] ? 7 : 6) : cont[i] === 0 ? 6 : fold[i] > 5.5 + 6 * e ? 1 : fold[i] > 1.3 + 2.5 * e ? 2 : t > 520 ? 1 : e > 0.17 ? 4 : e < -0.2 ? 5 : 3; rock[i] = k; hard[i] = hardness[k]; soft[i] = Math.exp(1.7 * (0.55 - hardness[k]) + 0.7 * a);
  }
}
export function tally(z /*F*/, only /*B*/, some /*i*/, sea, w /*i*/, h /*i*/, lat /*F*/, lo, k, bins /*D**/, n /*i*/) /*f*/ { let all = 0.0; for (let y = 0; y < h; y++) { const a = Math.cos(lat[y]); for (let x = 0; x < w; x++) { const i = y * w + x; if (some && only[i] === 0 && z[i] < sea) continue; bins[within(((z[i] - lo) / k) | 0, 0, n - 1)] += a; all += a; } } return all; }
export function bend(z /*F**/, cont /*B*/, n /*i*/, to /*F*/, deep /*F*/, lo, k, m /*i*/) { for (let i = 0; i < n; i++) { const b = within(((z[i] - lo) / k) | 0, 0, m - 1), f = clamp((z[i] - lo) / k - b, 0, 1), c = Math.min(m - 1, b + 1); z[i] = cont[i] ? to[b] + (to[c] - to[b]) * f : deep[b] + (deep[c] - deep[b]) * f; } }
export function shelf(z /*F**/, d /*F*/, busy /*F*/, big /*F*/, small /*F*/, n /*i*/, wide) {
  for (let i = 0; i < n; i++) { if (z[i] > 0 || d[i] > 900000.0) continue; const W = 1000 * mix(wide, 45, smooth(0.05, 0.45, busy[i])) * clamp(1 + 1.7 * big[i] + 0.8 * small[i], 0.25, 2.3), e = d[i] / W, v = e < 1 ? -12 - 125 * Math.pow(e, 1.4) : -137 - ((d[i] - W) / 1000) * 34; if (v > z[i]) z[i] = v; }
}
export function highest(a /*F*/, n /*i*/) /*f*/ { let t = 0.0; for (let i = 0; i < n; i++) if (a[i] > t) t = a[i]; return t; }
export function whole(a /*F**/, n /*i*/) { for (let i = 0; i < n; i++) if (a[i] < 1 && a[i] > -1) a[i] = a[i] < 0 ? -1 : 1; }
export function lowLand(z /*F**/, lumps /*F*/, n /*i*/, s /*i*/) { for (let i = 0; i < n; i++) { if (z[i] > 0) z[i] = Math.max(2, z[i] * 0.3 + 260 * lumps[i] + 170 * hash(i, 5, s)); else if (z[i] > -1) z[i] = -1; } }
export function blend(z /*F**/, iso /*F*/, small /*F*/, n /*i*/, s /*i*/) { for (let i = 0; i < n; i++) { const v = iso[i]; if (v > 0) z[i] = Math.max(2, z[i] + 0.35 * (v - z[i]) + 90 * small[i] + 60 * (hash(i, 6, s) - 0.5)); else if (z[i] <= 0 || v <= -60) z[i] = Math.min(-1, v); } }

/* ---------- air ---------- */

export function heat(T /*F**/, w /*i*/, h /*i*/, inland /*F*/, land /*F*/, cur /*F*/, some /*i*/, mean /*D*/, side /*D*/, sea /*D*/, dry /*D*/) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, c = smooth(0.08, 0.85, inland[i]) * (land[i] > 0 ? 1 : 0.6); T[i] = mean[y] + side[y] * mix(sea[y], dry[y], c) + (some ? cur[i] * (1 - c) : 0); } }
export function press(P /*F**/, T /*F*/, w /*i*/, h /*i*/, base /*D*/) { for (let y = 0; y < h; y++) { let t = 0.0; for (let x = 0; x < w; x++) t += T[y * w + x]; t /= w; for (let x = 0; x < w; x++) P[y * w + x] = base[y] - 0.85 * (T[y * w + x] - t); } }
export function blowing(u /*F**/, v /*F**/, P /*F*/, w /*i*/, h /*i*/, dy, dx /*F*/, lat /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { // pressure falls: air follows, bent by the spin, held by the ground
  for (let y = 0; y < h; y++) { const f = 0.000145 * Math.sin(lat[y]), r = 0.000045, q = r * r + f * f; for (let x = 0; x < w; x++) { const i = y * w + x, px = ((P[i + R[x]] - P[i + L[x]]) * 100) / (dx[y] * 2) / 1.2, py = ((P[i + U[y]] - P[i + D[y]]) * 100) / (dy * 2) / 1.2, a = (-r * px - f * py) / q, b = (-r * py + f * px) / q, m = Math.sqrt(a * a + b * b), k = m > 14 ? 14 / m : 1; u[i] = a * k; v[i] = b * k; } }
}
export function apart(div /*F**/, u /*F*/, v /*F*/, w /*i*/, h /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; div[i] = (u[i + R[x]] - u[i + L[x]]) / (2 * dx[y]) + (v[i + U[y]] - v[i + D[y]]) / (2 * dy); } }
export function lifting(rise /*F**/, warm /*F**/, hold /*F**/, backX /*F**/, backY /*F**/, T /*F*/, u /*F*/, v /*F*/, div /*F*/, hill /*F*/, land /*F*/, w /*i*/, h /*i*/, dy, dx /*F*/, lat /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let y = 0; y < h; y++) { const deg = (Math.abs(lat[y]) * 57.3 - 68) / 18, front = 0.16 * Math.exp(-deg * deg); for (let x = 0; x < w; x++) {
    const i = y * w + x, up = (u[i] * (hill[i + R[x]] - hill[i + L[x]])) / (2 * dx[y]) + (v[i] * (hill[i + U[y]] - hill[i + D[y]])) / (2 * dy), sink = Math.exp(-Math.max(0, div[i]) * 420000.0), t = clamp(T[i] < 0 ? T[i] * 0.2 : T[i], -40, 40); hold[i] = 3.8 * Math.exp((17.27 * t) / (t + 237.3)); // how much water air can hold, g/kg; bitter cold lies only at the ground, above it the air is milder
    rise[i] = front + (0.03 + clamp(-div[i] * 28000.0, 0, 0.3)) * sink + clamp(up * 4, 0, 0.5); warm[i] = land[i] > 0 ? 0.095 * smooth(17, 28, T[i]) * sink : 0; backX[i] = clamp(x - (u[i] * 40000.0) / dx[y], -w + 1, 2 * w - 2); backY[i] = y + (v[i] * 40000.0) / dy;
  } }
}
// The same places read again and again: where each cell's four neighbors are and how much each counts
export function links(at /*I**/, part /*F**/, X /*F*/, Y /*F*/, w /*i*/, h /*i*/) {
  for (let i = 0; i < w * h; i++) { let x = X[i]; const y = clamp(Y[i], 0, h - 1.0001); if (x < 0) x += w; else if (x >= w) x -= w; x = clamp(x, 0, w - 0.0001); const c = x | 0, j = y | 0, f = x - c, k = y - j; at[i * 2] = j * w + c; at[i * 2 + 1] = j * w + (c + 1 === w ? 0 : c + 1); part[i * 4] = (1 - f) * (1 - k); part[i * 4 + 1] = f * (1 - k); part[i * 4 + 2] = (1 - f) * k; part[i * 4 + 3] = f * k; }
}
export function through(at /*I*/, part /*F*/, w /*i*/, a /*F*/, i /*i*/) /*f*/ { const p = at[i * 2], q = at[i * 2 + 1], o = i * 4; return a[p] * part[o] + a[q] * part[o + 1] + a[p + w] * part[o + 2] + a[q + w] * part[o + 3]; }
export function raining(q /*F*/, next /*F**/, sum /*F**/, count /*i*/, at /*I*/, part /*F*/, w /*i*/, n /*i*/, hold /*F*/, land /*F*/, rise /*F*/, warm /*F*/) {
  for (let i = 0; i < n; i++) { const full = hold[i], sea = land[i] <= 0; let a = through(at, part, w, q, i); if (sea && a < full * 0.85) a += (full * 0.85 - a) * 0.12; let f = a * (rise[i] + warm[i] * smooth(0.6, 0.9, a / full)); const over = a - f - full * 0.95; if (over > 0) f += over * 0.6; next[i] = a - f * (sea ? 1 : 0.3); if (count) sum[i] += f; } // two thirds and more of it go back into the air, mostly through plants
}

/* ---------- sea ---------- */

export function drag(tx /*F**/, ty /*F**/, u /*F*/, v /*F*/, n /*i*/, k) { for (let i = 0; i < n; i++) { const m = (Math.sqrt(u[i] * u[i] + v[i] * v[i]) + 6) * k; tx[i] = u[i] * m; ty[i] = v[i] * m; } } // 6: gusts
export function knit(land /*F*/, tx /*F*/, ty /*F*/, beta /*D*/, r /*F**/, curl /*F**/, aw /*F**/, ae /*F**/, an /*F**/, as /*F**/, c /*F**/, w /*i*/, h /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/, deep) {
  for (let y = 0; y < h; y++) { const stiff = Math.max(0.0000045, beta[y] * dx[y] * 0.62); for (let x = 0; x < w; x++) { const i = y * w + x; r[i] = stiff * (land[i] > 0 ? 400 : 1); curl[i] = ((ty[i + R[x]] - ty[i + L[x]]) / (2 * dx[y]) - (tx[i + U[y]] - tx[i + D[y]]) / (2 * dy)) / 1025 / deep; } }
  for (let y = 0; y < h; y++) { const g = dx[y]; for (let x = 0; x < w; x++) { const i = y * w + x, sea = land[i] > 0 ? 0 : beta[y] / (2 * g); ae[i] = Math.max((r[i] + r[i + R[x]]) / 2 / (g * g) + sea, 0); aw[i] = Math.max((r[i] + r[i + L[x]]) / 2 / (g * g) - sea, 0); an[i] = U[y] ? (r[i] + r[i + U[y]]) / 2 / (dy * dy) : 0; as[i] = D[y] ? (r[i] + r[i + D[y]]) / 2 / (dy * dy) : 0; c[i] = 1 / (ae[i] + aw[i] + an[i] + as[i]); } }
}
export function relax(psi /*F**/, rounds /*i*/, curl /*F*/, aw /*F*/, ae /*F*/, an /*F*/, as /*F*/, c /*F*/, w /*i*/, h /*i*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let k = 0; k < rounds * 2; k++) for (let y = 0; y < h; y++) { const u = U[y], d = D[y]; for (let x = (y + k) & 1; x < w; x += 2) { const i = y * w + x; psi[i] += 1.25 * ((ae[i] * psi[i + R[x]] + aw[i] * psi[i + L[x]] + an[i] * psi[i + u] + as[i] * psi[i + d] - curl[i]) * c[i] - psi[i]); } }
}
export function streams(cu /*F**/, cv /*F**/, well /*F**/, ex /*F**/, ey /*F**/, psi /*F*/, land /*F*/, tx /*F*/, ty /*F*/, spin, w /*i*/, h /*i*/, dy, dx /*F*/, lat /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) {
  for (let y = 0; y < h; y++) { const s = spin * Math.sin(lat[y]), f = (1025 * (s * s + 0.0000000012959999999999999)) / (Math.abs(s) > 0 ? s : 0.000000001); for (let x = 0; x < w; x++) { const i = y * w + x; cu[i] = 0; cv[i] = 0; ex[i] = 0; ey[i] = 0; if (land[i] > 0) continue; ex[i] = ty[i] / f; ey[i] = -tx[i] / f; const a = -(psi[i + U[y]] - psi[i + D[y]]) / (2 * dy), b = (psi[i + R[x]] - psi[i + L[x]]) / (2 * dx[y]), m = Math.sqrt(a * a + b * b), k = m > 2 ? 2 / m : 1; cu[i] = a * k; cv[i] = b * k; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; well[i] = land[i] > 0 ? 0 : Math.max(0, (ex[i + R[x]] - ex[i + L[x]]) / (2 * dx[y]) + (ey[i + U[y]] - ey[i + D[y]]) / (2 * dy)); }
}
export function carry(T /*F*/, next /*F**/, at /*I*/, part /*F*/, w /*i*/, h /*i*/, land /*F*/, warmth /*F*/, well /*F*/, back, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { // the water keeps its warmth for some months on its way, and the shore takes it
  const n = w * h; for (let i = 0; i < n; i++) if (land[i] <= 0) { const t = through(at, part, w, T, i); next[i] = t + (warmth[i] - t) * back - Math.min(0.45, well[i] * 260000.0); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (land[i] <= 0) continue; let t = 0.0, m = 0; for (let e = 0; e < 4; e++) { const j = i + (e === 0 ? L[x] : e === 1 ? R[x] : e === 2 ? U[y] : D[y]); if (land[j] <= 0) { t += next[j]; m++; } } next[i] = m ? t / m : warmth[i]; }
}

/* ---------- ice ---------- */

export function snow(sheet /*F**/, z /*F*/, n /*i*/, px /*F*/, py /*F*/, t0 /*F*/, t1 /*F*/, r0 /*F*/, r1 /*F*/, sw /*i*/, sh /*i*/, strength) /*i*/ { // where ice sheets grow: cold and wet enough
  let any = 0; for (let i = 0; i < n; i++) { sheet[i] = 0; if (z[i] < -260) continue; const x = px[i], y = py[i], lat = Math.abs(90 - ((y + 0.5) / sh) * 180), rain = (sample(r0, sw, sh, 1, x, y) + sample(r1, sw, sh, 1, x, y)) * 6, mean = (sample(t0, sw, sh, 1, x, y) + sample(t1, sw, sh, 1, x, y)) / 2 - strength * (5 + 8 * smooth(30, 62, lat)) - Math.max(0, z[i]) * 0.006, v = smooth(-1.5, -5, mean) * smooth(130, 260, rain); if (v > 0) { sheet[i] = v; any = 1; } } return any;
}
export function dome(top /*F**/, d /*F*/, z /*F*/, n /*i*/) { for (let i = 0; i < n; i++) top[i] = d[i] > 0 ? Math.max(0, z[i]) + 20 + Math.min(3200, 3.1 * Math.sqrt(d[i])) : z[i]; } // a sheet of ice is as steep as its weight allows
export function gouge(worn /*F**/, d /*F*/, z /*F*/, ice /*F*/, down /*I*/, hard /*F*/, some /*i*/, pos /*F*/, n /*i*/, A, near, strength, s /*i*/) {
  for (let i = 0; i < n; i++) { worn[i] = 0; if (d[i] <= 0) continue; const j = down[i], drop = j >= 0 ? Math.abs(Math.max(z[i], 0) - Math.max(z[j], 0)) : 0, hills = smooth(40, 420, drop * near + Math.max(0, z[i]) * 0.12), stream = Math.min(1, Math.pow(ice[i] / 26000, 0.42)), x = pos[i * 3] * A, y = pos[i * 3 + 1] * A, q = pos[i * 3 + 2] * A, pits = Math.max(0, noise3(x, y, q, s + 5) + 0.5 * noise3(x * 2.65, y * 2.65, q * 2.65, s + 6) - 0.28); worn[i] = strength * (stream * (14 + 430 * hills) + pits * (22 + 60 * (some ? hard[i] : 0.5)) * (1 - hills)); }
}
export function moraine(z /*F**/, worn /*F*/, d /*F*/, after /*F*/, pos /*F*/, n /*i*/, A, strength, s /*i*/) {
  for (let i = 0; i < n; i++) { if (d[i] > 0) { z[i] -= worn[i]; if (Math.abs(z[i]) < 1) z[i] = z[i] < 0 ? -1 : 1; } else if (z[i] > 0 && after[i] < 110000) { const e = after[i] / 110000; z[i] += strength * 48 * (1 - e) * Math.max(0, 0.45 + noise3(pos[i * 3] * A * 1.5, pos[i * 3 + 1] * A * 1.5, pos[i * 3 + 2] * A * 1.5, s + 7)); } }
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
// The first shape of a window out of the coarser grid around it (fw by fh; M: how it lies, flat: 1 for a window, 0 for the planet). more: what the crust is like, mw by mh. rains: the climate's, sw by sh
export function sprout(from /*i*/, to /*i*/, w /*i*/, pos /*F*/, s /*i*/, K, wide, rise, peaks, fz /*F*/, fw /*i*/, fh /*i*/, flat /*i*/, M /*D*/, crust /*F*/, young /*F*/, mw /*i*/, mh /*i*/, rain0 /*F*/, rain1 /*F*/, sw /*i*/, sh /*i*/, z /*F**/, iso /*F**/, soft /*F**/, hard /*F**/, rain /*F**/, was /*F**/) {
  for (let i = from * w; i < to * w; i++) {
    const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], ax = X * K, ay = Y * K, az = Z * K, A = X + wide * octaves(ax, ay, az, s + 1, 4, 0.5), B = Y + wide * octaves(ax, ay, az, s + 2, 4, 0.5), C = Z + wide * octaves(ax, ay, az, s + 3, 4, 0.5), px = acrossOf(A, B, C, flat, M, fw), py = downOf(A, B, C, flat, M, fh); // coasts wind more than the coarse grid can show
    let v = softly(fz, fw, fh, flat ? 0 : 1, px, py); was[i] = v; const r = octaves(ax * 2.5, ay * 2.5, az * 2.5, s + 4, 4, 0.5), hills = 0.35 + 0.65 * smooth(-0.2, 0.3, octaves(X * 15, Y * 15, Z * 15, s + 5, 3, 0.5)), x = Math.atan2(Z, X) / (2 * Math.PI), mx = (x < 0 ? x + 1 : x) * mw - 0.5, my = (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * mh - 0.5;
    if (v > -600) v += r * rise * (v > 0 ? Math.min(900, 70 * hills + v * 0.4) : 90 * Math.exp(v / 300)); hard[i] = sample(crust, mw, mh, 1, mx, my); soft[i] = Math.exp(1.7 * (0.55 - hard[i]) + 0.9 * octaves(X * 70, Y * 70, Z * 70, s + 6, 3, 0.5));
    const ridge = 1 - Math.abs(noise3(ax * 3.3, ay * 3.3, az * 3.3, s + 7)); z[i] = v; iso[i] = v > 0 ? v * (1.06 + 0.3 * smooth(500, 2500, v)) + rise * smooth(0.2, 1.8, sample(young, mw, mh, 1, mx, my)) * 420 * (0.4 + peaks) * ridge : v;
    const cx = (mx + 0.5) * (sw / mw) - 0.5, cy = (my + 0.5) * (sh / mh) - 0.5; rain[i] = clamp((sample(rain0, sw, sh, 1, cx, cy) + sample(rain1, sw, sh, 1, cx, cy)) / 160, 0.06, 2.6);
  }
}
// Hills of its own for a window at full size, and where its cells lie on the climate's grid
export function roughen(n /*i*/, rises /*D*/, z /*F**/, iso /*F**/) { for (let i = 0; i < n; i++) { const v = z[i]; if (v < -80) continue; const e = rises[i]; z[i] = v > 60 ? v + e * Math.min(260, 20 + v * 0.16) : v + e * 55; if (v > 0) iso[i] += e * Math.min(400, v * 0.22); } }
// All that is known of a window's cells before there is any land: the small hills (rises), where they lie on the climate's grid (at), how the rain differs from one valley to the next (near), the rock far below (under) and whether ice lay there, from the coarser grid around (fw by fh, M: how it lies)
export function grain(n /*i*/, pos /*F*/, k, low, s /*i*/, sw /*i*/, sh /*i*/, s1 /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/, ice /*B*/, icy /*i*/, fw /*i*/, fh /*i*/, flat /*i*/, M /*D*/, rises /*D**/, at /*F**/, near /*D**/, under /*B**/, froze /*B**/) {
  for (let i = 0; i < n; i++) {
    const X = pos[i * 3], Y = pos[i * 3 + 1], Z = pos[i * 3 + 2], u = Math.atan2(Z, X) / (2 * Math.PI); rises[i] = low * octaves(X * k, Y * k, Z * k, s + 8, 3, 0.5); at[i * 2] = (u < 0 ? u + 1 : u) * sw - 0.5; at[i * 2 + 1] = (0.5 - Math.asin(clamp(Y, -1, 1)) / Math.PI) * sh - 0.5;
    near[i] = differ(X, Y, Z, s1, many); under[i] = below(X, Y, Z, s1, 4, rock, mw, mh); if (icy) { const a = within(Math.floor(acrossOf(X, Y, Z, flat, M, fw) + 0.5) | 0, 0, fw - 1), b = within(Math.floor(downOf(X, Y, Z, flat, M, fh) + 0.5) | 0, 0, fh - 1); froze[i] = ice[b * fw + a]; }
  }
}

// A team's cells at full size, from the middle grid (m wide): heights with hills and hollows of their own, what the ground is like, and where they are on the sphere
export function unfold(cells /*I*/, count /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, size /*i*/, lat /*F*/, cx /*F*/, sx /*F*/, s /*i*/, m /*i*/, mz /*F*/, miso /*F*/, msoft /*F*/, mrain /*F*/, sheet /*B*/, cold /*i*/, z /*F**/, iso /*F**/, soft /*F**/, rain /*F**/, froze /*B**/, pos /*F**/) {
  const mh = m >> 1; for (let c = 0; c < count; c++) {
    const i = cells[c], y = (i / w) | 0, x = (i - y * w + x0) % size, a = (x + 0.5) / 2 - 0.5, b = (y + y0 + 0.5) / 2 - 0.5, co = Math.cos(lat[y]), X = co * cx[x], Y = Math.sin(lat[y]), Z = co * sx[x]; pos[i * 3] = X; pos[i * 3 + 1] = Y; pos[i * 3 + 2] = Z;
    let v = sample(mz, m, mh, 1, a, b), e = sample(miso, m, mh, 1, a, b); if (v > -1200) { const q = noise3(X * 60, Y * 60, Z * 60, s + 30) * 0.7 + noise3(X * 120, Y * 120, Z * 120, s + 31) * 0.4; if (v < 150 && v > -150) v += q * 80; else if (v > 0) v += q * Math.min(260, v * 0.16); if (v > 0) e += q * Math.min(300, v * 0.2); }
    if (v < 1 && v > -1) v = v < 0 ? -1 : 1; z[i] = v; iso[i] = e; soft[i] = sample(msoft, m, mh, 1, a, b); rain[i] = sample(mrain, m, mh, 1, a, b); froze[i] = cold && sheet[((y + y0) >> 1) * m + (x >> 1)] ? 1 : 0;
  }
}
export function bed(cells /*I*/, count /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, m /*i*/, mz /*F*/, z /*F**/) { for (let c = 0; c < count; c++) { const i = cells[c], y = (i / w) | 0; z[i] = Math.min(-1, sample(mz, m, m >> 1, 1, (i - y * w + x0 + 0.5) / 2 - 0.5, (y + y0 + 0.5) / 2 - 0.5)); } }
export function lean(H /*F*/, east /*F**/, north /*F**/, w /*i*/, h /*i*/, dy, dx /*F*/, L /*I*/, R /*I*/, U /*I*/, D /*I*/) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; east[i] = (H[i + R[x]] - H[i + L[x]]) / (2 * dx[y]); north[i] = (H[i + U[y]] - H[i + D[y]]) / (2 * dy); } }
// The climates of Köppen's map, from the year's course between January and July. Numbers: places in KOPPEN (climate.js)
export function koppen(t0, t1, r0, r1) /*i*/ { // January, July: °C, mm a month
  const mean = (t0 + t1) / 2, hot = Math.max(t0, t1), cold = Math.min(t0, t1), year = (r0 + r1) * 6, north = t1 > t0, summer = north ? r1 : r0, winter = north ? r0 : r1, part = r0 + r1 > 0 ? 0.5 + (summer - winter) / (r0 + r1) / Math.PI : 0.5, least = Math.min(r0, r1);
  if (hot < 10) return hot < 0 ? 27 : 26; const need = 20 * mean + (part > 0.66 ? 280 : part < 0.34 ? 0 : 140); if (year < need) return year < need / 2 ? (mean >= 18 ? 4 : 5) : mean >= 18 ? 6 : 7;
  if (cold >= 18) return least >= 60 ? 1 : least >= 100 - year / 25 ? 2 : 3; const s = summer < 40 && summer < winter / 2.4 ? 0 : winter < summer / 5 ? 1 : 2, c = hot >= 22 ? 0 : mean + (hot - cold) * 0.25 >= 10 ? 1 : cold < -38 ? 3 : 2;
  if (cold > 0) return c === 2 ? 14 : s === 2 ? 12 + Math.min(c, 1) : 8 + s * 2 + Math.min(c, 1); return s === 0 ? 15 + Math.min(c, 2) : 18 + (s - 1) * 4 + c;
}
export function four(a /*F*/, p /*i*/, q /*i*/, w /*i*/, f, k) /*f*/ { return (a[p] * (1 - f) + a[q] * f) * (1 - k) + (a[p + w] * (1 - f) + a[q + w] * f) * k; }
// No two valleys get the same rain
export function differ(X, Y, Z, s /*i*/, many /*i*/) /*f*/ { return Math.exp(0.55 * octaves(X * 18, Y * 18, Z * 18, s + 60, many, 0.6)); }
// Warmth, rain and climate of every cell. near, if known: how the rain differs. where: places on the climate's grid, for a region; a planet's follow from x0, y0 and full
export function weather(cells /*I*/, count /*i*/, every /*i*/, w /*i*/, x0 /*i*/, y0 /*i*/, full /*i*/, where /*F*/, region /*i*/, z /*F*/, pos /*F*/, s /*i*/, many /*i*/, sw /*i*/, sh /*i*/, T0 /*F*/, T1 /*F*/, R0 /*F*/, R1 /*F*/, u0 /*F*/, u1 /*F*/, v0 /*F*/, v1 /*F*/, gw /*i*/, gh /*i*/, wrap /*i*/, east /*F*/, north /*F*/, near /*D*/, known /*i*/, t0 /*F**/, t1 /*F**/, r0 /*F**/, r1 /*F**/, kop /*B**/, damp /*F**/, give /*F**/, dries /*F**/) {
  const kx = sw / full, kg = gw / full; for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c], y = (i / w) | 0, x = i - y * w + x0, Y = y + y0; let sx = region ? where[i * 2] : (x + 0.5) * kx - 0.5; const sy = clamp(region ? where[i * 2 + 1] : (Y + 0.5) * kx - 0.5, 0, sh - 1.0001); if (sx < 0) sx += sw; else if (sx >= sw) sx -= sw;
    const a = sx | 0, b = sy | 0, f = sx - a, k = sy - b, p = b * sw + a, q = b * sw + (a + 1 === sw ? 0 : a + 1), high = clamp(z[i], 0, 12000) * 0.0056, ta = four(T0, p, q, sw, f, k) - high, tb = four(T1, p, q, sw, f, k) - high; t0[i] = ta; t1[i] = tb; if (z[i] <= 0) continue;
    const gx = sample(east, gw, gh, wrap, (x + 0.5) * kg - 0.5, (Y + 0.5) * kg - 0.5), gy = sample(north, gw, gh, wrap, (x + 0.5) * kg - 0.5, (Y + 0.5) * kg - 0.5), local = known ? near[i] : differ(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], s, many);
    const ra = four(R0, p, q, sw, f, k) * clamp(1 + 26 * (four(u0, p, q, sw, f, k) * gx + four(v0, p, q, sw, f, k) * gy), 0.35, 2.4) * local, rb = four(R1, p, q, sw, f, k) * clamp(1 + 26 * (four(u1, p, q, sw, f, k) * gx + four(v1, p, q, sw, f, k) * gy), 0.35, 2.4) * local; r0[i] = ra; r1[i] = rb;
    const mean = (ta + tb) / 2, e = Math.abs(tb - ta) / 2, grow = 58.93 * (e < 0.1 ? clamp(mean, 0, 30) : (clamp(mean + e * 0.9, 0, 30) + clamp(mean + e * 0.4, 0, 30) + clamp(mean - e * 0.4, 0, 30) + clamp(mean - e * 0.9, 0, 30)) / 4), rain = (ra + rb) * 6, wet = rain / Math.max(1, grow), left = rain * (1 - 1 / Math.pow(1 + Math.pow(wet, -2.6), 1 / 2.6) / Math.max(wet, 0.001)); // what the sun could dry up in a year (Holdridge)
    damp[i] = rain / Math.max(60, grow); kop[i] = koppen(ta, tb, ra, rb); give[i] = left > 0 ? left : 0; dries[i] = Math.max(0, grow - rain);
  }
}
// What grows there. B: the numbers of ice, alpine, tundra, hot desert, cold desert, savanna, steppe, rainforest, dry forest, scrub, temperate rainforest, grassland, temperate forest, boreal forest, mixed forest, marsh, lake, salt flat
export function plants(cells /*I*/, count /*i*/, every /*i*/, bio /*B**/, B /*I*/, z /*F*/, down /*I*/, lake /*B*/, kop /*B*/, damp /*F*/, t0 /*F*/, t1 /*F*/, r0 /*F*/, r1 /*F*/, water /*F*/, dy) {
  for (let c = 0; c < count; c++) {
    const i = every ? c : cells[c]; if (z[i] <= 0) continue; if (lake[i]) { bio[i] = lake[i] === 1 ? B[16] : B[17]; continue; } const k = kop[i], d = damp[i], j = down[i], slope = j >= 0 ? (z[i] - Math.max(0, z[j])) / dy : 0; let b = 14;
    if (k === 27) b = 0; else if (k === 26) b = z[i] > 1500 ? 1 : 2; else if (k === 4) b = 3; else if (k === 5) b = 4; else if (k === 6) b = d > 0.42 ? 5 : 6; else if (k === 7) b = 6; else if (k < 3) b = 7; else if (k === 3) b = d > 1.05 ? 7 : d > 0.8 ? 8 : 5; else if (k < 10) b = 9; else if (k < 15) b = (r0[i] + r1[i]) * 6 > 1900 && (t0[i] + t1[i]) / 2 < 16 ? 10 : d < 0.72 ? 11 : 12; else if (k === 17 || k === 20 || k === 21 || k > 23) b = 13; else if (d < 0.68) b = 11;
    if (slope < 0.00012 && d > 1.25 && water[i] > 60 && z[i] < 200 && b !== 0) b = 15; bio[i] = B[b];
  }
}
// The rock at a place, with ragged edges
export function below(X, Y, Z, s /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/) /*i*/ { const a = 0.016 * octaves(X * 45, Y * 45, Z * 45, s + 90, many, 0.5), b = 0.016 * octaves(X * 45, Y * 45, Z * 45, s + 91, many, 0.5), u = Math.atan2(Z - a, X + a) / (2 * Math.PI) + 1, v = 0.5 - Math.asin(clamp(Y + b, -1, 1)) / Math.PI, k = rock[within((v * mh) | 0, 0, mh - 1) * mw + (((u * mw) | 0) % mw)]; return k ? k : 3; }
// The rock under each cell (under, if it is known). Rivers cover it with mud where they have been wide and slow
export function stone(cells /*I*/, count /*i*/, every /*i*/, out /*B**/, z /*F*/, area /*F*/, big, pos /*F*/, s /*i*/, many /*i*/, rock /*B*/, mw /*i*/, mh /*i*/, under /*B*/, known /*i*/) {
  for (let c = 0; c < count; c++) { const i = every ? c : cells[c]; if (z[i] <= 0) continue; if (area[i] > big && z[i] < 350) { out[i] = 8; continue; } out[i] = known ? under[i] : below(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], s, many, rock, mw, mh); }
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

export const LOOPS = [smooth, clamp, mix, within, hash, noise, noise3, octaves, rough, chance, sample, sampleB, softly, refine, reduce, smear, wander, start, add, above, pickF, pickB, putF, putB, theirs, nowhere, spots, put, flood, spill, wear, mudUp, drain, along, lakes, plug, cellAt, ball, layers, belt, age, extent, lay, bedrock, tally, bend, shelf, highest, whole, lowLand, blend, heat, press, blowing, apart, lifting, links, through, raining, drag, knit, relax, streams, carry, snow, dome, gouge, moraine, length, lying, sprout, acrossOf, downOf, roughen, differ, below, grain, unfold, bed, lean, koppen, four, weather, plants, stone, byte, green, grit, paint];
export const wake = async (module = null) => ready(module || await compile(), run, 96);
export const run = learn(LOOPS); // run.flood(...) and so on: as WebAssembly once that is ready
