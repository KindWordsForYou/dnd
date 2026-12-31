import { store, readJSON, writeJSON, onWrite, setExtra, visible } from './store.js';
import { account, accountsOn, call, inUse, status } from './sync.js';
import { brews, newId } from './journal.js';
import { entryOf } from './brew.js';
import { toHtml, nameFinder } from './text.js';
import { cleanSend, sendText } from './send.js';
import { worldDocs, putWorld, loadWorld, resetWorld, syncWorld, worldRev, worldPending, hasWorldDoc, HOPELESS } from './world.js';
import * as C from './character.js';

// Parties: a DM and their players share characters (a short summary), homebrew, the DM's pages and the turn order.
// The server decides who may see and write what (server/worker.js); this keeps a copy, so it is there offline too.
// 'dnd.party': {list: [{id, name, dm}], cur, info: {name, code, dm, members}, rev, docs: {id: {user, shown, body}}, out: {id: {body, shown}}}
// out: changes that still have to reach the server. body: parsed JSON, null for a deletion. The DM's pages are in world.js.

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
// Whether a picture is still on its document. Characters and the front page have one each and say which
export function hasPic(doc, id) {
  if (doc.startsWith('char/')) return docs('char').some((x) => `char/${x.id}` === doc && x.body.pic === id);
  if (!hasWorldDoc(doc)) return false;
  const [kind, key] = doc.split('/');
  const body = worldDocs(kind).find((x) => x.id === (key ?? ''))?.body || {};
  if (kind === 'page') return Array.isArray(body.pics) && body.pics.some((p) => p?.id === id);
  return !['front', 'map'].includes(kind) || body.pic === id;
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

export const num = (x, or = 0) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? Number(x) : or);
export const str = (x, n = 80) => String(x ?? '').slice(0, n);
export function summaryOf(ch, d, extra = {}) {
  return { name: ch.name, line: d.classes.map((c) => `${c.name} ${c.level}`).join(' / '), level: d.total, hp: ch.hp.cur ?? d.hpMax, max: d.hpMax, temp: ch.hp.temp || 0,
    ac: d.ac, passive: d.passive, init: d.init, ...(d.form ? { form: d.form.name } : {}),
    ...(d.pets?.length ? { pets: d.pets.slice(0, 8).map((p) => ({ id: p.id, name: str(p.name, 40), hp: p.hp, max: p.max, ac: p.e?.ac ?? null, init: p.e?.init ?? 0, src: p.src, solo: !!p.solo, conds: p.conds })) } : {}),
    conds: ch.conds, exh: ch.exhaustion || 0, conc: ch.conc?.name || '', death: ch.death, ...extra };
}
const ROLLS = 3; // of each character; every change sends the whole summary
export const picId = (x) => (typeof x === 'string' && /^[\w-]{1,40}$/.test(x) ? x : '');
const condList = (l) => (Array.isArray(l) ? l : []).slice(0, 14).map((c) => str(c, 20));
// Also shared: the last initiative roll, the last rolls of any kind and answers to things the DM sent
// and the portrait (portraits.js): pic is its picture in the party, picv the version, also when there is none any more
const kept = (body) => ({ ...(body?.pic ? { pic: body.pic } : {}), ...(body?.picv ? { picv: body.picv } : {}), ...(body?.rolled ? { rolled: body.rolled } : {}), ...(body?.got ? { got: body.got } : {}), ...(body?.rolls ? { rolls: body.rolls } : {}) });
// The party's characters as numbers and short strings, whatever was sent: [{id, user, mine, name, ...}]
export const roster = () => docs('char').map(({ id, user, body: b }) => ({
  id, user, mine: user === me(), name: str(b.name) || 'Unnamed', line: str(b.line), level: num(b.level), hp: num(b.hp), max: num(b.max), temp: num(b.temp), ac: num(b.ac),
  pic: picId(b.pic), picv: picId(b.picv), passive: num(b.passive), init: num(b.init), exh: num(b.exh), conc: str(b.conc), conds: condList(b.conds),
  form: str(b.form), pets: (Array.isArray(b.pets) ? b.pets : []).slice(0, 8).map((p) => ({ id: str(p?.id, 40), name: str(p?.name) || 'Companion', hp: num(p?.hp), max: num(p?.max), ac: num(p?.ac), init: num(p?.init), src: str(p?.src, 120), solo: !!p?.solo, conds: condList(p?.conds) })),
  death: { s: num(b.death?.s), f: num(b.death?.f) }, rolled: b.rolled && Date.now() - num(b.rolled.at) < 30 * 60_000 ? num(b.rolled.v) : null, rolledAt: num(b.rolled?.at),
  rolls: (Array.isArray(b.rolls) ? b.rolls : []).slice(0, ROLLS).map((r) => ({ at: num(r?.at), label: str(r?.label, 60), total: num(r?.total), how: str(r?.how, 120) })),
})).sort((a, b) => a.name.localeCompare(b.name));
export const isShared = (id) => docs('char').some((x) => x.id === id && x.user === me());
export function shareChar(id, on, extra) {
  const ch = on && C.getChar(id);
  put(`char/${id}`, ch ? summaryOf(ch, C.derive(ch, get), { ...kept(docs('char').find((x) => x.id === id)?.body), ...extra }) : null);
}
// The sheet's own initiative roll, so the DM doesn't have to ask for it
export function tellInitiative(id, v) { if (isShared(id)) shareChar(id, true, { rolled: { v, at: Date.now() } }); }

