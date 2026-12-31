import { store, readJSON, writeJSON, onWrite, setExtra, visible } from './store.js';
import { account, accountsOn, call, inUse, status } from './sync.js';
import { brews, newId } from './journal.js';
import { entryOf } from './brew.js';
import { toHtml } from './text.js';
import { cleanSend, sendText } from './send.js';
import * as C from './character.js';

// Parties: a DM and their players share characters (a short summary), homebrew, the DM's pages and the turn order.
// The server decides who may see and write what (server/worker.js); this keeps a copy, so it is there offline too.
// 'dnd.party': {list: [{id, name, dm}], cur, info: {name, code, dm, members}, rev, docs: {id: {user, shown, body}}, out: {id: {body, shown}}}
// out: changes that still have to reach the server. body: parsed JSON, null for a deletion.

const KEY = 'dnd.party';
const EMPTY = { list: [], cur: null, info: null, rev: 0, docs: {}, out: {} };
const read = () => ({ ...EMPTY, ...readJSON(KEY, {}) });
const save = (st) => writeJSON(KEY, st);
const tell = (type) => window.dispatchEvent(new CustomEvent(type));
const get = (id) => store.byId.get(id);

export const partyOn = () => accountsOn() && !!account();
export const party = () => { const st = read(); return st.cur && st.info ? { id: st.cur, ...st.info } : null; };
export const parties = () => read().list;
export const isDM = () => !!party()?.dm;
export const me = () => account()?.name || '';

// Everything shared, with changes on their way already applied: [{id, user, shown, body}]
function docs(kind) {
  const st = read();
  const all = { ...st.docs };
  for (const [id, x] of Object.entries(st.out)) { if (x.body === null) delete all[id]; else all[id] = { user: me(), shown: x.shown, body: x.body }; }
  return Object.entries(all).filter(([id, x]) => id.split('/')[0] === kind && x.body && typeof x.body === 'object').map(([id, x]) => ({ id: id.split('/')[1] || id, ...x }));
}
export function put(id, body, shown = true) {
  const st = read();
  const now = st.out[id] || st.docs[id];
  if (!st.cur || (!now && body === null) || (now && !!now.shown === !!shown && JSON.stringify(now.body) === JSON.stringify(body))) return; // nothing new
  st.out[id] = { body, shown };
  save(st);
  poll(600);
}

/* ---------- characters ---------- */

const num = (x, or = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : or);
const str = (x, n = 80) => String(x ?? '').slice(0, n);
export function summaryOf(ch, d, extra = {}) {
  return { name: ch.name, line: d.classes.map((c) => `${c.name} ${c.level}`).join(' / '), level: d.total, hp: ch.hp.cur ?? d.hpMax, max: d.hpMax, temp: ch.hp.temp || 0,
    ac: d.ac, passive: d.passive, init: d.init, ...(d.form ? { form: d.form.name } : {}),
    ...(d.pets?.length ? { pets: d.pets.slice(0, 8).map((p) => ({ id: p.id, name: str(p.name, 40), hp: p.hp, max: p.max, ac: p.e?.ac ?? null, init: p.e?.init ?? 0, src: p.src, solo: !!p.solo, conds: p.conds })) } : {}),
    conds: ch.conds, exh: ch.exhaustion || 0, conc: ch.conc?.name || '', death: ch.death, ...extra };
}
const condList = (l) => (Array.isArray(l) ? l : []).slice(0, 14).map((c) => str(c, 20));
// Also shared: the last initiative roll and answers to things the DM sent
const kept = (body) => ({ ...(body?.rolled ? { rolled: body.rolled } : {}), ...(body?.got ? { got: body.got } : {}) });
// The party's characters as numbers and short strings, whatever was sent: [{id, user, mine, name, ...}]
export const roster = () => docs('char').map(({ id, user, body: b }) => ({
  id, user, mine: user === me(), name: str(b.name) || 'Unnamed', line: str(b.line), level: num(b.level), hp: num(b.hp), max: num(b.max), temp: num(b.temp), ac: num(b.ac),
  passive: num(b.passive), init: num(b.init), exh: num(b.exh), conc: str(b.conc), conds: condList(b.conds),
  form: str(b.form), pets: (Array.isArray(b.pets) ? b.pets : []).slice(0, 8).map((p) => ({ id: str(p?.id, 40), name: str(p?.name) || 'Companion', hp: num(p?.hp), max: num(p?.max), ac: num(p?.ac), init: num(p?.init), src: str(p?.src, 120), solo: !!p?.solo, conds: condList(p?.conds) })),
  death: { s: num(b.death?.s), f: num(b.death?.f) }, rolled: b.rolled && Date.now() - num(b.rolled.at) < 30 * 60_000 ? num(b.rolled.v) : null,
})).sort((a, b) => a.name.localeCompare(b.name));
export const isShared = (id) => docs('char').some((x) => x.id === id && x.user === me());
export function shareChar(id, on, extra) {
  const ch = on && C.getChar(id);
  put(`char/${id}`, ch ? summaryOf(ch, C.derive(ch, get), { ...kept(docs('char').find((x) => x.id === id)?.body), ...extra }) : null);
}
// The sheet's own initiative roll, so the DM doesn't have to ask for it
export function tellInitiative(id, v) { if (isShared(id)) shareChar(id, true, { rolled: { v, at: Date.now() } }); }

