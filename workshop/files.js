import { unsketch } from './rough.js';

// World files. The same settings and strokes always give the same world, so a file holds just those, and for each painted close-up how much was done when it was first seen.
// A checksum tells whether the world has grown the same again. Where it hasn't (another browser, a later workshop), a rough copy of the heights takes its place.
// Worlds from older files that no longer grow the same keep all their heights: each is guessed from its three neighbors; what the guess missed is small and packs well.

const PLANET = [1024, 512], NEAR = [640, 400];
const through = async (bytes, by) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by)).arrayBuffer());
const guess = (b, i, w) => { const l = i % w ? b[i - 1] : 0, u = i >= w ? b[i - w] : 0; return l && u ? (l + u - b[i - w - 1]) | 0 : l || u; };
const text = (a) => { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
export async function pack(z, w) {
  const n = z.length, b = new Int32Array(z.slice().buffer), out = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let d = (b[i] - guess(b, i, w)) | 0; d = (d << 1) ^ (d >> 31); for (let k = 0; k < 4; k++) out[k * n + i] = d >>> (8 * k); }
  return text(await through(out, new CompressionStream('deflate-raw')));
}
const bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), bad = () => { throw new Error('file'); }, num = (x) => typeof x === 'number' && Number.isFinite(x);
export async function unpack(t, [w, h]) {
  const n = w * h, a = await through(bytes(t), new DecompressionStream('deflate-raw')), b = new Int32Array(n); if (a.length !== n * 4) bad();
  for (let i = 0; i < n; i++) { const d = a[i] | (a[n + i] << 8) | (a[2 * n + i] << 16) | (a[3 * n + i] << 24); b[i] = (((d >>> 1) ^ -(d & 1)) + guess(b, i, w)) | 0; } const z = new Float32Array(b.buffer); if (!z.every((v) => Math.abs(v) < 30_000)) bad(); return z;
}
const older = (t) => { const z = Float32Array.from(new Int16Array(bytes(t).buffer), (x) => x / 3); if (z.length !== PLANET[0] * PLANET[1]) bad(); return z; }; // version 2: only the planet, in steps of 33 cm
function deeds(l) { if (!Array.isArray(l) || l.length > 5000) bad(); return l.map((o) => { if (num(o?.years)) return { years: o.years }; if (!['up', 'down', 'peaks', 'even'].includes(o?.kind) || ![o.r, o.f, o.seed].every(num) || !Array.isArray(o.at) || !o.at.every((c) => Array.isArray(c) && c.length === 3 && c.every(num))) bad(); return { kind: o.kind, r: o.r, f: o.f, seed: o.seed, on: typeof o.on === 'string' ? o.on : undefined, at: o.at }; }); }
async function closeUp(o, most) {
  const count = (x) => Number.isInteger(x) && x >= 0 && x <= most; if (!KEY.test(o?.key) || !count(o.born) || !count(o.upto) || !Array.isArray(o.inflow)) bad();
  return { key: o.key, born: o.born, upto: o.upto, z: await unpack(o.z, NEAR), inflow: o.inflow.map((d) => { if (!Array.isArray(d) || d.length !== 3 || !d.every(num) || !Number.isInteger(d[0]) || d[0] < 0 || d[0] >= NEAR[0] * NEAR[1]) bad(); return [d[0], { area: d[1], water: d[2] }]; }) };
}
/* Strokes: every touch as the way from the last one, in steps of 6 m (snap in worker.js), in as few bytes as that takes */
const STEP = 1048576;
function thread(at) { const out = [], was = [0, 0, 0]; for (const c of at) for (let k = 0; k < 3; k++) { const v = Math.round(c[k] * STEP); let d = v - was[k]; was[k] = v; d = d < 0 ? -d * 2 - 1 : d * 2; while (d > 127) { out.push((d & 127) | 128); d >>>= 7; } out.push(d); } return text(Uint8Array.from(out)); }
function unthread(t) { const a = bytes(t), l = [], was = [0, 0, 0]; let i = 0; while (i < a.length) { const c = []; for (let k = 0; k < 3; k++) { let d = 0, s = 0, b; do { if (i >= a.length || s > 28) bad(); b = a[i++]; d += (b & 127) * 2 ** s; s += 7; } while (b & 128); was[k] += d % 2 ? -(d + 1) / 2 : d / 2; if (Math.abs(was[k]) > STEP) bad(); c.push(was[k] / STEP); } l.push(c); } return l; }
const exact = (at) => at.every((c) => c.every((v) => Number.isInteger(v * STEP)));
const KEY = /^[1-5]\/\d{1,5}\/\d{1,5}$/;
export async function write({ settings, done, near, sum, start, grown, nations }) {
  const close = async (o) => (o.line ? [o.key, ...o.line] : { key: o.key, born: o.born, upto: o.upto, z: await pack(o.z, NEAR[0]), inflow: o.inflow.map(([i, d]) => [i, d.area, d.water]) });
  const from = start.rough ? { n: start.n, rough: text(start.rough) } : { n: start.n, z: await pack(start.z, PLANET[0]), first: start.first ? await pack(start.first, PLANET[0]) : undefined };
  return JSON.stringify({ kind: 'map-workshop', version: 4, settings, nations, done: done.map((o) => (o.at && exact(o.at) ? { ...o, at: thread(o.at) } : o)), near: await Promise.all(near.map(close)), sum, grown, start: from });
}
// Throws if it isn't a world file
export async function read(file) {
  const d = JSON.parse(file); if (d?.kind !== 'map-workshop' || ![2, 3, 4].includes(d.version)) bad(); if (Array.isArray(d.done)) d.done = d.done.map((o) => (typeof o?.at === 'string' ? { ...o, at: unthread(o.at) } : o)); const done = deeds(d.done), near = d.version > 2 ? d.near : [], whole = (x) => Number.isInteger(x) && x >= 0 && x <= done.length; if (!Array.isArray(near) || near.length > 500) bad();
  const out = []; for (const o of near) { if (!Array.isArray(o)) { out.push(await closeUp(o, done.length)); continue; } const [key, ...line] = o; if (!KEY.test(key) || line.length !== Number(key[0]) || !line.every((n, i) => whole(n) && (!i || n >= line[i - 1]))) bad(); out.push({ key, line }); }
  const o = { settings: d.settings || {}, done, near: out }; if (d.version < 4) return { ...o, start: { n: done.length, z: d.version === 3 ? await unpack(d.z, PLANET) : older(d.z), first: d.version === 3 && d.first ? await unpack(d.first, PLANET) : null } };
  const s = d.start; if (!whole(s?.n) || !Number.isInteger(d.sum)) bad(); const rough = s.rough && bytes(s.rough); return { ...o, nations: d.nations, sum: d.sum, grown: d.grown === true, start: rough ? { n: s.n, rough, z: unsketch(rough, ...PLANET) } : { n: s.n, z: await unpack(s.z, PLANET), first: s.first ? await unpack(s.first, PLANET) : null } };
}
