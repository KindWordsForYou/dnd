import { store, visible } from '../store.js';
import { esc, wrapTables } from '../util.js';
import * as R from '../rules.js';
import * as C from '../character.js';
import { addCombatant } from './combat.js';

const get = (id) => store.byId.get(id);
const byName = (a, b) => a.name.localeCompare(b.name);
// search hits: names starting with the query first
const ranked = (list, q) => list.filter((e) => e.name.toLowerCase().includes(q))
  .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || byName(a, b));
const all = (type) => (store.byType.get(type) || []).filter(visible).sort(byName);
const link = (e, text) => (e ? `<a href="#/e/${esc(e.id)}">${esc(text ?? e.name)}</a>` : esc(text ?? ''));
const ab = (a) => R.ABBR[a];
const TABS = [['sheet', 'Sheet'], ['features', 'Features'], ['spells', 'Spells'], ['gear', 'Gear'], ['notes', 'Notes'], ['setup', 'Setup']];
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

const head = (ch, d) => `<div class="detail-head"><h2 data-live="name">${esc(ch.name)}</h2></div><div class="metaline" data-live="sum">${esc(summary(ch, d))}</div>`;

// Swap in the fresh copy of every [data-live] element (computed text, never inputs).
function patch(main, html) {
  const tmp = document.createElement('template');
  tmp.innerHTML = html;
  main.querySelectorAll('[data-live]').forEach((el) => {
    const n = tmp.content.querySelector(`[data-live="${el.dataset.live}"]`);
    if (n) el.replaceWith(n);
  });
}

export function summary(ch, d) {
  const cls = d.classes.map((c) => `${c.name} ${c.level}${c.sub ? ` (${c.sub.name})` : ''}`).join(' / ');
  return [d.total ? `Level ${d.total}` : 'No class yet', d.species?.name, d.bg?.name, cls].filter(Boolean).join(' · ');
}

/* ---------- dice ---------- */

let toastTimer;
function toast(html) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.addEventListener('click', () => t.classList.remove('show'));
    document.body.append(t);
  }
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 6000);
}
// d20 + bonus, with the second die shown for Advantage / Disadvantage
function rollCheck(label, bonus) {
  const a = R.rollD(20);
  const b = R.rollD(20);
  const crit = (x) => (x === 20 ? ' crit' : x === 1 ? ' fumble' : '');
  toast(`<b>${esc(label)}</b> <span class="big${crit(a)}">${a + bonus}</span>
    <span class="dim">d20 ${a} ${R.signed(bonus)}</span><br><span class="dim">Advantage ${Math.max(a, b) + bonus} · Disadvantage ${Math.min(a, b) + bonus} (2nd d20 ${b})</span>`);
}
function rollDamage(label, expr) {
  const m = /^(\d*)d(\d+)\s*([+-]\s*\d+)?/.exec(expr.replace(/\s+/g, ''));
  if (!m) return;
  const n = Number(m[1] || 1);
  const rolls = Array.from({ length: n }, () => R.rollD(Number(m[2])));
  const add = Number((m[3] || '0').replace(/\s/g, ''));
  const crit = rolls.concat(Array.from({ length: n }, () => R.rollD(Number(m[2]))));
  toast(`<b>${esc(label)}</b> <span class="big">${rolls.reduce((t, x) => t + x, 0) + add}</span>
    <span class="dim">${rolls.join('+')}${add ? R.signed(add) : ''}</span><br><span class="dim">Critical Hit: ${crit.reduce((t, x) => t + x, 0) + add}</span>`);
}

/* ---------- list ---------- */

export function renderChars(main) {
  const draw = () => {
    const chars = Object.values(C.getChars()).map(C.normalize).sort(byName);
    main.innerHTML = `<div class="actions"><button type="button" class="btn" data-act="new">New character</button>
      <label class="btn file">Import<input type="file" accept=".json,application/json" hidden data-act="import"></label></div>
      ${chars.length ? chars.map((ch) => `<div class="row"><a href="#/char/${esc(ch.id)}"><div class="name">${esc(ch.name)}</div>
        <div class="sub">${esc(summary(ch, C.derive(ch, get)))}</div></a></div>`).join('')
        : '<p class="empty">No characters yet. Characters are kept on this device only; use Export on a character (or Settings › Backup) to keep a copy.</p>'}`;
  };
  main.onclick = (ev) => {
    if (ev.target.closest('[data-act="new"]')) {
      const ch = C.newChar();
      C.saveChar(ch);
      location.hash = `#/char/${ch.id}/setup`;
    }
  };
  main.onchange = async (ev) => {
    if (ev.target.dataset.act !== 'import' || !ev.target.files[0]) return;
    try {
      const data = JSON.parse(await ev.target.files[0].text());
      for (const ch of [].concat(data.character || data)) {
        if (!ch || typeof ch !== 'object' || !Array.isArray(ch.levels)) throw new Error('not a character');
        const all = C.getChars();
        if (all[ch.id] && !confirm(`Replace "${all[ch.id].name}" with the imported copy?`)) continue;
        C.saveChar(C.normalize(ch));
      }
      draw();
    } catch {
      alert('That file is not a character export.');
    }
  };
  draw();
  return 'Characters';
}

/* ---------- character ---------- */

const ui = { spellQ: '', spellMine: true, itemQ: '', lu: null, hpN: '' }; // view state kept while the app stays open

export function renderChar(main, id, tab = 'sheet') {
  const ch = C.getChar(id);
  if (!ch) {
    main.innerHTML = '<p class="empty">Character not found on this device.</p>';
    return 'Not found';
  }
  if (tab === 'levelup') return renderLevelUp(main, ch);
  const cur = TABS.some(([k]) => k === tab) ? tab : 'sheet';
  const save = () => C.saveChar(ch);
  const view = () => {
    const d = C.derive(ch, get);
    const body = { sheet: sheetTab, features: featuresTab, spells: spellsTab, gear: gearTab, notes: notesTab, setup: setupTab }[cur](ch, d);
    return `${head(ch, d)}<div class="tabs">${TABS.map(([k, n]) => `<a href="#/char/${esc(ch.id)}/${k}"${k === cur ? ' class="on"' : ''}>${n}</a>`).join('')}</div>
      <div class="char">${body}</div>`;
  };
  const draw = () => {
    main.innerHTML = view();
    main.querySelectorAll('.content').forEach(wrapTables);
  };
  main.onclick = (ev) => {
    const t = ev.target.closest('[data-act]');
    if (!t || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return;
    const d = C.derive(ch, get);
    const r = handle(ch, d, t);
    if (r === 'gone') return;
    if (r !== false) { save(); draw(); }
  };
  main.onchange = (ev) => {
    const t = ev.target;
    if (!t.dataset.act && !t.dataset.f && !t.dataset.asi) return;
    const d = C.derive(ch, get);
    if (set(ch, d, t) === false) return;
    save();
    // typed fields only refresh the numbers that depend on them: a full redraw would swallow the tap that ended the typing
    if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'file'].includes(t.type))) patch(main, view());
    else draw();
  };
  main.oninput = (ev) => { // live search: only the result list redraws, so the box keeps focus
    const t = ev.target;
    const box = main.querySelector('#results');
    if (!box) return;
    if (t.dataset.act === 'spellq') { ui.spellQ = t.value; box.innerHTML = spellResults(ch, C.derive(ch, get)); }
    if (t.dataset.act === 'itemq') { ui.itemQ = t.value; box.innerHTML = itemResults(); }
  };
  main.onsubmit = (ev) => ev.preventDefault();
  draw();
  return ch.name;
}

