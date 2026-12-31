import { ground, scene, face, dress } from './draw.js';
import { HELP, basins } from './world.js';
import { sphere } from './plates.js';
import { wake } from './loops.js';
import { own } from './swift.js';

// A helper for the worker. {swift}: the quick loops, translated already. {strip}: draw some rows of a grid. {help}: a part of a new planet. {land}: what the teams start from. {team}: do the work of one. {film}: a picture of the growing planet
let keep = {}, canvas = null, G = null, job = null;
let line = null; // to the worker
onmessage = ({ data }) => { line = data.line; line.onmessage = work; };
function work({ data: d }) {
  if (d.swift) { wake(d.swift); return; }
  if (d.strip) { const { D, S, style, box } = d.strip, p = ground(D, S, style, box); line.postMessage({ job: d.job, p }, p ? [p.data.buffer] : []); }
  if (d.help) { let last = 0; const tell = d.tell && ((ago, { G: _, ...out }, t) => { const now = performance.now(); if (d.tell > 1 || now - last > 45) { last = now; line.postMessage({ job: d.job, tell: [ago, own({ kind: out.kind, thick: out.thick, age: out.age, fresh: out.fresh, volc: out.volc }), t] }); } }); if (tell) tell.due = () => d.tell > 1 || performance.now() - last > 45; const p = HELP[d.help[0]](...d.help[1], ...(tell ? [tell] : [])); if (p.G) delete p.G; line.postMessage({ job: d.job, p }, give(p)); }
  if (d.land) { job = d.land; return; }
  if (d.team !== undefined) { const p = basins(job, d.team, dress(job.style)); line.postMessage({ job: d.job, p }, p ? give(p) : []); }
  if (d.film) {
    const x = d.film; if (x.crust) { if (G?.R !== x.crust.R) { G = sphere(x.crust.R); keep = {}; } x.crust.G = G; } canvas ||= new OffscreenCanvas(512, 256); const p = scene(x, keep); canvas.getContext('2d').putImageData(new ImageData(p.data, p.w, p.h), 0, 0);
    const look = canvas.transferToImageBitmap(); line.postMessage({ job: d.job, p: { film: look, what: x.what, at: x.at, ago: x.ago, fall: x.fall, face: face(x) } }, [look]);
  }
}
const give = (p) => Object.values(p).filter((a) => ArrayBuffer.isView(a)).map((a) => a.buffer); // hands results over instead of copying them
