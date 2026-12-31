import { call, account } from './sync.js';
import { party, hasPic } from './party.js';
import { newId } from './journal.js';
import { esc } from './util.js';
import { dbGet, dbKeys, dbWrite } from './db.js';

// Pictures in a party. Each is on one document (a page, a map, a character) and seen by whoever sees that. A picture never changes
// under its id, so once fetched it is kept on the device: 'images' in IndexedDB, '<party>/<id>' -> {doc, blob}.

const MAX_BYTES = 300_000; // imageChars in server/worker.js, in base64
const SIZES = [1600, 1200, 900, 600, 450, 340]; // the longer side
const QUALITY = [0.82, 0.7, 0.55];

// The size to draw it at: never larger than it is
export const fit = (w, h, max) => { const k = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; };

// A photo as a small WebP, or JPEG where the browser can't write WebP. Drawing it anew also leaves out the place it was taken.
// max: the longer side. ratio: width / height to cut it to, a little above the middle, where faces are.
// Throws Error('image') when the browser can't read the file, 'bigpic' when it doesn't get small enough
export async function shrink(file, { max = SIZES[0], ratio = 0, bytes = MAX_BYTES } = {}) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('image'); }
  try {
    const w = ratio ? Math.min(img.width, img.height * ratio) : img.width;
    const h = ratio ? w / ratio : img.height;
    for (const side of [max, ...SIZES.filter((x) => x < max)]) {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = fit(w, h, side);
      const g = canvas.getContext('2d');
      const draw = () => g.drawImage(img, (img.width - w) / 2, (img.height - h) * 0.3, w, h, 0, 0, canvas.width, canvas.height);
      const blob = (type, q) => new Promise((resolve) => { canvas.toBlob(resolve, type, q); });
      draw();
      let type = 'image/webp';
      if ((await blob(type, 0.1))?.type !== type) { // JPEG has no transparency: that becomes white, not black
        type = 'image/jpeg';
        g.fillStyle = '#fff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        draw();
      }
      for (const q of QUALITY) { const b = await blob(type, q); if (b && b.size <= bytes) return b; }
    }
  } finally { img.close(); }
  throw new Error('bigpic');
}

export const base64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export function toBlob(text) {
  const b = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new Blob([b], { type: b[0] === 0xff ? 'image/jpeg' : 'image/webp' });
}

const ready = new Map(); // key -> that address, once it is there
const urls = new Map(); // key -> promise of an address for <img>, or null
const keyOf = (id) => `${party()?.id}/${id}`;
const ask = (what, body) => call(what, { party: party()?.id, ...body }, account()?.token);

// Puts a picture made by shrink on a document and returns its id, for the document to hold. Needs a connection.
export async function addImage(doc, blob, id = newId()) {
  const key = keyOf(id);
  await ask('imageput', { id, doc, body: await base64(blob) });
  await dbWrite('images', [[key, { doc, blob }]]);
  return id;
}
export async function removeImage(id) {
  const key = keyOf(id);
  await ask('imageput', { id, body: null });
  await forget([key]);
}
async function forget(keys) {
  for (const k of keys) { urls.get(k)?.then((u) => { if (u) URL.revokeObjectURL(u); }); urls.delete(k); ready.delete(k); }
  if (keys.length) await dbWrite('images', [], keys);
}

// An address for <img>, or null when it can't be had now: not there, not allowed, or offline and never seen before
export function imageUrl(id) {
  const key = keyOf(id);
  if (!urls.has(key)) {
    const got = (async () => {
      let x = await dbGet('images', key);
      if (!x) {
        const r = await ask('image', { id });
        x = { doc: r.doc, blob: toBlob(r.body) };
        dbWrite('images', [[key, x]]);
      }
      ready.set(key, URL.createObjectURL(x.blob));
      return ready.get(key);
    })().catch(() => { urls.delete(key); return null; }); // the next time it is needed it is tried again
    urls.set(key, got);
  }
  return urls.get(key);
}

// <img> for a picture. One seen before is there at once; any other appears when fillPics (after drawing) has it
export function picHtml(id) {
  const url = ready.get(keyOf(id));
  return url ? `<img src="${url}" alt="">` : `<img data-pic="${esc(id)}" alt="" hidden>`;
}
export const picReady = (id) => ready.has(keyOf(id));
export function fillPics(root) {
  root.querySelectorAll('[data-pic]').forEach(async (el) => {
    const url = await imageUrl(el.dataset.pic);
    el.closest('.wait')?.classList.remove('wait'); // what stands in for it may show, or is covered now
    if (url) { el.src = url; el.hidden = false; }
    el.removeAttribute('data-pic');
  });
}

// Deletes pictures from this device whose document is gone or hidden, or that are from another party
async function prune() {
  const mine = `${party()?.id}/`;
  const gone = [];
  for (const key of await dbKeys('images')) {
    const x = key.startsWith(mine) && await dbGet('images', key);
    if (!x || !hasPic(x.doc, key.slice(mine.length))) gone.push(key);
  }
  await forget(gone);
}
export function startImages() {
  for (const ev of ['dnd-party', 'dnd-account']) window.addEventListener(ev, prune);
}