// clicks on [data-act] buttons; returns false when nothing changed
function handle(ch, d, t) {
  const a = t.dataset.act;
  const v = t.dataset.v;
  const n = Number(v);
  if (a === 'roll') rollCheck(t.dataset.label, n);
  else if (a === 'dmg') rollDamage(t.dataset.label, v);
  else if (a === 'short') { C.shortRest(ch, d); toast('<b>Short Rest</b> finished. Spend Hit Point Dice below if you need healing.'); }
  else if (a === 'long') { C.longRest(ch, d); toast('<b>Long Rest</b> finished. Hit Points, Hit Point Dice, spell slots and uses restored.'); }
  else if (a === 'hd') {
    const roll = Number(prompt(`Roll your d${n} and enter the result (Constitution ${R.signed(d.mods.Constitution)} is added).`, ''));
    if (!(roll >= 1 && roll <= n)) return false;
    toast(`Healed <b>${C.spendHitDie(ch, d, n, roll)}</b> Hit Points.`);
  } else if (a === 'dmgtake' || a === 'healtake' || a === 'temp') {
    const x = Number(ui.hpN);
    if (!(x > 0)) return false;
    if (a === 'dmgtake') C.damage(ch, d, x);
    else if (a === 'healtake') C.heal(ch, d, x);
    else ch.hp.temp = Math.max(ch.hp.temp || 0, x); // Temporary Hit Points don't stack: keep the higher
    ui.hpN = '';
  } else if (a === 'slot') {
    ch.slotsUsed[n] = ch.slotsUsed[n] >= Number(t.dataset.i) + 1 ? Number(t.dataset.i) : Number(t.dataset.i) + 1;
  } else if (a === 'pact') {
    const i = Number(t.dataset.i);
    ch.pactUsed = ch.pactUsed >= i + 1 ? i : i + 1;
  } else if (a === 'use') {
    const r = d.resources.find((x) => x.name === v);
    const i = Number(t.dataset.i);
    ch.used[v] = (ch.used[v] || 0) >= i + 1 ? i : Math.min(r.max, i + 1);
  } else if (a === 'usepool') {
    const r = d.resources.find((x) => x.name === v);
    const x = Number(prompt(`${v}: how many points to spend? (${r.max - r.used} left)`, ''));
    if (!(x > 0)) return false;
    ch.used[v] = Math.min(r.max, r.used + x);
  } else if (a === 'death') {
    const k = t.dataset.k;
    const i = Number(t.dataset.i);
    ch.death[k] = ch.death[k] >= i + 1 ? i : i + 1;
  } else if (a === 'insp') ch.insp = !ch.insp;
  else if (a === 'initiative') {
    const roll = R.rollD(20) + d.init;
    addCombatant(ch.name, roll, ch.hp.cur ?? d.hpMax);
    toast(`Added to <a href="#/combat">Combat</a> with initiative <b>${roll}</b>.`);
    return false;
  } else if (a === 'skill') ch.skills[v] = ((ch.skills[v] || 0) + 1) % 3;
  else if (a === 'save') ch.saves[v] = ch.saves[v] ? 0 : 1;
  else if (a === 'rmspell') ch.spells = ch.spells.filter((s) => s.id !== v);
  else if (a === 'addspell') { if (!ch.spells.some((s) => s.id === v)) ch.spells.push({ id: v, prep: false }); }
  else if (a === 'rmitem') ch.items.splice(n, 1);
  else if (a === 'additem') ch.items.push({ id: v, qty: 1, eq: false, att: false, bonus: R.nameBonus(get(v)?.name) });
  else if (a === 'customitem') {
    const name = prompt('Item name', '')?.trim();
    if (!name) return false;
    ch.items.push({ name, qty: 1, eq: false, att: false, bonus: 0 });
  } else if (a === 'rmextra') ch.extras = ch.extras.filter((x) => x !== v);
  else if (a === 'rmfeat') ch.feats.splice(n, 1);
  else if (a === 'addres') {
    const name = prompt('Name of the limited-use feature', '')?.trim();
    const max = Number(prompt('Uses', '1'));
    if (!name || !(max > 0)) return false;
    ch.res.push({ name, max, reset: confirm('Does it come back on a Short Rest? (Cancel = Long Rest only)') ? 'short' : 'long' });
  } else if (a === 'rmres') ch.res = ch.res.filter((r) => r.name !== v);
  else if (a === 'stdarray') R.ABILITIES.forEach((x, i) => { ch.base[x] = R.STANDARD_ARRAY[i]; });
  else if (a === 'pointbuy') R.ABILITIES.forEach((x) => { ch.base[x] = 8; });
  else if (a === 'leveldown') {
    if (!confirm(`Undo level ${ch.levels.length} (${get(ch.levels.at(-1).c)?.name || ''})? Its feat and choices are removed.`)) return false;
    C.levelDown(ch, get);
  } else if (a === 'export') {
    download(`${ch.name.replace(/[^\w-]+/g, '_') || 'character'}.json`, { character: ch });
    return false;
  } else if (a === 'delete') {
    if (!confirm(`Delete ${ch.name}? This can't be undone (export it first to keep a copy).`)) return false;
    C.deleteChar(ch.id);
    location.hash = '#/chars';
    return 'gone';
  } else return false;
  return true;
}

