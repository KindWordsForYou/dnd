import { onWrite } from './store.js';
import { portraits, newId } from './journal.js';
import { getChars } from './character.js';
import { party, roster, isShared, shareChar } from './party.js';
import { shrink, base64, toBlob, addImage, removeImage, picHtml } from './images.js';
import { drawnFace } from './art.js';

// A character's portrait: 'dnd.portraits' {id: character, v: version, data: picture in base64, '' once removed}. A document of its own,
// or every lost Hit Point would send the picture again. A character shared with the party also puts it there, as an ordinary
// picture whose id is v. Versions are made by newId, so the later one is greater: a device that is behind never undoes a newer one.

const SIZE = { max: 640, ratio: 3 / 4, bytes: 36_000 }; // it is kept twice in localStorage: here and as what was last synced
const DATA = /^(?:UklGR|\/9j\/)[A-Za-z0-9+/]+={0,2}$/;
export function portrait(id) {
  const p = portraits.get(id);
  return p && /^\w{1,40}$/.test(p.v) ? { v: p.v, data: DATA.test(p.data) ? p.data : '' } : null;
}
const src = (data) => `data:image/${data[0] === '/' ? 'jpeg' : 'webp'};base64,${data}`;

export async function setPortrait(id, file) { const blob = await shrink(file, SIZE); portraits.save({ id, v: newId(), data: await base64(blob) }); }
export function removePortrait(id) { if (portrait(id)?.data) portraits.save({ id, v: newId(), data: '' }); }
// From an exported character
export function importPortrait(id, data) { if (typeof data === 'string' && data.length < 60_000 && DATA.test(data) && portrait(id)?.data !== data) portraits.save({ id, v: newId(), data }); }

// The picture inside a face: the character's own, the one shared with the party, or a drawn one. pic: from party.js roster
export function faceHtml(id, pic = '') {
  const own = Object.hasOwn(getChars(), id) ? portrait(id) : null;
  return drawnFace(id) + (own?.data ? `<img src="${src(own.data)}" alt="">` : own || !pic ? '' : picHtml(pic));
}

// Brings the portraits of shared characters to the party
let running = false;
let again = false;
const refused = new Set(); // the server won't take these; asked once per visit
export async function sendPortraits() {
  if (running) { again = true; return; }
  running = true;
  try {
    for (const x of party() ? roster() : []) {
      const p = x.mine && portrait(x.id);
      const key = `${party()?.id}/${p?.v}`;
      if (!p || p.v <= x.picv || refused.has(key)) continue;
      try {
        if (p.data) await addImage(`char/${x.id}`, toBlob(p.data), p.v);
      } catch (e) {
        if (['offline', 'server', 'quota', 'session'].includes(e.message)) return; // tried again when something changes
        refused.add(key);
        window.dispatchEvent(new CustomEvent('dnd-portrait-error', { detail: e.message }));
        continue;
      }
      if (!isShared(x.id)) continue; // taken back meanwhile
      shareChar(x.id, true, { pic: p.data ? p.v : undefined, picv: p.v });
      if (x.pic) removeImage(x.pic).catch(() => {}); // else it goes when the character does
    }
  } finally {
    running = false;
    if (again) { again = false; sendPortraits(); }
  }
}
export function startPortraits() {
  for (const ev of ['dnd-party', 'dnd-synced', 'online']) window.addEventListener(ev, sendPortraits);
  onWrite((k) => { if (k === 'dnd.portraits') sendPortraits(); });
  sendPortraits();
}
