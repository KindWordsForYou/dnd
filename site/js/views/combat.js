import { store, readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { budgets, difficulty, rollInit } from '../encounter.js';

// { party: {size, level}, enc: [{id, n}], rows: [{uid, name, init, hp, id?}], turn: uid|null, round }
const KEY = 'dnd.combat';
const load = () => ({ party: { size: 4, level: 1 }, enc: [], rows: [], turn: null, round: 1, next: 1, ...readJSON(KEY, {}) });
const save = (s) => writeJSON(KEY, s);
const byInit = (a, b) => b.init - a.init || a.name.localeCompare(b.name);

export function addToEncounter(id) {
  const s = load();
  const m = s.enc.find((x) => x.id === id);
  if (m) m.n += 1; else s.enc.push({ id, n: 1 });
  save(s);
  return (m || s.enc[s.enc.length - 1]).n;
}

// A character sheet's "+ Initiative": one row with its rolled initiative and current Hit Points.
export function addCombatant(name, init, hp) {
  const s = load();
  s.rows.push({ uid: s.next++, name, init, hp });
  save(s);
}

function encounterHtml(s) {
  const b = budgets(s.party.size, s.party.level);
  const mons = s.enc.map((x) => ({ ...x, e: store.byId.get(x.id) })).filter((x) => x.e);
  const xp = mons.reduce((t, x) => t + x.e.xp * x.n, 0);
  const d = difficulty(xp, b);
  return `<h2>Encounter</h2>
    <div class="tools"><label>Characters <input type="number" min="1" max="12" data-p="size" value="${s.party.size}"></label>
    <label>Level <input type="number" min="1" max="20" data-p="level" value="${s.party.level}"></label></div>
    <p class="metaline">XP budget: Low ${b.low.toLocaleString()} · Moderate ${b.moderate.toLocaleString()} · High ${b.high.toLocaleString()}</p>
    ${mons.length ? mons.map((x) => `<div class="row"><a href="#/e/${esc(x.id)}"><div class="name">${esc(x.e.name)}</div>
      <div class="sub">CR ${esc(x.e.cr)} · ${(x.e.xp * x.n).toLocaleString()} XP</div></a>
      <button class="btn" data-dec="${esc(x.id)}" aria-label="One fewer">−</button><span class="n">${x.n}</span>
      <button class="btn" data-inc="${esc(x.id)}" aria-label="One more">+</button></div>`).join('')
    : '<p class="empty">Add monsters from their pages (<a href="#/list/monster">Monsters</a>, "+ Encounter").</p>'}
    ${mons.length ? `<p><b>${xp.toLocaleString()} XP</b>${d ? ` · ${d}` : ''}</p>
      <div class="actions"><button type="button" class="btn" id="toinit">Roll initiative for these</button>
      <button type="button" class="btn" id="encclear">Clear encounter</button></div>` : ''}`;
}

function initHtml(s) {
  const rows = [...s.rows].sort(byInit);
  return `<h2>Initiative${rows.length ? ` · Round ${s.round}` : ''}</h2>
    <form class="tools" id="addrow"><input id="rname" placeholder="Name" required><input id="rinit" type="number" placeholder="Init" required>
    <button type="submit">Add</button></form>
    ${rows.map((r) => `<div class="row init${r.uid === s.turn ? ' cur' : ''}">
      <input type="number" data-u="${r.uid}" data-f="init" value="${r.init}" aria-label="Initiative">
      <div class="name">${r.id ? `<a href="#/e/${esc(r.id)}">${esc(r.name)}</a>` : esc(r.name)}</div>
      ${r.hp == null ? '' : `<label>HP <input type="number" data-u="${r.uid}" data-f="hp" value="${r.hp}"></label>`}
      <button class="rm" data-rm="${r.uid}" aria-label="Remove">✕</button></div>`).join('')}
    ${rows.length ? `<div class="actions"><button type="button" class="btn" id="next">Next turn</button>
      <button type="button" class="btn" id="initclear">Clear</button></div>` : ''}`;
}

export function renderCombat(main) {
  const s = load();
  const draw = () => {
    save(s);
    main.innerHTML = `<div class="combat">${encounterHtml(s)}${initHtml(s)}</div>`;
  };
  main.onclick = (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    const m = s.enc.find((x) => x.id === (t.dataset.inc || t.dataset.dec));
    if (t.dataset.inc) m.n += 1;
    else if (t.dataset.dec) { m.n -= 1; if (m.n < 1) s.enc = s.enc.filter((x) => x !== m); }
    else if (t.dataset.rm) s.rows = s.rows.filter((r) => r.uid !== Number(t.dataset.rm));
    else if (t.id === 'encclear') s.enc = [];
    else if (t.id === 'initclear') { s.rows = []; s.turn = null; s.round = 1; }
    else if (t.id === 'toinit') {
      for (const x of s.enc) {
        const e = store.byId.get(x.id);
        if (!e) continue;
        for (let i = 1; i <= x.n; i++) {
          s.rows.push({ uid: s.next++, name: x.n > 1 ? `${e.name} ${i}` : e.name, init: rollInit(e.init), hp: e.hp, id: e.id });
        }
      }
    } else if (t.id === 'next') {
      const rows = [...s.rows].sort(byInit);
      const i = rows.findIndex((r) => r.uid === s.turn);
      if (i === rows.length - 1) s.round += 1;
      s.turn = rows[(i + 1) % rows.length].uid;
    } else return;
    draw();
  };
  main.onchange = (ev) => {
    const t = ev.target;
    if (t.dataset.p) s.party[t.dataset.p] = Math.max(1, Math.min(t.dataset.p === 'level' ? 20 : 12, Number(t.value) || 1));
    else if (t.dataset.u) {
      const r = s.rows.find((x) => x.uid === Number(t.dataset.u));
      if (r) r[t.dataset.f] = Number(t.value) || 0;
    } else return;
    draw();
  };
  main.onsubmit = (ev) => {
    ev.preventDefault();
    const name = main.querySelector('#rname').value.trim();
    if (name) s.rows.push({ uid: s.next++, name, init: Number(main.querySelector('#rinit').value) || 0, hp: null });
    draw();
  };
  draw();
  return 'Combat';
}