// What a player rolls for a shared character, unless they turned that off on this device
const QUIET = 'dnd.quiet';
export const sharesRolls = () => !readJSON(QUIET, false);
export function tellRoll(id, { at, label, total, how }) {
  if (!id || isDM() || !sharesRolls() || !isShared(id)) return;
  const old = roster().find((x) => x.id === id).rolls;
  shareChar(id, true, { rolls: [{ at, label: str(label, 60), total, how: str(how, 120) }, ...old].slice(0, ROLLS) });
}
export function setSharesRolls(on) {
  writeJSON(QUIET, !on);
  if (!on) for (const x of roster()) if (x.mine && x.rolls.length) shareChar(x.id, true, { rolls: undefined });
}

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

/* ---------- the DM's notes for a session: never sent to players ---------- */

export const sessions = () => worldDocs('session').map(({ id, body: b }) => ({ id, title: str(b.title, 120), day: dayText(b.day), text: str(b.text, 60_000) }))
  .sort((a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id));
const putSession = (id, body) => { if (putWorld(`session/${id}`, body)) poll(3000); }; // saved while typing: sent once that stops
export function saveSession({ id = newId(), title, day, text }) { putSession(id, { title, day, text }); return id; }
export const removeSession = (id) => putSession(id, null);

/* ---------- the party's journal: everyone writes entries of their own and remarks on any ---------- */

export const BOOK = ['Sessions', 'People', 'Places', 'Quests'];
const dayText = (x) => (/^\d{4}-\d\d-\d\d$/.test(x) ? x : '');
const when = (x) => Math.min(num(x), Date.now()); // someone's clock may be ahead
// as: the character it is written as, if it is one that person shares
const writer = (user, as) => roster().find((c) => c.id === as && c.user === user)?.name || user;
const signed = (user, b) => ({ user, mine: user === me(), as: str(b.as, 40), by: writer(user, b.as) });
export const logs = () => worldDocs('log').map(({ id, user, body: b }) => ({ id, ...signed(user, b), title: str(b.title, 120), group: BOOK.includes(b.group) ? b.group : BOOK[0], day: dayText(b.day), text: str(b.text, LOG_CHARS), when: b.when && Number.isFinite(Number(b.when.y)) ? { y: num(b.when.y), m: num(b.when.m), d: num(b.when.d) } : null, at: when(b.at), made: when(b.made) }))
  .sort((a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id));
