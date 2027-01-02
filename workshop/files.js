import { unsketch } from './rough.js';

// World files

const PLANET = [1024, 512], NEAR = [640, 400], KEY = /^[1-5]\/\d{1,5}\/\d{1,5}$/;
const need = (ok) => { if (!ok) throw new Error('file'); }, num = Number.isFinite, whole = (x, most) => Number.isInteger(x) && x >= 0 && x <= most, trio = (c) => Array.isArray(c) && c.length === 3 && c.every(num);
const text = (a) => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }, bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const through = async (a, by) => new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(by)).arrayBuffer());

// Heights: how far each is from what its neighbors make one expect
const guess = (b, i, w) => { const l = i % w ? b[i - 1] : 0, u = i >= w ? b[i - w] : 0; return l && u ? (l + u - b[i - w - 1]) | 0 : l || u; };
function pack(z, [w]) {
  const n = z.length, b = new Int32Array(z.slice().buffer), out = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let d = (b[i] - guess(b, i, w)) | 0; d = (d << 1) ^ (d >> 31); for (let k = 0; k < 4; k++) out[k * n + i] = d >>> (8 * k); }
  return through(out, new CompressionStream('deflate-raw')).then(text);
}
async function unpack(t, [w, h]) {
  const n = w * h, a = await through(bytes(t), new DecompressionStream('deflate-raw')), b = new Int32Array(n), z = new Float32Array(b.buffer); need(a.length === n * 4);
  for (let i = 0; i < n; i++) { const d = a[i] | (a[n + i] << 8) | (a[2 * n + i] << 16) | (a[3 * n + i] << 24); b[i] = (((d >>> 1) ^ -(d & 1)) + guess(b, i, w)) | 0; } need(z.every((v) => Math.abs(v) < 30_000)); return z;
}
const older = (t) => { const z = Float32Array.from(new Int16Array(bytes(t).buffer), (x) => x / 3); need(z.length === PLANET[0] * PLANET[1]); return z; }; // version 2: only the planet, in steps of 33 cm

// Strokes: every touch as the way from the last one, in steps of 6 m
const STEP = 1048576, exact = (at) => at.flat().every((v) => Number.isInteger(v * STEP));
function thread(at) { const out = [], was = [0, 0, 0]; for (const c of at) for (let k = 0; k < 3; k++) { const v = Math.round(c[k] * STEP); let d = v - was[k]; was[k] = v; d = d < 0 ? -d * 2 - 1 : d * 2; while (d > 127) { out.push((d & 127) | 128); d >>>= 7; } out.push(d); } return text(Uint8Array.from(out)); }
function unthread(t) { const a = bytes(t), l = [], was = [0, 0, 0]; let i = 0; while (i < a.length) l.push(was.map((_, k) => { let d = 0, s = 0, b; do { need(i < a.length && s <= 28); b = a[i++]; d += (b & 127) * 2 ** s; s += 7; } while (b & 128); was[k] += d % 2 ? -(d + 1) / 2 : d / 2; need(Math.abs(was[k]) <= STEP); return was[k] / STEP; })); return l; }

const deed = (o) => {
  if (num(o?.years)) return { years: o.years }; const at = typeof o?.at === 'string' ? unthread(o.at) : o?.at; need(['up', 'down', 'peaks', 'even'].includes(o?.kind) && [o.r, o.f, o.seed].every(num) && Array.isArray(at) && at.every(trio));
  return { kind: o.kind, r: o.r, f: o.f, seed: o.seed, on: typeof o.on === 'string' ? o.on : undefined, at };
};
// A painted window: how much was done when it was first seen, or its heights in older files
async function closeUp(o, most) {
  if (Array.isArray(o)) { const [key, ...line] = o; need(KEY.test(key) && line.length === Number(key[0]) && line.every((n, i) => whole(n, most) && (!i || n >= line[i - 1]))); return { key, line }; }
  need(KEY.test(o?.key) && whole(o.born, most) && whole(o.upto, most) && Array.isArray(o.inflow) && o.inflow.every((d) => trio(d) && whole(d[0], NEAR[0] * NEAR[1] - 1)));
  return { key: o.key, born: o.born, upto: o.upto, z: await unpack(o.z, NEAR), inflow: o.inflow.map(([i, area, water]) => [i, { area, water }]) };
}
export async function write({ settings, done, near, sum, start, grown, nations }) {
  const close = async (o) => (o.line ? [o.key, ...o.line] : { key: o.key, born: o.born, upto: o.upto, z: await pack(o.z, NEAR), inflow: o.inflow.map(([i, d]) => [i, d.area, d.water]) });
  const from = { n: start.n, ...(start.rough ? { rough: text(start.rough) } : { z: await pack(start.z, PLANET), first: start.first ? await pack(start.first, PLANET) : undefined }) };
  return JSON.stringify({ kind: 'map-workshop', version: 4, settings, nations, done: done.map((o) => (o.at && exact(o.at) ? { ...o, at: thread(o.at) } : o)), near: await Promise.all(near.map(close)), sum, grown, start: from });
}
// Throws if it isn't a world file
export async function read(file) {
  const d = JSON.parse(file), v = d?.version; need(d?.kind === 'map-workshop' && [2, 3, 4].includes(v) && Array.isArray(d.done) && d.done.length <= 5000); const done = d.done.map(deed), most = done.length, list = v > 2 ? d.near : []; need(Array.isArray(list) && list.length <= 500);
  const near = []; for (const o of list) near.push(await closeUp(o, most)); const all = { settings: d.settings || {}, done, near }, heights = async (s) => ({ z: await unpack(s.z, PLANET), first: s.first ? await unpack(s.first, PLANET) : null });
  if (v < 4) return { ...all, start: { n: most, ...(v === 3 ? await heights(d) : { z: older(d.z), first: null }) } };
  const s = d.start; need(whole(s?.n, most) && Number.isInteger(d.sum)); const rough = s.rough && bytes(s.rough); return { ...all, nations: d.nations, sum: d.sum, grown: d.grown === true, start: { n: s.n, ...(rough ? { rough, z: unsketch(rough, ...PLANET) } : await heights(s)) } };
}
