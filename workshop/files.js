// World files: the settings, what was done by hand, and the heights of the planet and of every painted close-up, exact to the last bit.
// Each height is guessed from its three neighbors; what the guess missed is small and packs well.

const PLANET = [1024, 512], NEAR = [640, 400];
const through = async (bytes, by) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by)).arrayBuffer());
const guess = (b, i, w) => { const l = i % w ? b[i - 1] : 0, u = i >= w ? b[i - w] : 0; return l && u ? (l + u - b[i - w - 1]) | 0 : l || u; };
export async function pack(z, w) {
  const n = z.length, b = new Int32Array(z.slice().buffer), out = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let d = (b[i] - guess(b, i, w)) | 0; d = (d << 1) ^ (d >> 31); for (let k = 0; k < 4; k++) out[k * n + i] = d >>> (8 * k); }
  const a = await through(out, new CompressionStream('deflate-raw')); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s);
}
const bytes = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), bad = () => { throw new Error('file'); }, num = (x) => typeof x === 'number' && Number.isFinite(x);
export async function unpack(t, [w, h]) {
  const n = w * h, a = await through(bytes(t), new DecompressionStream('deflate-raw')), b = new Int32Array(n); if (a.length !== n * 4) bad();
  for (let i = 0; i < n; i++) { const d = a[i] | (a[n + i] << 8) | (a[2 * n + i] << 16) | (a[3 * n + i] << 24); b[i] = (((d >>> 1) ^ -(d & 1)) + guess(b, i, w)) | 0; } const z = new Float32Array(b.buffer); if (!z.every((v) => Math.abs(v) < 30_000)) bad(); return z;
}
const older = (t) => { const z = Float32Array.from(new Int16Array(bytes(t).buffer), (x) => x / 3); if (z.length !== PLANET[0] * PLANET[1]) bad(); return z; }; // version 2: only the planet, in steps of 33 cm
function deeds(l) { if (!Array.isArray(l) || l.length > 5000) bad(); return l.map((o) => { if (num(o?.years)) return { years: o.years }; if (!['up', 'down', 'peaks', 'even'].includes(o?.kind) || ![o.r, o.f, o.seed].every(num) || !Array.isArray(o.at) || !o.at.every((c) => Array.isArray(c) && c.length === 3 && c.every(num))) bad(); return { kind: o.kind, r: o.r, f: o.f, seed: o.seed, at: o.at }; }); }
async function closeUp(o, most) {
  const count = (x) => Number.isInteger(x) && x >= 0 && x <= most; if (!/^[1-5]\/\d{1,5}\/\d{1,5}$/.test(o?.key) || !count(o.born) || !count(o.upto) || !Array.isArray(o.inflow)) bad();
  return { key: o.key, born: o.born, upto: o.upto, z: await unpack(o.z, NEAR), inflow: o.inflow.map((d) => { if (!Array.isArray(d) || d.length !== 3 || !d.every(num) || !Number.isInteger(d[0]) || d[0] < 0 || d[0] >= NEAR[0] * NEAR[1]) bad(); return [d[0], { area: d[1], water: d[2] }]; }) };
}
export async function write({ settings, z, done, near, first }) { // first: the planet after its last weathering
  return JSON.stringify({ kind: 'map-workshop', version: 3, settings, z: await pack(z, PLANET[0]), first: first && await pack(first, PLANET[0]), done, near: await Promise.all(near.map(async (o) => ({ key: o.key, born: o.born, upto: o.upto, z: await pack(o.z, NEAR[0]), inflow: o.inflow.map(([i, d]) => [i, d.area, d.water]) }))) });
}
// Throws if it isn't a world file
export async function read(text) {
  const d = JSON.parse(text); if (d.kind !== 'map-workshop' || ![2, 3].includes(d.version)) bad(); const done = deeds(d.done), near = d.version === 3 ? d.near : []; if (!Array.isArray(near) || near.length > 500) bad();
  const out = []; for (const o of near) out.push(await closeUp(o, done.length)); return { settings: d.settings || {}, z: d.version === 3 ? await unpack(d.z, PLANET) : older(d.z), first: d.version === 3 && d.first ? await unpack(d.first, PLANET) : null, done, near: out };
}
