import { planet, HELP, TEAMS, SEAS, basins, region, dab, weather, settle, frame, RATIO } from './world.js';
import { ground, part, tones, face, paintRivers, paintSigns, layered, BIOME_COLORS, KOPPEN_COLORS, ROCK_COLORS, dress } from './draw.js';
import { sample } from './water.js';
import { deposits } from './goods.js';
import { sphere } from './plates.js';
import { wake } from './loops.js';
import { compile, own } from './swift.js';

// The slow work, away from the page. It holds the planet and the finer windows on it, and sends the page pictures and heights.
let P = null, stroke = null, want = null, sharp = null, running = false, count = 0;
const tiles = new Map(), todo = [], KEEP = 10, UNDO = 8;
let ops = []; // what was done by hand: strokes and weathering
const strokes = () => ops.filter((o) => o.at);

/* ---------- pictures ---------- */

const swift = compile(); swift.then(wake); // the quick loops, for this worker and for its helpers
let hands = null, jobs = 0; const asked = new Map();
const helpers = () => hands || (hands = []); // the page starts them and passes on a line to each
function meet(lines) { hands = lines; for (const w of lines) w.onmessage = ({ data }) => { if (data.tell) { asked.get(data.job)?.[2]?.(data.tell); return; } asked.get(data.job)?.[0](data.p); asked.delete(data.job); }; swift.then((module) => { if (module) for (const w of lines) w.postMessage({ swift: module }); }); }
const hand = (h, what, give = [], tell = null) => new Promise((ok, no) => { asked.set(++jobs, [ok, no, tell]); h.postMessage({ job: jobs, ...what }, give); });
async function pixels(D, S, style, box) { // strips, each from another helper
  const all = helpers(), [x0, y0, x1, y1] = box; if (!all.length) return [ground(D, S, style, box)];
  tones(D, style);
  const strip = (h, a, b) => { const d = part(D, a, b); return hand(h, { strip: { D: d, S, style, box: [x0, a, x1, b] } }, [d.z, d.lakes, d.hot, ...d.tone.c].filter(Boolean).map((q) => q.buffer)); };
  const top = Math.round(y0 * S), rows = Math.round(y1 * S) - top, n = all.length * 2;
  try { return (await Promise.all(Array.from({ length: n }, (_, i) => strip(all[i % all.length], (top + Math.round((rows * i) / n)) / S, (top + Math.round((rows * (i + 1)) / n)) / S)))).filter(Boolean); } catch { return [ground(D, S, style, box)]; }
}
// Parts of a new planet, worked out beside the main work. The last helper draws the film
async function help(name, ...a) {
  a = a.map(own); // what lies in the loops' memory can't travel
  const all = helpers(), k = all.length; if (!k) return name === 'basins' ? Array.from({ length: TEAMS + SEAS }, (_, q) => basins(a[0], q)) : HELP[name](...a);
  if (name === 'plates') { const G = sphere(Math.round(a[1] * 0.084)), d = await hand(all[0], { help: [name, [a[0], a[1]]], tell: a[2] ? (a[2].every ? 2 : 1) : 0 }, [], ([ago, out, t]) => a[2](ago, { ...out, G }, t)); return { ...d, G }; }
  if (name === 'year') return hand(all[a[3] > 0 && k > 1 ? 1 : 0], { help: [name, a] });
  if (name === 'basins') { // two teams wait at each helper, so that none stands still; whoever is done takes the next one. The open sea is quickly done here
    const style = want && !['soil', 'wood'].includes(want.style) ? want.style : null, land = { ...a[0], style }, out = []; for (const h of all) h.postMessage({ land }); let next = 0; const queue = async (h) => { while (next < TEAMS) { const q = next++; out[q] = await hand(h, { team: q }); } }, busy = Promise.all([...all, ...all].map(queue));
    for (let q = TEAMS; q < TEAMS + SEAS; q++) { await breath(); out[q] = basins(land, q, dress(style)); } await busy; return out;
  }
  const w = a[1], h = w / 2, by = k > 2 ? all.slice(1, -1) : all, n = by.length * 2, parts = await Promise.all(Array.from({ length: n }, (_, i) => hand(by[i % by.length], { help: [name, [...a, Math.round((h * i) / n), Math.round((h * (i + 1)) / n)]] }))), out = {};
  for (const q of Object.keys(parts[0])) { out[q] = new parts[0][q].constructor(w * h); let at = 0; for (const c of parts) { out[q].set(c[q], at); at += c[q].length; } } return out;
}
const took = {}; // ms, for the measurements
async function picture(D, S, style, box = [0, 0, D.g.w, D.g.h]) {
  let t0 = performance.now(); const lap = (k) => { const t = performance.now(); took[k] = Math.round(t - t0); t0 = t; };
  const x = Math.floor(box[0] * S), y = Math.floor(box[1] * S), c = new OffscreenCanvas(Math.max(1, Math.round((box[2] - box[0]) * S)), Math.max(1, Math.round((box[3] - box[1]) * S))), g = c.getContext('2d');
  const all = await pixels(D, S, style, box); lap('pixels'); for (const p of all) g.putImageData(new ImageData(p.data, p.w, p.h), p.x - x, p.y - y);
  g.translate(-x, -y); lap('put'); if (!layered(style) || style === 'height') paintRivers(g, D, S, style); if (style === 'atlas') paintSigns(g, D, S); lap('rivers'); return c;
}

