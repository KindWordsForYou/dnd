import { lsGet, lsSet, lsDel, readJSON, onWrite } from './store.js';
import { ACCOUNTS_URL } from './config.js';

// Accounts: characters, their portraits, journal, homebrew, saved encounters, lists and favorites are copied to the accounts server and to the user's other devices.
// The device keeps working from localStorage; syncing compares it with what was last synced, so nothing has to mark changes.
// 'dnd.account': {name, token}. 'dnd.sync': {v, seq, docs: {id: {rev, base}}}, base: the text last synced, null for a deleted document.

const CHARS = 'dnd.chars';
// Stores of {id: object}: each object is a document of its own, '<letter>/<id>'
const MAPS = { c: CHARS, j: 'dnd.journal', b: 'dnd.brew', n: 'dnd.encounters', p: 'dnd.portraits' };
const VERSION = 3; // of the sync state
const SINCE = { j: 2, b: 2, n: 2, p: 3 }; // the version that first knew a store
const mapOf = (id) => (id[1] === '/' ? MAPS[id[0]] : undefined);
const SHARED = { lists: 'dnd.lists', favs: 'dnd.favs' };
const MAX_DOCS = 20; // per request, as the server allows
const MAX_CHARS = 1_000_000;
const MAX_BODY = 100_000; // one document

/* ---------- pure parts ---------- */

// What has to be sent: [{id, base, body}] for documents that differ from the last sync
export function plan(local, st) {
  const out = [];
  for (const [id, body] of Object.entries(local)) if (st.docs[id]?.base !== body) out.push({ id, base: st.docs[id]?.rev || 0, body });
  for (const [id, k] of Object.entries(st.docs)) if (k.base != null && !(id in local) && mapOf(id)) out.push({ id, base: k.rev, body: null });
  return out;
}

// Lists and favorites changed on two devices are joined.
function join(id, mine, theirs) {
  const a = JSON.parse(theirs); const b = JSON.parse(mine);
  if (id === 'favs') return JSON.stringify([...new Set([...a, ...b])]);
  const out = { ...a };
  for (const [name, ids] of Object.entries(b)) out[name] = [...new Set([...(a[name] || []), ...ids])];
  return JSON.stringify(out);
}

