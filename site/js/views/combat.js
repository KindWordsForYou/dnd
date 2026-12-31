import { store, readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { budgets, budgetsFor, difficulty, rollInit } from '../encounter.js';
import { ABILITIES, DAMAGE_TYPES, signed } from '../rules.js';
import { rollDice } from '../dice.js';
import { statsOf, affinity, damageTaken, damageOf, halve } from '../statblock.js';
import { ordered, usesLeft, maxUses, setUses, refreshUses, rollSave, ending, tick, keepEnds } from '../fight.js';
import { hurtPet, SHIFTS } from '../forms.js';
import { sendText, partsText } from '../send.js';
import { monsterActions, monsterSaves, endsConcentration, rollNotes } from '../play.js';
import * as C from '../character.js';
import { encounters, newId } from '../journal.js';
import { party, isDM, roster, isShared, liveCombat, publicCombat, put, sendTo, takeBack, outbox } from '../party.js';
import { all, get, byName, ab, ranked, redraw, patch, icon, toast, dropUndo, ask, details, section, rememberSection, removeBtn } from './charui.js';
import { rollCheck, rollParts, conditionChips, conditionLinks, toggled, concentrationLost } from './playui.js';
import { sendDialog } from './inbox.js';
import { pickShift } from './shift.js';

// { party: {size, level, pcs: [character ids]}, enc: [{id, n}], name, rows, turn: uid|null, round, live }
// rows: {uid, name, init} and one of
//   char: a character on this device; its Hit Points, conditions and concentration are the sheet's own
//   remote: another player's shared character; the DM's changes are sent to that player
//   pet: {char, id}: a companion of one of those characters
//   none: {hp, max, conds, conc: {name}, id: monster entry}
//   form: what the creature was turned into: {id, by: key in SHIFTS, temp: Temporary Hit Points}
//   hid: hidden from players. follows, used, lair, ends: see fight.js
//   heard: when their player last rolled Initiative; a newer roll replaces init until the fight starts
const KEY = 'dnd.combat';
const load = () => {
  const s = { enc: [], rows: [], turn: null, round: 1, next: 1, name: '', live: false, ...readJSON(KEY, {}) };
  s.party = { size: 4, level: 1, pcs: [], ...s.party };
  return s;
};
function save(s) {
  writeJSON(KEY, s);
  if (!isDM()) return;
  put('combat', s.live && s.rows.length ? publicCombat(s, ordered(s.rows).map((r) => { const v = look(r); return { ...r, name: v.name, hp: v.hp, conds: v.conds, pc: r.char || r.remote }; })) : null);
}
// The fight is drawn in more than one place in the planner. detail: the element that shows this already
const tellFight = (from) => window.dispatchEvent(new CustomEvent('dnd-fight', { detail: from }));
let shown = null; // the drawn tracker: {main, update}
window.addEventListener('dnd-fight', (ev) => { if (shown && ev.detail !== shown.main && shown.main.querySelector('.combat')) shown.update(); });
window.addEventListener('storage', (ev) => { if (ev.key === KEY) tellFight(); }); // another browser tab

// Kept while the app is open: monster search, open row, amount and damage type
// group: damage to several: {parts: [{n, type}], save, dc, pass: 'half' | 'none', who: {uid: 'full' | 'half' | 'none' | 'ask'}, aff: {'uid|part': '' | 'resist' | 'immune' | 'weak'}, rolled: {uid: text}}
const NOBODY = () => ({ who: {}, aff: {}, rolled: {} });
const ui = { q: '', open: null, amount: '', type: '', group: { parts: [{ n: '', type: '' }], save: '', dc: '', pass: 'half', ...NOBODY() } };

// What a row shows, wherever it is kept
function look(r) {
  const ch = r.char && C.getChar(r.char);
  if (ch) {
    const d = C.derive(ch, get);
    return { name: ch.name, hp: ch.hp.cur ?? d.hpMax, max: d.hpMax, temp: ch.hp.temp || 0, ac: d.ac, conds: ch.conds, conc: ch.conc?.name || '', death: ch.death, ch, d };
  }
  const far = r.remote && roster().find((x) => x.id === r.remote);
  if (far) return { ...far, far: true };
  if (r.pet) {
    const owner = C.getChar(r.pet.char);
    const o = owner ? C.derive(owner, get) : roster().find((x) => x.id === r.pet.char);
    const p = o?.pets.find((x) => x.id === r.pet.id);
    const e = owner ? p?.e : get(p?.src);
    if (p) return { ...p, ac: p.e?.ac ?? p.ac ?? null, temp: 0, conc: '', e: e?.type === 'monster' ? e : null, of: o.name || owner.name, ...(owner ? { owner } : { far: true, user: o.user }) };
  }
  const own = r.id ? get(r.id) : null;
  const e = (r.form && get(r.form.id)) || own;
  return { name: r.name, hp: r.hp ?? null, max: r.max ?? own?.hp ?? null, temp: r.form?.temp || 0, own, form: r.form ? e : null, ac: e?.ac ?? null, conds: r.conds || [], conc: r.conc?.name || '', e };
}

// Removes companions that are no longer on their character's sheet
function prune(s) {
  const gone = (r) => {
    const o = r.pet && (C.getChar(r.pet.char) || roster().find((x) => x.id === r.pet.char));
    return !!o && !o.pets?.some((p) => p.id === r.pet.id);
  };
  if (!s.rows.some(gone)) return;
  const rows = ordered(s.rows);
  const i = rows.findIndex((r) => r.uid === s.turn);
  if (i >= 0 && gone(rows[i])) s.turn = [...rows.slice(i), ...rows.slice(0, i)].find((r) => !gone(r))?.uid ?? null;
  s.rows = s.rows.filter((r) => !gone(r));
}

export function addToEncounter(id) {
  const s = load();
  const m = s.enc.find((x) => x.id === id);
  if (m) m.n += 1; else s.enc.push({ id, n: 1 });
  save(s);
  tellFight();
  return (m || s.enc[s.enc.length - 1]).n;
}

// A character sheet's "Initiative": the character's row, or a new roll for the one it has
export function addCombatant(ch, init) {
  const s = load();
  const r = s.rows.find((x) => x.char === ch.id);
  if (r) r.init = init; else s.rows.push({ uid: s.next++, name: ch.name, init, char: ch.id });
  save(s);
}

function monsterHits() {
  const q = ui.q.trim().toLowerCase();
  if (!q) return '';
  return ranked(all('monster'), q).slice(0, 8).map((e) => `<div class="line"><span><a href="#/e/${esc(e.id)}">${esc(e.name)}</a> <span class="dim">CR ${esc(e.cr)}, ${esc(e.xp.toLocaleString())} XP</span></span>
    <button type="button" class="chip" data-add="${esc(e.id)}" aria-label="Add ${esc(e.name)}">Add</button></div>`).join('') || '<p class="empty">No matches.</p>';
}

// Characters that can be in the fight: this device's, then the ones other players share
function pcs() {
  const own = Object.values(C.getChars()).map(C.normalize).filter((ch) => ch.levels.length).sort(byName).map((ch) => ({ id: ch.id, name: ch.name, level: ch.levels.length }));
  return own.concat(roster().filter((x) => !own.some((o) => o.id === x.id) && x.level).map((x) => ({ id: x.id, name: x.name, level: x.level, far: x })));
}

// Adds one of pcs() to the fight. fresh: rolls, even if their player already did (that was for an earlier fight)
function join(s, p, fresh = false) {
  const init = p.far ? (fresh ? null : p.far.rolled) ?? rollInit(p.far.init) : rollInit(C.derive(C.getChar(p.id), get).init);
  s.rows.push({ uid: s.next++, name: p.name, init, [p.far ? 'remote' : 'char']: p.id, ...(p.far ? { heard: p.far.rolledAt } : {}) });
}
function joinMonsters(s) {
  for (const x of s.enc) {
    const e = store.byId.get(x.id);
    if (!e) continue;
    const have = s.rows.filter((r) => r.id === x.id).length; // reinforcements get the next numbers
    for (let i = have + 1; i <= have + x.n; i++) {
      const hp = s.rollHp && statsOf(e).hpDice ? Math.max(1, rollDice(statsOf(e).hpDice).total) : e.hp;
      s.rows.push({ uid: s.next++, name: have + x.n > 1 ? `${e.name} ${i}` : e.name, init: rollInit(e.init), hp, max: hp, id: e.id });
    }
  }
}
// Starts a saved encounter with its characters, or everyone in the party. False when the DM thinks better of it
export async function startFight(id) {
  const x = encounters.get(id);
  if (!x) return false;
  if (load().rows.length && !await ask({ title: `Start ${x.name}?`, text: 'This clears the fight that is there now.', ok: 'Start' })) return false;
  const s = load();
  const was = structuredClone(s);
  Object.assign(s, { enc: structuredClone(x.enc || []), party: { ...s.party, ...x.party }, name: x.name, rows: [], turn: null, round: 1 });
  joinMonsters(s);
  s.enc = []; // room for reinforcements
  const all = pcs();
  const picked = all.filter((p) => s.party.pcs.includes(p.id));
  for (const p of picked.length ? picked : all.filter((y) => y.far || isShared(y.id))) join(s, p, true);
  ui.open = null;
  Object.assign(ui.group, NOBODY());
  save(s);
  tellFight();
  toast(`<b>${esc(x.name)}</b>: Initiative is rolled for everyone. Players can still roll their own before you start.`, () => { save(was); tellFight(); });
  return true;
}

function encounterHtml(s) {
  const who = pcs();
  const levels = who.filter((p) => s.party.pcs.includes(p.id)).map((p) => p.level);
  const b = levels.length ? budgetsFor(levels) : budgets(s.party.size, s.party.level);
  const mons = s.enc.map((x) => ({ ...x, e: store.byId.get(x.id) })).filter((x) => x.e);
  const xp = mons.reduce((t, x) => t + x.e.xp * x.n, 0);
  const d = difficulty(xp, b);
  const saved = Object.values(encounters.all()).sort(byName);
  return `<h2>Encounter</h2>
    ${who.length ? `<div class="checks">${who.map((p) => `<button type="button" class="chip${s.party.pcs.includes(p.id) ? ' p2' : ''}" data-pc="${esc(p.id)}" aria-pressed="${s.party.pcs.includes(p.id)}">${esc(p.name)}, ${p.level}</button>`).join('')}</div>` : ''}
    ${levels.length ? '' : `${who.length ? '<p class="hint">Pick who\'s playing, or set it by hand.</p>' : ''}<div class="tools"><label>Characters <input type="number" min="1" max="12" inputmode="numeric" data-p="size" value="${s.party.size}"></label>
    <label>Level <input type="number" min="1" max="20" inputmode="numeric" data-p="level" value="${s.party.level}"></label></div>`}
    <p class="metaline" data-live="budget">XP budget: Low ${b.low.toLocaleString()} · Moderate ${b.moderate.toLocaleString()} · High ${b.high.toLocaleString()}</p>
    <input type="search" class="psearch" placeholder="Add a monster by name" aria-label="Add a monster by name" autocomplete="off" data-mq="1" value="${esc(ui.q)}">
    <div id="mhits">${monsterHits()}</div>
    ${mons.map((x) => `<div class="row"><a href="#/e/${esc(x.id)}"><div class="name">${esc(x.e.name)}</div>
      <div class="sub">CR ${esc(x.e.cr)} · ${(x.e.xp * x.n).toLocaleString()} XP</div></a>
      <span class="stepper"><button type="button" data-dec="${esc(x.id)}" aria-label="One ${esc(x.e.name)} fewer">${icon('minus')}</button><b>${x.n}</b>
      <button type="button" data-inc="${esc(x.id)}" aria-label="One ${esc(x.e.name)} more">${icon('plus')}</button></span></div>`).join('')}
    ${mons.length ? `<p class="total" data-live="total"><b>${xp.toLocaleString()} XP</b>${d ? `, ${d.toLowerCase()} difficulty` : ''}</p>
      <div class="actions"><button type="button" class="btn${s.rows.length ? '' : ' primary'}" id="toinit">Roll initiative for these</button>
      <button type="button" class="btn" id="encsave">Save</button><button type="button" class="btn" id="encclear">Clear</button></div>
      <label class="chk"><input type="checkbox" data-rollhp${s.rollHp ? ' checked' : ''}> Roll their Hit Points too</label>` : ''}
    ${saved.length ? section('combat/saved', 'Saved encounters', String(saved.length), saved.map((x) => `<div class="line"><span><b>${esc(x.name)}</b> <span class="dim">${esc((x.enc || []).map((m) => `${m.n} × ${get(m.id)?.name || 'missing'}`).join(', '))}</span></span>
      <button type="button" class="chip" data-load="${esc(x.id)}">Load</button>${removeBtn('encrm', x.id, x.name)}</div>`).join(''), !mons.length) : ''}`;
}

const dmgText = (p) => `${p.dice} ${p.type}`;
// A monster's attacks and saves as buttons, and its whole stat block to unfold
function usesHtml(r, e) {
  const { uses } = statsOf(e);
  if (!uses.length) return '';
  const back = { turn: 'Back at the start of its turn', day: 'Per day', rest: 'Back after a rest' };
  return `${uses.map((u) => { const left = usesLeft(r, u); const max = maxUses(u, r.lair);
    const b = (by, off, what, word) => `<button type="button" data-do="use" data-uid="${r.uid}" data-v="${esc(u.name)}" data-by="${by}"${off ? ' disabled' : ''} aria-label="${word} ${esc(u.name)}">${icon(what)}</button>`;
    return `<div class="res"><span>${esc(u.name)}</span><span class="stepper">${b(-1, !left, 'minus', 'Use')}<b>${left}/${max}</b>${b(1, left >= max, 'plus', 'Give back')}</span><span class="dim">${u.back === 'recharge' ? `Recharges on ${u.on === 6 ? '6' : `${u.on}–6`}, rolled at the start of its turn` : back[u.back]}</span></div>`; }).join('')}
    ${uses.some((u) => u.lair) ? `<div class="checks"><button type="button" class="chip${r.lair ? ' p2' : ''}" data-do="lair" data-uid="${r.uid}" aria-pressed="${!!r.lair}">In its lair</button></div>` : ''}`;
}
// whole: with the stat block's text open under it
function monsterHtml(r, e, whole = false) {
  const saves = monsterSaves(e.html);
  const acts = monsterActions(e.html).map((a) => {
    const main = a.parts.filter((p) => !p.only);
    const alt = a.hit == null ? (a.half ? 'half' : 'none') : 'crit';
    const btn = (list) => `<button type="button" class="rb" data-dmg="${esc(list.map((p) => p.dice).join(' + '))}" data-alt="${alt}" data-label="${esc(a.name)} damage" data-parts="${esc(JSON.stringify(list.map(({ dice, type }) => ({ dice, type }))))}"${a.save ? ` data-save="${a.save.ability}" data-dc="${a.save.dc}"` : ''}>${esc(list.map(dmgText).join(' + '))}</button>`;
    return `<div class="atk"><b>${esc(a.name)}</b>${a.hit != null ? `<button type="button" class="rb" data-hit="${a.hit}" data-label="${esc(a.name)}">${signed(a.hit)}</button>` : ''}
      ${main.length ? btn(main) : ''}${a.save ? `<span class="dim">DC ${a.save.dc} ${a.save.ability} save${a.half ? ', half on a success' : ''}</span>` : ''}
      ${a.parts.filter((p) => p.only).map((p) => `<span class="dim">${btn([p])} ${esc(p.only)}</span>`).join('')}</div>`;
  }).join('');
  return `<div class="mon" data-row="${r.uid}">${acts}${usesHtml(r, e)}${Object.keys(saves).length ? `<div class="msaves"><span class="lbl">Saves</span>${ABILITIES.map((a) => `<button type="button" class="chip" data-msave="${saves[a]}" data-a="${a}">${ab(a)} ${signed(saves[a])}</button>`).join('')}</div>` : ''}
    ${whole ? `<div class="content t-monster">${e.html}</div>` : details('Stat block', `<div class="t-monster">${e.html}</div>`)}</div>`;
}

// Uses are stored on the row, or on the character's sheet for a companion
function changeUses(r, fn) {
  const { owner, id } = look(r);
  const own = owner?.pets.find((p) => p.id === id);
  const out = fn(own || r);
  if (own) C.saveChar(owner);
  return out;
}
function useAct(r, t) {
  const use = t.dataset.do === 'use' && statsOf(look(r).e).uses.find((x) => x.name === t.dataset.v);
  if (use) changeUses(r, (k) => setUses(k, use, usesLeft({ ...k, lair: r.lair }, use) + Number(t.dataset.by)));
  else if (t.dataset.do === 'lair') r.lair = !r.lair;
}
// A stat block's roll buttons. Damage is also filled in under "Damage several at once": true when it was
function rollFrom(s, t) {
  const r = s.rows.find((x) => x.uid === Number(t.closest('[data-row]').dataset.row));
  if (!r) return false;
  const v = look(r);
  if (t.dataset.hit) rollCheck(`${v.name}: ${t.dataset.label}`, Number(t.dataset.hit), rollNotes(v.conds, 'attack'));
  else if (t.dataset.msave) rollCheck(`${v.name}: ${t.dataset.a} save`, Number(t.dataset.msave), rollNotes(v.conds, 'save', t.dataset.a));
  if (!t.dataset.dmg) return false;
  const parts = rollParts(`${v.name}: ${t.dataset.label}`, JSON.parse(t.dataset.parts), t.dataset.alt);
  const { save: ability = '', dc = '', alt } = t.dataset;
  Object.assign(ui.group, { parts: parts || [{ n: '', type: '' }], save: ability, dc, pass: alt === 'none' ? 'none' : 'half', ...NOBODY() });
  return true;
}

// The stat block by itself: the creature opened in the fight, or the one whose turn it is or comes next. Returns a function that redraws it
export function mountStats(el) {
  let last = null;
  const html = () => {
    const { rows: list, turn } = load();
    const rows = ordered(list);
    const beast = (r) => r && look(r).e?.type === 'monster';
    const i = rows.findIndex((r) => r.uid === turn);
    const picked = rows.find((r) => r.uid === ui.open && beast(r));
    const r = picked || [...rows.slice(Math.max(0, i)), ...rows.slice(0, Math.max(0, i))].find(beast);
    if (!r) return `<p class="empty">${rows.length ? 'No creature with a stat block is in this fight.' : 'The creature whose turn it is shows up here.'}</p>`;
    const v = look(r);
    const what = v.form ? `As ${v.form.name}` : v.e.name !== v.name && !v.name.startsWith(`${v.e.name} `) ? v.e.name : '';
    return `<h3 class="sname">${esc(v.name)}</h3><p class="metaline">${esc([r === rows[i] ? 'Its turn' : picked ? 'Opened in the fight' : i < 0 ? 'First creature to act' : 'Next creature to act', what, v.conds.join(', ')].filter(Boolean).join('. '))}</p>
      ${monsterHtml(v.owner ? { ...r, used: v.used } : r, v.e, true)}`;
  };
  const update = () => { const now = html(); if (now === last && el.firstChild) return; last = now; redraw(el, now); };
  el.onclick = (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    const s = load();
    if (t.dataset.hit || t.dataset.dmg || t.dataset.msave) { if (rollFrom(s, t)) tellFight(el); return; }
    const r = t.dataset.do && s.rows.find((x) => x.uid === Number(t.dataset.uid));
    if (!r) return;
    dropUndo();
    useAct(r, t);
    save(s);
    update();
    tellFight(el);
  };
  update();
  return update;
}

// Lets the DM choose when each condition ends
function endsHtml(s, r, v) {
  if (!v.conds.length) return '';
  const rows = ordered(s.rows);
  const opts = (x) => [['start', 'Start'], ['end', 'End']].map(([at, w]) => [`${at}|${x.uid}`, `${w} of ${x === r ? 'its' : `${look(x).name}'s`} next turn`]);
  const cur = rows.find((x) => x.uid === s.turn);
  const first = [r, ...(cur && cur !== r ? [cur] : [])];
  const list = [...first.flatMap(opts), [`minute|${r.uid}`, 'In 1 minute'], ...rows.filter((x) => !first.includes(x)).flatMap(opts)];
  return `<div class="ends">${v.conds.map((c) => {
    const t = r.ends?.[c];
    const long = t && t.left > 2;
    const on = t && !long ? `${t.at}|${t.who}` : '';
    return `<label>${esc(c)} ends <select data-ends="${esc(c)}" data-uid="${r.uid}">${[['', 'When you remove it'], ...(long ? [['keep', `In ${t.left} rounds`]] : []), ...list].map(([x, l]) => `<option value="${x}"${x === (long ? 'keep' : on) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  }).join('')}</div>`;
}
// Sent to the player and not answered yet
const waiting = (r) => outbox().filter((x) => x.to === (r.remote || r.pet?.char) && (x.pet || '') === (r.pet?.id || ''));

const AFF = [['', 'Normal'], ['resist', 'Resistant'], ['immune', 'Immune'], ['weak', 'Vulnerable']];
const affOf = (r, v, i) => ui.group.aff[`${r.uid}|${i}`] ?? affinity(v.e && statsOf(v.e), ui.group.parts[i].type);
const groupParts = () => ui.group.parts.map((p) => ({ n: Math.max(0, Math.round(Number(p.n)) || 0), type: p.type }));
const canHit = (v) => v.hp != null && (!v.far || isDM());
function groupHtml(rows) {
  const g = ui.group;
  const list = rows.map((r) => [r, look(r)]).filter(([, v]) => canHit(v));
  if (!list.length) return '';
  const opt = (l, cur) => l.map(([x, t]) => `<option value="${x}"${x === String(cur) ? ' selected' : ''}>${t}</option>`).join('');
  const line = ([r, v]) => {
    const w = g.who[r.uid];
    const chip = (x, t) => `<button type="button" class="chip${w === x ? ' p2' : ''}" data-hitwho="${r.uid}" data-v="${x}" aria-pressed="${w === x}" aria-label="${t}, ${esc(v.name)}">${t}</button>`;
    const notes = [g.rolled[r.uid] && `Save ${g.rolled[r.uid]}`, w === 'none' && 'no damage', g.save && v.e && /Magic Resistance/.test(v.e.html) && 'Magic Resistance'].filter(Boolean);
    return `<div class="line gt"><span>${esc(v.name)}${notes.length ? ` <span class="dim">${esc(notes.join(', '))}</span>` : ''}</span>
      ${w && !v.far && g.parts.length < 2 ? `<select data-aff="${r.uid}|0" aria-label="How ${esc(v.name)} takes this damage">${opt(AFF, affOf(r, v, 0))}</select>` : ''}${chip('full', 'Full')}${chip('half', 'Half')}${v.far && g.save && !r.pet ? chip('ask', 'They roll') : ''}
      ${w && !v.far && g.parts.length > 1 ? `<div class="kinds">${g.parts.map((p, i) => `<label>${esc(p.type || `Part ${i + 1}`)} <select data-aff="${r.uid}|${i}">${opt(AFF, affOf(r, v, i))}</select></label>`).join('')}</div>` : ''}</div>`;
  };
  const beasts = list.some(([, v]) => v.e);
  return section('combat/group', 'Damage several at once', g.parts.some((p) => p.n) ? partsText(groupParts().filter((p) => p.n)) : '', `${g.parts.map((p, i) => `<div class="tools gtop"><input type="number" min="1" inputmode="numeric" placeholder="Amount" aria-label="Amount" data-g="n" data-i="${i}" value="${esc(p.n)}">
      <select data-g="type" data-i="${i}" aria-label="Damage type">${opt([['', 'Any type'], ...DAMAGE_TYPES.map((x) => [x, x])], p.type)}</select>${i ? removeBtn('rmpart', String(i), 'this damage') : ''}</div>`).join('')}
    ${g.parts.length < 4 ? `<div class="actions"><button type="button" class="chip" id="addpart">${icon('plus')}Another damage type</button></div>` : ''}
    <div class="tools gtop"><select data-g="save" aria-label="Saving throw">${opt([['', 'No save'], ...ABILITIES.map((x) => [x, `${x} save`])], g.save)}</select>${g.save ? `<input type="number" min="1" inputmode="numeric" placeholder="DC" aria-label="DC" data-g="dc" value="${esc(g.dc)}">
      <select data-g="pass" aria-label="On a success">${opt([['half', 'Half if saved'], ['none', 'None if saved']], g.pass)}</select>` : ''}</div>
    ${list.map(line).join('')}
    <div class="actions more"><button type="button" class="btn primary" id="hitall">Apply damage</button>${g.save && beasts ? '<button type="button" class="btn" id="rollsaves">Roll saves for creatures</button>' : ''}<button type="button" class="btn" id="hitnone">Clear</button></div>
    <p class="hint">Damage you roll from a stat block is filled in here. Monsters' Resistances are already set; for characters, set them yourself.</p>`, false);
}

function panelHtml(s, r, v) {
  const u = `data-uid="${r.uid}"`;
  const st = v.e ? statsOf(v.e) : null;
  const cares = st ? [...new Set([...st.resist, ...st.immune, ...st.weak])].sort() : [];
  const hp = v.hp == null ? `<div class="actions"><button type="button" class="chip" data-do="track" ${u}>Track Hit Points</button></div>`
    : `<div class="tools hptools"><input type="number" min="1" inputmode="numeric" placeholder="Amount" data-amount value="${esc(ui.amount)}" aria-label="Amount">
      <button type="button" data-do="hurt" ${u}>Damage</button><button type="button" data-do="heal" ${u}>Heal</button>${v.ch || (v.far && !r.pet) ? `<button type="button" data-do="temp" ${u}>Temp</button>` : ''}</div>
      ${cares.length && !v.far ? `<label class="dtype">Damage type <select data-dtype>${['', ...cares].map((x) => `<option value="${x}"${x === ui.type ? ' selected' : ''}>${x ? `${x} (${{ resist: 'half', immune: 'none', weak: 'double' }[affinity(st, x)] || 'normal'})` : 'Any other'}</option>`).join('')}</select></label>` : ''}`;
  const live = isDM();
  const attacks = v.e?.type === 'monster' ? monsterHtml(v.owner ? { ...r, used: v.used } : r, v.e) : '';
  const wait = waiting(r);
  return `<div class="cpanel">${v.of ? `<p class="dim">${esc(v.of)}'s companion.</p>` : ''}${v.form ? `<p class="conc">${esc(SHIFTS[r.form.by].name)}: now <b>${esc(v.form.name)}</b> <button type="button" class="chip" data-do="unshift" ${u}>Back to its own form</button></p>` : ''}${v.far ? `<p class="dim">${esc(v.user)} keeps track of this ${r.pet ? 'companion' : 'character'}. ${live ? 'Your changes are sent to them.' : ''} ${v.passive ? `Passive Perception ${v.passive}.` : ''}</p>
      ${wait.map((x) => `<div class="line"><span class="dim">Waiting for an answer: ${esc(sendText(x))}</span><button type="button" class="chip" data-takeback="${esc(x.key)}">Take back</button></div>`).join('')}
      ${live ? `${hp}${conditionChips(v.conds, `data-do="cond" ${u}`)}${endsHtml(s, r, v)}` : ''}` : `${hp}${attacks}
      ${v.owner ? '' : v.conc ? `<p class="conc">Concentrating on <b>${esc(v.conc)}</b> <button type="button" class="chip" data-do="endconc" ${u}>End</button></p>` : v.ch ? '' : `<div class="actions"><button type="button" class="chip" data-do="conc" ${u}>Concentrating on a spell</button></div>`}
      ${conditionChips(v.conds, `data-do="cond" ${u}`)}${endsHtml(s, r, v)}`}
    <div class="actions more">${v.own?.type === 'monster' && v.hp != null ? `<button type="button" class="btn" data-do="shift" ${u}>Change form</button>` : ''}${v.far && live && !r.pet ? `<button type="button" class="btn" data-do="send" ${u}>Send something else</button>` : ''}${v.ch ? `<a class="btn" href="#/char/${esc(r.char)}">Open sheet</a>` : ''}${v.owner ? `<a class="btn" href="#/char/${esc(r.pet.char)}">Open sheet</a>` : ''}${live && !r.char && !r.remote && !r.pet ? `<button type="button" class="btn${r.hid ? ' on' : ''}" data-do="hide" aria-pressed="${!!r.hid}" ${u}>Hidden from players</button>` : ''}
      <button type="button" class="btn" data-rm="${r.uid}">Remove</button></div></div>`;
}

function rowHtml(s, r) {
  const v = look(r);
  const open = ui.open === r.uid;
  const down = v.hp != null && v.hp <= 0;
  const notes = [v.form && `As ${esc(v.form.name)}`, v.ac != null && `AC ${v.ac}`, v.temp && `+${v.temp} temp`, v.conc && `Concentrating: ${esc(v.conc)}`, v.conds.length && `<b>${esc(v.conds.join(', '))}</b>`, v.exh && `Exhaustion ${v.exh}`, r.hid && 'Hidden',
    down && v.death && (v.death.f >= 3 ? 'Dead' : v.death.s >= 3 ? 'Stable' : `Death Saves ${v.death.s} / ${v.death.f}`)].filter(Boolean);
  return `<div class="cwrap${r.uid === s.turn ? ' cur' : ''}"><div class="row init${down ? ' down' : ''}"${r.uid === s.turn ? ' aria-current="true"' : ''}>
      <input type="number" inputmode="numeric" data-u="${r.uid}" data-f="init" value="${r.init}" aria-label="Initiative of ${esc(v.name)}">
      <button type="button" class="who" data-open="${r.uid}" aria-expanded="${open}"><span class="name">${esc(v.name)}</span>${notes.length ? `<span class="sub">${notes.map((x) => `<span>${x}</span>`).join('')}</span>` : ''}</button>
      ${v.hp == null ? '' : v.far ? `<span class="hpof"><b>${v.hp}</b>/${v.max}</span>` : `<label class="hpof"><input type="number" inputmode="numeric" data-u="${r.uid}" data-f="hp" value="${v.hp}" aria-label="Hit Points of ${esc(v.name)}">${v.max ? `/${v.max}` : ''}</label>`}</div>
    ${open ? panelHtml(s, r, v) : ''}</div>`;
}

function initHtml(s, rows) {
  const kept = (p, id) => s.rows.some((r) => r.pet?.id === p.id && r.pet.char === id);
  const pets = rows.filter((r) => r.char || r.remote).flatMap((r) => { const v = look(r); return (v.d || v).pets?.filter((p) => !kept(p, r.char || r.remote)).map((p) => [r, p]) || []; });
  const free = pcs().filter((p) => !s.rows.some((r) => r.char === p.id || r.remote === p.id));
  return `<h2>Initiative</h2>
    ${isDM() ? `<label class="chk live"><input type="checkbox" data-livecheck${s.live ? ' checked' : ''}> Show the turn order to the party</label>` : ''}
    ${rows.map((r) => rowHtml(s, r)).join('')}
    ${rows.length ? '<p class="hint">Tap a name for damage, conditions and attacks.</p>' : '<p class="hint">Add everyone in the fight.</p>'}
    <form class="tools" id="addrow"><input id="rname" placeholder="Name" aria-label="Name" autocomplete="off" required><input id="rinit" type="number" inputmode="numeric" placeholder="Roll" aria-label="Initiative" required>
    <button type="submit">Add</button></form>
    ${pets.length ? `<div class="checks">${pets.map(([r, p]) => `<button type="button" class="chip" data-pet="${esc(p.id)}" data-of="${r.uid}">${icon('plus')}${esc(p.name)}</button>`).join('')}</div><p class="hint">Companions act right after their character. Familiars roll their own Initiative.</p>` : ''}
    ${free.length ? `<div class="checks">${free.map((p) => `<button type="button" class="chip" data-join="${esc(p.id)}">${icon('plus')}${esc(p.name)}${p.far?.rolled != null ? ` (rolled ${p.far.rolled})` : ''}</button>`).join('')}</div><p class="hint">Initiative is rolled for you, unless they already rolled.</p>` : ''}
    ${rows.length ? '<div class="actions"><button type="button" class="btn" id="initclear">Clear initiative</button></div>' : ''}`;
}

// The DM's turn order on a player's phone
function liveHtml(l) {
  const mine = new Set(roster().filter((x) => x.mine).map((x) => x.id));
  const hps = new Map(roster().map((x) => [x.id, x]));
  const cur = l.rows.findIndex((r) => r.uid === l.turn);
  const next = l.rows[(cur + 1) % l.rows.length];
  const yours = (r) => r && mine.has(r.char);
  const say = !l.started ? 'The fight hasn\'t started yet.' : yours(l.rows[cur]) ? 'It\'s your turn!' : yours(next) ? 'You\'re next.' : '';
  return `<h2>Turn order</h2><p class="metaline" role="status">${l.started ? `Round ${l.round}.` : ''} ${say ? `<b>${say}</b>` : ''}</p>
    ${l.rows.map((r) => `<div class="cwrap${r.uid === l.turn ? ' cur' : ''}"><div class="row init${r.down ? ' down' : ''}"${r.uid === l.turn ? ' aria-current="true"' : ''}><b class="ini">${r.init}</b>
      <div class="who"><span class="name">${r.char && mine.has(r.char) ? `<a href="#/char/${esc(r.char)}">${esc(r.name)}</a>` : esc(r.name)}</span>${r.conds.length ? `<span class="sub">${conditionLinks(r.conds)}</span>` : ''}</div>
      ${hps.has(r.char) ? `<span class="hpof"><b>${hps.get(r.char).hp}</b>/${hps.get(r.char).max}</span>` : ''}</div></div>`).join('')}`;
}

export function renderCombat(main) {
  const s = load();
  // The stored fight may have changed since: each change starts from it
  const fresh = () => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, load()); prune(s); };
  const rowOf = (uid) => s.rows.find((x) => x.uid === Number(uid));
  prune(s);
  const view = () => {
    const rows = ordered(s.rows);
    const cur = rows.find((r) => r.uid === s.turn);
    const live = party() && !isDM() ? liveCombat() : null;
    const foot = rows.length ? `<div class="foot"><button type="button" class="btn primary" id="next">${cur ? 'Next turn' : 'Start combat'}</button><span role="status">${cur ? `Round ${s.round}: <b>${esc(look(cur).name)}</b>` : ''}</span></div>` : '';
    // a running fight comes first; before that the encounter does
    const own = rows.length ? initHtml(s, rows) + groupHtml(rows) + encounterHtml(s) : encounterHtml(s) + initHtml(s, rows);
    if (live) return `<div class="combat char">${liveHtml(live)}${section('combat/own', 'Your own tracker', '', own + foot.replace('class="foot"', 'class="actions"'), false)}</div>`;
    return `<div class="combat char">${own}${foot}</div>`;
  };
  const paint = () => {
    prune(s);
    for (const r of s.rows) {
      keepEnds(r, r.ends && !look(r).far ? look(r).conds : Object.keys(r.ends || {}), s.rows);
      const far = r.heard != null && s.turn == null && roster().find((x) => x.id === r.remote);
      if (far && far.rolled != null && far.rolledAt !== r.heard) Object.assign(r, { init: far.rolled, heard: far.rolledAt });
    }
    save(s);
    redraw(main, view());
  };
  const draw = () => { paint(); tellFight(main); };
  const typing = () => main.contains(document.activeElement) && document.activeElement.matches('select, input:not([type=checkbox])');
  shown = { main, update: () => { if (typing()) return; fresh(); paint(); } };
  const again = () => { redraw(main, view()); tellFight(main); }; // only what isn't stored changed
  const refresh = () => window.dispatchEvent(new CustomEvent('dnd-refresh'));
  // Returns an undo that restores these parts of the state and the sheets, and takes back what was sent since
  const undo = (keys, sheets = [], sent = []) => {
    const was = JSON.stringify(Object.fromEntries(keys.map((k) => [k, s[k]])));
    const old = sheets.filter(Boolean).map((ch) => JSON.stringify(ch));
    return () => {
      const now = load();
      Object.assign(now, JSON.parse(was));
      for (const x of old) C.saveChar(JSON.parse(x));
      sent.filter(Boolean).forEach(takeBack);
      save(now);
      refresh();
    };
  };
  // Sends to the player who owns this row. Returns the key for takeBack
  const tell = (r, what) => sendTo(r.remote || r.pet.char, { ...what, ...(r.pet ? { pet: r.pet.id, petName: look(r).name } : {}) });
  // Returns the key if it was sent to a player
  function setConds(r, conds) {
    const v = look(r);
    if (v.far) { const c = conds.find((x) => !v.conds.includes(x)) || v.conds.find((x) => !conds.includes(x)); return c ? tell(r, { kind: 'cond', name: c, on: conds.includes(c) }) : null; }
    const end = v.conc && endsConcentration(conds);
    if (v.ch) { v.ch.conds = conds; if (end) v.ch.conc = null; C.saveChar(v.ch); }
    else if (v.owner) { v.owner.pets.find((p) => p.id === v.id).conds = conds; C.saveChar(v.owner); }
    else { r.conds = conds; if (end) r.conc = null; }
    if (end) toast(`<b>${esc(v.name)}</b> loses concentration on ${esc(v.conc)}.`);
    return null;
  }
  const sheets = () => s.rows.map((r) => C.getChar(r.char || r.pet?.char)).filter(Boolean);
  // Moves to the next turn, ends conditions and rolls recharges. Returns what happened
  const step = (sent = []) => {
    const rows = ordered(s.rows);
    const i = rows.findIndex((r) => r.uid === s.turn);
    const over = i >= 0 ? tick(s.rows, s.turn, 'end') : [];
    if (i >= 0 && i === rows.length - 1) s.round += 1;
    s.turn = rows[(i + 1) % rows.length].uid;
    over.push(...tick(s.rows, s.turn, 'start'));
    const says = [];
    for (const [r, c] of over) {
      const v = look(r);
      if (!v.conds.includes(c)) continue;
      sent.push(setConds(r, v.conds.filter((x) => x !== c)));
      says.push(`<b>${esc(v.name)}</b>: ${esc(c)} ends`);
    }
    const r = rows[(i + 1) % rows.length];
    const v = look(r);
    if (v.e && v.hp !== 0) for (const x of changeUses(r, (k) => refreshUses(k, statsOf(v.e).uses))) says.push(`<b>${esc(v.name)}</b>: ${esc(x.name)} ${x.back ? 'is back' : 'isn\'t back yet'} (rolled ${x.die})`);
    return says;
  };
  // list: [[row, damage, extra fields to send]]. Also rolls saves to keep concentration
  async function hurt(list, say = '') {
    const sent = [];
    const back = undo(['rows'], list.flatMap(([r]) => { const v = look(r); return [v.ch, v.owner]; }), sent);
    const says = say ? [say] : [];
    const tests = [];
    for (const [r, n, more] of list) {
      if (!(n > 0)) continue;
      const v = look(r); // fresh: a character and its companion share a sheet
      let end = false;
      if (v.far) { sent.push(tell(r, { kind: 'damage', n, ...more })); if (list.length === 1) says.push(`Sent to ${esc(v.user)}.`); continue; }
      if (v.ch) {
        const { fails } = C.damage(v.ch, v.d, n);
        end = v.ch.hp.cur === 0;
        if (end) v.ch.conc = null;
        C.saveChar(v.ch);
        if (fails) says.push(`<b>${esc(v.name)}</b> fails ${fails === 1 ? 'a Death Save' : `${fails} Death Saves`}.`);
      } else if (v.owner) { hurtPet(v.owner, v, -n); C.saveChar(v.owner); }
      else {
        const soaked = Math.min(v.temp, n); // the form's Temporary Hit Points go first
        if (soaked) r.form = { ...r.form, temp: v.temp - soaked };
        if (v.form && !r.form.temp && SHIFTS[r.form.by].zero) { r.form = null; says.push(`<b>${esc(v.name)}</b> is back in its own form.`); }
        r.hp = Math.max(0, v.hp - (n - soaked));
        end = r.hp === 0;
        if (end) r.conc = null;
      }
      if (!v.conc) continue;
      if (end) says.push(`<b>${esc(v.name)}</b> is down and loses concentration on ${esc(v.conc)}.`); else tests.push([r, n, v]);
    }
    draw();
    if (says.length) toast(says.join('<br>'), back);
    for (const [r, n, v] of tests) {
      const lost = await concentrationLost({ who: v.name, spell: v.conc, damage: n, bonus: v.ch ? v.d.saves.Constitution.bonus : v.e ? monsterSaves(v.e.html).Constitution || 0 : 0,
        advantage: !!v.d?.feats.some((f) => f.e?.name === 'War Caster') });
      if (lost) setConc(r, null);
    }
    if (!tests.length) return;
    fresh();
    if (main.querySelector('.combat')) draw();
  }
  async function hurtGroup() {
    const g = ui.group;
    const parts = groupParts().filter((p) => p.n);
    const list = s.rows.filter((r) => ['full', 'half', 'ask'].includes(g.who[r.uid])).map((r) => [r, look(r)]).filter(([, v]) => canHit(v));
    if (!parts.length) { main.querySelector('[data-g=n]')?.focus(); return; }
    if (!list.length) { toast('Choose who is hit.'); return; }
    const hits = list.map(([r, v]) => {
      const how = g.who[r.uid];
      const affs = groupParts().map((p, i) => [p, v.far ? '' : affOf(r, v, i)]).filter(([p]) => p.n).map(([, a]) => a);
      const halved = v.far && how === 'half' ? halve(parts) : parts;
      return [r, damageOf(parts, { half: how === 'half', affs }), v.far ? { parts: halved, ...(how === 'ask' ? { save: g.save, dc: g.dc, pass: g.pass } : {}) } : null, v];
    });
    Object.assign(g, { parts: [{ n: '', type: '' }], ...NOBODY() });
    await hurt(hits, hits.map(([, x, more, v]) => `<b>${esc(v.name)}</b> ${x}${more ? ' (sent)' : ''}`).join(', '));
  }
  function setConc(r, conc) {
    const ch = r.char && C.getChar(r.char);
    if (ch) { ch.conc = conc; C.saveChar(ch); } else { const now = load(); const x = now.rows.find((y) => y.uid === r.uid); if (x) { x.conc = conc; save(now); r.conc = conc; } }
  }
  async function act(t) {
    let r = rowOf(t.dataset.uid);
    if (!r) return;
    const what = t.dataset.do;
    const later = () => { fresh(); r = rowOf(t.dataset.uid); return !!r; }; // after a dialog
    const v = look(r);
    const n = Number(ui.amount);
    if (what === 'send') { await sendDialog({ ...v, id: r.remote }); return; }
    if (['hurt', 'heal', 'temp'].includes(what)) {
      if (!(n > 0)) { main.querySelector('[data-amount]')?.focus(); return; }
      ui.amount = '';
      if (what === 'hurt') {
        const aff = v.far ? '' : affinity(v.e && statsOf(v.e), ui.type);
        const x = damageTaken(n, { aff });
        await hurt([[r, x]], aff ? `<b>${esc(v.name)}</b> takes <b>${x}</b>: ${{ resist: 'Resistance', immune: 'Immunity', weak: 'Vulnerability' }[aff]} to ${ui.type}.` : '');
        return;
      }
      if (v.far) { const key = tell(r, { kind: what, n }); toast(`Sent to ${esc(v.user)}: ${n} ${what === 'heal' ? 'Hit Points back' : 'Temporary Hit Points'}.`, () => { takeBack(key); refresh(); }); }
      else if (what === 'temp') v.ch.hp.temp = Math.max(v.ch.hp.temp || 0, n);
      else if (v.ch) C.heal(v.ch, v.d, n);
      else if (v.owner) { hurtPet(v.owner, v, n); C.saveChar(v.owner); }
      else r.hp = v.max ? Math.max(v.hp, Math.min(v.max, v.hp + n)) : v.hp + n;
      if (v.ch) C.saveChar(v.ch);
    } else if (what === 'cond') {
      const key = setConds(r, toggled(v.conds, t.dataset.v));
      if (key) toast(`Sent to ${esc(v.user)}: ${v.conds.includes(t.dataset.v) ? 'no longer ' : ''}${esc(t.dataset.v)}.`, () => { takeBack(key); refresh(); });
    } else if (what === 'use' || what === 'lair') useAct(r, t);
    else if (what === 'endconc') { setConc(r, null); }
    else if (what === 'conc') {
      const got = (await ask({ title: 'Concentrating on', ok: 'Save', fields: [{ name: 'name', label: 'Spell' }] }))?.name.trim();
      if (!got || !later()) return;
      setConc(r, { name: got });
    } else if (what === 'track') {
      const got = Number((await ask({ title: `Hit Points of ${v.name}`, ok: 'Save', fields: [{ name: 'hp', label: 'Hit Points', type: 'number', min: 1, max: 9999 }] }))?.hp);
      if (!(got > 0) || !later()) return;
      r.hp = got; r.max = got;
    } else if (what === 'shift') {
      const got = await pickShift(v.name, v.own.cr_num, Object.keys(SHIFTS).filter((k) => !SHIFTS[k].self));
      if (!got || !later()) return;
      const back = undo(['rows']);
      const same = r.form?.by === got.by && SHIFTS[got.by].again;
      r.form = { id: got.e.id, by: got.by, temp: same ? r.form.temp : got.e.hp };
      toast(`<b>${esc(v.name)}</b> is now a <b>${esc(got.e.name)}</b>.`, back);
    } else if (what === 'unshift') r.form = null;
    else if (what === 'hide') r.hid = !r.hid;
    draw();
  }
  main.onclick = async (ev) => {
    rememberSection(ev);
    const t = ev.target.closest('button');
    if (!t || t.type === 'submit') return;
    fresh();
    if (t.dataset.hit || t.dataset.dmg || t.dataset.msave) { if (rollFrom(s, t)) again(); return; } // rolls change nothing here
    dropUndo();
    if (t.dataset.do) { await act(t); return; }
    const g = ui.group;
    if (t.dataset.hitwho) {
      const uid = t.dataset.hitwho;
      if (g.who[uid] === t.dataset.v) delete g.who[uid]; else g.who[uid] = t.dataset.v;
      delete g.rolled[uid];
      again();
      return;
    }
    if (t.id === 'hitall') { await hurtGroup(); return; }
    if (t.id === 'hitnone') { Object.assign(g, { parts: [{ n: '', type: '' }], save: '', dc: '', ...NOBODY() }); again(); return; }
    if (t.id === 'addpart') { g.parts.push({ n: '', type: '' }); again(); return; }
    if (t.dataset.act === 'rmpart') { g.parts.splice(Number(t.dataset.v), 1); g.aff = {}; again(); return; }
    if (t.id === 'rollsaves') {
      if (!(Number(g.dc) > 0)) { main.querySelector('[data-g=dc]')?.focus(); return; }
      const picked = s.rows.filter((r) => g.who[r.uid] && g.who[r.uid] !== 'ask').map((r) => [r, look(r)]).filter(([, v]) => v.e && !v.far);
      if (!picked.length) { toast('Choose the creatures in the area.'); return; }
      for (const [r, v] of picked) {
        const x = rollSave(monsterSaves(v.e.html)[g.save] || 0, g.save, v.conds);
        g.who[r.uid] = x.auto || x.total < Number(g.dc) ? 'full' : g.pass;
        g.rolled[r.uid] = x.how;
      }
      again();
      return;
    }
    if (t.dataset.takeback) { takeBack(t.dataset.takeback); draw(); return; }
    const m = s.enc.find((x) => x.id === (t.dataset.inc || t.dataset.dec));
    if (t.dataset.open) { ui.open = ui.open === Number(t.dataset.open) ? null : Number(t.dataset.open); ui.amount = ui.type = ''; }
    else if (t.dataset.inc) m.n += 1;
    else if (t.dataset.dec) { m.n -= 1; if (m.n < 1) s.enc = s.enc.filter((x) => x !== m); }
    else if (t.dataset.add) {
      const have = s.enc.find((x) => x.id === t.dataset.add);
      if (have) have.n += 1; else s.enc.push({ id: t.dataset.add, n: 1 });
    } else if (t.dataset.pc) s.party.pcs = s.party.pcs.includes(t.dataset.pc) ? s.party.pcs.filter((x) => x !== t.dataset.pc) : s.party.pcs.concat(t.dataset.pc);
    else if (t.dataset.join) {
      const p = pcs().find((x) => x.id === t.dataset.join);
      if (!p) return;
      join(s, p);
    } else if (t.dataset.pet) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.of));
      const v = r && look(r);
      const p = (v?.d || v)?.pets.find((x) => x.id === t.dataset.pet);
      if (!p) return;
      s.rows.push({ uid: s.next++, name: p.name, init: p.solo ? rollInit(p.e?.init ?? p.init ?? 0) : r.init, pet: { char: r.char || r.remote, id: p.id }, ...(p.solo ? {} : { follows: r.uid }) });
    } else if (t.dataset.rm) {
      const uid = Number(t.dataset.rm);
      const back = undo(['rows', 'turn', 'round'], sheets());
      const name = look(s.rows.find((r) => r.uid === uid)).name;
      if (uid === s.turn) { if (s.rows.length > 1) step(); else { s.turn = null; s.round = 1; } } // the turn passes on
      s.rows = s.rows.filter((r) => r.uid !== uid);
      toast(`Removed <b>${esc(name)}</b>.`, back);
    } else if (t.id === 'encclear') { const back = undo(['enc', 'name']); s.enc = []; s.name = ''; toast('Encounter cleared.', back); }
    else if (t.id === 'encsave') {
      const name = (await ask({ title: 'Save this encounter', text: 'An encounter with the same name is replaced.', ok: 'Save', fields: [{ name: 'name', label: 'Name', value: s.name }] }))?.name.trim();
      if (!name) return;
      fresh();
      const old = Object.values(encounters.all()).find((x) => x.name === name);
      encounters.save({ id: old?.id || newId(), name, enc: s.enc, party: s.party });
      s.name = name;
      toast(`Saved <b>${esc(name)}</b>.`);
    } else if (t.dataset.load) {
      const x = encounters.get(t.dataset.load);
      if (!x) return;
      const back = undo(['enc', 'party', 'name']);
      Object.assign(s, { enc: structuredClone(x.enc || []), party: { ...s.party, ...x.party }, name: x.name });
      toast(`Loaded <b>${esc(x.name)}</b>.`, back);
    } else if (t.dataset.act === 'encrm') {
      const x = encounters.get(t.dataset.v);
      if (!x) return;
      encounters.remove(x.id);
      toast(`Deleted <b>${esc(x.name)}</b>.`, () => { encounters.save(x); refresh(); });
    } else if (t.id === 'initclear') { const back = undo(['rows', 'turn', 'round']); s.rows = []; s.turn = null; s.round = 1; Object.assign(ui.group, NOBODY()); toast('Initiative cleared.', back); }
    else if (t.id === 'toinit') {
      joinMonsters(s);
      draw();
      window.scrollTo(0, 0);
      main.scrollTop = 0;
      return;
    } else if (t.id === 'next') {
      const sent = [];
      const back = undo(['rows', 'turn', 'round'], sheets(), sent);
      const says = step(sent);
      const r = s.rows.find((x) => x.uid === s.turn);
      ui.open = r.id || r.pet ? r.uid : null; // show attacks on its turn
      draw();
      if (says.length) toast(says.join('<br>'), back);
      main.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
      return;
    } else return;
    draw();
  };
  main.oninput = (ev) => { // only the hits redraw, so the box keeps focus
    if ('amount' in ev.target.dataset) ui.amount = ev.target.value;
    if (ev.target.dataset.g === 'n') ui.group.parts[ev.target.dataset.i].n = ev.target.value;
    if (ev.target.dataset.g === 'dc') ui.group.dc = ev.target.value;
    if (!ev.target.dataset.mq) return;
    ui.q = ev.target.value;
    main.querySelector('#mhits').innerHTML = monsterHits();
  };
  main.onchange = (ev) => {
    const t = ev.target;
    fresh();
    if ('livecheck' in t.dataset) { s.live = t.checked; save(s); return; }
    if ('rollhp' in t.dataset) { s.rollHp = t.checked; save(s); return; }
    if ('dtype' in t.dataset) { ui.type = t.value; return; }
    if (t.dataset.aff) { ui.group.aff[t.dataset.aff] = t.value; return; }
    if (t.dataset.g) {
      if (t.tagName !== 'SELECT') return; // numbers are kept as they're typed
      if (t.dataset.g === 'type') { ui.group.parts[t.dataset.i].type = t.value; ui.group.aff = {}; } else ui.group[t.dataset.g] = t.value;
      again();
      return;
    }
    if (t.dataset.ends) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.uid));
      if (!r || t.value === 'keep') return;
      const { [t.dataset.ends]: was, ...rest } = r.ends || {};
      const [at, who] = t.value.split('|');
      r.ends = at ? { ...rest, [t.dataset.ends]: ending(at, Number(who), s.turn) } : rest;
      draw();
      return;
    }
    // no full redraw: it would swallow the tap that ended the typing
    if (t.dataset.p) {
      t.value = s.party[t.dataset.p] = Math.max(1, Math.min(t.dataset.p === 'level' ? 20 : 12, Number(t.value) || 1));
      patch(main, view());
    } else if (t.dataset.u) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.u));
      if (!r) return;
      if (t.dataset.f === 'hp') {
        const v = look(r);
        const hp = Math.max(0, Number(t.value) || 0);
        if (v.ch) { v.ch.hp.cur = Math.min(v.max, hp); if (hp > 0) v.ch.death = { s: 0, f: 0 }; C.saveChar(v.ch); t.value = v.ch.hp.cur; } else if (v.owner) { hurtPet(v.owner, v, hp - v.hp); C.saveChar(v.owner); t.value = Math.min(v.max, hp); } else r.hp = hp;
        t.closest('.row').classList.toggle('down', hp <= 0);
      } else { // move the row to its new place in the order
        r.init = Number(t.value) || 0;
        delete r.heard;
        delete r.follows; // with its own number, a companion gets its own turn
        const order = ordered(s.rows);
        const group = order.filter((x) => x === r || x.follows === r.uid); // companions move with it
        const next = order[order.indexOf(group.at(-1)) + 1];
        const wrap = (x) => main.querySelector(`[data-open="${x.uid}"]`).closest('.cwrap');
        if (next) wrap(next).before(...group.map(wrap)); else [...main.querySelectorAll('.cwrap')].at(-1).after(...group.map(wrap));
        for (const x of group.slice(1)) { x.init = r.init; wrap(x).querySelector('[data-f=init]').value = r.init; }
      }
    } else return;
    dropUndo();
    save(s);
    tellFight(main);
  };
  main.onsubmit = (ev) => {
    ev.preventDefault();
    fresh();
    const name = main.querySelector('#rname').value.trim();
    if (name) s.rows.push({ uid: s.next++, name, init: Number(main.querySelector('#rinit').value) || 0, hp: null });
    draw();
    main.querySelector('#rname').focus({ preventScroll: true });
  };
  draw();
  return 'Combat';
}