/* ---------- what the page gets ---------- */

const BASE = { planet: 1, region: 1.6 }; // pixels for each cell at first; the view then asks for as many as the screen has
const MESH = { planet: [512, 256], region: [256, 160] };
function heights(D) { // for the relief; at its rim a window takes the heights of the coarser one
  const { g, z } = D, [w, h] = MESH[D.kind], a = new Float32Array((w + 1) * (h + 1)), from = D.from, f = frame(D), pf = from && frame(from), v = [0, 0, 0], p = [0, 0, 0];
  for (let y = 0, i = 0; y <= h; y++) for (let x = 0; x <= w; x++, i++) { const X = (x / w) * g.w - 0.5, Y = (y / h) * g.h - 0.5; let e = Math.max(0, sample(z, g, X, Y)); const rim = Math.min(x / w, 1 - x / w, y / h, 1 - y / h); if (from && rim < 0.09) { f.vec(X, Y, v); pf.at(v[0], v[1], v[2], p); const t = Math.min(1, rim / 0.09); e = Math.max(0, sample(from.z, from.g, p[0], p[1])) * (1 - t) + e * t; } a[i] = e; } return a;
}
async function send(D, style, mark) {
  if (D.stale) { settle(D); slim(D); D.stale = false; D.tone = null; D.ores = null; }
  const t0 = performance.now(), S = BASE[D.kind], n = D.z.length, c = await picture(D, S, style), t1 = performance.now(), look = c.transferToImageBitmap(), temp = new Int8Array(n), rain = new Uint16Array(n), used = [...new Set(style === 'climate' ? D.kop : style === 'rock' ? D.rock : style === 'biomes' ? D.bio : [])];
  for (let i = 0; i < n; i++) { temp[i] = Math.round((D.t0[i] + D.t1[i]) / 2); rain[i] = (D.r0[i] + D.r1[i]) * 6; }
  if (D === P) reels = [];
  const m = { tile: D.key, mark, kind: D.kind, lat: D.lat, lon: D.lon, width: D.width, level: D.level || 0, w: D.g.w, h: D.g.h, look, used, sky: D === P ? airs() : null, soil: D.soil?.slice(), wood: D.wood?.slice(), times: D.times, face: D === P ? face({ g: P.g, z: P.z }) : null, high: heights(D), z: D.z.slice(), bio: D.bio.slice(), rock: D.rock.slice(), kop: D.kop.slice(), temp, rain };
  if (D.times) { Object.assign(D.times, took); D.times.send = Math.round(performance.now() - t1); } postMessage(m, [look, ...['high', 'z', 'bio', 'rock', 'kop', 'temp', 'rain'].map((k) => m[k].buffer)]);
}
const finds = () => { if (P.ores || P.stale) return; P.ores = deposits(P); postMessage({ ores: P.ores }); }; // once the world is on the screen
const airs = () => { const k = P.sky; return { w: P.sg.w, h: P.sg.h, sea: k.sea && { u: k.sea.u, v: k.sea.v, warm: k.sea.warm }, wind: [0, 1].map((q) => ({ u: k.u[q], v: k.v[q] })) }; }; // for the moving streams
const slim = (D) => { D.down = D.order = D.fill = D.water = null; return D; };
const adopt = (D) => Object.assign(slim(D), { id: ++count, ver: 0, past: [], born: ops.length, frame: null });

