import { readJSON, writeJSON } from './store.js';

// Stores of {id: object} besides the characters: 'dnd.journal' {id, date, title, text, char}, 'dnd.encounters' {id, name, party, enc},
// 'dnd.brew' {id, type, ...fields of brew.js}, 'dnd.portraits' (portraits.js). Each syncs like the characters do (sync.js).
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const shelf = (key) => ({
  all: () => readJSON(key, {}),
  get: (id) => { const o = readJSON(key, {}); return Object.hasOwn(o, id) ? o[id] : null; },
  save(o) { writeJSON(key, { ...readJSON(key, {}), [o.id]: o }); return o; },
  remove(id) { const o = readJSON(key, {}); delete o[id]; writeJSON(key, o); },
});
export const journal = shelf('dnd.journal');
export const encounters = shelf('dnd.encounters');
export const brews = shelf('dnd.brew');
export const portraits = shelf('dnd.portraits');

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dateText = (s) => { const [y, m, d] = String(s).split('-').map(Number); return y && m && d ? new Date(y, m - 1, d).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
const dayOf = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysTo = (s, now = new Date()) => Math.round((dayOf(s) - dayOf(today(now))) / 86_400_000);
export function inDays(s, now) {
  const n = daysTo(s, now);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 0 ? `In ${n} days` : `${-n} days ago`;
}
// "Friday, January 8, 19:00", in the way this browser writes dates; null once the day is over
export function nextText(next, now = new Date()) {
  if (!next || daysTo(next.day, now) < 0) return null;
  const day = dayOf(next.day).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  return `${day}${next.time ? `, ${next.time}` : ''}`;
}
export const byDate = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id));
export const heading = (j) => j.title || dateText(j.date) || 'Untitled';