export const LOG_CHARS = 50_000;
const putLog = (id, body) => { if (putWorld(id, body)) poll(600); };
// when: the day in the world, {y, m, d} or null
export function saveLog({ id = newId(), title, group, day, text, as, when: then = null }) {
  const was = worldDocs('log').find((x) => x.id === id);
  const now = Date.now();
  putLog(`log/${id}`, { ...was?.body, title, group, day, text, as, when: then, made: was?.body.made || now, at: now });
  return id;
}
export const removeLog = (id) => putLog(`log/${id}`, null); // the server takes its remarks out too
export const remarks = (log) => worldDocs('remark').filter((x) => x.id.startsWith(`${log}-`)).map(({ id, user, body: b }) => ({ id, ...signed(user, b), text: str(b.text, 2000), at: num(b.at) }))
  .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
export const saveRemark = ({ log, id = `${log}-${newId()}`, text, as, at = Date.now() }) => putLog(`remark/${id}`, { text, as, at });
export const removeRemark = (id) => putLog(`remark/${id}`, null);
// Who this user can write as: [[character id or '', name]], the one used last first
export function voices() {
  const list = [...roster().filter((c) => c.mine).map((c) => [c.id, c.name]), ['', me()]];
  const last = [...worldDocs('log'), ...worldDocs('remark')].filter((x) => x.user === me()).sort((a, b) => num(b.body.at) - num(a.body.at))[0]?.body.as;
  const i = list.findIndex(([id]) => id === last);
  return i > 0 ? [list[i], ...list.filter((_, n) => n !== i)] : list;
}

/* ---------- pages and homebrew: entries like any other ---------- */