/* ---------- in turn ---------- */

const port = new MessageChannel(), waits = []; port.port1.onmessage = () => waits.shift()?.(); const breath = () => new Promise((r) => { waits.push(r); port.port2.postMessage(0); }); // lets messages in
const STALE = Symbol('stale');
async function step() { // the next thing the view lacks
  for (const spec of [null, ...want.chain]) {
    const key = spec ? spec.key : 'planet'; let D = spec ? tiles.get(key) : P;
    if (!D) {
      const i = want.chain.indexOf(spec), from = i ? tiles.get(want.chain[i - 1].key) : P, pause = async () => { await breath(); if (todo.length || !want.chain.some((c) => c.key === key)) throw STALE; };
      postMessage({ finer: spec.level }); if (from.stale) { settle(from); slim(from); from.stale = false; from.ver++; from.tone = null; from.ores = null; }
      try { D = adopt(await region(P, from, spec, { strokes: strokes(), pause })); } catch (e) { if (e === STALE) return true; throw e; }
      D.from = from; tiles.set(key, D); for (const k of tiles.keys()) if (tiles.size > KEEP && !want.chain.some((c) => c.key === k)) tiles.delete(k);
    } else if (spec) { tiles.delete(key); tiles.set(key, D); }
    const mark = `${D.id}.${D.ver}.${want.style}`; if (want.have[key] !== mark) { const w = want; await send(D, w.style, mark); w.have[key] = mark; want.have[key] = mark; await breath(); return true; }
  }
  return false;
}
async function closeUp({ key, box, S, style, mark }) { const D = key === 'planet' ? P : tiles.get(key); if (!D || D.stale || `${D.id}.${D.ver}.${style}` !== mark) return; const look = (await picture(D, S, style, box)).transferToImageBitmap(); postMessage({ sharp: key, mark, box, look }, [look]); }

