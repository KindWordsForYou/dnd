import { blur, blank, copy, flow, collect, carve, distance } from './water.js';
import { run } from './loops.js';

// An ice age. It gets colder and the sea falls by some hundred meters, because its water lies on the land as ice; rivers run on over the dry
// shelf and cut into it. Ice sheets grow where it is cold and wet enough. They flow outward, wear troughs into valleys, scour hollows into
// hard rock and leave what they carried as moraines at their edge. Then the sea comes back: fjords, sounds, lakes, drowned river mouths.
// T: as in carve, with pos (places on the sphere), W: {sky, sg, x, y: where each cell is on the climate's grid}. strength: 0 to 1
export function iceAge(T, W, strength, salt, tell = null) {
  if (strength <= 0) return null;
  const { g, z, iso, hard, pos } = T, { w, h } = g, n = w * h, { sky, sg } = W, fall = 125 * strength, km = g.dy / 1000, sheet = blank(n);
  run.add(z, n, fall); run.add(iso, n, fall); carve(T, { dt: 0.5, cut: 1.1, tau: 8, salt, delta: 0.004 }); run.add(z, n, -fall); run.add(iso, n, -fall); run.whole(z, n);
  if (!run.snow(sheet, z, n, W.x, W.y, ...sky.temp, ...sky.rain, sg.w, sg.h, strength)) return null; blur(sheet, g, Math.max(1, Math.round(60 / km)), 1); for (let i = 0; i < n; i++) if (z[i] <= -260) sheet[i] = 0;
  const d = distance(g, sheet, 0.45, true), top = blank(n), film = (melt, list) => { if (!tell) return; const far = run.nowhere(d, n); for (const k of list) tell({ ice: d, from: far * k * k, fall: fall * (1 - k * (melt ? 1 : 0.6)) }, melt); }; run.dome(top, d, z, n); film(false, [0.75, 0.45, 0.2, 0]);
  const f = flow(top, g, salt + 9), give = blank(n); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (d[i] > 0) give[i] = (g.dx[y] * g.dy) / 1e6; const ice = collect(f, give), worn = blank(n), A = 6371 / Math.max(45, km * 4);
  run.gouge(worn, d, z, ice, f.down, hard || top, hard ? 1 : 0, pos, n, A, Math.min(1, 39 / km) ** 0.35, strength, salt); blur(worn, g, 1); run.moraine(z, worn, d, distance(g, sheet, 0.45), pos, n, A, strength, salt); film(true, [0.3, 0.6, 1]);
  const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = d[i] > 0 ? 1 : 0; return out;
}
