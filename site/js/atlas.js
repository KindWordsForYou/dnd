import { worldDocs, putWorld } from './world.js';
import { poll, num, str, picId, logs } from './party.js';
import { newId } from './journal.js';
import { cleanCalendar, cleanDate, inTime } from './calendar.js';

// Maps with pins, and events in time. Like pages, a map, a pin or an event only leaves for the players once the DM shows it.
// A pin is a document of its own, so a hidden one on a map players see never reaches them. {map, x, y (0 to 1), to: entry id or 'map/<id>', label, open}
// open: the DM wants players to see it. They get it when the map is shown too.

const put = (id, body, shown = false) => { if (putWorld(id, body, shown)) poll(600); };

export const maps = () => worldDocs('map').map(({ id, shown, body: b }) => ({ id, shown: !!shown, name: str(b.name) || 'Untitled map', pic: picId(b.pic), w: num(b.w) || 1600, h: num(b.h) || 1000, at: num(b.at), made: num(b.made) }))
  .sort((a, b) => a.name.localeCompare(b.name));
const share = (x) => Math.min(1, Math.max(0, num(x)));
export const allPins = () => worldDocs('pin').map(({ id, shown, body: b }) => ({ id, shown: !!shown, map: str(b.map, 40), x: share(b.x), y: share(b.y), to: str(b.to, 160), label: str(b.label, 60), open: !!b.open }));
export const pins = (map) => allPins().filter((p) => p.map === map);

export function saveMap({ id = newId(), name, pic, w, h, shown }) {
  const was = worldDocs('map').find((x) => x.id === id);
  const now = Date.now();
  const news = !was || (shown && !was.shown) || was.body.name !== name || was.body.pic !== pic;
  put(`map/${id}`, { ...was?.body, name, pic, w, h, ...(shown && !was?.body.made ? { made: now } : {}), ...(news ? { at: now } : {}) }, shown);
  for (const p of pins(id)) savePin(p);
  return id;
}
export function removeMap(id) {
  for (const p of allPins()) if (p.map === id || p.to === `map/${id}`) removePin(p.id);
  put(`map/${id}`, null);
}
export function savePin({ id = newId(), map, x, y, to, label, open }) {
  put(`pin/${id}`, { map, x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4, to, label, open: !!open }, !!open && !!maps().find((m) => m.id === map)?.shown);
  return id;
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
