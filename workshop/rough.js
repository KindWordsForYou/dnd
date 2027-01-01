// A rough copy of a planet's heights in about 10 KB, for the day a world file no longer grows into the same world: another browser may round
// its sines differently, and a later workshop may grow its planets in another way. Wavelets (9/7) take the picture apart into large and small
// shapes, small ones are dropped, and a coder that learns as it goes writes down the rest. Only + - * / and roots are used to read it,
// which are the same everywhere, so a rough copy always opens as the same heights.

const LEVELS = 6, LIFT = [-1.586134342, -0.052980118, 0.882911075, 0.443506852], KEEP = 1.149604398;
// Fine steps near the coast, coarse ones high up, coarser still in the deep sea
const bendIn = (z) => (z >= 0 ? (Math.sqrt(400 + 130 * z) - 20) / 2 : -(Math.sqrt(400 + 40 * -z) - 20) / 2), bendOut = (t) => (t >= 0 ? (t * (t + 20)) / 32.5 : (t * (20 - t)) / 10);
function lift(a, n, wrap, back) { // one line, in place: even places hold the large shapes, odd ones the small
  const at = (i) => (wrap ? (i + n) % n : i < 0 ? -i : i >= n ? 2 * n - 2 - i : i), step = (odd, k) => { for (let i = odd; i < n; i += 2) a[i] += k * (a[at(i - 1)] + a[at(i + 1)]); };
  if (!back) { for (let q = 0; q < 4; q++) step(q % 2 ? 0 : 1, LIFT[q]); for (let i = 0; i < n; i += 2) { a[i] *= KEEP; a[i + 1] /= KEEP; } } else { for (let i = 0; i < n; i += 2) { a[i] /= KEEP; a[i + 1] *= KEEP; } for (let q = 3; q >= 0; q--) step(q % 2 ? 0 : 1, -LIFT[q]); }
}
function waves(t, W, H, back) {
  const line = new Float64Array(W); for (let q = 0; q < LEVELS; q++) {
    const l = back ? LEVELS - 1 - q : q, w = W >> l, h = H >> l;
    const rows = () => { for (let y = 0; y < h; y++) { if (back) for (let x = 0; x < w / 2; x++) { line[x * 2] = t[y * W + x]; line[x * 2 + 1] = t[y * W + w / 2 + x]; } else for (let x = 0; x < w; x++) line[x] = t[y * W + x]; lift(line, w, true, back); if (back) for (let x = 0; x < w; x++) t[y * W + x] = line[x]; else for (let x = 0; x < w / 2; x++) { t[y * W + x] = line[x * 2]; t[y * W + w / 2 + x] = line[x * 2 + 1]; } } };
    const columns = () => { for (let x = 0; x < w; x++) { if (back) for (let y = 0; y < h / 2; y++) { line[y * 2] = t[y * W + x]; line[y * 2 + 1] = t[(h / 2 + y) * W + x]; } else for (let y = 0; y < h; y++) line[y] = t[y * W + x]; lift(line, h, false, back); if (back) for (let y = 0; y < h; y++) t[y * W + x] = line[y]; else for (let y = 0; y < h / 2; y++) { t[y * W + x] = line[y * 2]; t[(h / 2 + y) * W + x] = line[y * 2 + 1]; } } };
    if (back) { columns(); rows(); } else { rows(); columns(); }
  }
}
// Writes or reads bits, each as short as it was likely. odds: what has been learned, one number for each kind of bit
function coder(from) {
  const out = [], odds = new Uint16Array(4096).fill(32768); let a = 0, b = 0xffffffff, x = 0, at = 0; if (from) for (let i = 0; i < 4; i++) x = ((x << 8) | (from[at++] || 0)) >>> 0;
  return { out, bit(k, v) { const m = (a + Math.floor((b - a) / 65536) * odds[k]) >>> 0; if (from) v = x <= m ? 1 : 0; if (v) { b = m; odds[k] += (65535 - odds[k]) >> 5; } else { a = m + 1; odds[k] -= (odds[k] - 64) >> 5; } while (((a ^ b) & 0xff000000) === 0) { if (from) x = ((x << 8) | (from[at++] || 0)) >>> 0; else out.push(b >>> 24); a = (a << 8) >>> 0; b = ((b << 8) | 255) >>> 0; } return v; }, end() { for (let i = 0; i < 4; i++) { out.push(a >>> 24); a = (a << 8) >>> 0; } return Uint8Array.from(out); } };
}
// All the numbers, the large shapes first. What lies around a number and what it belongs to in the next larger shapes tell how big it may be
function tell(c, q, W, H) {
  const size = (i) => Math.min(3, Math.abs(q[i])), band = (x0, y0, w, h, l) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const i = y * W + x, L = x > x0 ? size(i - 1) : 0, U = y > y0 ? size(i - W) : 0, D = x > x0 && y > y0 ? size(i - W - 1) : 0, E = y > y0 && x < x0 + w - 1 ? size(i - W + 1) : 0, P = l < LEVELS - 1 && (x0 || y0) ? size((y >> 1) * W + (x >> 1)) : 0, near = Math.min(11, L * 2 + U * 2 + D + E), k = (Math.min(l, 3) * 48 + P * 12 + near) * 4;
      let v = q[i], m = Math.abs(v), n = 0; if (c.bit(k, m > 0 ? 1 : 0)) { n = 1; while (n < 15 && c.bit(1024 + Math.min(n, 7) * 8 + Math.min(7, near >> 1), m > n ? 1 : 0)) n++; if (n === 15) { let e = 0; const rest = m - 15; while (c.bit(1100 + e, rest >> (e + 1) ? 1 : 0)) e++; let r = 0; for (let b = e; b >= 0; b--) r = r * 2 + c.bit(1130, (rest >> b) & 1); n += r; } if (c.bit(1200, v < 0 ? 1 : 0)) n = -n; } q[i] = n;
    }
  };
  const w = W >> LEVELS, h = H >> LEVELS; band(0, 0, w, h, LEVELS); for (let l = LEVELS - 1; l >= 0; l--) { const a = W >> (l + 1), b = H >> (l + 1); band(a, 0, a, b, l); band(0, b, a, b, l); band(a, b, a, b, l); }
}
const stepAt = (i, W, H, Q) => { let y = (i / W) | 0, h = H; while (y < h / 2 && h > H >> LEVELS) h /= 2; if (y >= h / 2 && h > H >> LEVELS) y -= h / 2; const e = Math.abs((y + 0.5) / (h / 2) - (h > H >> LEVELS ? 0.5 : 1)) * (h > H >> LEVELS ? 2 : 1); return Q / Math.max(0.3, 1 - e * e); }; // rows near the poles are crowded: less will do
export function sketch(z, W, H, Q = 44) { const t = Float64Array.from(z, bendIn), q = new Int32Array(t.length); waves(t, W, H, false); for (let i = 0; i < t.length; i++) { const v = t[i] / stepAt(i, W, H, Q); q[i] = v < 0 ? -Math.floor(-v + 0.36) : Math.floor(v + 0.36); } const c = coder(null); tell(c, q, W, H); const a = c.end(), out = new Uint8Array(a.length + 1); out[0] = Q; out.set(a, 1); return out; }
export function unsketch(a, W, H) { const q = new Int32Array(W * H), t = new Float64Array(W * H), Q = a[0]; tell(coder(a.subarray(1)), q, W, H); for (let i = 0; i < t.length; i++) if (q[i]) t[i] = (q[i] + (q[i] > 0 ? -0.08 : 0.08)) * stepAt(i, W, H, Q); waves(t, W, H, true); return Float32Array.from(t, (v) => { const z = Math.min(9000, Math.max(-11_000, bendOut(v))); return z >= 0 ? Math.max(1, z) : Math.min(-1, z); }); }
