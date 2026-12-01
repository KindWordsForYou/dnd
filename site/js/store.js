const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* no prefs without storage */ } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
const memory = {}; // fallback so toggles still work within a session without localStorage

export { lsGet, lsSet, lsDel };

export const store = { byId: new Map(), byType: new Map(), sources: [] };

export function loadData(data) {
  store.byId = new Map();
  store.byType = new Map();
  store.sources = data.sources || [];
  for (const e of data.entries) {
    store.byId.set(e.id, e);
    if (!store.byType.has(e.type)) store.byType.set(e.type, []);
    store.byType.get(e.type).push(e);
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
export const visible = (e) => getEnabledSources().has(e.source);
