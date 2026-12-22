import { store, readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { budgets, difficulty, rollInit } from '../encounter.js';
import * as C from '../character.js';
import { all, get, byName, ranked, redraw, patch, icon, toast, dropUndo } from './charui.js';

// { party: {size, level}, enc: [{id, n}], rows: [{uid, name, init, hp, id?}], turn: uid|null, round }
const KEY = 'dnd.combat';
const load = () => ({ party: { size: 4, level: 1 }, enc: [], rows: [], turn: null, round: 1, next: 1, ...readJSON(KEY, {}) });
const save = (s) => writeJSON(KEY, s);
const byInit = (a, b) => b.init - a.init || a.name.localeCompare(b.name);
let monsterQ = ''; // text in the monster search, kept while the app stays open

export function addToEncounter(id) {
  const s = load();
  const m = s.enc.find((x) => x.id === id);
  if (m) m.n += 1; else s.enc.push({ id, n: 1 });
  save(s);
  return (m || s.enc[s.enc.length - 1]).n;
}

// A character sheet's "Roll initiative": one row with its rolled initiative and current Hit Points.
export function addCombatant(name, init, hp) {
  const s = load();
  s.rows.push({ uid: s.next++, name, init, hp });
  save(s);
}

function monsterHits() {
  const q = monsterQ.trim().toLowerCase();
  if (!q) return '';
  return ranked(all('monster'), q).slice(0, 8).map((e) => `<div class="line"><span><a href="#/e/${esc(e.id)}">${esc(e.name)}</a> <span class="dim">CR ${esc(e.cr)}, ${esc(e.xp.toLocaleString())} XP</span></span>
    <button type="button" class="chip" data-add="${esc(e.id)}" aria-label="Add ${esc(e.name)}">Add</button></div>`).join('') || '<p class="empty">No monster matches that name.</p>';
}

function encounterHtml(s) {
  const b = budgets(s.party.size, s.party.level);
  const mons = s.enc.map((x) => ({ ...x, e: store.byId.get(x.id) })).filter((x) => x.e);
  const xp = mons.reduce((t, x) => t + x.e.xp * x.n, 0);
  const d = difficulty(xp, b);
  return `<h2>Encounter</h2>
    <div class="tools"><label>Characters <input type="number" min="1" max="12" inputmode="numeric" data-p="size" value="${s.party.size}"></label>
    <label>Level <input type="number" min="1" max="20" inputmode="numeric" data-p="level" value="${s.party.level}"></label></div>
    <p class="metaline" data-live="budget">XP budget: Low ${b.low.toLocaleString()} · Moderate ${b.moderate.toLocaleString()} · High ${b.high.toLocaleString()}</p>
    <input type="search" class="psearch" placeholder="Add a monster by name" aria-label="Add a monster by name" autocomplete="off" data-mq="1" value="${esc(monsterQ)}">
    <div id="mhits">${monsterHits()}</div>
    ${mons.map((x) => `<div class="row"><a href="#/e/${esc(x.id)}"><div class="name">${esc(x.e.name)}</div>
      <div class="sub">CR ${esc(x.e.cr)} · ${(x.e.xp * x.n).toLocaleString()} XP</div></a>
      <span class="stepper"><button type="button" data-dec="${esc(x.id)}" aria-label="One ${esc(x.e.name)} fewer">${icon('minus')}</button><b>${x.n}</b>
      <button type="button" data-inc="${esc(x.id)}" aria-label="One ${esc(x.e.name)} more">${icon('plus')}</button></span></div>`).join('')}
    ${mons.length ? `<p class="total" data-live="total"><b>${xp.toLocaleString()} XP</b>${d ? `, ${d.toLowerCase()} difficulty` : ''}</p>
      <div class="actions"><button type="button" class="btn${s.rows.length ? '' : ' primary'}" id="toinit">Roll initiative for these</button>
      <button type="button" class="btn" id="encclear">Clear encounter</button></div>` : ''}`;
}

function initHtml(s, rows) {
  const chars = Object.values(C.getChars()).map(C.normalize).filter((ch) => ch.levels.length && !s.rows.some((r) => r.name === ch.name)).sort(byName);
  return `<h2>Initiative</h2>
    ${rows.map((r) => `<div class="row init${r.uid === s.turn ? ' cur' : ''}${r.hp != null && r.hp <= 0 ? ' down' : ''}"${r.uid === s.turn ? ' aria-current="true"' : ''}>
      <input type="number" inputmode="numeric" data-u="${r.uid}" data-f="init" value="${r.init}" aria-label="Initiative of ${esc(r.name)}">
      <div class="name">${r.id ? `<a href="#/e/${esc(r.id)}">${esc(r.name)}</a>` : esc(r.name)}</div>
      ${r.hp == null ? '' : `<label>HP <input type="number" inputmode="numeric" data-u="${r.uid}" data-f="hp" value="${r.hp}" aria-label="Hit Points of ${esc(r.name)}"></label>`}
      <button type="button" class="rm" data-rm="${r.uid}" aria-label="Remove ${esc(r.name)}">${icon('x')}</button></div>`).join('')}
    ${rows.length ? '' : '<p class="hint">Add everyone in the fight, then step through the turns.</p>'}
    <form class="tools" id="addrow"><input id="rname" placeholder="Name" aria-label="Name" autocomplete="off" required><input id="rinit" type="number" inputmode="numeric" placeholder="Roll" aria-label="Initiative" required>
    <button type="submit">Add</button></form>
    ${chars.length ? `<div class="checks">${chars.map((ch) => `<button type="button" class="chip" data-char="${esc(ch.id)}">${icon('plus')}${esc(ch.name)}</button>`).join('')}</div><p class="hint">Rolls initiative for the character and adds it.</p>` : ''}
    ${rows.length ? '<div class="actions"><button type="button" class="btn" id="initclear">Clear initiative</button></div>' : ''}`;
}

export function renderCombat(main) {
  const s = load();
  const view = () => {
    const rows = [...s.rows].sort(byInit);
    const cur = rows.find((r) => r.uid === s.turn);
    // a running fight comes first; before that the encounter does
    return `<div class="combat char">${rows.length ? initHtml(s, rows) + encounterHtml(s) : encounterHtml(s) + initHtml(s, rows)}
      ${rows.length ? `<div class="foot"><button type="button" class="btn primary" id="next">${cur ? 'Next turn' : 'Start with the first turn'}</button><span role="status">${cur ? `Round ${s.round}: <b>${esc(cur.name)}</b>` : ''}</span></div>` : ''}</div>`;
  };
  const draw = () => { save(s); redraw(main, view()); };
  // Puts back these parts of the state as they are now
  const undo = (...keys) => {
    const was = JSON.stringify(Object.fromEntries(keys.map((k) => [k, s[k]])));
    return () => {
      const now = load();
      Object.assign(now, JSON.parse(was));
      save(now);
      window.dispatchEvent(new CustomEvent('dnd-refresh'));
    };
  };
  const step = () => {
    const rows = [...s.rows].sort(byInit);
    const i = rows.findIndex((r) => r.uid === s.turn);
    if (i >= 0 && i === rows.length - 1) s.round += 1;
    s.turn = rows[(i + 1) % rows.length].uid;
  };
  main.onclick = (ev) => {
    const t = ev.target.closest('button');
    if (!t || t.type === 'submit') return;
    dropUndo();
    const m = s.enc.find((x) => x.id === (t.dataset.inc || t.dataset.dec));
    if (t.dataset.inc) m.n += 1;
    else if (t.dataset.dec) { m.n -= 1; if (m.n < 1) s.enc = s.enc.filter((x) => x !== m); }
    else if (t.dataset.add) {
      const have = s.enc.find((x) => x.id === t.dataset.add);
      if (have) have.n += 1; else s.enc.push({ id: t.dataset.add, n: 1 });
    } else if (t.dataset.char) {
      const ch = C.getChar(t.dataset.char);
      const d = C.derive(ch, get);
      s.rows.push({ uid: s.next++, name: ch.name, init: rollInit(d.init), hp: ch.hp.cur ?? d.hpMax });
    } else if (t.dataset.rm) {
      const uid = Number(t.dataset.rm);
      const back = undo('rows', 'turn', 'round');
      const name = s.rows.find((r) => r.uid === uid)?.name;
      if (uid === s.turn) { if (s.rows.length > 1) step(); else { s.turn = null; s.round = 1; } } // the turn passes on
      s.rows = s.rows.filter((r) => r.uid !== uid);
      toast(`Removed <b>${esc(name)}</b>.`, back);
    } else if (t.id === 'encclear') { const back = undo('enc'); s.enc = []; toast('Encounter cleared.', back); }
    else if (t.id === 'initclear') { const back = undo('rows', 'turn', 'round'); s.rows = []; s.turn = null; s.round = 1; toast('Initiative cleared.', back); }
    else if (t.id === 'toinit') {
      for (const x of s.enc) {
        const e = store.byId.get(x.id);
        if (!e) continue;
        const have = s.rows.filter((r) => r.id === x.id).length; // reinforcements get the next numbers
        for (let i = have + 1; i <= have + x.n; i++) {
          s.rows.push({ uid: s.next++, name: have + x.n > 1 ? `${e.name} ${i}` : e.name, init: rollInit(e.init), hp: e.hp, id: e.id });
        }
      }
      draw();
      window.scrollTo(0, 0);
      return;
    } else if (t.id === 'next') {
      step();
      draw();
      main.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
      return;
    } else return;
    draw();
  };
  main.oninput = (ev) => { // only the hits redraw, so the box keeps focus
    if (!ev.target.dataset.mq) return;
    monsterQ = ev.target.value;
    main.querySelector('#mhits').innerHTML = monsterHits();
  };
  main.onchange = (ev) => {
    const t = ev.target;
    // no full redraw: it would swallow the tap that ended the typing
    if (t.dataset.p) {
      t.value = s.party[t.dataset.p] = Math.max(1, Math.min(t.dataset.p === 'level' ? 20 : 12, Number(t.value) || 1));
      patch(main, view());
    } else if (t.dataset.u) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.u));
      if (!r) return;
      r[t.dataset.f] = Number(t.value) || 0;
      const el = t.closest('.row');
      if (t.dataset.f === 'hp') el.classList.toggle('down', r.hp <= 0);
      else { // move the row to its new place in the order
        const next = [...s.rows].sort(byInit)[[...s.rows].sort(byInit).indexOf(r) + 1];
        if (next) main.querySelector(`[data-rm="${next.uid}"]`).closest('.row').before(el);
        else [...main.querySelectorAll('.row.init')].at(-1).after(el);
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