// changes in inputs and selects ([data-f] fields, [data-asi] increase pickers, [data-act] toggles)
function set(ch, d, t) {
  const val = t.type === 'checkbox' ? t.checked : t.value;
  const num = Number(t.value) || 0;
  if (t.dataset.asi) {
    const scope = t.dataset.asi;
    const target = scope === 'bg' ? (ch.bgAsi ||= {}) : (ch.feats[Number(scope)].asi ||= {});
    target[t.dataset.a] = num;
    return true;
  }
  const f = t.dataset.f;
  if (f) {
    const [k, sub] = f.split('.');
    if (k === 'base') ch.base[sub] = Math.max(1, Math.min(30, num || 10));
    else if (k === 'bonus') ch.bonus[sub] = num;
    else if (k === 'coins') ch.coins[sub] = Math.max(0, num);
    else if (k === 'ac') ch.ac[sub] = sub === 'override' ? (num || null) : num;
    else if (k === 'hp') ch.hp[sub] = Math.max(0, num);
    else if (k === 'hpN') { ui.hpN = t.value; return false; }
    else if (k === 'lvlhp') {
      const l = ch.levels[Number(sub)];
      l.hp = Math.max(1, Math.min(get(l.c) ? R.classInfo(get(l.c)).hitDie : 12, num));
    }
    else if (k === 'sub') { if (val) ch.subs[sub] = val; else delete ch.subs[sub]; }
    else if (k === 'classSkills') {
      const s = new Set(ch.classSkills);
      if (t.checked) s.add(sub); else s.delete(sub);
      ch.classSkills = [...s];
    } else if (k === 'species') ch.species = val || null;
    else if (k === 'background') setBackground(ch, val || null);
    else if (k === 'name') ch.name = String(val).trim() || 'Unnamed';
    else if (['player', 'notes'].includes(k)) ch[k] = val;
    else if (['hpAdj', 'speedMisc', 'exhaustion'].includes(k)) ch[k] = num;
    else return false;
    return true;
  }
  const a = t.dataset.act;
  if (a === 'prep') { const s = ch.spells.find((x) => x.id === t.dataset.v); if (s) s.prep = t.checked; }
  else if (['qty', 'eq', 'att', 'bonus'].includes(a)) {
    const it = ch.items[Number(t.dataset.i)];
    it[a] = a === 'eq' || a === 'att' ? t.checked : a === 'qty' ? Math.max(0, num) : num;
  } else if (a === 'spellmine') ui.spellMine = t.checked;
  else if (a === 'addfeat') { if (val) ch.feats.push({ id: val, lvl: 0, src: 'Other', asi: {} }); }
  else if (a === 'pendfeat') { if (val) ch.feats.push({ id: val, lvl: Number(t.dataset.lvl), src: `Level ${t.dataset.lvl}`, asi: {} }); }
  else return false;
  return true;
}

// A new background brings its origin feat (replacing the old background's) and resets its ability increases.
function setBackground(ch, id) {
  const old = ch.background && get(ch.background);
  const oldFeat = old ? R.backgroundInfo(old).feat : null;
  ch.feats = ch.feats.filter((f) => !(f.src === 'Background' && f.id === oldFeat));
  ch.background = id;
  ch.bgAsi = {};
  const info = id && get(id) ? R.backgroundInfo(get(id)) : null;
  if (info?.feat && get(info.feat)) ch.feats.unshift({ id: info.feat, lvl: 0, src: 'Background', asi: {} });
}

function download(name, obj) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- tabs ---------- */

const pips = (n, used, attrs, labels = '') => Array.from({ length: n }, (_, i) =>
  `<button type="button" class="pip${i < used ? ' on' : ''}" ${attrs} data-i="${i}" aria-label="${labels}${i + 1}"></button>`).join('');
const rollBtn = (label, bonus, text) => `<button type="button" class="rb" data-act="roll" data-label="${esc(label)}" data-v="${bonus}">${text ?? R.signed(bonus)}</button>`;

function sheetTab(ch, d) {
  if (!d.total) {
    return `<p class="empty">${esc(ch.name)} has no class yet. Fill in <a href="#/char/${esc(ch.id)}/setup">Setup</a> (species, background, ability scores), then take level 1.</p>
      <div class="actions"><a class="btn" href="#/char/${esc(ch.id)}/levelup">Take level 1</a></div>`;
  }
  const hp = ch.hp.cur ?? d.hpMax;
  const down = hp === 0;
  return `<div class="actions">${d.total < 20 ? `<a class="btn" href="#/char/${esc(ch.id)}/levelup">Level up</a>` : ''}
      <button type="button" class="btn" data-act="short">Short rest</button><button type="button" class="btn" data-act="long">Long rest</button>
      <button type="button" class="btn" data-act="initiative">+ Initiative</button></div>
    <section class="box hpbox"><div class="hpnum"><span class="lbl">Hit Points</span><b>${hp}</b> / ${d.hpMax}${ch.hp.temp ? ` <span class="temp">+${ch.hp.temp} temp</span>` : ''}</div>
      <div class="tools"><input type="number" min="1" inputmode="numeric" placeholder="Amount" data-f="hpN" value="${esc(ui.hpN)}" aria-label="Amount">
      <button type="button" data-act="dmgtake">Damage</button><button type="button" data-act="healtake">Heal</button><button type="button" data-act="temp">Temp</button></div>
      <div class="hd">Hit Point Dice: ${d.hitDice.map((h) => `<button type="button" class="chip" data-act="hd" data-v="${h.die}"${h.used >= h.n ? ' disabled' : ''}>d${h.die} ${h.n - h.used}/${h.n}</button>`).join(' ')}
        <span class="dim">tap to spend one</span></div>
      ${down ? `<div class="death">Death Saves · Successes ${pips(3, ch.death.s, 'data-act="death" data-k="s"', 'Success ')}
        Failures ${pips(3, ch.death.f, 'data-act="death" data-k="f"', 'Failure ')}</div>` : ''}</section>
    <div class="stats">
      <div class="stat"><span class="lbl">AC</span><b>${d.ac}</b><span class="dim">${esc(d.acNote)}</span></div>
      <div class="stat"><span class="lbl">Initiative</span>${rollBtn('Initiative', d.init)}</div>
      <div class="stat"><span class="lbl">Speed</span><b>${d.speed}</b><span class="dim">ft</span></div>
      <div class="stat"><span class="lbl">Prof. Bonus</span><b>${R.signed(d.pb)}</b></div>
      <div class="stat"><span class="lbl">Passive Perc.</span><b>${d.passive}</b></div>
      <div class="stat"><span class="lbl">Inspiration</span><button type="button" class="pip big${ch.insp ? ' on' : ''}" data-act="insp" aria-label="Heroic Inspiration"></button></div>
    </div>
    ${d.pending.length || d.subPending.length ? `<p class="warn">Still to choose: ${[...d.pending.map((x) => `${esc(x.kinds[0])} feat (level ${x.lvl})`), ...d.subPending.map((n) => `${esc(n)} subclass`)].join(', ')}.
      <a href="#/char/${esc(ch.id)}/setup">Setup</a></p>` : ''}
    ${ch.exhaustion ? `<p class="warn">Exhaustion ${ch.exhaustion}: d20 tests −${2 * ch.exhaustion}, Speed −${5 * ch.exhaustion} ft (not included above).</p>` : ''}
    <div class="abil">${R.ABILITIES.map((a) => `<div class="ab"><span class="lbl">${ab(a)}</span>
      ${rollBtn(`${a} check`, d.mods[a])}<span class="score">${d.scores[a]}</span>
      <span class="sv${d.saves[a].prof ? ' on' : ''}">Save ${rollBtn(`${a} save`, d.saves[a].bonus)}</span></div>`).join('')}</div>
    <h3>Skills</h3><div class="skills">${Object.entries(d.skills).map(([s, k]) =>
      `<div class="sk"><span class="pr p${k.prof}" title="${['', 'Proficient', 'Expertise'][k.prof]}"></span>${rollBtn(s, k.bonus)} ${esc(s)} <span class="dim">${ab(k.ability)}</span></div>`).join('')}</div>
    ${d.attacks.length ? `<h3>Attacks</h3>${d.attacks.map((w) => `<div class="atk"><a href="#/e/${esc(w.id)}">${esc(w.name)}</a>
      ${rollBtn(`${w.name} attack`, w.hit)} <button type="button" class="rb" data-act="dmg" data-label="${esc(w.name)} damage" data-v="${esc(w.dmg)}">${esc(w.dmg)}</button>
      <span class="dim">${esc(w.props)}</span></div>`).join('')}` : ''}
    ${resourcesHtml(d)}
    ${d.slots.some(Boolean) || d.pact ? `<h3>Spell slots <a class="small" href="#/char/${esc(ch.id)}/spells">spells ›</a></h3>${slotsHtml(ch, d)}` : ''}`;
}

