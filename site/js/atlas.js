import { store } from './store.js';
import { worldDocs, putWorld, worldMe } from './world.js';
import { poll, num, str, picId, logs, party, isDM } from './party.js';
import { newId } from './journal.js';
import { cleanCalendar, cleanDate, inTime } from './calendar.js';

// Maps with pins, and events in time. Like pages, a map, a pin or an event only leaves for the players once the DM shows it.
// A pin is a document of its own, so a hidden one on a map players see never reaches them. {map, x, y (0 to 1), to: entry id or 'map/<id>', label, open}
// open: the DM wants players to see it. They get it when the map is shown too.
// Players place pins as well; those are there for everyone at once. More on a pin: {text: a note, kind, color, free: everyone may move it}
export const PIN_KINDS = { dot: 'Dot', town: 'Town', castle: 'Fortress', camp: 'Camp', party: 'Party', quest: 'Quest', danger: 'Danger', treasure: 'Treasure', note: 'Note', unknown: 'Unknown' };
export const PIN_COLORS = { red: '#7a1712', blue: '#1d4c56', green: '#35501f', purple: '#54305e', amber: '#85540f', black: '#2b2118' };
export const NOTE_CHARS = 2000;

const put = (id, body, shown = false) => { if (putWorld(id, body, shown)) poll(600); };

// The campaign's own map: the picture on its page "Map" (campaign/aphios.md). Every party has it from the start, and it can't be
// hidden: whoever can open the app can read that page. Only the pins on it are the party's. {id, from: entry id, src, ...}
export const WORLD_MAP = 'world';
let own = null;
// The page and its picture: {from, name, data}, or null
export function mapPage(entries) {
  const found = entries.filter((e) => e.id.startsWith('campaign/') && !e.page).map((e) => {
    const [img, data] = /<img[^>]*\ssrc="(data:image\/[^"]+)"[^>]*>/.exec(e.html || '') || [];
    return data && { from: e.id, name: /^map$/i.test(e.name) ? 'World map' : e.name, data, sure: /\bmap\b/i.test(e.name), maybe: /\salt="[^"]*\bmap\b/i.test(img) };
  }).filter(Boolean);
  const x = found.find((y) => y.sure) || found.find((y) => y.maybe);
  return x ? { from: x.from, name: x.name, data: x.data } : null;
}
// Once, when the data is there: its size has to be known before it is drawn
export async function findWorldMap() {
  const page = mapPage(store.byType.get('rule') || []);
  if (!page) return;
  try {
    const src = URL.createObjectURL(await (await fetch(page.data)).blob());
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = src; });
    if (img.naturalWidth) own = { id: WORLD_MAP, from: page.from, name: page.name, src, pic: '', w: img.naturalWidth, h: img.naturalHeight, shown: true, at: 0, made: 0 };
  } catch { /* the page still shows it */ }
}
export const ownMap = () => own;

export const maps = () => (own ? [own] : []).concat(partyMaps());
const partyMaps = () => worldDocs('map').filter((x) => x.id !== WORLD_MAP).map(({ id, shown, body: b }) => ({ id, shown: !!shown, name: str(b.name) || 'Untitled map', pic: picId(b.pic), w: num(b.w) || 1600, h: num(b.h) || 1000, at: num(b.at), made: num(b.made) }))
  .sort((a, b) => a.name.localeCompare(b.name));
const share = (x) => Math.min(1, Math.max(0, num(x)));
export const allPins = () => worldDocs('pin').map(({ id, shown, user, body: b }) => ({ id, shown: !!shown, user, mine: user === worldMe(), map: str(b.map, 40), x: share(b.x), y: share(b.y), to: str(b.to, 160), label: str(b.label, 60), open: !!b.open,
  text: str(b.text, NOTE_CHARS), kind: Object.hasOwn(PIN_KINDS, b.kind) ? b.kind : 'dot', color: Object.hasOwn(PIN_COLORS, b.color) ? b.color : 'red', free: b.free === true }));
export const pins = (map) => allPins().filter((p) => p.map === map);

export function saveMap({ id = newId(), name, pic, w, h, shown }) {
  const was = worldDocs('map').find((x) => x.id === id);
  const now = Date.now();
  const news = !was || (shown && !was.shown) || was.body.name !== name || was.body.pic !== pic;
  put(`map/${id}`, { ...was?.body, name, pic, w, h, ...(shown && !was?.body.made ? { made: now } : {}), ...(news ? { at: now } : {}) }, shown);
  for (const p of pins(id)) if (p.mine) savePin(p);
  return id;
}
export function removeMap(id) {
  for (const p of allPins()) if (p.map === id || p.to === `map/${id}`) removePin(p.id);
  put(`map/${id}`, null);
}
const spot = (n) => Math.round(share(n) * 1e4) / 1e4;
export function savePin({ id = newId(), map, x, y, to, label, open, text = '', kind = 'dot', color = 'red', free = false }) {
  const player = !!party() && !isDM();
  put(`pin/${id}`, { map, x: spot(x), y: spot(y), to, label, open: player || !!open, text, kind, color, free: !!free }, player || (!!open && !!maps().find((m) => m.id === map)?.shown));
  return id;
}
// The only change to someone else's pin that the server takes
export function movePin(id, x, y) {
  const was = worldDocs('pin').find((p) => p.id === id);
  if (was) put(`pin/${id}`, { ...was.body, x: spot(x), y: spot(y) }, was.shown);
}
// What the map workshop hands over for a map of its world: {pins: [{x, y, label, text, kind, color}], title, text (its chronicle)}, or null when the file is something else
export function readWorkshop(text) {
  let d = null;
  try { d = JSON.parse(text); } catch { return null; }
  if (d?.kind !== 'dnd-nations' || !Array.isArray(d.pins)) return null;
  const pins = d.pins.slice(0, 150).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => ({ x: share(p.x), y: share(p.y), label: str(p.label, 60), text: str(p.text, NOTE_CHARS), kind: Object.hasOwn(PIN_KINDS, p.kind) ? p.kind : 'dot', color: Object.hasOwn(PIN_COLORS, p.color) ? p.color : 'red' }));
  return { pins, title: str(d.journal?.title, 120), text: str(d.journal?.text, 20_000) };
}
export const removePin = (id) => put(`pin/${id}`, null);

export const calendar = () => cleanCalendar(worldDocs('calendar')[0]?.body);
export const hasCalendar = () => worldDocs('calendar').length > 0;
export const saveCalendar = (c) => put('calendar', cleanCalendar(c), true);

export function events() {
  const cal = calendar();
  return worldDocs('event').map(({ id, shown, body: b }) => ({ id, shown: !!shown, title: str(b.title, 120) || 'Untitled', text: str(b.text, 4000), to: str(b.to, 160), date: cleanDate(b, cal) || { y: 0, m: 0, d: 0 } }));
}
export function saveEvent({ id = newId(), title, text, to, date, shown }) { put(`event/${id}`, { title, text, to, ...date }, shown); return id; }
export const removeEvent = (id) => put(`event/${id}`, null);
// Events, and the journal's sessions that say when they were: [{id, title, date, ...}], the oldest first
export function timeline() {
  const cal = calendar();
  const told = logs().filter((x) => x.group === 'Sessions' && x.when).map((x) => ({ id: x.id, title: x.title, date: cleanDate(x.when, cal), by: x.by, session: true, shown: true })).filter((x) => x.date);
  return [...events(), ...told].sort((a, b) => inTime(a.date, b.date) || a.title.localeCompare(b.title));
}
