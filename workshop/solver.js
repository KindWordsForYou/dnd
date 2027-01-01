import { blank, aside } from './water.js';
import { run } from './loops.js';

// Solves large sets of equations of the kind "every cell lies between its neighbors". In every turn the error is smoothed on all grids, from fine to coarse and back, where a coarse cell is
// two and two joined along their strongest ties (after Notay 2012, SIAM J. Sci. Comput. 34, A2288-A2316), and the best mixture of the corrections so far is taken (GCR)

// Each row: dia x - sum of val x[col] = b. Those from `whole` on are never joined
export const level = (n, whole, m) => ({ n, whole, start: blank(n + 1, 'i', false), col: blank(m, 'i', false), val: blank(m, 'd', false), dia: blank(n, 'd', false), x: blank(n, 'd'), b: blank(n, 'd') });
export function grids(top) {
  const all = [top]; for (let a = top; a.n > 120; ) { let to = null, c = a; for (let k = 0; k < 2; k++) { const t = blank(c.n, 'i', false), m = run.pairs(t, c.start, c.col, c.val, c.n, c.whole), d = level(m, m - (c.n - c.whole), c.start[c.n]); run.lump(t, c.start, c.col, c.val, c.n, m, d.start, d.col, d.val, d.dia, blank(m + c.n, 'i', false), blank(m, 'i', false)); if (to) for (let i = 0; i < a.n; i++) to[i] = t[to[i]]; else to = t; c = d; } if (c.n > a.n * 0.9 && all.length > 1) break; a.to = to; all.push(c); a = c; }
  const c = all.at(-1), m = c.n, M = (c.M = blank(m * m, 'd')); for (let i = 0; i < m; i++) { M[i * m + i] = c.dia[i]; for (let k = c.start[i]; k < c.start[i + 1]; k++) M[i * m + c.col[k]] -= c.val[k]; } for (let j = 0; j < m; j++) M[(m - 1) * m + j] = j === m - 1 ? 1 : 0; run.halves(M, m); return all; // the last one stays at zero, the rest counts from there
}
// Fills x. Returns what is left of the error, as a part of b
export function solve(all, k, x, b, turns, least) {
  const a = all[k], { n } = a; if (!a.to) { b[n - 1] = 0; run.exact(x, b, a.M, n); return 0; } const r = blank(n, 'd', false), D = [], V = [], full = Math.sqrt(run.dot(b, b, n)) || 1; x.fill(0); r.set(b); let left = 1;
  for (let t = 0; t < turns && left > least; t++) {
    const d = blank(n, 'd'), v = blank(n, 'd', false), c = all[k + 1]; run.sweep(d, r, a.start, a.col, a.val, a.dia, n); run.rest(v, r, d, a.start, a.col, a.val, a.dia, n, 1); run.gather(c.b, v, a.to, n, c.n); aside(() => solve(all, k + 1, c.x, c.b, k < 2 ? 2 : 1, 0.1)); run.spread(d, c.x, a.to, n); run.sweep(d, r, a.start, a.col, a.val, a.dia, n);
    run.rest(v, r, d, a.start, a.col, a.val, a.dia, n, 0); for (let j = 0; j < t; j++) { const f = -run.dot(v, V[j], n) / D[j].size; run.shift(v, V[j], f, n); run.shift(d, D[j], f, n); }
    const size = run.dot(v, v, n); if (!(size > 0)) break; const f = run.dot(v, r, n) / size; d.size = size; D.push(d); V.push(v); run.shift(x, d, f, n); run.shift(r, v, -f, n); left = Math.sqrt(run.dot(r, r, n)) / full;
  } return left;
}