/* ---------- sent by the DM to one character ---------- */

const sends = () => docs('send').map(({ id, body }) => ({ ...cleanSend(body), key: id, at: num(body.at) })).filter((x) => x.kind).sort((a, b) => a.at - b.at);
export const outbox = () => (isDM() ? sends() : []);
export function sendTo(to, what) {
  const x = cleanSend({ ...what, to });
  if (!x || !isDM()) return null;
  const id = newId();
  put(`send/${id}`, { ...x, at: Date.now() });
  return id;
}
export const takeBack = (key) => put(`send/${key}`, null);
// Items waiting for this player's characters. Clears those already accepted on another device.
export function inbox() {
  if (!party() || isDM()) return [];
  return sends().filter((x) => {
    const ch = C.getChar(x.to);
    if (ch?.taken?.includes(x.key)) { put(`send/${x.key}`, null); return false; }
    return !!ch;
  });
}
// Removes the item and tells the DM whether it was accepted
export function answer(x, ok) {
  put(`send/${x.key}`, null);
  if (!isShared(x.to)) return;
  const got = docs('char').find((c) => c.id === x.to)?.body.got;
  shareChar(x.to, true, { got: [...(Array.isArray(got) ? got : []), [x.key, ok ? 1 : 0]].slice(-10) });
}
// For the DM: new answers from players
function answers(was, now) {
  const list = [];
  for (const [id, x] of Object.entries(was)) {
    const s = id.startsWith('send/') && !now[id] && cleanSend(x.body);
    if (!s) continue;
    const c = now[`char/${s.to}`]?.body;
    const got = (Array.isArray(c?.got) ? c.got : []).find((g) => g?.[0] === id.slice(5));
    if (got) list.push({ who: str(c.name) || 'Unnamed', ok: !!got[1], what: sendText(s) });
  }
  if (list.length) window.dispatchEvent(new CustomEvent('dnd-answer', { detail: list }));
}

/* ---------- pages and homebrew: entries like any other ---------- */

export const PAGE_GROUPS = ['Lore', 'Gods', 'Nations', 'Cities', 'Regions', 'People'];
export const pages = () => docs('page').map(({ id, shown, body: b }) => ({ id, shown: !!shown, name: str(b.name) || 'Untitled', group: PAGE_GROUPS.includes(b.group) ? b.group : 'Lore', text: str(b.text, 60_000) }))
  .sort((a, b) => a.name.localeCompare(b.name));
export const savePage = ({ id = newId(), name, group, text, shown }) => { put(`page/${id}`, { name, group, text }, shown); refreshEntries(); return id; };
export const removePage = (id) => { put(`page/${id}`, null); refreshEntries(); };
export const brewShared = (id) => docs('brew').some((x) => x.id === id && x.user === me());
export const shareBrew = (id, on) => { put(`brew/${id}`, on ? brews.get(id) : null); refreshEntries(); };

