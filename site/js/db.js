// What is too large for localStorage: the world's documents and pictures, in IndexedDB. Both are copies of what the server has,
// so a browser that refuses to store them only has to fetch them again.
const STORES = ['world', 'images'];
let opening = null;
const open = () => {
  opening ||= new Promise((resolve) => {
    const give = (db) => resolve(db);
    try {
      const req = indexedDB.open('dnd', 1);
      req.onupgradeneeded = () => STORES.forEach((s) => req.result.createObjectStore(s));
      req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; give(req.result); };
      req.onerror = () => give(null);
      setTimeout(give, 2000, null); // some browsers never answer
    } catch { give(null); }
  });
  return opening;
};

// fn(object store) -> request. Resolves to its result, or undefined when nothing could be stored or read
async function run(name, mode, fn) {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const t = db.transaction(name, mode);
      const req = fn(t.objectStore(name));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = t.onabort = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
}
export const dbGet = (name, key) => run(name, 'readonly', (s) => s.get(key));
export const dbKeys = async (name) => await run(name, 'readonly', (s) => s.getAllKeys()) || [];
export async function dbAll(name) {
  const out = new Map();
  await run(name, 'readonly', (s) => {
    const req = s.openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { out.set(c.key, c.value); c.continue(); } };
    return req;
  });
  return out;
}
// Everything or nothing: [[key, value]] are stored, then the keys in `gone` deleted. clear: empties the store first
export const dbWrite = (name, put = [], gone = [], clear = false) => run(name, 'readwrite', (s) => {
  if (clear) s.clear();
  for (const [k, v] of put) s.put(v, k);
  for (const k of gone) s.delete(k);
});
