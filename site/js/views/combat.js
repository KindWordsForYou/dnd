import { store, readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { budgets, budgetsFor, difficulty, rollInit } from '../encounter.js';
import { ABILITIES, signed } from '../rules.js';
import { monsterActions, monsterSaves, endsConcentration, rollNotes } from '../play.js';
import * as C from '../character.js';
import { encounters, newId } from '../journal.js';
import { party, isDM, roster, liveCombat, publicCombat, put } from '../party.js';
import { all, get, byName, ab, ranked, redraw, patch, icon, toast, dropUndo, ask, details, section, rememberSection, removeBtn } from './charui.js';
import { rollCheck, rollDamage, conditionChips, conditionLinks, toggled, concentrationLost } from './playui.js';

// { party: {size, level, pcs: [character ids]}, enc: [{id, n}], name, rows, turn: uid|null, round, live }
// rows: {uid, name, init} and one of
//   char: a character on this device; its Hit Points, conditions and concentration are the sheet's own
//   remote: a character another player shares with the party; shown, not changed
//   neither: {hp, max, conds, conc: {name}, id: monster entry}
//   hid: not shown to the players
const KEY = 'dnd.combat';
const load = () => {
  const s = { enc: [], rows: [], turn: null, round: 1, next: 1, name: '', live: false, ...readJSON(KEY, {}) };
  s.party = { size: 4, level: 1, pcs: [], ...s.party };
  return s;
};
function save(s) {
  writeJSON(KEY, s);
  if (!isDM()) return;
  put('combat', s.live && s.rows.length ? publicCombat(s, [...s.rows].sort(byInit).map((r) => { const v = look(r); return { ...r, name: v.name, hp: v.hp, conds: v.conds, pc: r.char || r.remote }; })) : null);
}
const byInit = (a, b) => b.init - a.init || a.name.localeCompare(b.name);
const ui = { q: '', open: null, amount: '' }; // monster search, opened row and typed amount, kept while the app stays open

// What a row shows, wherever it is kept
function look(r) {
  const ch = r.char && C.getChar(r.char);
  if (ch) {
    const d = C.derive(ch, get);
    return { name: ch.name, hp: ch.hp.cur ?? d.hpMax, max: d.hpMax, temp: ch.hp.temp || 0, ac: d.ac, conds: ch.conds, conc: ch.conc?.name || '', death: ch.death, ch, d };
  }
  const far = r.remote && roster().find((x) => x.id === r.remote);
  if (far) return { ...far, far: true };
  const e = r.id ? get(r.id) : null;
  return { name: r.name, hp: r.hp ?? null, max: r.max ?? e?.hp ?? null, temp: 0, ac: e?.ac ?? null, conds: r.conds || [], conc: r.conc?.name || '', e };
}

export function addToEncounter(id) {
  const s = load();
  const m = s.enc.find((x) => x.id === id);
  if (m) m.n += 1; else s.enc.push({ id, n: 1 });
  save(s);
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
      <button type="button" class="btn" id="encsave">Save</button><button type="button" class="btn" id="encclear">Clear</button></div>` : ''}
    ${saved.length ? section('combat/saved', 'Saved encounters', String(saved.length), saved.map((x) => `<div class="line"><span><b>${esc(x.name)}</b> <span class="dim">${esc((x.enc || []).map((m) => `${m.n} × ${get(m.id)?.name || 'missing'}`).join(', '))}</span></span>
      <button type="button" class="chip" data-load="${esc(x.id)}">Load</button>${removeBtn('encrm', x.id, x.name)}</div>`).join(''), !mons.length) : ''}`;
}

const dmgText = (p) => `${p.dice} ${p.type}`;
// A monster's attacks and saves as buttons, and its whole stat block to unfold
function monsterHtml(e) {
  const saves = monsterSaves(e.html);
  const acts = monsterActions(e.html).map((a) => {
    const main = a.parts.filter((p) => !p.only);
    const alt = a.hit == null ? (a.half ? 'half' : 'none') : 'crit';
    const btn = (list) => `<button type="button" class="rb" data-dmg="${esc(list.map((p) => p.dice).join(' + '))}" data-alt="${alt}" data-label="${esc(a.name)} damage">${esc(list.map(dmgText).join(' + '))}</button>`;
    return `<div class="atk"><b>${esc(a.name)}</b>${a.hit != null ? `<button type="button" class="rb" data-hit="${a.hit}" data-label="${esc(a.name)}">${signed(a.hit)}</button>` : ''}
      ${main.length ? btn(main) : ''}${a.save ? `<span class="dim">DC ${a.save.dc} ${a.save.ability} save${a.half ? ', half on a success' : ''}</span>` : ''}
      ${a.parts.filter((p) => p.only).map((p) => `<span class="dim">${btn([p])} ${esc(p.only)}</span>`).join('')}</div>`;
  }).join('');
  return `${acts}${Object.keys(saves).length ? `<div class="msaves"><span class="lbl">Saves</span>${ABILITIES.map((a) => `<button type="button" class="chip" data-msave="${saves[a]}" data-a="${a}">${ab(a)} ${signed(saves[a])}</button>`).join('')}</div>` : ''}
    ${details('Stat block', `<div class="t-monster">${e.html}</div>`)}`;
}

function panelHtml(r, v) {
  const u = `data-uid="${r.uid}"`;
  const hp = v.hp == null ? `<div class="actions"><button type="button" class="chip" data-do="track" ${u}>Track Hit Points</button></div>`
    : `<div class="tools hptools"><input type="number" min="1" inputmode="numeric" placeholder="Amount" data-amount value="${esc(ui.amount)}" aria-label="Amount">
      <button type="button" data-do="hurt" ${u}>Damage</button><button type="button" data-do="heal" ${u}>Heal</button>${v.ch ? `<button type="button" data-do="temp" ${u}>Temp</button>` : ''}</div>`;
  const live = isDM();
  const attacks = v.e?.type === 'monster' ? monsterHtml(v.e) : '';
  return `<div class="cpanel">${v.far ? `<p class="dim">${esc(v.user)} keeps track of this character. ${v.passive ? `Passive Perception ${v.passive}.` : ''}</p>` : `${hp}${attacks}
      ${v.conc ? `<p class="conc">Concentrating on <b>${esc(v.conc)}</b> <button type="button" class="chip" data-do="endconc" ${u}>End</button></p>` : v.ch ? '' : `<div class="actions"><button type="button" class="chip" data-do="conc" ${u}>Concentrating on a spell</button></div>`}
      ${conditionChips(v.conds, `data-do="cond" ${u}`)}`}
    <div class="actions more">${v.ch ? `<a class="btn" href="#/char/${esc(r.char)}">Open sheet</a>` : ''}${live && !r.char && !r.remote ? `<button type="button" class="btn${r.hid ? ' on' : ''}" data-do="hide" aria-pressed="${!!r.hid}" ${u}>Hidden from players</button>` : ''}
      <button type="button" class="btn" data-rm="${r.uid}">Remove</button></div></div>`;
}

function rowHtml(s, r) {
  const v = look(r);
  const open = ui.open === r.uid;
  const down = v.hp != null && v.hp <= 0;
  const notes = [v.ac != null && `AC ${v.ac}`, v.temp && `+${v.temp} temp`, v.conc && `Concentrating: ${esc(v.conc)}`, v.conds.length && `<b>${esc(v.conds.join(', '))}</b>`, v.exh && `Exhaustion ${v.exh}`, r.hid && 'Hidden',
    down && v.death && (v.death.f >= 3 ? 'Dead' : v.death.s >= 3 ? 'Stable' : `Death Saves ${v.death.s} / ${v.death.f}`)].filter(Boolean);
  return `<div class="cwrap${r.uid === s.turn ? ' cur' : ''}"><div class="row init${down ? ' down' : ''}"${r.uid === s.turn ? ' aria-current="true"' : ''}>
      <input type="number" inputmode="numeric" data-u="${r.uid}" data-f="init" value="${r.init}" aria-label="Initiative of ${esc(v.name)}">
      <button type="button" class="who" data-open="${r.uid}" aria-expanded="${open}"><span class="name">${esc(v.name)}</span>${notes.length ? `<span class="sub">${notes.map((x) => `<span>${x}</span>`).join('')}</span>` : ''}</button>
      ${v.hp == null ? '' : v.far ? `<span class="hpof"><b>${v.hp}</b>/${v.max}</span>` : `<label class="hpof"><input type="number" inputmode="numeric" data-u="${r.uid}" data-f="hp" value="${v.hp}" aria-label="Hit Points of ${esc(v.name)}">${v.max ? `/${v.max}` : ''}</label>`}</div>
    ${open ? panelHtml(r, v) : ''}</div>`;
}

function initHtml(s, rows) {
  const free = pcs().filter((p) => !s.rows.some((r) => r.char === p.id || r.remote === p.id));
  return `<h2>Initiative</h2>
    ${isDM() ? `<label class="chk live"><input type="checkbox" data-livecheck${s.live ? ' checked' : ''}> Show the turn order to the party</label>` : ''}
    ${rows.map((r) => rowHtml(s, r)).join('')}
    ${rows.length ? '<p class="hint">Tap a name for damage, conditions and attacks.</p>' : '<p class="hint">Add everyone in the fight.</p>'}
    <form class="tools" id="addrow"><input id="rname" placeholder="Name" aria-label="Name" autocomplete="off" required><input id="rinit" type="number" inputmode="numeric" placeholder="Roll" aria-label="Initiative" required>
    <button type="submit">Add</button></form>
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
  const view = () => {
    const rows = [...s.rows].sort(byInit);
    const cur = rows.find((r) => r.uid === s.turn);
    const live = party() && !isDM() ? liveCombat() : null;
    const foot = rows.length ? `<div class="foot"><button type="button" class="btn primary" id="next">${cur ? 'Next turn' : 'Start combat'}</button><span role="status">${cur ? `Round ${s.round}: <b>${esc(look(cur).name)}</b>` : ''}</span></div>` : '';
    // a running fight comes first; before that the encounter does
    const own = rows.length ? initHtml(s, rows) + encounterHtml(s) : encounterHtml(s) + initHtml(s, rows);
    if (live) return `<div class="combat char">${liveHtml(live)}${section('combat/own', 'Your own tracker', '', own + foot.replace('class="foot"', 'class="actions"'), false)}</div>`;
    return `<div class="combat char">${own}${foot}</div>`;
  };
  const draw = () => { save(s); redraw(main, view()); };
  const refresh = () => window.dispatchEvent(new CustomEvent('dnd-refresh'));
  // Puts back these parts of the state as they are now, and a character's sheet
  const undo = (keys, ch) => {
    const was = JSON.stringify(Object.fromEntries(keys.map((k) => [k, s[k]])));
    const sheet = ch && JSON.stringify(ch);
    return () => {
      const now = load();
      Object.assign(now, JSON.parse(was));
      if (sheet) C.saveChar(JSON.parse(sheet));
      save(now);
      refresh();
    };
  };
  const step = () => {
    const rows = [...s.rows].sort(byInit);
    const i = rows.findIndex((r) => r.uid === s.turn);
    if (i >= 0 && i === rows.length - 1) s.round += 1;
    s.turn = rows[(i + 1) % rows.length].uid;
  };
  // Damage to a row, then the save for a spell it was concentrating on
  async function hurt(r, n) {
    const v = look(r);
    const back = undo(['rows'], v.ch);
    let end = false;
    if (v.ch) {
      const { fails } = C.damage(v.ch, v.d, n);
      end = v.ch.hp.cur === 0;
      if (end) v.ch.conc = null;
      C.saveChar(v.ch);
      if (fails) toast(`<b>${esc(v.name)}</b> fails ${fails === 1 ? 'a Death Save' : `${fails} Death Saves`}.`, back);
    } else {
      r.hp = Math.max(0, v.hp - n);
      end = r.hp === 0;
      if (end) r.conc = null;
    }
    draw();
    if (!v.conc) return;
    if (end) { toast(`<b>${esc(v.name)}</b> is down and loses concentration on ${esc(v.conc)}.`, back); return; }
    const lost = await concentrationLost({ who: v.name, spell: v.conc, damage: n, bonus: v.ch ? v.d.saves.Constitution.bonus : v.e ? monsterSaves(v.e.html).Constitution || 0 : 0,
      advantage: !!v.d?.feats.some((f) => f.e?.name === 'War Caster') });
    if (lost) setConc(r, null);
    Object.assign(s, load());
    if (main.querySelector('.combat')) draw();
  }
  function setConc(r, conc) {
    const ch = r.char && C.getChar(r.char);
    if (ch) { ch.conc = conc; C.saveChar(ch); } else { const now = load(); const x = now.rows.find((y) => y.uid === r.uid); if (x) { x.conc = conc; save(now); r.conc = conc; } }
  }
  async function act(t) {
    const r = s.rows.find((x) => x.uid === Number(t.dataset.uid));
    if (!r) return;
    const what = t.dataset.do;
    const v = look(r);
    const n = Number(ui.amount);
    if (['hurt', 'heal', 'temp'].includes(what)) {
      if (!(n > 0)) { main.querySelector('[data-amount]')?.focus(); return; }
      ui.amount = '';
      if (what === 'hurt') { await hurt(r, n); return; }
      if (what === 'temp') v.ch.hp.temp = Math.max(v.ch.hp.temp || 0, n);
      else if (v.ch) C.heal(v.ch, v.d, n);
      else r.hp = v.max ? Math.max(v.hp, Math.min(v.max, v.hp + n)) : v.hp + n;
      if (v.ch) C.saveChar(v.ch);
    } else if (what === 'cond') {
      const conds = toggled(v.conds, t.dataset.v);
      const end = v.conc && endsConcentration(conds);
      if (v.ch) { v.ch.conds = conds; if (end) v.ch.conc = null; C.saveChar(v.ch); } else { r.conds = conds; if (end) r.conc = null; }
      if (end) toast(`<b>${esc(v.name)}</b> loses concentration on ${esc(v.conc)}.`);
    } else if (what === 'endconc') { setConc(r, null); }
    else if (what === 'conc') {
      const got = (await ask({ title: 'Concentrating on', ok: 'Save', fields: [{ name: 'name', label: 'Spell' }] }))?.name.trim();
      if (!got) return;
      setConc(r, { name: got });
    } else if (what === 'track') {
      const got = Number((await ask({ title: `Hit Points of ${v.name}`, ok: 'Save', fields: [{ name: 'hp', label: 'Hit Points', type: 'number', min: 1, max: 9999 }] }))?.hp);
      if (!(got > 0)) return;
      r.hp = got; r.max = got;
    } else if (what === 'hide') r.hid = !r.hid;
    draw();
  }
  main.onclick = async (ev) => {
    rememberSection(ev);
    const t = ev.target.closest('button');
    if (!t || t.type === 'submit') return;
    if (t.dataset.hit || t.dataset.dmg || t.dataset.msave) { // rolls change nothing here
      const r = s.rows.find((x) => x.uid === ui.open);
      const v = look(r);
      if (t.dataset.dmg) rollDamage(`${v.name}: ${t.dataset.label}`, t.dataset.dmg, t.dataset.alt);
      else if (t.dataset.hit) rollCheck(`${v.name}: ${t.dataset.label}`, Number(t.dataset.hit), rollNotes(v.conds, 'attack'));
      else rollCheck(`${v.name}: ${t.dataset.a} save`, Number(t.dataset.msave), rollNotes(v.conds, 'save', t.dataset.a));
      return;
    }
    dropUndo();
    if (t.dataset.do) { await act(t); return; }
    const m = s.enc.find((x) => x.id === (t.dataset.inc || t.dataset.dec));
    if (t.dataset.open) { ui.open = ui.open === Number(t.dataset.open) ? null : Number(t.dataset.open); ui.amount = ''; }
    else if (t.dataset.inc) m.n += 1;
    else if (t.dataset.dec) { m.n -= 1; if (m.n < 1) s.enc = s.enc.filter((x) => x !== m); }
    else if (t.dataset.add) {
      const have = s.enc.find((x) => x.id === t.dataset.add);
      if (have) have.n += 1; else s.enc.push({ id: t.dataset.add, n: 1 });
    } else if (t.dataset.pc) s.party.pcs = s.party.pcs.includes(t.dataset.pc) ? s.party.pcs.filter((x) => x !== t.dataset.pc) : s.party.pcs.concat(t.dataset.pc);
    else if (t.dataset.join) {
      const p = pcs().find((x) => x.id === t.dataset.join);
      if (!p) return;
      const init = p.far ? p.far.rolled ?? rollInit(p.far.init) : rollInit(C.derive(C.getChar(p.id), get).init);
      s.rows.push({ uid: s.next++, name: p.name, init, [p.far ? 'remote' : 'char']: p.id });
    } else if (t.dataset.rm) {
      const uid = Number(t.dataset.rm);
      const back = undo(['rows', 'turn', 'round']);
      const name = look(s.rows.find((r) => r.uid === uid)).name;
      if (uid === s.turn) { if (s.rows.length > 1) step(); else { s.turn = null; s.round = 1; } } // the turn passes on
      s.rows = s.rows.filter((r) => r.uid !== uid);
      toast(`Removed <b>${esc(name)}</b>.`, back);
    } else if (t.id === 'encclear') { const back = undo(['enc', 'name']); s.enc = []; s.name = ''; toast('Encounter cleared.', back); }
    else if (t.id === 'encsave') {
      const name = (await ask({ title: 'Save this encounter', text: 'An encounter with the same name is replaced.', ok: 'Save', fields: [{ name: 'name', label: 'Name', value: s.name }] }))?.name.trim();
      if (!name) return;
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
    } else if (t.id === 'initclear') { const back = undo(['rows', 'turn', 'round']); s.rows = []; s.turn = null; s.round = 1; toast('Initiative cleared.', back); }
    else if (t.id === 'toinit') {
      for (const x of s.enc) {
        const e = store.byId.get(x.id);
        if (!e) continue;
        const have = s.rows.filter((r) => r.id === x.id).length; // reinforcements get the next numbers
        for (let i = have + 1; i <= have + x.n; i++) {
          s.rows.push({ uid: s.next++, name: have + x.n > 1 ? `${e.name} ${i}` : e.name, init: rollInit(e.init), hp: e.hp, max: e.hp, id: e.id });
        }
      }
      draw();
      window.scrollTo(0, 0);
      return;
    } else if (t.id === 'next') {
      step();
      const r = s.rows.find((x) => x.uid === s.turn);
      ui.open = r.id ? r.uid : null; // a monster's attacks are ready on its turn
      draw();
      main.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
      return;
    } else return;
    draw();
  };
  main.oninput = (ev) => { // only the hits redraw, so the box keeps focus
    if ('amount' in ev.target.dataset) ui.amount = ev.target.value;
    if (!ev.target.dataset.mq) return;
    ui.q = ev.target.value;
    main.querySelector('#mhits').innerHTML = monsterHits();
  };
  main.onchange = (ev) => {
    const t = ev.target;
    if ('livecheck' in t.dataset) { s.live = t.checked; save(s); return; }
    // no full redraw: it would swallow the tap that ended the typing
    if (t.dataset.p) {
      t.value = s.party[t.dataset.p] = Math.max(1, Math.min(t.dataset.p === 'level' ? 20 : 12, Number(t.value) || 1));
      patch(main, view());
    } else if (t.dataset.u) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.u));
      if (!r) return;
      const el = t.closest('.cwrap');
      if (t.dataset.f === 'hp') {
        const v = look(r);
        const hp = Math.max(0, Number(t.value) || 0);
        if (v.ch) { v.ch.hp.cur = Math.min(v.max, hp); if (hp > 0) v.ch.death = { s: 0, f: 0 }; C.saveChar(v.ch); t.value = v.ch.hp.cur; } else r.hp = hp;
        el.querySelector('.row').classList.toggle('down', hp <= 0);
      } else { // move the row to its new place in the order
        r.init = Number(t.value) || 0;
        const order = [...s.rows].sort(byInit);
        const next = order[order.indexOf(r) + 1];
        if (next) main.querySelector(`[data-open="${next.uid}"]`).closest('.cwrap').before(el);
        else [...main.querySelectorAll('.cwrap')].at(-1).after(el);
      }
    } else return;
    dropUndo();
    save(s);
  };
  main.onsubmit = (ev) => {
    ev.preventDefault();
    const name = main.querySelector('#rname').value.trim();
    if (name) s.rows.push({ uid: s.next++, name, init: Number(main.querySelector('#rinit').value) || 0, hp: null });
    draw();
    main.querySelector('#rname').focus({ preventScroll: true });
  };
  draw();
  return 'Combat';
}