let index = null; // name in lower case -> entry
const RANK = (e) => (e.id.startsWith('campaign/') ? 0 : e.id.startsWith('brew/') ? 1 : e.type === 'rule' ? 2 : 3) + (visible(e) ? 0 : 5);
function names() {
  if (index) return index;
  index = new Map();
  const add = (k, e) => { const have = index.get(k); if (!have || RANK(e) < RANK(have)) index.set(k, e); };
  for (const e of store.byId.values()) {
    add(e.name.toLowerCase(), e);
    if (e.id.startsWith('campaign/')) add(e.name.replace(/^The /, '').toLowerCase(), e);
  }
  return index;
}
export const findEntry = (name) => names().get(String(name).toLowerCase());
const campaignNames = () => [...store.byId.values()].filter((e) => e.id.startsWith('campaign/')).map((e) => e.name.replace(/^The /, '')).filter((n) => n.length > 2);
export const writtenHtml = (text) => toHtml(text, { find: findEntry, names: campaignNames() });

export function refreshEntries() {
  const own = Object.values(brews.all()).map((b) => entryOf(b.id, b)).filter(Boolean);
  const mine = new Set(own.map((e) => e.brew));
  setExtra('brew', own.concat(docs('brew').filter((x) => !mine.has(x.id)).map((x) => entryOf(x.id, x.body, x.user)).filter(Boolean)));
  const list = pages();
  const entry = (p, html = '') => ({ id: `campaign/page-${p.id}`, type: 'rule', group: p.group, name: p.name, url: '', source: p.shown ? party()?.name || 'Campaign' : 'Hidden from players', page: p.id, html });
  setExtra('page', list.map((p) => entry(p)));
  index = null; // the pages must be there before their texts can link to each other
  for (const p of list) get(`campaign/page-${p.id}`).html = writtenHtml(p.text);
  tell('dnd-entries');
}

/* ---------- combat ---------- */

// What players see of the DM's turn order: no Hit Points or Armor Class of monsters, no hidden rows
export function publicCombat(s, rows) {
  return { round: s.round, turn: s.turn, started: s.turn != null, rows: rows.filter((r) => !r.hid).map((r) => ({ uid: r.uid, name: r.name, init: r.init, conds: r.conds, down: r.hp != null && r.hp <= 0, char: r.pc || '' })) };
}
export function liveCombat() {
  const b = docs('combat')[0]?.body;
  if (!b || !Array.isArray(b.rows) || !b.rows.length) return null;
  return { round: num(b.round, 1), turn: b.turn, started: !!b.started, rows: b.rows.slice(0, 80).map((r) => ({ uid: num(r?.uid), name: str(r?.name), init: num(r?.init), down: !!r?.down, char: str(r?.char, 40), conds: (Array.isArray(r?.conds) ? r.conds : []).slice(0, 14).map((c) => str(c, 20)) })) };
}

/* ---------- server ---------- */