function resourcesHtml(d) {
  if (!d.resources.length) return '';
  return `<h3>Limited uses</h3>${d.resources.map((r) => `<div class="res"><span>${esc(r.name)}</span>
    ${r.pool ? `<span><b>${r.max - r.used}</b> / ${r.max} <button type="button" class="chip" data-act="usepool" data-v="${esc(r.name)}">Spend</button></span>`
    : `<span>${pips(r.max, r.used, `data-act="use" data-v="${esc(r.name)}"`, `${esc(r.name)} use `)}</span>`}
    <span class="dim">${C.RESET_LABEL[r.reset] || ''}${r.custom ? ` <button type="button" class="rm" data-act="rmres" data-v="${esc(r.name)}" aria-label="Remove">✕</button>` : ''}</span></div>`).join('')}`;
}

function slotsHtml(ch, d) {
  return `<div class="slots">${d.slots.map((n, i) => (n ? `<div class="slot"><span class="lbl">${ORD[i]}</span>${pips(n, Math.min(n, ch.slotsUsed[i] || 0), `data-act="slot" data-v="${i}"`, `${ORD[i]} level slot `)}</div>` : '')).join('')}
    ${d.pact ? `<div class="slot"><span class="lbl">Pact (${ORD[d.pact.lvl - 1]})</span>${pips(d.pact.n, Math.min(d.pact.n, ch.pactUsed), 'data-act="pact"', 'Pact slot ')}<span class="dim">Short Rest</span></div>` : ''}</div>
    <p class="dim small">Filled = used. Tap to mark.</p>`;
}

function details(summaryHtml, body, open = false) {
  return `<details${open ? ' open' : ''}><summary>${summaryHtml}</summary><div class="content">${body || ''}</div></details>`;
}

function featuresTab(ch, d) {
  const out = [];
  if (d.species) {
    out.push(`<h3>Species: ${link(d.species)}</h3><p class="dim">${esc([d.sp.type, d.sp.size, `Speed ${d.sp.speed} ft`].filter(Boolean).join(' · '))}</p>`
      + d.sp.traits.map((t) => details(esc(t.name), `<p>${t.html}</p>`)).join(''));
  }
  if (d.bg) {
    const b = d.bgInfo;
    out.push(`<h3>Background: ${link(d.bg)}</h3><p>Skills: ${esc(b.skills.join(', ') || '—')}<br>Tool: ${esc(b.tool || '—')}<br>Feat: ${esc(b.featName || '—')}</p>`);
  }
  out.push(`<h3>Feats</h3>${d.feats.length ? d.feats.map((f) => details(`${esc(f.e?.name || f.id)} <span class="dim">${esc(f.src || '')}${
    Object.entries(f.asi || {}).filter(([, v]) => v).map(([a, v]) => ` · ${ab(a)} +${v}`).join('')}</span>`,
  `${f.e?.html || ''}<p>${link(f.e, 'Open feat')}</p>`)).join('') : '<p class="empty">None.</p>'}`);
  for (const c of d.classes) {
    const feats = d.gained.filter((f) => f.cls === c).sort((x, y) => x.level - y.level || (x.sub ? 1 : 0) - (y.sub ? 1 : 0));
    const row = Object.entries(c.row).filter(([k, v]) => !/^(Proficiency Bonus|.*Features)$/.test(k) && !/^[1-9](st|nd|rd|th)$/.test(k) && v && v !== '-' && v !== '—');
    out.push(`<h3>${link(c.e, c.name)} ${c.level}${c.sub ? ` · ${link(c.sub)}` : ''}</h3>
      ${row.length ? `<p class="dim">${row.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' · ')}</p>` : ''}
      ${feats.map((f) => details(`<span class="dim">${f.level}</span> ${esc(f.name)}${f.sub ? ' <span class="kind">Subclass</span>' : ''}`,
    `${f.html}<p><a href="#/e/${esc(f.id)}">Open feature</a></p>`)).join('')}`);
  }
  const extras = ch.extras.map(get).filter(Boolean);
  out.push(`<h3>Other options</h3>${extras.length ? extras.map((e) => `<div class="line">${details(`${esc(e.name)} <span class="dim">${esc(e.category || '')}</span>`,
    `${e.html}<p>${link(e, 'Open')}</p>`)}<button type="button" class="rm" data-act="rmextra" data-v="${esc(e.id)}" aria-label="Remove">✕</button></div>`).join('')
    : '<p class="empty">Add Eldritch Invocations, Metamagic options or any other feature with "Character…" on its page (search for it, or browse <a href="#/list/feature">Class Features</a>).</p>'}`);
  return out.join('');
}

