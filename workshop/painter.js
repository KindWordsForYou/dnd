import { ground, scene, face, dress, FILM } from './draw.js';
import { HELP, basins } from './world.js';
import { sphere } from './plates.js';
import { wake } from './loops.js';
import { own } from './swift.js';

// A helper for the worker, with a line of its own to it
let keep = {}, canvas = null, G = null, awake = null;
onmessage = ({ data: { line } }) => { const mine = {}; line.onmessage = ({ data }) => work(line, mine, data); };
// Kept for the next world: the plates and the chance in their crust
const KEPT = { plates: { key: ([o, size]) => [o.seed, o.years, o.plates, o.mountains, size], most: 2, memo: new Map() }, fields: { key: ([o, ...a]) => [o.seed, ...a], most: 6, memo: new Map() } };
const copyOf = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, ArrayBuffer.isView(v) ? v.slice() : v]));
function helped(name, args, tell) {
  const kept = KEPT[name], key = kept && String(kept.key(args)); let p = kept?.memo.get(key); if (!p) { p = HELP[name](...args, tell); delete p.G; }
  if (kept) { kept.memo.delete(key); kept.memo.set(key, copyOf(p)); if (kept.memo.size > kept.most) kept.memo.delete(kept.memo.keys().next().value); } return p;
}
const give = (p) => Object.values(p || {}).filter((a) => ArrayBuffer.isView(a)).map((a) => a.buffer);
// swift: the translated loops. strip: some rows of a grid. help: a part of a new planet, tell: whether to show it growing, 2: with all its pictures. land: what the teams work on. film: a picture of the growing world
function work(line, mine, { job, swift, strip, help, tell, land, team, film }) {
  const answer = (p, over = give(p)) => line.postMessage({ job, p }, over);
  if (swift) awake ||= wake(swift) || true;
  if (strip) answer(ground(strip.D, strip.S, strip.style, strip.box));
  if (help) { let last = 0; const due = () => tell > 1 || performance.now() - last > 45, show = (ago, { kind, thick, age, fresh, volc }, t) => { if (!due()) return; last = performance.now(); line.postMessage({ job, tell: [ago, own({ kind, thick, age, fresh, volc }), t] }); }; answer(helped(...help, tell ? Object.assign(show, { due }) : undefined)); }
  if (land) mine.land = land;
  if (team !== undefined) answer(basins(mine.land, team, dress(mine.land.style)));
  if (film) {
    const { crust, what, at, ago, fall } = film; if (crust) { if (G?.R !== crust.R) { G = sphere(crust.R); keep = {}; } crust.G = G; }
    canvas ||= new OffscreenCanvas(...FILM); canvas.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(scene(film, keep), ...FILM), 0, 0);
    let look; try { look = canvas.transferToImageBitmap(); } catch { canvas = null; answer(null); return; } answer({ film: look, what, at, ago, fall, face: face(film) }, [look]);
  }
}