// Three-way merge: what only one side changed is taken from that side. Throws when both changed the same thing.
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export function merge3(base, mine, theirs) {
  const [b, m, t] = [base, mine, theirs].map((x) => JSON.stringify(x));
  if (m === t || m === b) return theirs;
  if (t === b) return mine;
  if (!isObj(mine) || !isObj(theirs)) throw new Error('conflict');
  const out = {};
  for (const k of Object.keys({ ...theirs, ...mine })) {
    const v = merge3(isObj(base) ? base[k] : undefined, mine[k], theirs[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

// Puts a server answer into the local documents: {local, st, changed, copies}. sent: what this request sent.
// A character (or journal entry, ...) where both sides changed the same thing is kept twice: the server's under its id, the local one as a copy.
export function merge(local, st, sent, res, newId) {
  const out = { ...local };
  const docs = { ...st.docs };
  const copies = [];
  for (const x of sent) if (res.saved[x.id]) docs[x.id] = { rev: res.saved[x.id], base: x.body };
  for (const x of res.docs) {
    const cur = out[x.id];
    const base = docs[x.id]?.base;
    const edited = cur !== undefined && base !== cur;
    docs[x.id] = { rev: x.rev, base: x.body };
    if (x.body === null) { if (!edited) delete out[x.id]; continue; } // deleted there but changed here: it comes back
    if (edited && cur !== x.body) {
      if (x.id[0] === 'p' && x.id[1] === '/') { if (JSON.parse(x.body).v > JSON.parse(cur).v) out[x.id] = x.body; continue; } // portraits: the later one
      if (!mapOf(x.id)) { out[x.id] = join(x.id, cur, x.body); continue; }
      const ch = JSON.parse(cur);
      try { out[x.id] = JSON.stringify(merge3(base ? JSON.parse(base) : {}, ch, JSON.parse(x.body))); continue; } catch { /* both kept, below */ }
      ch.id = newId();
      const label = 'title' in ch ? 'title' : 'name'; // journal entries have a title
      ch[label] = `${ch[label] || 'Untitled'} (copy)`;
      out[`${x.id[0]}/${ch.id}`] = JSON.stringify(ch);
      copies.push(ch[label]);
    }
    out[x.id] = x.body;
  }
  const changed = Object.keys({ ...local, ...out }).some((k) => local[k] !== out[k]);
  return { local: out, st: { v: VERSION, seq: res.seq, docs }, changed, copies };
}

// The sync state to go on from. have: the stores this device holds, by letter.
// - A store that is gone was cleared by the browser, not emptied by the user: its documents are fetched again.
// - State from before a store existed may count some of its documents as seen that the app then ignored.
export function trusted(st, have) {
  const drop = (id) => mapOf(id) && (!have.includes(id[0]) || (st.v || 1) < (SINCE[id[0]] || 1));
  const lost = st.v !== VERSION || Object.entries(st.docs).some(([id, k]) => k.base != null && drop(id));
  return lost ? { v: VERSION, seq: 0, docs: Object.fromEntries(Object.entries(st.docs).filter(([id]) => !drop(id))) } : st;
}

/* ---------- this device ---------- */

export const accountsOn = () => !!ACCOUNTS_URL;
export const account = () => readJSON('dnd.account', null);
export const status = { state: 'idle', at: 0, error: '' }; // state: idle | busy | error | offline | expired
const readState = () => readJSON('dnd.sync', { seq: 0, docs: {} });

function readLocal() {
  const out = {};
  for (const [letter, key] of Object.entries(MAPS)) for (const [id, o] of Object.entries(readJSON(key, {}))) out[`${letter}/${id}`] = JSON.stringify(o);
  for (const [id, k] of Object.entries(SHARED)) if (lsGet(k)) out[id] = lsGet(k);
  return out;
}
// False when the browser did not keep it (storage full): then the sync must not count as done, or the missing
// characters would look deleted next time.
function writeLocal(local) {
  const maps = Object.entries(MAPS).map(([letter, key]) => [key, JSON.stringify(Object.fromEntries(Object.entries(local).filter(([id]) => id.startsWith(`${letter}/`)).map(([id, b]) => [id.slice(2), JSON.parse(b)])))]);
  const all = [...maps, ...Object.entries(SHARED).filter(([id]) => local[id]).map(([id, k]) => [k, local[id]])];
  return all.every(([k, v]) => { lsSet(k, v); return lsGet(k) === v; });
}

export class ApiError extends Error { constructor(code, status2) { super(code); this.status = status2; } }
export async function call(what, body, token) {
  let res;
  try {
    res = await fetch(`${ACCOUNTS_URL}/${what}`, { method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) } });
  } catch { throw new ApiError('offline', 0); }
  const o = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(o.error || (res.status === 429 ? 'quota' : 'server'), res.status);
  return o;
}

const tell = (type, detail) => window.dispatchEvent(new CustomEvent(type, { detail }));
const setStatus = (state, error = '') => { Object.assign(status, { state, error }); if (state === 'idle') status.at = Date.now(); tell('dnd-sync-status'); };

// Something is being typed or decided on screen: changes from other devices wait, they would redraw the page under it.
export const inUse = () => !!document.querySelector('dialog[open], [data-draft]') || /\/levelup$/.test(location.hash)
  || !!document.activeElement?.matches('textarea, select, input:not([type=checkbox], [type=radio], [type=file])');

let timer = 0; let running = null; let again = false;
const later = (ms) => { clearTimeout(timer); timer = setTimeout(sync, ms); };

export function sync() {
  if (!accountsOn() || !account() || status.state === 'expired') return Promise.resolve(false);
  if (running) { again = true; return running; }
  clearTimeout(timer);
  const locked = navigator.locks ? (fn) => navigator.locks.request('dnd-sync', fn) : (fn) => fn(); // one tab at a time
  running = locked(round).finally(() => { running = null; if (again) { again = false; later(500); } });
  return running;
}

async function round() {
  const acc = account();
  if (!acc) return false;
  setStatus('busy');
  const copies = [];
  let changed = false;
  let big = false;
  try {
    for (let i = 0; i < 40; i++) {
      const st = trusted(readState(), Object.keys(MAPS).filter((k) => lsGet(MAPS[k]) !== null));
      const all = plan(readLocal(), st);
      const todo = all.filter((x) => !(x.body?.length > MAX_BODY)); // one huge character must not hold up the others
      big = todo.length < all.length;
      const sent = [];
      for (const x of todo) if (!sent.length || (sent.length < MAX_DOCS && sent.reduce((t, y) => t + (y.body?.length || 0), x.body?.length || 0) < MAX_CHARS)) sent.push(x);
      const res = await call('sync', { since: st.seq, docs: sent }, acc.token);
      if (account()?.token !== acc.token) return false; // signed out meanwhile
      if (res.seq < st.seq) { lsDel('dnd.sync'); continue; } // the account was made anew on the server: start over
      const wait = res.docs.length > 0 && inUse();
      const m = merge(readLocal(), st, sent, wait ? { ...res, docs: [], seq: st.seq } : res, () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
      if (m.changed && !writeLocal(m.local)) throw new ApiError('storage', 0);
      lsSet('dnd.sync', JSON.stringify(m.st));
      changed ||= m.changed;
      copies.push(...m.copies);
      if (wait) { setStatus('idle'); later(8000); return true; }
      if (sent.length === todo.length && !res.docs.length) break;
      if (sent.length && !Object.keys(res.saved).length && !res.docs.length) throw new ApiError('server', 0); // no progress
    }
    if (big) setStatus('error', 'big'); else setStatus('idle');
    return !big;
  } catch (e) {
    setStatus(e.message === 'session' ? 'expired' : e.message === 'offline' ? 'offline' : 'error', e.message);
    if (e.message === 'server') later(60_000);
    return false;
  } finally {
    if (changed) tell('dnd-synced', { copies });
  }
}

export const unsynced = () => plan(readLocal(), readState()).length;

/* ---------- signing in ---------- */

const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
// The password never leaves the device: the server gets this key, which takes 600,000 rounds to compute per guess.
export async function passwordKey(name, password) {
  const enc = new TextEncoder();
  const salt = enc.encode(`dnd-account:${name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase()}`);
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return hexOf(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' }, base, 256));
}
// Shows the server that this device was unlocked with the group password.
const groupProof = async () => hexOf(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`dnd-accounts:${lsGet('dnd.key')}`)));

// Who an invitation is from: {name, dm}
export const invitation = async (code) => call('invite', { proof: await groupProof(), code });

export async function signIn(name, password, create) {
  const r = await call(create ? 'register' : 'login', { proof: await groupProof(), name, key: await passwordKey(name, password) });
  if (account()?.name !== r.name) lsDel('dnd.sync'); // the same user signing in again keeps their sync state
  lsSet('dnd.account', JSON.stringify({ name: r.name, token: r.token }));
  setStatus('idle');
  tell('dnd-account');
  return sync();
}
function forget(alsoData) {
  for (const k of ['dnd.account', 'dnd.sync', 'dnd.party', 'dnd.world', 'dnd.drafts', ...(alsoData ? [...Object.values(MAPS), ...Object.values(SHARED)] : [])]) lsDel(k);
  setStatus('idle');
  status.at = 0;
  tell('dnd-account');
}
// Characters leave the device only when the account has them all; true when they did.
export async function signOut() {
  const { token } = account();
  const safe = await sync() && !unsynced();
  await call('logout', {}, token).catch(() => {}); // offline: the token ends by itself
  forget(safe);
  return safe;
}
export async function changePassword(old, next) {
  const { name, token } = account();
  await call('password', { key: await passwordKey(name, old), newKey: await passwordKey(name, next) }, token);
}
export async function deleteAccount(password) {
  const { name, token } = account();
  await call('remove', { key: await passwordKey(name, password) }, token);
  forget(false);
}

export function startSync() {
  if (!accountsOn()) return;
  onWrite((k) => { if ([...Object.values(MAPS), ...Object.values(SHARED)].includes(k)) later(3000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' || unsynced()) sync(); });
  window.addEventListener('online', sync);
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60_000); // several devices open at the table
  sync();
}