export const PAGE_GROUPS = ['Lore', 'Gods', 'Nations', 'Cities', 'Regions', 'People'];
// A page's own part for the DM is a document of its own, note/<page>: {text, rels}, which the server never sends to players. It holds all
// relations; the page itself only has those that players may know: not marked secret, and to something they can see (openRels).
export const PICS = 8;
const pairs = (l) => (Array.isArray(l) ? l : []).slice(0, 40).map((f) => [str(f?.[0], 40), str(f?.[1], 300)]).filter(([k, v]) => k || v);
const relList = (l) => (Array.isArray(l) ? l : []).slice(0, 80).map((r) => ({ to: str(r?.to, 160), kind: str(r?.kind, 40).trim(), dm: !!r?.dm })).filter((r) => r.to && r.kind);
export const pageRef = (id) => `campaign/page-${id}`; // its id as an entry
export function pages() {
  const notes = new Map(worldDocs('note').map((n) => [n.id, n.body]));
  return worldDocs('page').map(({ id, shown, body: b }) => ({ id, shown: !!shown, at: num(b.at), made: num(b.made), name: str(b.name) || 'Untitled', group: PAGE_GROUPS.includes(b.group) ? b.group : 'Lore', text: str(b.text, 60_000),
    facts: pairs(b.facts), pics: (Array.isArray(b.pics) ? b.pics : []).slice(0, PICS).map((p) => ({ id: picId(p?.id), name: str(p?.name) })).filter((p) => p.id),
    rels: relList(notes.get(id)?.rels || b.rels), secret: str(notes.get(id)?.text, 60_000) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
const putPage = (id, body, shown) => { if (putWorld(`page/${id}`, body, shown)) poll(600); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Brings the relations players get up to date, on every page: one of them may have been shown, hidden or deleted
function openRels() {
  const all = pages();
  const seen = new Set(all.filter((p) => p.shown).map((p) => pageRef(p.id)));
  for (const { id, shown, body } of worldDocs('page')) {
    const rels = shown ? all.find((p) => p.id === id).rels.filter((r) => !r.dm && (!r.to.startsWith(pageRef('')) || seen.has(r.to))).map(({ to, kind }) => ({ to, kind })) : [];
    if (!same(body.rels || [], rels)) putPage(id, { ...body, rels }, shown);
  }
}
// What isn't given stays. made: when players first got it, at: when it last changed for them. For the front page's latest changes
export function savePage({ id = newId(), shown, ...x }) {
  const was = worldDocs('page').find((p) => p.id === id);
  const old = pages().find((p) => p.id === id) || { name: '', group: 'Lore', text: '', facts: [], pics: [], rels: [], secret: '' };
  const { name, group, text, facts, pics, rels, secret } = { ...old, ...x };
  const now = Date.now();
  const body = { ...was?.body, name, group, text, facts, pics };
  const news = !was || (shown && !was.shown) || ['name', 'group', 'text', 'facts', 'pics'].some((k) => !same(old[k], body[k]));
  if (putWorld(`note/${id}`, secret.trim() || rels.length ? { text: secret, rels: relList(rels) } : null)) poll(600);
  putPage(id, { ...body, ...(shown && !was?.body.made ? { made: now } : {}), ...(news ? { at: now } : {}) }, shown);
  openRels();
  refreshEntries();
  return id;
}
export function removePage(id) {
  if (putWorld(`note/${id}`, null)) poll(600);
  putPage(id, null);
  openRels();
  refreshEntries();
}
// The campaign's front page: {text, pic, tint, next: {day, time, note} or null}
export const TINTS = ['oxblood', 'sea', 'forest', 'dusk']; // style.css has their colours
export function front() {
  const b = worldDocs('front')[0]?.body || {};
  const n = b.next || {};
  return { text: str(b.text, 4000), pic: picId(b.pic), tint: TINTS.includes(b.tint) ? b.tint : TINTS[0],
    next: /^\d{4}-\d\d-\d\d$/.test(n.day) ? { day: n.day, time: /^\d\d:\d\d$/.test(n.time) ? n.time : '', note: str(n.note, 120) } : null };
}
export function saveFront(body) {
  if (putWorld('front', { ...worldDocs('front')[0]?.body, ...body }, true)) poll(600);
  tell('dnd-party');
}

export const brewShared = (id) => docs('brew').some((x) => x.id === id && x.user === me());
export const shareBrew = (id, on) => { put(`brew/${id}`, on ? brews.get(id) : null); refreshEntries(); };

let index = null; // name in lower case -> entry
let finder; // of campaign names in a text
const found = new Map(); // text -> ids of the entries it links to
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
// The entries a text links to, by [[name]] or a campaign name on its own
export function linksIn(text) {
  if (!text) return new Set();
  if (!found.has(text)) {
    const ids = new Set();
    const add = (name) => { const e = findEntry(name); if (e) ids.add(e.id); };
    if (finder === undefined) finder = nameFinder(campaignNames());
    const rest = text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, (_, name) => { add(name.trim()); return ' '; });
    if (finder) for (const [name] of rest.matchAll(finder)) add(name);
    found.set(text, ids);
  }
  return found.get(text);
}
export const writtenHtml = (text, more) => toHtml(text, { find: findEntry, names: campaignNames(), ...more });

export function refreshEntries() {
  const own = Object.values(brews.all()).map((b) => entryOf(b.id, b)).filter(Boolean);
  const mine = new Set(own.map((e) => e.brew));
  setExtra('brew', own.concat(docs('brew').filter((x) => !mine.has(x.id)).map((x) => entryOf(x.id, x.body, x.user)).filter(Boolean)));
  const list = pages();
  const from = party()?.name || 'Campaign';
  // A page's HTML is made when it is opened: by then every page its text links to is there
  setExtra('page', list.map((p) => ({ id: `campaign/page-${p.id}`, type: 'rule', group: p.group, name: p.name, url: '', source: p.shown ? from : 'Hidden from players', page: p.id, hidden: !p.shown, get html() { return writtenHtml(p.text); } })));
  index = null;
  finder = undefined;
  found.clear();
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
const pace = () => (/^#\/(combat|campaign\/planner)/.test(location.hash) && party() ? (liveCombat() ? 4000 : 6000) : /^#\/char\//.test(location.hash) && party() ? (liveCombat() ? 6000 : 20_000) : /^#\/(party|campaign|e\/campaign)/.test(location.hash) ? 10_000 : 60_000);
export function poll(ms = pace()) {
  clearTimeout(timer);
  if (partyOn()) timer = setTimeout(() => { if (document.visibilityState === 'visible' || Object.keys(read().out).length || worldPending()) pull(); else poll(); }, ms);
}

// A page that should stay up to date was opened: look now, unless that was just done
export const keepUp = () => poll(Object.keys(read().out).length || worldPending() ? 600 : Math.max(200, 8000 - (Date.now() - net.at)));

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
    if (res.same) { if (sent.length) save(now); await pullWorld(res.world, token); return; }
    const old = JSON.stringify([now.docs, now.info]);
    const keep = new Set(res.ids);
    const was = now.docs;
    now.docs = Object.fromEntries(Object.entries(now.docs).filter(([id]) => keep.has(id)));
    for (const x of res.docs) { try { now.docs[x.id] = { user: x.user, shown: !!x.shown, body: JSON.parse(x.body) }; } catch { /* not JSON: ignored */ } }
    Object.assign(now, { rev: res.rev, info: { name: res.party.name, code: res.party.code, dm: res.party.dm, members: res.party.members } });
    save(now);
    if (now.info.dm) answers(was, now.docs);
    if (JSON.stringify([now.docs, now.info]) !== old) changed();
    await pullWorld(res.world, token);
  } catch (e) {
    net.error = e.message;
    if (e.message === 'party') { select(null); await loadParties().catch(() => {}); } // removed from it, or it ended
    else if (HOPELESS.includes(e.message)) { const now = read(); now.out = {}; save(now); } // it would never go through
  }
}

// The world has its own counter, so it is only asked for when it changed (or something here did). A server from before it has none
async function pullWorld(rev, token) {
  if (rev === undefined || (rev === worldRev() && !worldPending())) return;
  try {
    if (await syncWorld((body) => call('world', body, token), rev)) changed();
  } catch (e) {
    if (e.changed) changed();
    if (!HOPELESS.includes(e.message)) throw e;
    net.error = e.message; // what it was about is dropped already
  }
}

// Something arrived. A page being typed in is left alone until that is done.
function changed() {
  refreshEntries();
  tell('dnd-news'); // the planner redraws only what isn't in use
  const show = () => { if (inUse()) setTimeout(show, 2000); else tell('dnd-party'); };
  show();
}

let asked = 0;
export async function loadParties() {
  const { token } = account();
  const n = ++asked;
  const r = await call('parties', {}, token);
  if (n !== asked || account()?.token !== token) return; // asked again since, by joining one right after signing in
  const st = read();
  st.list = r.parties;
  if (st.cur && !st.list.some((p) => p.id === st.cur)) Object.assign(st, { ...EMPTY, list: st.list });
  if (!st.cur && st.list.length) Object.assign(st, { ...EMPTY, list: st.list, cur: st.list[0].id });
  save(st);
  resetWorld(st.cur, me());
  refreshEntries();
}
export function select(id) {
  save({ ...EMPTY, list: read().list.filter((p) => id || p.id !== read().cur), cur: id });
  resetWorld(id, me());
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
export async function startParty() {
  const st = read();
  await loadWorld(partyOn() ? st.cur : null, me(), st);
  if ([st.docs, st.out].some((o) => Object.keys(o).some((id) => id.startsWith('page/')))) { // moved to the world
    for (const o of [st.docs, st.out]) for (const id of Object.keys(o)) if (id.startsWith('page/')) delete o[id];
    save(st);
  }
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
  const begin = () => { resetWorld(partyOn() ? read().cur : null, me()); refreshEntries(); if (partyOn()) loadParties().catch(() => {}).then(pull); };
  window.addEventListener('dnd-account', begin);
  window.addEventListener('hashchange', () => { if (/^#\/(combat|party|campaign|char\/)/.test(location.hash)) poll(200); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(200); });
  window.addEventListener('online', () => poll(500));
  begin();
}
