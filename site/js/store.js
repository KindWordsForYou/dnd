import { featureEntries } from './features.js';

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* no prefs without storage */ } };
const lsDel = (k) => { delete memory[k]; try { localStorage.removeItem(k); } catch { /* ignore */ } };
const writers = [];
const written = (k) => writers.forEach((fn) => fn(k));
export const onWrite = (fn) => { writers.push(fn); }; // called with the key after the app stored something (see sync.js, party.js)
const memory = {}; // fallback so toggles still work within a session without localStorage

export { lsGet, lsSet, lsDel };

export const store = { byId: new Map(), byType: new Map(), sources: [] };

export function loadData(data) {
  store.byId = new Map();
  store.byType = new Map();
  store.sources = data.sources || [];
  const known = new Set(store.sources.map((s) => s.name));
  for (const e of data.entries.concat(featureEntries(data.entries, known))) {
    store.byId.set(e.id, e);
    if (!store.byType.has(e.type)) store.byType.set(e.type, []);
    store.byType.get(e.type).push(e);
  }
}

// Entries that aren't in the built data: homebrew and the DM's pages. Each kind is replaced as a whole.
const extra = new Map(); // kind -> entries
export function setExtra(kind, entries) {
  for (const e of extra.get(kind) || []) {
    store.byId.delete(e.id);
    store.byType.set(e.type, (store.byType.get(e.type) || []).filter((x) => x !== e));
  }
  extra.set(kind, entries);
  for (const e of entries) {
    store.byId.set(e.id, e);
    store.byType.set(e.type, (store.byType.get(e.type) || []).concat(e));
  }
}

function readSet(key) {
  const raw = lsGet(key) ?? memory[key];
  try { return raw ? new Set(JSON.parse(raw)) : null; } catch { return null; }
}
function writeSet(key, set) {
  const raw = JSON.stringify([...set]);
  memory[key] = raw;
  lsSet(key, raw);
  written(key);
}

export const getFavorites = () => readSet('dnd.favs') || new Set();
export function toggleFavorite(id) {
  const s = getFavorites();
  if (s.has(id)) s.delete(id); else s.add(id);
  writeSet('dnd.favs', s);
  return s.has(id);
}

export const getEnabledSources = () =>
  readSet('dnd.sources') || new Set(store.sources.filter((s) => s.official).map((s) => s.name));
export function setSourceEnabled(name, on) {
  const s = getEnabledSources();
  if (on) s.add(name); else s.delete(name);
  writeSet('dnd.sources', s);
}
export const visible = (e) => /^(?:campaign|brew)\//.test(e.id) || getEnabledSources().has(e.source); // campaign and homebrew have no source toggle

// Plain JSON values in localStorage (falls back to memory like the sets above).
export function readJSON(key, fallback) {
  const raw = lsGet(key) ?? memory[key];
  try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
export function writeJSON(key, v) {
  const raw = JSON.stringify(v);
  memory[key] = raw;
  lsSet(key, raw);
  written(key);
}

const RECENT_MAX = 20;
export const getRecent = () => readJSON('dnd.recent', []);
export function pushRecent(id) {
  writeJSON('dnd.recent', [id, ...getRecent().filter((x) => x !== id)].slice(0, RECENT_MAX));
}

// Named lists: { name: [ids] }
export const getLists = () => readJSON('dnd.lists', {});
export function setList(name, ids) {
  const l = getLists();
  if (ids) l[name] = [...new Set(ids)]; else delete l[name];
  writeJSON('dnd.lists', l);
}
export function toggleInList(name, id) {
  const ids = getLists()[name] || [];
  const on = !ids.includes(id);
  setList(name, on ? ids.concat(id) : ids.filter((x) => x !== id));
  return on;
}

export const COMPARE_MAX = 3;
export const getCompare = () => readJSON('dnd.compare', []);
export function toggleCompare(id) {
  const c = getCompare();
  const on = !c.includes(id);
  writeJSON('dnd.compare', on ? c.concat(id).slice(-COMPARE_MAX) : c.filter((x) => x !== id));
  return on;
}