function spellsTab(ch, d) {
  const maxLvl = maxSlot(d);
  const spells = ch.spells.map((s) => ({ ...s, e: get(s.id) })).filter((s) => s.e);
  const prepared = spells.filter((s) => s.prep && s.e.level > 0).length;
  const groups = {};
  for (const s of spells) (groups[s.e.level] ||= []).push(s);
  return `${d.casting.length ? `<div class="cast">${d.casting.map((c) => `<div><b>${esc(c.name)}</b>${c.ability ? ` · ${ab(c.ability)} · Save DC <b>${c.dc}</b> · Attack ${rollBtn(`${c.name} spell attack`, c.attack)}` : ''}
      <span class="dim">${c.cantrips ? `${c.cantrips} cantrips · ` : ''}${c.prepared ? `${c.prepared} prepared` : ''}</span></div>`).join('')}
      <div class="dim">Prepared now: ${prepared}</div></div>` : '<p class="dim">No spellcasting class. Spells from feats or items can still be listed here.</p>'}
    ${d.slots.some(Boolean) || d.pact ? slotsHtml(ch, d) : ''}
    ${Object.keys(groups).sort((a, b) => a - b).map((lv) => `<h3>${lv === '0' ? 'Cantrips' : `${ORD[lv - 1]} level`}</h3>${groups[lv].map((s) => `<div class="line">
      ${lv === '0' ? '' : `<input type="checkbox" data-act="prep" data-v="${esc(s.id)}"${s.prep ? ' checked' : ''} aria-label="Prepared" title="Prepared">`}
      ${details(`${esc(s.e.name)} <span class="dim">${esc(s.e.casting_time.split(',')[0])} · ${esc(s.e.range)}${s.e.concentration ? ' · C' : ''}${s.e.ritual ? ' · R' : ''}</span>`,
    `${s.e.html}<p>${link(s.e, 'Open spell')}</p>`)}<button type="button" class="rm" data-act="rmspell" data-v="${esc(s.id)}" aria-label="Remove">✕</button></div>`).join('')}`).join('')}
    <h3>Add spells</h3><div class="tools"><input type="search" placeholder="Spell name" data-act="spellq" value="${esc(ui.spellQ)}" aria-label="Search spells">
      <label class="chk"><input type="checkbox" data-act="spellmine"${ui.spellMine ? ' checked' : ''}> My lists, up to ${maxLvl ? ORD[maxLvl - 1] : 'cantrips'}</label></div>
    <div id="results">${spellResults(ch, d)}</div>`;
}

const maxSlot = (d) => Math.max(d.slots.reduce((m, n, i) => (n ? i + 1 : m), 0), d.pact?.lvl || 0);
function spellResults(ch, d) {
  const q = ui.spellQ.trim().toLowerCase();
  if (!q) return '';
  const mine = new Set(d.classes.map((c) => c.name).concat(d.casting.flatMap((c) => c.lists)));
  const maxLvl = maxSlot(d);
  const have = new Set(ch.spells.map((s) => s.id));
  const results = ranked(all('spell'), q).filter((e) => (!ui.spellMine || (e.classes.some((c) => mine.has(c)) && e.level <= maxLvl))).slice(0, 25);
  return results.map((e) => `<div class="line"><span>${link(e)} <span class="dim">${e.level ? `Lv ${e.level}` : 'Cantrip'} · ${esc(e.classes.join(', '))}</span></span>
    ${have.has(e.id) ? '<span class="dim">added</span>' : `<button type="button" class="chip" data-act="addspell" data-v="${esc(e.id)}">Add</button>`}</div>`).join('')
    || '<p class="empty">No match.</p>';
}

function gearTab(ch, d) {
  const att = d.items.filter((it) => it.att).length;
  return `<div class="coins">${['cp', 'sp', 'ep', 'gp', 'pp'].map((k) => `<label>${k.toUpperCase()}<input type="number" min="0" inputmode="numeric" data-f="coins.${k}" value="${ch.coins[k] || 0}"></label>`).join('')}</div>
    <p class="dim" data-live="ac">Attuned: ${att} / 3 · Armor Class ${d.ac} (${esc(d.acNote)}): equip armor and a shield to count them.</p>
    ${d.items.length ? d.items.map((it, i) => {
    const e = it.e;
    const kind = e && (R.armorOf(e) || R.weaponOf(e));
    return `<div class="item"><div class="iname">${e ? link(e) : esc(it.name)} ${e ? `<span class="dim">${esc(e.item_type || '')}</span>` : ''}</div>
      <label>Qty <input type="number" min="0" data-act="qty" data-i="${i}" value="${it.qty ?? 1}"></label>
      <label class="chk"><input type="checkbox" data-act="eq" data-i="${i}"${it.eq ? ' checked' : ''}> Equipped</label>
      ${e?.attunement ? `<label class="chk"><input type="checkbox" data-act="att" data-i="${i}"${it.att ? ' checked' : ''}> Attuned</label>` : ''}
      ${kind ? `<label>Bonus <input type="number" data-act="bonus" data-i="${i}" value="${it.bonus || 0}" title="Magic bonus, e.g. 1 for a +1 weapon"></label>` : ''}
      <button type="button" class="rm" data-act="rmitem" data-v="${i}" aria-label="Remove">✕</button></div>`;
  }).join('') : '<p class="empty">No items yet.</p>'}
    <h3>Add items</h3><div class="tools"><input type="search" placeholder="Item name" data-act="itemq" value="${esc(ui.itemQ)}" aria-label="Search items">
      <button type="button" data-act="customitem">Custom…</button></div>
    <div id="results">${itemResults()}</div>`;
}

function itemResults() {
  const q = ui.itemQ.trim().toLowerCase();
  if (!q) return '';
  return ranked(all('item'), q).slice(0, 25).map((e) => `<div class="line"><span>${link(e)} <span class="dim">${esc(e.item_type || '')}</span></span>
    <button type="button" class="chip" data-act="additem" data-v="${esc(e.id)}">Add</button></div>`).join('') || '<p class="empty">No match.</p>';
}

function notesTab(ch) {
  return `<label class="field">Notes<textarea rows="12" data-f="notes">${esc(ch.notes)}</textarea></label>
    <div class="actions"><button type="button" class="btn" data-act="export">Export</button>
    <button type="button" class="btn" data-act="delete">Delete character</button></div>`;
}

// Increase picker: one select per ability the source allows. scope: 'bg' or a feat index
function asiPicker(scope, from, cur, maxEach) {
  return `<div class="asi">${from.map((a) => `<label>${ab(a)}<select data-asi="${scope}" data-a="${a}">${Array.from({ length: maxEach + 1 }, (_, v) =>
    `<option value="${v}"${(cur[a] || 0) === v ? ' selected' : ''}>${v ? `+${v}` : '—'}</option>`).join('')}</select></label>`).join('')}</div>`;
}

