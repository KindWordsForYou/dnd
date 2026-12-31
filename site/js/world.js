import { readJSON, writeJSON, lsDel } from './store.js';
import { dbAll, dbWrite } from './db.js';

// A party's world on this device: the DM's pages and session notes, the shared journal and, later, maps and events (WORLD in server/worker.js).
// All of it is kept in memory, with a copy in IndexedDB for the next start. party.js says when to fetch.
// 'dnd.world': {party, user, out: {id: {body, shown}}}: changes that still have to reach the server. In localStorage, so they are safe
// at once, even when the page closes right after. body: parsed JSON, null for a deletion.

const OUT = 'dnd.world';
const META = 'meta'; // its key among the documents; none of their ids look like this
const fresh = (party = null, user = '') => ({ party, user, rev: 0, after: undefined, docs: {} });
let W = fresh(); // after: the last document of rev that arrived, while there are more to come
let saving = Promise.resolve();

function out() {
  const o = readJSON(OUT, null);
  return o && o.party === W.party && o.user === W.user && o.out ? o.out : {};
}
const saveOut = (o) => (Object.keys(o).length ? writeJSON(OUT, { party: W.party, user: W.user, out: o }) : lsDel(OUT));
const meta = () => [META, { party: W.party, user: W.user, rev: W.rev, after: W.after }];
const keep = (put, gone, clear) => { saving = saving.then(() => dbWrite('world', put, gone, clear)); return saving; };

// Everything of a kind, with changes on their way already applied: [{id, user, shown, body}]
export function worldDocs(kind) {
  const all = { ...W.docs };
  for (const [id, x] of Object.entries(out())) { if (x.body === null) delete all[id]; else all[id] = { user: all[id]?.user ?? W.user, shown: x.shown, body: x.body }; }
  return Object.entries(all).filter(([id, x]) => id.split('/')[0] === kind && x.body && typeof x.body === 'object').map(([id, x]) => ({ id: id.split('/')[1] || id, ...x }));
}
export const hasWorldDoc = (id) => { const x = out()[id]; return x ? x.body !== null : Object.hasOwn(W.docs, id); };
export const worldMe = () => W.user;
export const worldRev = () => W.rev;
export const worldPending = () => Object.keys(out()).length > 0 || W.after !== undefined;

// False when that is how it already is
export function putWorld(id, body, shown = false) {
  const o = out();
  const now = o[id] || W.docs[id];
  if (!W.party || (!now && body === null) || (now && !!now.shown === !!shown && JSON.stringify(now.body) === JSON.stringify(body))) return false;
  o[id] = { body, shown: !!shown };
  saveOut(o);
  return true;
}

// Called at the start, before anything is drawn. old: 'dnd.party' from before pages had their own place, or null
export async function loadWorld(party, user, old = null) {
  W = fresh(party, user);
  const all = party ? await dbAll('world') : new Map();
  const m = all.get(META);
  if (m && m.party === party && m.user === user) {
    all.delete(META);
    W = { ...W, rev: m.rev, after: m.after, docs: Object.fromEntries(all) };
  } else if (all.size) keep([], [], true); // someone else's
  if (!party || !old) return;
  const pages = (o) => Object.entries(o || {}).filter(([id]) => id.startsWith('page/'));
  if (!W.rev) for (const [id, x] of pages(old.docs)) W.docs[id] ||= x; // to read offline until the server has answered
  saveOut({ ...Object.fromEntries(pages(old.out)), ...out() });
}
// Another party, or none. Changes that have not reached the server are dropped with it
export function resetWorld(party = null, user = '') {
  if (W.party === party && W.user === user) return;
  W = fresh(party, user);
  if (!worldPending()) lsDel(OUT);
  keep([], [], true);
}

const MAX = 20; // changes per request, as the server allows
const MAX_CHARS = 1_000_000;
export const HOPELESS = ['big', 'doc', 'changes']; // errors that sending the same again won't solve
// Sends what changed here and fetches what changed there. ask(body) -> the server's answer. rev: the world's, from the party's answer.
// Returns whether anything is different now. Throws what ask throws, with `changed` on it
export async function syncWorld(ask, rev) {
  const { party } = W;
  let changed = false;
  if (!party) return changed; // not loaded yet
  if (rev < W.rev) W.after = undefined; // the server started over
  let since = rev < W.rev ? 0 : W.rev;
  for (let i = 0; i < 200; i++) {
    // deletions first: they make room when the world is full
    const todo = Object.entries(out()).sort(([, a], [, b]) => (a.body === null ? 0 : 1) - (b.body === null ? 0 : 1));
    if (!todo.length && since === rev && W.after === undefined) break;
    const sent = [];
    let size = 0;
    for (const [id, x] of todo) {
      const body = x.body === null ? null : JSON.stringify(x.body);
      size += body?.length || 0;
      if (sent.length && (sent.length === MAX || size > MAX_CHARS)) break;
      sent.push({ id, x, body });
    }
    let res;
    try {
      res = await ask({ party, since, after: W.after, docs: sent.map(({ id, x, body }) => ({ id, body, shown: x.shown })) });
    } catch (e) {
      if (W.party === party && HOPELESS.includes(e.message)) {
        const o = out();
        for (const { id, x } of sent) if (same(o[id], x)) delete o[id];
        saveOut(o);
        changed = true;
      }
      throw Object.assign(e, { changed });
    }
    if (W.party !== party) return changed; // another party was opened meanwhile
    const put = new Map();
    const gone = new Set();
    const set = (id, x) => { gone.delete(id); if (!same(W.docs[id], x)) { W.docs[id] = x; changed = true; } put.set(id, x); };
    const drop = (id) => { put.delete(id); if (Object.hasOwn(W.docs, id)) { delete W.docs[id]; changed = true; } gone.add(id); };
    const o = out();
    for (const { id, x } of sent) {
      if (res.refused.includes(id)) changed = true; // back to what the server has
      else if (x.body === null) drop(id); else set(id, { user: W.docs[id]?.user ?? W.user, shown: x.shown, body: x.body });
      if (same(o[id], x)) delete o[id]; // changed again since: stays
    }
    saveOut(o);
    for (const x of res.docs) { try { set(x.id, { user: x.user, shown: !!x.shown, body: JSON.parse(x.body) }); } catch { /* not JSON: ignored */ } }
    if (res.next) [W.rev, W.after] = res.next;
    else {
      const ids = new Set(res.ids);
      for (const id of Object.keys(W.docs)) if (!ids.has(id)) drop(id);
      W.rev = res.rev;
      W.after = undefined;
      rev = res.rev;
    }
    since = W.rev;
    keep([...put, meta()], [...gone]);
  }
  return changed;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const worldSaved = () => saving; // for tests
