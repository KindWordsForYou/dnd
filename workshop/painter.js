import { ground, scene, face, dress } from './draw.js';
import { HELP, basins } from './world.js';
import { sphere } from './plates.js';
import { wake } from './loops.js';
import { own } from './swift.js';

// A helper for the worker. {swift}: the quick loops, translated already. {strip}: draw some rows of a grid. {help}: a part of a new planet. {land}: what the teams start from. {team}: do the work of one. {film}: a picture of the growing planet
// Two workers share the helpers: the one with the world on the screen and the one that grows the next world ahead
let keep = {}, canvas = null, G = null, awake = null;
onmessage = ({ data }) => { const line = data.line, mine = {}; line.onmessage = (e) => work(line, mine, e.data); };
// What hangs only on a few settings is kept for the next world, which often differs in others: the plates and the chance in their crust
const KEPT = { plates: ([o, size]) => [o.seed, o.years, o.plates, o.mountains, size], fields: ([o, ...a]) => [o.seed, ...a] }, memo = new Map();
const same = (name, a) => { if (!KEPT[name]) return null; const k = `${name}:${KEPT[name](a)}`, p = memo.get(k); if (p) { memo.delete(k); memo.set(k, p); } return [k, p && copyOf(p)]; };
const store = (k, p, name) => { memo.set(k, copyOf(p)); const all = [...memo.keys()].filter((q) => q.startsWith(name)); if (all.length > 2 * (name === 'fields' ? 3 : 1)) memo.delete(all[0]); };
const copyOf = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, ArrayBuffer.isView(v) ? v.slice() : v]));
function work(line, mine, d) {
  if (d.swift) { awake ||= wake(d.swift) || true; return; }
  if (d.strip) { const { D, S, style, box } = d.strip, p = ground(D, S, style, box); line.postMessage({ job: d.job, p }, p ? [p.data.buffer] : []); }
  if (d.help) { let last = 0; const tell = d.tell && ((ago, { G: _, ...out }, t) => { const now = performance.now(); if (d.tell > 1 || now - last > 45) { last = now; line.postMessage({ job: d.job, tell: [ago, own({ kind: out.kind, thick: out.thick, age: out.age, fresh: out.fresh, volc: out.volc }), t] }); } }); if (tell) tell.due = () => d.tell > 1 || performance.now() - last > 45; const [key, old] = same(...d.help) || [], p = old || HELP[d.help[0]](...d.help[1], ...(tell ? [tell] : [])); if (p.G) delete p.G; if (key && !old) store(key, p, d.help[0]); line.postMessage({ job: d.job, p }, give(p)); }
  if (d.land) { mine.job = d.land; return; }
  if (d.team !== undefined) { const p = basins(mine.job, d.team, dress(mine.job.style)); line.postMessage({ job: d.job, p }, p ? give(p) : []); }
  if (d.film) {
    const x = d.film; if (x.crust) { if (G?.R !== x.crust.R) { G = sphere(x.crust.R); keep = {}; } x.crust.G = G; } canvas ||= new OffscreenCanvas(512, 256); const p = scene(x, keep); canvas.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(p.data, p.w, p.h), 0, 0); // without the graphics card, which has enough to do
    let look; try { look = canvas.transferToImageBitmap(); } catch { canvas = null; line.postMessage({ job: d.job, p: null }); return; } line.postMessage({ job: d.job, p: { film: look, what: x.what, at: x.at, ago: x.ago, fall: x.fall, face: face(x) } }, [look]);
  }
}
const give = (p) => Object.values(p).filter((a) => ArrayBuffer.isView(a)).map((a) => a.buffer); // hands results over instead of copying them