function setupTab(ch, d) {
  const bgInfo = d.bgInfo;
  const pts = R.pointBuy(ch.base);
  const featOpts = all('feat');
  const cats = [...new Set(featOpts.map((e) => e.category))].sort();
  const first = ch.levels.length ? get(ch.levels[0].c) : null;
  const fi = first ? R.classInfo(first) : null;
  return `<label class="field">Name<input data-f="name" value="${esc(ch.name)}" maxlength="80"></label>
    <label class="field">Player<input data-f="player" value="${esc(ch.player)}" maxlength="80"></label>
    <label class="field">Species<select data-f="species"><option value="">—</option>${all('species').map((e) => `<option value="${esc(e.id)}"${ch.species === e.id ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
    <label class="field">Background<select data-f="background"><option value="">—</option>${all('background').map((e) => `<option value="${esc(e.id)}"${ch.background === e.id ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</select></label>
    ${bgInfo ? `<p class="dim">${link(d.bg)} raises ${esc(bgInfo.abilities.join(', ') || 'abilities')}: +2 to one and +1 to another, or +1 to all three.
      Gives ${esc(bgInfo.skills.join(' and ') || 'no skills')}${bgInfo.featName ? `, and the feat ${esc(bgInfo.featName)}` : ''}.</p>
      ${asiPicker('bg', bgInfo.abilities.length ? bgInfo.abilities : R.ABILITIES, ch.bgAsi, 2)}
      ${C.bgAsiValid(bgInfo.abilities, ch.bgAsi) ? '' : '<p class="warn">Pick +2 and +1, or +1 three times.</p>'}` : ''}
    <h3>Ability scores</h3>
    <div class="actions"><button type="button" class="chip" data-act="stdarray">Standard array</button><button type="button" class="chip" data-act="pointbuy">Point buy (all 8)</button>
      <span class="dim" data-live="pts">${pts == null ? 'Rolled / custom scores' : `Point buy: ${pts} / ${R.POINT_BUDGET}${pts > R.POINT_BUDGET ? ' (over budget)' : ''}`}</span></div>
    <table class="scores"><tr><th></th><th>Base</th><th>Other</th><th>Total</th></tr>${R.ABILITIES.map((a) => `<tr><th>${ab(a)}</th>
      <td><input type="number" min="1" max="30" inputmode="numeric" data-f="base.${a}" value="${ch.base[a]}" aria-label="${a} base score"></td>
      <td><input type="number" inputmode="numeric" data-f="bonus.${a}" value="${ch.bonus[a] || 0}" aria-label="${a} other bonus" title="Items and other effects"></td>
      <td data-live="t-${a}"><b>${d.scores[a]}</b> (${R.signed(d.mods[a])})</td></tr>`).join('')}</table>
    <p class="dim small">Base: what you rolled or bought. Background and feat increases are added for you. Other: items and effects.</p>
    ${fi ? `<h3>Class skills (${esc(first.name)}: choose ${fi.skills.n})</h3><div class="checks">${fi.skills.from.map((s) =>
    `<label class="chk"><input type="checkbox" data-f="classSkills.${esc(s)}"${ch.classSkills.includes(s) ? ' checked' : ''}> ${esc(s)}</label>`).join('')}</div>
      ${ch.classSkills.length !== fi.skills.n ? `<p class="warn">${ch.classSkills.length} of ${fi.skills.n} picked.</p>` : ''}` : ''}
    <h3>Skills by hand</h3><p class="dim small">Tap to cycle none → proficient → expertise (species traits, feats, Expertise). Background and class skills count already.</p>
    <div class="checks">${Object.keys(R.SKILLS).map((s) => `<button type="button" class="chip p${ch.skills[s] || 0}" data-act="skill" data-v="${esc(s)}">${esc(s)}${['', ' ✓', ' ✓✓'][ch.skills[s] || 0]}</button>`).join('')}</div>
    <h3>Extra saving throws</h3><div class="checks">${R.ABILITIES.map((a) => `<button type="button" class="chip p${ch.saves[a] ? 1 : 0}" data-act="save" data-v="${a}">${ab(a)}${ch.saves[a] ? ' ✓' : ''}</button>`).join('')}</div>
    <h3>Feats</h3>${ch.feats.map((f, i) => {
    const e = get(f.id);
    const info = e ? R.featInfo(e) : null;
    return `<div class="featrow"><div>${link(e, e?.name || f.id)} <span class="dim">${esc(f.src || '')}</span>
      ${f.src !== 'Background' ? `<button type="button" class="rm" data-act="rmfeat" data-v="${i}" aria-label="Remove">✕</button>` : ''}</div>
      ${info?.asi ? asiPicker(String(i), info.asi.from, f.asi || {}, info.asi.mode === 'asi' ? 2 : info.asi.amount)
        + (C.asiValid(info, f.asi) ? '' : `<p class="warn">${info.asi.mode === 'asi' ? 'Pick +2 to one, or +1 to two.' : `Pick +${info.asi.amount} to one.`}</p>`) : ''}</div>`;
  }).join('') || '<p class="empty">None.</p>'}
    ${d.pending.map((x) => `<label class="field">Level ${x.lvl} feat (${esc(x.cls)} ${x.classLevel}: ${esc(x.kinds.join(' or '))})<select data-act="pendfeat" data-lvl="${x.lvl}">
      <option value="">—</option>${featOpts.filter((e) => x.kinds.includes(e.category)).map((e) => {
    const bad = R.featProblems(R.featInfo(e), x.lvl, d.scores);
    return `<option value="${esc(e.id)}">${esc(e.name)}${bad.length ? ` (${esc(bad.join(', '))})` : ''}</option>`;
  }).join('')}</select></label>`).join('')}
    <label class="field">Add a feat (species, items, DM)<select data-act="addfeat"><option value="">—</option>${cats.map((c) => `<optgroup label="${esc(c)}">${featOpts.filter((e) => e.category === c)
    .map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    ${d.classes.length ? `<h3>Subclasses</h3>${d.classes.map((c) => `<label class="field">${esc(c.name)}${c.level < (c.info?.subclassLevel || 3) ? ` <span class="dim">(from level ${c.info?.subclassLevel || 3})</span>` : ''}
      <select data-f="sub.${esc(c.id)}"><option value="">—</option>${subclassesOf(c.e).map((s) => `<option value="${esc(s.id)}"${ch.subs[c.id] === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`).join('')}` : ''}
    <h3>Levels</h3>${ch.levels.length ? `<table class="scores"><tr><th>Level</th><th>Class</th><th>Hit Die roll</th></tr>${ch.levels.map((l, i) => {
    const e = get(l.c);
    const die = e ? R.classInfo(e).hitDie : 8;
    return `<tr><td>${i + 1}</td><td>${esc(e?.name || l.c)}</td><td>${i === 0 ? `${l.hp} (max)` : `<input type="number" min="1" max="${die}" data-f="lvlhp.${i}" value="${l.hp}" aria-label="Level ${i + 1} roll"> / d${die}`}</td></tr>`;
  }).join('')}</table>
      <p class="dim" data-live="hp">Hit Points: ${d.hpBase} from dice and Constitution${d.hpBonuses.map((b) => ` + ${b.n} ${esc(b.name)}`).join('')} = <b>${d.hpMax}</b></p>
      <div class="actions"><button type="button" class="btn" data-act="leveldown">Undo last level</button></div>` : '<p class="empty">No levels yet.</p>'}
    <div class="actions"><a class="btn" href="#/char/${esc(ch.id)}/levelup">${ch.levels.length ? 'Level up' : 'Take level 1'}</a></div>
    <h3>Adjustments</h3><div class="coins">
      <label>HP max ±<input type="number" data-f="hpAdj" value="${ch.hpAdj || 0}"></label>
      <label>AC ±<input type="number" data-f="ac.misc" value="${ch.ac.misc || 0}"></label>
      <label>AC set<input type="number" data-f="ac.override" value="${ch.ac.override || ''}" placeholder="auto"></label>
      <label>Speed ±<input type="number" step="5" data-f="speedMisc" value="${ch.speedMisc || 0}"></label>
      <label>Exhaustion<input type="number" min="0" max="6" data-f="exhaustion" value="${ch.exhaustion || 0}"></label>
      <label>Temp HP<input type="number" min="0" data-f="hp.temp" value="${ch.hp.temp || 0}"></label></div>
    <h3>Custom limited uses</h3><div class="actions"><button type="button" class="chip" data-act="addres">Add…</button>
      ${ch.res.map((r) => `<span class="chip">${esc(r.name)} ×${r.max} <button type="button" class="rm" data-act="rmres" data-v="${esc(r.name)}" aria-label="Remove">✕</button></span>`).join('')}</div>`;
}

const subclassesOf = (c) => (c?.subclasses || []).map(get).filter((s) => s && visible(s)).sort(byName);

/* ---------- level up ---------- */

function renderLevelUp(main, ch) {
  const d0 = C.derive(ch, get);
  if (d0.total >= 20) {
    main.innerHTML = '<p class="empty">Already level 20.</p>';
    return ch.name;
  }
  if (!ui.lu || ui.lu.id !== ch.id || ui.lu.at !== d0.total) ui.lu = { id: ch.id, at: d0.total, c: ch.levels.at(-1)?.c || '', hp: '', sub: '', feat: '', asi: {}, skills: [], ignore: false };
  const s = ui.lu;
  let todo = []; // what still blocks the level, from the last draw
  const draw = () => {
    const d = C.derive(ch, get);
    const first = !d.total;
    const current = new Set(d.classes.map((c) => c.id));
    const held = d.classes.map((c) => ({ name: c.name, primary: c.info?.primary || { list: [] } }));
    const opts = all('class').map((e) => {
      const info = R.classInfo(e);
      const problems = first || current.has(e.id) ? [] : R.multiclassProblems(held, { name: e.name, primary: info.primary }, d.scores);
      return { e, info, problems, lv: (d.classes.find((c) => c.id === e.id)?.level || 0) + 1 };
    });
    const pick = opts.find((o) => o.e.id === s.c);
    let body = '';
    todo = ['choose a class'];
    if (pick) {
      const { e, info, lv } = pick;
      const newLv = d.total + 1;
      const conMod = d.mods.Constitution;
      const feats = R.featuresAt(info.rows, lv);
      const needSub = lv >= info.subclassLevel && !ch.subs[e.id];
      const subE = ch.subs[e.id] ? get(ch.subs[e.id]) : s.sub ? get(s.sub) : null;
      const subFeats = subE ? R.subclassInfo(subE).features.filter((f) => f.level === lv) : [];
      const grant = feats.map(R.featGrant).find(Boolean);
      const featE = s.feat ? get(s.feat) : null;
      const featI = featE ? R.featInfo(featE) : null;
      const hpOk = first || (Number(s.hp) >= 1 && Number(s.hp) <= info.hitDie);
      const skillsOk = !first || s.skills.length === info.skills.n;
      const asiOk = !featI?.asi || C.asiValid(featI, s.asi);
      todo = [!hpOk && 'enter your Hit Point Die roll', !skillsOk && `pick ${info.skills.n} skills`, !asiOk && 'place the ability increases',
        grant && !s.feat && !s.skipFeat && 'choose a feat (or tick "Choose later")', needSub && !s.sub && !s.skipSub && 'choose a subclass (or tick "Choose later")'].filter(Boolean);
      const featList = grant ? all('feat').filter((f) => grant.includes(f.category)) : [];
      const owned = new Set(ch.feats.map((f) => f.id));
      body = `<section class="box">
        <h3>${esc(e.name)} level ${lv} <span class="dim">(character level ${newLv})</span></h3>
        ${first ? `<p>Hit Points at level 1: d${info.hitDie} maximum <b>${info.hitDie}</b> ${R.signed(conMod)} Constitution.</p>
          <p class="dim">Saving throws: ${esc(info.saves.join(', '))} · Armor: ${esc(info.armor || '—')} · Weapons: ${esc(info.weapons || '—')}</p>
          <h3>Skills: choose ${info.skills.n}</h3><div class="checks">${info.skills.from.map((k) => `<label class="chk"><input type="checkbox" data-lu="skill" value="${esc(k)}"${s.skills.includes(k) ? ' checked' : ''}${d.bgInfo?.skills.includes(k) ? ' disabled title="From your background"' : ''}> ${esc(k)}</label>`).join('')}</div>
          ${skillsOk ? '' : `<p class="warn">${s.skills.length} of ${info.skills.n} picked.</p>`}`
    : `<label class="field">Hit Point Die roll (d${info.hitDie})<span class="tools"><input type="number" min="1" max="${info.hitDie}" inputmode="numeric" data-lu="hp" value="${esc(s.hp)}" placeholder="1-${info.hitDie}">
          <button type="button" data-lu="avg">Average (${R.average(info.hitDie)})</button><button type="button" data-lu="rollhp">Roll</button></span></label>
          <p id="hpline">${hpOk ? hpLine(ch, d, e.id, s) : `<span class="warn">Enter what you rolled on the d${info.hitDie} (1-${info.hitDie}).</span>`}</p>`}
        ${!first && !current.has(e.id) && info.multiclass ? `<p class="dim">Multiclassing into ${esc(e.name)}: ${esc(info.multiclass)}</p>` : ''}
        ${lv >= info.subclassLevel && !ch.subs[e.id] ? `<label class="field">Subclass<select data-lu="sub"><option value="">—</option>${subclassesOf(e).map((x) => `<option value="${esc(x.id)}"${s.sub === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
          ${s.sub ? `<p>${link(get(s.sub), 'Read the subclass')}</p>` : `<label class="chk"><input type="checkbox" data-lu="skipSub"${s.skipSub ? ' checked' : ''}> Choose later</label>`}` : ''}
        ${grant ? `<label class="field">Feat (${esc(grant.join(' or '))})<select data-lu="feat"><option value="">—</option>${featList.map((f) => {
    const bad = R.featProblems(R.featInfo(f), newLv, d.scores);
    const dup = owned.has(f.id) && !R.featInfo(f).repeatable;
    return `<option value="${esc(f.id)}"${s.feat === f.id ? ' selected' : ''}${(bad.length || dup) && !s.ignore ? ' disabled' : ''}>${esc(f.name)}${dup ? ' (taken)' : bad.length ? ` (${esc(bad.join(', '))})` : ''}</option>`;
  }).join('')}</select></label>
          ${featI ? `${featI.prereq ? `<p class="dim">Prerequisite: ${esc(featI.prereq)}</p>` : ''}${featI.asi ? asiPicker('lu', featI.asi.from, s.asi, featI.asi.mode === 'asi' ? 2 : featI.asi.amount)
            + (asiOk ? '' : `<p class="warn">${featI.asi.mode === 'asi' ? 'Pick +2 to one, or +1 to two.' : `Pick +${featI.asi.amount} to one.`}</p>`) : ''}
            ${details(`About ${esc(featE.name)}`, featE.html)}` : `<label class="chk"><input type="checkbox" data-lu="skipFeat"${s.skipFeat ? ' checked' : ''}> Choose later (add it in Setup)</label>`}` : ''}
        <h3>Gained at this level</h3>${feats.concat(subFeats.map((f) => f.name)).length ? '' : '<p class="empty">No new features.</p>'}
        ${feats.map((name) => { const f = info.features.find((x) => x.key === R.featureKey(name)); return f ? details(esc(name), `${f.html}<p><a href="#/e/feature/${esc(e.id.split('/')[0])}/${f.key}">Open feature</a></p>`) : `<p>${esc(name)}</p>`; }).join('')}
        ${subFeats.map((f) => details(`${esc(f.name)} <span class="kind">${esc(subE.name)}</span>`, f.html)).join('')}
        ${tableRow(info.rows[lv])}
        <div class="actions"><button type="button" class="btn" data-lu="go">Take ${esc(e.name)} level ${lv}</button></div>
      </section>`;
    }
    main.innerHTML = `${head(ch, d)}
      <h3>${first ? 'Choose a class' : 'Continue a class or multiclass'}</h3>
      ${first ? '' : `<label class="chk"><input type="checkbox" data-lu="ignore"${s.ignore ? ' checked' : ''}> Ignore prerequisites (DM allows)</label>`}
      <div class="classpick">${opts.sort((a, b) => (current.has(b.e.id) - current.has(a.e.id)) || byName(a.e, b.e)).map((o) => {
    const off = o.problems.length && !s.ignore;
    return `<label class="opt${off ? ' off' : ''}${s.c === o.e.id ? ' on' : ''}"><input type="radio" name="cls" data-lu="cls" value="${esc(o.e.id)}"${s.c === o.e.id ? ' checked' : ''}${off ? ' disabled' : ''}>
      <span><b>${esc(o.e.name)}</b> ${current.has(o.e.id) ? `${o.lv - 1} → ${o.lv}` : first ? `d${o.info.hitDie} · ${esc(o.info.primary.text)}` : '<span class="kind">Multiclass</span>'}
      ${o.problems.length ? `<span class="warn">${esc(o.problems.join('; '))}</span>` : ''}</span></label>`;
  }).join('')}</div>${body}`;
    main.querySelectorAll('.content').forEach(wrapTables);
  };
  main.onchange = (ev) => {
    const t = ev.target;
    const k = t.dataset.lu;
    if (t.dataset.asi === 'lu') s.asi[t.dataset.a] = Number(t.value);
    else if (k === 'cls') Object.assign(s, { c: t.value, sub: '', feat: '', asi: {}, skills: [], hp: '' });
    else if (k === 'sub') s.sub = t.value;
    else if (k === 'feat') { s.feat = t.value; s.asi = {}; }
    else if (k === 'ignore' || k === 'skipSub' || k === 'skipFeat') s[k] = t.checked;
    else if (k === 'skill') s.skills = t.checked ? [...new Set(s.skills.concat(t.value))] : s.skills.filter((x) => x !== t.value);
    else return;
    draw();
  };
  main.oninput = (ev) => { // the roll updates its Hit Point line while typing, without a redraw
    if (ev.target.dataset.lu !== 'hp') return;
    s.hp = ev.target.value;
    const d = C.derive(ch, get);
    const die = R.classInfo(get(s.c)).hitDie;
    const line = main.querySelector('#hpline');
    if (line) line.innerHTML = Number(s.hp) >= 1 && Number(s.hp) <= die ? hpLine(ch, d, s.c, s) : `<span class="warn">Enter what you rolled on the d${die} (1-${die}).</span>`;
  };
  main.onclick = (ev) => {
    const t = ev.target.closest('button[data-lu]');
    if (!t) return;
    const info = R.classInfo(get(s.c));
    if (t.dataset.lu === 'avg') s.hp = String(R.average(info.hitDie));
    else if (t.dataset.lu === 'rollhp') { s.hp = String(R.rollD(info.hitDie)); toast(`d${info.hitDie}: <b>${s.hp}</b>`); }
    else if (t.dataset.lu === 'go') {
      draw(); // picks up a roll typed just before the tap
      if (todo.length) { toast(`First ${esc(todo.join(', '))}.`); return; }
      C.levelUp(ch, C.derive(ch, get), s.c, { hp: s.hp, sub: s.sub, feat: s.feat ? { id: s.feat, asi: s.asi } : null, skills: s.skills }, get);
      C.saveChar(ch);
      ui.lu = null;
      location.hash = `#/char/${ch.id}`;
      return;
    }
    draw();
  };
  draw();
  return `${ch.name}: level up`;
}

// "Hit Points +9: 6 rolled, +1 Constitution, +2 Tough" for the level being taken (feat and subclass included)
function hpLine(ch, d, c, s) {
  const trial = C.normalize(JSON.parse(JSON.stringify(ch)));
  trial.levels.push({ c, hp: Number(s.hp) });
  if (s.sub) trial.subs[c] = s.sub;
  if (s.feat) trial.feats.push({ id: s.feat, lvl: trial.levels.length, asi: s.asi });
  const after = C.derive(trial, get);
  const con = after.mods.Constitution;
  const before = new Map(d.hpBonuses.map((b) => [b.name, b.n]));
  const parts = [`${s.hp} rolled`, `${R.signed(con)} Constitution`];
  if (con !== d.mods.Constitution) parts.push(`${R.signed((con - d.mods.Constitution) * d.total)} earlier levels (new Constitution)`);
  for (const b of after.hpBonuses) if (b.n !== (before.get(b.name) || 0)) parts.push(`${R.signed(b.n - (before.get(b.name) || 0))} ${esc(b.name)}`);
  return `Hit Points <b>${R.signed(after.hpMax - d.hpMax)}</b>: ${parts.join(', ')} → maximum <b>${after.hpMax}</b>`;
}

function tableRow(row) {
  const cells = Object.entries(row || {}).filter(([k, v]) => !/Features$/.test(k) && v && v !== '-' && v !== '—');
  return cells.length ? `<p class="dim">${cells.map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' · ')}</p>` : '';
}