let reels = []; // pictures on their way
const film = (every = false) => { const all = helpers(), h = all.at(-1); let last = 0; reels = []; const f = (x) => { const now = performance.now(); if (!h || (!every && now - last < 45)) return; last = now; const { crust, g, z, ice, ...rest } = x; reels.push(hand(h, { film: { ...rest, ...(crust ? { crust: { R: crust.G.R, kind: crust.kind, thick: crust.thick, age: crust.age, fresh: crust.fresh, volc: crust.volc } } : { g: { w: g.w, h: g.h, wrap: g.wrap, dy: g.dy }, z: own(z), ice: ice && own(ice) }) } }).then((d) => postMessage(d, [d.film]), () => {})); }; f.every = every; return f; };
const raise = async (settings) => { await swift; const W = await planet(settings, film(), 1024, help); if (W.red) { W.tone = { style: want.style, c: [W.red, W.green, W.blue] }; W.wash = want.style === 'warmth'; } return W; };
const touch = (D) => { D.ver++; D.stale = true; };
const keepPast = (D) => { D.past.push([ops.length, D.z.slice()]); if (D.past.length > UNDO) D.past.shift(); };
const state = () => postMessage({ undo: P.past.length > 0 && ops.length > 0, seed: P.settings.seed });
const COMMANDS = {
  async grow({ settings }) { stroke = null; ops = []; tiles.clear(); P = adopt(await raise(settings)); P.key = 'planet'; state(); },
  async load({ settings, z, done }) { ops = []; tiles.clear(); P = adopt(await raise(settings)); P.key = 'planet'; P.z.set(z); ops = done; P.born = ops.length; touch(P); state(); },
  async dab({ key, kind, r, f, seed, c, style }) {
    const D = key === 'planet' ? P : tiles.get(key); if (!D) return; if (!stroke) { stroke = { kind, r, f, seed, at: [], D }; if (D.kind === 'region') keepPast(D); keepPast(P); }
    stroke.at.push(c); let b = null; const t = dab(D, stroke, c); if (t) b = t; while (todo[0]?.do === 'dab') { const e = todo.shift(); stroke.at.push(e.c); const u = dab(D, stroke, e.c); if (u) b = b ? [Math.min(b[0], u[0]), Math.min(b[1], u[1]), Math.max(b[2], u[2]), Math.max(b[3], u[3])] : u; }
    if (!b) return; const S = BASE[D.kind], p = ground(D, S, style, [Math.max(0, b[0] - 2), Math.max(0, b[1] - 2), Math.min(D.g.w, b[2] + 2), Math.min(D.g.h, b[3] + 2)]); if (p) postMessage({ dabbed: key, x: p.x, y: p.y, w: p.w, h: p.h, data: p.data }, [p.data.buffer]);
  },
  async lift() { // the stroke is done: every other grid that is fine enough gets it too
    if (!stroke) return; const { D, ...k } = stroke; stroke = null;
    for (const W of [P, ...tiles.values()]) { if (W === D) { touch(W); continue; } if (W !== P) keepPast(W); if (k.r < (1.2 * W.g.dy) / 1000) continue; let hit = false; for (const c of k.at) if (dab(W, k, c)) hit = true; if (hit) touch(W); }
    ops.push(k); state();
  },
  async weather({ years }) { keepPast(P); const f = film(); weather(P, years, f); ops.push({ years }); tiles.clear(); touch(P); state(); },
  async undo() { const n = ops.length - 1; if (n < 0 || !P.past.length) return; ops.pop(); for (const W of [P, ...tiles.values()]) { const last = W.past.at(-1); if (last && last[0] === n) { W.past.pop(); W.z.set(last[1]); touch(W); } else if (W !== P && W.born > n) tiles.delete(W.key); } state(); },
  async watch() { const s = P.settings; await planet(s, film(true), 1024, help); await Promise.all(reels); reels = []; postMessage({ replayed: true }); },
  async file() { postMessage({ file: { settings: P.settings, z: P.z.slice(), done: ops } }); },
  async whole({ style }) { if (P.stale) { settle(P); slim(P); P.stale = false; P.tone = null; P.ores = null; } postMessage({ whole: await (await picture(P, 4, style)).convertToBlob({ type: 'image/png' }) }); },
};
async function run() {
  if (running) return; running = true;
  for (;;) {
    try {
      const d = todo.shift(); if (d) { await COMMANDS[d.do](d); if (d.do === 'grow' || d.do === 'load') await breath(); continue; }
      if (P && want && await step()) continue; if (P && sharp) { const s = sharp; sharp = null; await closeUp(s); continue; } if (todo.length) continue; break;
    } catch (e) { postMessage({ error: String(e?.message || e) }); console.error(e); break; }
  }
  running = false; if (P && !P.stale && !P.ores && !todo.length) { await breath(); if (!running && !todo.length) finds(); } if (!running) postMessage({ rest: true });
}
onmessage = ({ data: d }) => { if (d.do === 'meet') { meet(d.lines); return; } if (d.do === 'lost') { hands = []; for (const [, no] of asked.values()) no(new Error('helper')); asked.clear(); return; } if (d.do === 'view') want = d; else if (d.do === 'sharp') sharp = d; else todo.push(d); run(); };
postMessage({ colors: { biomes: BIOME_COLORS, climate: KOPPEN_COLORS, rock: ROCK_COLORS }, ratio: RATIO });