export const net = { error: '', at: 0 };
let running = null;
let again = false;
let timer = 0;
// How soon to look again: at the table turns, Hit Points and initiative rolls have to keep up, the rest can wait
const pace = () => (/^#\/combat/.test(location.hash) && party() ? (liveCombat() ? 4000 : 6000) : /^#\/char\//.test(location.hash) && party() ? (liveCombat() ? 6000 : 20_000) : /^#\/party/.test(location.hash) ? 10_000 : 60_000);
export function poll(ms = pace()) {
  clearTimeout(timer);
  if (partyOn()) timer = setTimeout(() => { if (document.visibilityState === 'visible' || Object.keys(read().out).length) pull(); else poll(); }, ms);
}

export function pull() {
  if (!partyOn() || status.state === 'expired') return Promise.resolve();
  if (running) { again = true; return running; }
  running = round().finally(() => { running = null; if (again) { again = false; poll(300); } else poll(); });
  return running;
}

const MAX = 20; // changes per request, as the server allows
async function round() {
  const { token } = account();
  const st = read();
  try {
    if (!st.cur) return;
    const sent = Object.entries(st.out).slice(0, MAX);
    const res = await call('party', { party: st.cur, since: st.rev, docs: sent.map(([id, x]) => ({ id, body: x.body === null ? null : JSON.stringify(x.body), shown: !!x.shown, ...(id.startsWith('send/') && x.body ? { to: x.body.to } : {}) })) }, token);
    const now = read();
    if (account()?.token !== token || now.cur !== st.cur) return; // signed out or changed party meanwhile
    net.error = '';
    net.at = Date.now();
    for (const [id, x] of sent) if (JSON.stringify(now.out[id]) === JSON.stringify(x)) delete now.out[id]; // changed again since: stays
    if (Object.keys(now.out).length) again = true;
    if (res.same) { if (sent.length) save(now); return; }
    const old = JSON.stringify([now.docs, now.info]);
    const keep = new Set(res.ids);
    const was = now.docs;
    now.docs = Object.fromEntries(Object.entries(now.docs).filter(([id]) => keep.has(id)));
    for (const x of res.docs) { try { now.docs[x.id] = { user: x.user, shown: !!x.shown, body: JSON.parse(x.body) }; } catch { /* not JSON: ignored */ } }
    Object.assign(now, { rev: res.rev, info: { name: res.party.name, code: res.party.code, dm: res.party.dm, members: res.party.members } });
    save(now);
    if (now.info.dm) answers(was, now.docs);
    if (JSON.stringify([now.docs, now.info]) !== old) changed();
  } catch (e) {
    net.error = e.message;
    if (e.message === 'party') { select(null); await loadParties().catch(() => {}); } // removed from it, or it ended
    else if (['big', 'doc', 'changes'].includes(e.message)) { const now = read(); now.out = {}; save(now); } // it would never go through
  }
}

// Something arrived. A page being typed in is left alone until that is done.
function changed() {
  refreshEntries();
  const show = () => { if (inUse()) setTimeout(show, 2000); else tell('dnd-party'); };
  show();
}

export async function loadParties() {
  const { token } = account();
  const r = await call('parties', {}, token);
  const st = read();
  st.list = r.parties;
  if (st.cur && !st.list.some((p) => p.id === st.cur)) Object.assign(st, { ...EMPTY, list: st.list });
  if (!st.cur && st.list.length) Object.assign(st, { ...EMPTY, list: st.list, cur: st.list[0].id });
  save(st);
  refreshEntries();
}
export function select(id) {
  save({ ...EMPTY, list: read().list.filter((p) => id || p.id !== read().cur), cur: id });
  refreshEntries();
  tell('dnd-party');
  return id ? pull() : undefined;
}
export async function createParty(name) { const { id } = await call('partynew', { name }, account().token); await loadParties(); await select(id); }
export async function joinParty(code) { const { id } = await call('partyjoin', { code }, account().token); await loadParties(); await select(id); }
export async function leaveParty(user) {
  await call('partyleave', { party: read().cur, ...(user ? { user } : {}) }, account().token);
  if (user) return pull();
  select(null);
  await loadParties();
  return pull();
}

let charTimer = 0;
export function startParty() {
  refreshEntries();
  if (!accountsOn()) return;
  // a change to a shared character goes to the party; changes that came by sync were already sent by the other device
  onWrite((k) => {
    if (k !== 'dnd.chars') return;
    clearTimeout(charTimer);
    charTimer = setTimeout(() => {
      for (const { id, user, body } of docs('char')) {
        const ch = user === me() && C.getChar(id);
        if (!ch) continue;
        const next = summaryOf(ch, C.derive(ch, get), kept(body));
        if (JSON.stringify(next) !== JSON.stringify(body)) put(`char/${id}`, next);
      }
    }, 800);
  });
  const begin = () => { refreshEntries(); if (partyOn()) loadParties().catch(() => {}).then(pull); };
  window.addEventListener('dnd-account', begin);
  window.addEventListener('hashchange', () => { if (/^#\/(combat|party|char\/)/.test(location.hash)) poll(200); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(200); });
  window.addEventListener('online', () => poll(500));
  begin();
}
