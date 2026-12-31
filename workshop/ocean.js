import { clamp } from './noise.js';
import { blur, blank, copy, coarser, finer, steps } from './water.js';
import { run } from './loops.js';

// The currents. The wind drags the sea along and turns whole oceans into gyres; because the planet's spin is felt more the farther one is from
// the equator, their western rims shrink to narrow, fast streams like the Gulf Stream or the Kuroshio, and their eastern sides drift slowly back
// (Stommel 1948). Land is water that hardly moves here, which gives every continent and island the flow around it that it should have.
// They carry warm water toward the poles and cold water back, and where the wind pushes the sea away from a coast, cold water wells up.

const DRAG = 1.2 * 1.3e-3, DEEP = 45, SPIN = 1.458e-4, RADIUS = 6.371e6;
// How the water turns, for land and wind stress on one grid; psi: a first guess. Successive over-relaxation
function turn(g, land, tx, ty, psi, rounds) {
  const { w, h } = g, { sides } = steps(g), [r, curl, aw, ae, an, as, c] = Array.from({ length: 7 }, () => blank(w * h, 'f', false));
  run.knit(land, tx, ty, Float64Array.from(g.lat, (l) => (SPIN * Math.cos(l)) / RADIUS), r, curl, aw, ae, an, as, c, w, h, g.dy, g.dx, ...sides, DEEP); run.relax(psi, rounds, curl, aw, ae, an, as, c, w, h, ...sides); return psi;
}
// land: 1 or 0, wind: its u and v in m/s, warmth: °C of the sea by itself. Gives {u, v in m/s, warm: how much warmer or colder the water is through its currents}
export function ocean(g, land, u, v, warmth) {
  const { w, h, dy } = g, n = w * h, { sides } = steps(g), tx = blank(n), ty = blank(n); run.drag(tx, ty, u, v, n, DRAG); blur(tx, g, 1); blur(ty, g, 1);
  /* from coarse to fine, so that whole oceans settle quickly */
  const all = [{ g, land, tx, ty }]; while (all[0].g.w > 40) { const a = all[0], H = a.g.w / 4, lat = new Float32Array(H), dx = new Float32Array(H); for (let y = 0; y < H; y++) { lat[y] = (a.g.lat[y * 2] + a.g.lat[y * 2 + 1]) / 2; dx[y] = a.g.dx[y * 2] + a.g.dx[y * 2 + 1]; } const G = { w: a.g.w / 2, h: H, wrap: true, dy: a.g.dy * 2, dx, lat }, less = coarser(a.land, a.g, G); for (let i = 0; i < less.length; i++) less[i] = less[i] > 0.6 ? 1 : 0; all.unshift({ g: G, land: less, tx: coarser(a.tx, a.g, G), ty: coarser(a.ty, a.g, G) }); }
  let psi = null, last = null; for (const a of all) { psi = turn(a.g, a.land, a.tx, a.ty, psi ? finer(psi, last, a.g) : blank(a.g.w * a.g.h), a === all[0] ? 260 : 40); last = a.g; }
  /* cold water from below, where the wind drives the surface apart */
  const cu = blank(n), cv = blank(n), well = blank(n); run.streams(cu, cv, well, blank(n), blank(n), psi, land, tx, ty, SPIN, w, h, dy, g.dx, g.lat, ...sides); blur(well, g, 1); const shore = blur(copy(land), g, 2); for (let i = 0; i < n; i++) well[i] *= shore[i] > 0.02 ? 1 : 0.22;
  /* the water keeps its warmth for some months on its way, and the shore takes it */
  const dt = 6 * 86_400, bx = blank(n), by = blank(n), at = blank(n * 2, 'i'), part = blank(n * 4); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { bx[i] = clamp(x - (cu[i] * dt) / g.dx[y], x - 3, x + 3); by[i] = clamp(y + (cv[i] * dt) / dy, y - 3, y + 3); } run.links(at, part, bx, by, w, h);
  let T = copy(warmth), next = copy(warmth); for (let k = 0; k < 30; k++) { run.carry(T, next, at, part, w, h, land, warmth, well, dt / (100 * 86_400), ...sides); [T, next] = [next, T]; }
  const warm = blank(n); for (let i = 0; i < n; i++) warm[i] = clamp(T[i] - warmth[i], -9, 11); return { u: cu, v: cv, warm, well: blur(well, g, 1) };
}
