import { esc } from '../util.js';
import * as R from '../rules.js';
import * as C from '../character.js';
import * as P from '../play.js';
import { effectText, liveText, advText, itemNotes, setCharges, dawn } from '../items.js';
import { rollDice } from '../dice.js';
import { journal, portraits, byDate, heading, dateText } from '../journal.js';
import { portrait, importPortrait, faceHtml } from '../portraits.js';
import { faceButton } from './portrait.js';
import { shareChar, isShared, tellInitiative } from '../party.js';
import { fitsShape, SHIFTS, shiftInto, endForm, formOver, castBlock, summonsFor, addPet, hurtPet, makeRoom } from '../forms.js';
import { spiritsOf, statsOf } from '../statblock.js';
import { pickShift } from './shift.js';
import { usesLeft, setUses } from '../fight.js';
import { addCombatant } from './combat.js';
import { show as showRoll, rollCheck, rollDamage, conditionChips, conditionLinks, toggled, concentrationLost } from './playui.js';
import { keptLine } from './account.js';
import { account } from '../sync.js';
import { get, byName, all, link, ab, ORD, ranked, details, icon, removeBtn, toast, dropUndo, ask, redraw, patch, section, setSections, rememberSection } from './charui.js';
import { STEPS, buildView, buildClick, buildChange, buildInput, settle, renderLevelUp, openChoices, choiceHref, choiceText, sourcesHtml } from './build.js';

const TABS = [['sheet', 'Sheet'], ['features', 'Features'], ['spells', 'Spells'], ['gear', 'Gear'], ['notes', 'Notes'], ['build', 'Build']];

const head = (ch, d) => `<div class="detail-head charhead">${faceButton(ch)}<div><h2 data-live="name">${esc(ch.name)}</h2><div class="metaline" data-live="sum">${esc(summary(ch, d))}</div></div></div>`;

export function summary(ch, d) {
  const cls = d.classes.map((c) => `${c.name} ${c.level}${c.sub ? ` (${c.sub.name})` : ''}`).join(' / ');
  return [d.classes.length > 1 && `Level ${d.total}`, cls || 'No class yet', d.species?.name, d.bg?.name].filter(Boolean).join(', ');
}

/* ---------- list ---------- */

// Asks first; true when the character was deleted.
async function confirmDelete(ch) {
  if (!await ask({ title: `Delete ${ch.name}?`, text: `${account() ? 'This deletes it on all your devices. ' : ''}You can't undo this, so export it first if you want a copy.`, ok: 'Delete character', danger: true })) return false;
  if (isShared(ch.id)) shareChar(ch.id, false);
  C.deleteChar(ch.id);
  portraits.remove(ch.id);
  return true;
}

const share = (hp, max) => Math.max(0, Math.min(1, max ? hp / max : 0));
// One character in a list: name, build and current Hit Points. extra: a button after the link
export function charCard(ch, extra = '') {
  const d = C.derive(ch, get);
  const hp = ch.hp.cur ?? d.hpMax;
  return `<div class="pc"><a href="#/char/${esc(ch.id)}"><span class="face">${faceHtml(ch.id)}</span><div class="who"><div class="name">${esc(ch.name)}</div><div class="sub">${esc(summary(ch, d))}</div></div>
    ${d.total ? `<div class="hp"><span class="sr">Hit Points</span><b>${hp}</b> / ${d.hpMax}<span class="meter"><i style="transform:scaleX(${share(hp, d.hpMax)})"></i></span></div>` : ''}</a>${extra}</div>`;
}

export function newCharacter() {
  const ch = C.newChar();
  C.saveChar(ch);
  location.hash = `#/char/${ch.id}/build`;
}

export function renderChars(main) {
  const draw = () => {
    const chars = Object.values(C.getChars()).map(C.normalize).sort(byName);
    main.innerHTML = `<div class="actions"><button type="button" class="btn primary" data-act="new">New character</button>
      <label class="btn file">Import<input type="file" accept=".json,application/json" hidden data-act="import"></label></div>
      ${chars.length ? `<div class="chars">${chars.map((ch) => charCard(ch, `<button type="button" class="rm" data-act="delete" data-v="${esc(ch.id)}" aria-label="Delete ${esc(ch.name)}">${icon('x')}</button>`)).join('')}</div>`
        : '<p class="empty">No characters yet. Make one or import a file.</p>'}${keptLine()}`;
  };
  main.onclick = async (ev) => {
    if (ev.target.closest('[data-act="new"]')) newCharacter();
    const del = ev.target.closest('[data-act="delete"]');
    if (del) {
      const ch = C.getChar(del.dataset.v);
      if (!ch || await confirmDelete(ch)) draw();
    }
  };
  main.onchange = async (ev) => {
    if (ev.target.dataset.act !== 'import' || !ev.target.files[0]) return;
    try {
      const data = JSON.parse(await ev.target.files[0].text());
      for (const ch of [].concat(data.character || data)) {
        if (!ch || typeof ch !== 'object' || !Array.isArray(ch.levels)) throw new Error('not a character');
        const all = C.getChars();
        if (all[ch.id] && !await ask({ title: `Replace ${all[ch.id].name}?`, text: 'You already have this character. Importing overwrites it.', ok: 'Replace', danger: true })) continue;
        C.saveChar(C.normalize(ch));
        if (ch === data.character) importPortrait(ch.id, data.portrait);
      }
      draw();
    } catch {
      toast('That\'s not a character file. Pick a .json you exported from here.');
    }
  };
  draw();
  return 'Characters';
}

/* ---------- character ---------- */

const ui = { spellQ: '', spellLv: null, itemQ: '', hpN: '', petN: {}, at: '', cast: null }; // view state kept while the app stays open

export function renderChar(main, id, tab = 'sheet', step = '') {
  const ch = C.getChar(id);
  if (!ch) {
    main.innerHTML = '<p class="empty">This character isn\'t on this device.</p>';
    return 'Not found';
  }
  if ([C.adoptHandPicks(ch, get), C.adoptGear(ch)].some(Boolean)) C.saveChar(ch);
  if (tab === 'levelup' && ch.form) { endForm(ch); C.saveChar(ch); } // level up out of the form
  if (tab === 'levelup') return renderLevelUp(main, ch, head);
  let cur = tab === 'setup' ? 'build' : TABS.some(([k]) => k === tab) ? tab : 'sheet';
  if (!ch.levels.length && cur === 'sheet') cur = 'build'; // nothing to show yet
  if (ui.at !== `${id}/${cur}`) Object.assign(ui, { at: `${id}/${cur}`, spellQ: '', spellLv: null, itemQ: '', cast: null });
  const at = STEPS.some(([k]) => k === step) ? step : 'class';
  const save = () => C.saveChar(ch);
  const derive = () => { const d = C.derive(ch, get); return (cur === 'build' && d.own) || d; }; // Build shows the character, not its form
  const view = () => {
    const d = derive();
    const body = cur === 'build' ? buildView(ch, d, at) : { sheet: sheetTab, features: featuresTab, spells: spellsTab, gear: gearTab, notes: notesTab }[cur](ch, d);
    return `${head(ch, d)}${ch.levels.length ? `<nav class="tabs" aria-label="Character">${TABS.map(([k, n]) => `<a href="#/char/${esc(ch.id)}/${k}"${k === cur ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>` : ''}
      <div class="char">${body}</div>`;
  };
  const draw = () => { redraw(main, view()); settle(main); };
  main.onclick = async (ev) => {
    rememberSection(ev);
    const t = ev.target.closest('[data-act]');
    if (!t || ['INPUT', 'SELECT', 'TEXTAREA', 'LABEL'].includes(t.tagName)) return;
    dropUndo();
    const d = derive();
    const r = await buildClick(ch, d, t) ?? await handle(ch, d, t);
    if (r === 'gone' || r === false) return;
    if (r !== 'view') save();
    if (location.hash.startsWith(`#/char/${ch.id}`)) draw(); // left while a dialog was open
  };
  main.onchange = (ev) => {
    const t = ev.target;
    if (!t.dataset.act && !t.dataset.f && !t.dataset.asi && !t.dataset.pick && !t.dataset.kit && !t.dataset.kittool) return;
    dropUndo();
    const d = derive();
    if (!buildChange(ch, d, t) && set(ch, d, t) === false) return;
    save();
    // typed fields only refresh the numbers that depend on them: a full redraw would swallow the tap that ended the typing
    if (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'file'].includes(t.type))) patch(main, view());
    else draw();
  };
  main.oninput = (ev) => { // live search: only the result list redraws, so the box keeps focus
    const t = ev.target;
    if (buildInput(main, t)) return;
    if (t.dataset.f === 'hpN') { ui.hpN = t.value; return; }
    if (t.dataset.petn) { ui.petN[t.dataset.petn] = t.value; return; }
    const box = main.querySelector('#results');
    if (!box) return;
    if (t.dataset.act === 'spellq') { ui.spellQ = t.value; box.innerHTML = spellResults(ch, C.derive(ch, get)); }
    if (t.dataset.act === 'itemq') { ui.itemQ = t.value; box.innerHTML = itemResults(); }
  };
  main.onsubmit = (ev) => ev.preventDefault();
  draw();
  return ch.name;
}

// clicks on [data-act] buttons; false when nothing changed
async function handle(ch, d, t) {
  const a = t.dataset.act;
  const v = t.dataset.v;
  const n = Number(v);
  const before = JSON.stringify(ch);
  const undo = () => { C.saveChar(C.normalize(JSON.parse(before))); window.dispatchEvent(new CustomEvent('dnd-refresh')); };
  if (a === 'roll') {
    const { kind, label, from } = t.dataset;
    const worn = kind === 'initiative' ? d.initNotes : itemNotes(d.adv, kind === 'check' ? label : kind, from ? Number(from) : null);
    rollCheck(label, n, kind ? P.rollNotes(ch.conds, kind, t.dataset.ab).concat(worn) : [], Number(t.dataset.crit) || 20);
    return false;
  }
  if (a === 'dmg') { rollDamage(t.dataset.label, v, t.dataset.alt); return false; }
  if (a === 'cast') return cast(ch, d, get(v), undo, ownSpell(d, t.dataset.k));
  if (a === 'castdone') { ui.cast = null; return 'view'; }
  if (a === 'cond') {
    ch.conds = toggled(ch.conds, v);
    if (ch.conc && P.endsConcentration(ch.conds)) { toast(`You lose concentration on <b>${esc(ch.conc.name)}</b>.`, undo); ch.conc = null; }
  } else if (a === 'exh') ch.exhaustion = Math.max(0, Math.min(6, (ch.exhaustion || 0) + n));
  else if (a === 'endconc') { toast(`Stopped concentrating on <b>${esc(ch.conc?.name)}</b>.`, undo); ch.conc = null; }
  else if (a === 'deathroll') {
    const die = R.rollD(20);
    const what = { up: 'You\'re back up with 1 Hit Point.', success: 'Success.', failure: 'Failure.', failures: 'A 1: two failures.', stable: 'Third success: you\'re Stable.', dead: 'Third failure: you die.' }[C.deathSave(ch, die, -d.exh)];
    showRoll({ label: 'Death Save', total: die - d.exh, how: `Rolled ${die}${d.exh ? `, −${d.exh} from Exhaustion` : ''}. ${what}`, d20: true, tone: die === 20 ? ' crit' : die === 1 ? ' fumble' : '', alts: [] });
  }
  else if (a === 'short') { C.shortRest(ch, d); toast('<b>Short Rest</b> finished.', undo); }
  else if (a === 'long') {
    const back = dawn(ch, d.items); // a Long Rest usually ends after dawn
    C.longRest(ch, d);
    toast(`<b>Long Rest</b> finished.${back.length ? ` Charges back at dawn: ${back.map(([name, x]) => `${esc(name)} <b>${x}</b>`).join(', ')}.` : ''}`, undo);
  } else if (a === 'charge') { const c = d.items[n].charges[t.dataset.p]; setCharges(ch.items[n], c, c.left + Number(t.dataset.by)); }
  else if (a === 'spendcharges') {
    const { e } = d.items[n];
    const c = d.items[n].charges[t.dataset.p];
    const got = Number((await ask({ title: c.name ? `${e.name}: ${c.name}` : e.name, text: `${c.left} charges left.`, ok: 'Spend', fields: [{ name: 'n', label: 'Charges to spend', type: 'number', min: 1, max: c.left }] }))?.n);
    if (!(got > 0)) return false;
    setCharges(ch.items[n], c, c.left - got);
  } else if (a === 'rollcharges') {
    const got = rollDice(d.items[n].charges[0].roll);
    Object.assign(ch.items[n], { max: got.total, spent: 0 });
    showRoll({ label: `${d.items[n].e.name}, charges`, total: got.total, how: `Rolled ${got.how}`, alts: [] });
  }
  else if (a === 'hd') {
    const got = await ask({ title: 'Spend a Hit Point Die', text: `Your Constitution modifier (${R.signed(d.mods.Constitution)}) gets added.`, ok: 'Heal',
      fields: [{ name: 'roll', label: `d${n} roll`, type: 'number', min: 1, max: n, roll: n }] });
    const roll = Number(got?.roll);
    if (!(roll >= 1 && roll <= n)) return false;
    toast(`Healed <b>${C.spendHitDie(ch, d, n, roll)}</b> Hit Points.`);
  } else if (a === 'dmgtake' || a === 'healtake' || a === 'temp') {
    const x = Number(ui.hpN);
    if (!(x > 0)) return false;
    if (a === 'dmgtake') {
      const { fails } = C.damage(ch, d, x);
      if (fails) toast(ch.death.f >= 3 ? 'That was enough damage to kill you.' : 'Damage at 0 Hit Points: one failed Death Save.', undo);
      if (ch.conc && ch.hp.cur === 0) { toast(`You're down and lose concentration on <b>${esc(ch.conc.name)}</b>.`, undo); ch.conc = null; }
      else if (ch.conc) {
        ui.hpN = '';
        C.saveChar(ch); // the damage counts, whatever happens to the dialog
        if (await concentrationLost({ who: ch.name, spell: ch.conc.name, damage: x, bonus: d.saves.Constitution.bonus, advantage: d.feats.some((f) => f.e?.name === 'War Caster') })) ch.conc = null;
      }
    }
    else if (a === 'healtake') C.heal(ch, d, x);
    else ch.hp.temp = Math.max(ch.hp.temp || 0, x); // Temporary Hit Points don't stack: keep the higher
    ui.hpN = '';
    if (d.form && formOver(ch) && !ch.conc) toast('You\'re back in your own form.', undo);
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
    const got = await ask({ title: v, text: `${r.max - r.used} points left.`, ok: 'Spend', fields: [{ name: 'n', label: 'Points to spend', type: 'number', min: 1, max: r.max - r.used }] });
    const x = Number(got?.n);
    if (!(x > 0)) return false;
    ch.used[v] = Math.min(r.max, r.used + x);
  } else if (a === 'death') {
    const k = t.dataset.k;
    const i = Number(t.dataset.i);
    ch.death[k] = ch.death[k] >= i + 1 ? i : i + 1;
  } else if (a === 'insp') ch.insp = !ch.insp;
  else if (a === 'initiative') {
    const notes = P.rollNotes(ch.conds, 'initiative').concat(d.initNotes);
    const roll = rollCheck('Initiative', d.init, notes);
    addCombatant(ch, roll);
    tellInitiative(ch.id, roll);
    toast(`Added to <a href="#/combat">Combat</a> with initiative <b>${roll}</b>.${notes.length ? ` ${esc(notes.join(' '))}.` : ''}`);
    return false;
  } else if (a === 'sections') { setSections(v === 'open', t.dataset.k.split(',')); return 'view'; }
  else if (a === 'spelllv') { ui.spellLv = v === 'all' ? null : n; return 'view'; }
  else if (a === 'rmspell') { ch.spells = ch.spells.filter((s) => s.id !== v); toast(`Removed <b>${esc(get(v)?.name)}</b>.`, undo); }
  else if (a === 'addspell') {
    // casters other than the Wizard (who prepares from a spellbook) have what they learn prepared
    const room = d.casting.length && !d.casting.some((c) => c.name === 'Wizard') && d.spellCount.prepared < d.casting.reduce((t2, c) => t2 + c.prepared, 0);
    if (!ch.spells.some((s) => s.id === v)) ch.spells.push({ id: v, prep: !!room && get(v)?.level > 0 });
  }
  else if (a === 'rmitem') { const [it] = ch.items.splice(n, 1); C.capHp(ch, get); toast(`Removed <b>${esc(get(it.id)?.name || it.name)}</b>.`, undo); }
  else if (a === 'additem') ch.items.push({ id: v, qty: 1, eq: false, att: false, bonus: R.itemBonus(get(v)), ...(get(v)?.brew ? { name: get(v).name } : {}) }); // homebrew can disappear: keep its name
  else if (a === 'customitem') {
    const name = (await ask({ title: 'Add your own item', ok: 'Add item', fields: [{ name: 'name', label: 'Item name' }] }))?.name.trim();
    if (!name) return false;
    ch.items.push({ name, qty: 1, eq: false, att: false, bonus: 0 });
  } else if (a === 'shape') {
    const use = d.resources.find((r) => r.name === 'Wild Shape');
    if (use && use.used >= use.max) { toast('No uses of <b>Wild Shape</b> left.'); return false; }
    if (use) ch.used['Wild Shape'] = (ch.used['Wild Shape'] || 0) + 1;
    shiftInto(ch, d, get(v));
    toast(`You're a <b>${esc(get(v).name)}</b>, with ${ch.hp.temp} Temporary Hit Points.`, undo);
  } else if (a === 'othershift') {
    if (!await shiftBy(ch, d, shiftWays(d), undo)) return false;
  }
  else if (a === 'leaveform') { endForm(ch); toast(`Back in your own form.${ch.hp.temp ? ` You keep the ${ch.hp.temp} Temporary Hit Points.` : ''}`, undo); }
  else if (a === 'rmform') ch.forms = ch.forms.filter((x) => x !== v);
  else if (a === 'summon') {
    const src = get(v);
    const i = Number(t.dataset.i);
    const fields = petFields(d, src, i);
    const got = fields.length ? await ask({ title: `Add ${spiritsOf(src)[i].name}`, text: 'This doesn\'t use a spell slot. To use one, cast the spell on the Spells tab.', ok: 'Add', fields }) : {};
    if (!got) return false;
    addPet(ch, src, { i, kind: got.kind, lvl: Number(got.lvl) || src.level || 0 });
  } else if (a === 'addpet') {
    const list = all('monster');
    const name = (await ask({ title: 'Add a creature', ok: 'Add', fields: [{ name: 'name', label: 'Any monster or animal', suggest: list.map((e) => e.name) }] }))?.name.trim().toLowerCase();
    if (!name) return false;
    const e = list.find((x) => x.name.toLowerCase() === name) || ranked(list, name)[0];
    if (!e) { toast('No creature has that name.'); return false; }
    addPet(ch, e);
  } else if (a === 'rmpet') { const p = d.pets.find((x) => x.id === v); ch.pets = ch.pets.filter((x) => x.id !== v); toast(`<b>${esc(p?.name)}</b> is gone.`, undo); }
  else if (a === 'namepet') {
    const p = d.pets.find((x) => x.id === v);
    const got = await ask({ title: `Name of the ${p.e?.name || 'creature'}`, ok: 'Save', fields: [{ name: 'name', label: 'Name', value: p.name }] });
    if (!got?.name.trim()) return false;
    ch.pets.find((x) => x.id === v).name = got.name.trim();
  } else if (a === 'pethurt' || a === 'petheal') {
    const x = Number(ui.petN[v]);
    if (!(x > 0)) return false;
    hurtPet(ch, d.pets.find((p) => p.id === v), a === 'pethurt' ? -x : x);
    ui.petN[v] = '';
  } else if (a === 'petcond') { const p = ch.pets.find((x) => x.id === t.dataset.p); p.conds = toggled(p.conds || [], v); }
  else if (a === 'petuse') {
    const p = ch.pets.find((x) => x.id === t.dataset.p);
    const u = d.pets.find((x) => x.id === t.dataset.p).uses.find((x) => x.name === v);
    setUses(p, u, usesLeft(p, u) + Number(t.dataset.by));
  } else if (a === 'rmextra') ch.extras = ch.extras.filter((x) => x !== v);
  else if (a === 'addres') {
    const got = await ask({ title: 'Add a limited use', ok: 'Add', fields: [{ name: 'name', label: 'Name' }, { name: 'max', label: 'Uses', type: 'number', min: 1, max: 99, value: 1 },
      { name: 'reset', label: 'Comes back after a', options: [['long', 'Long Rest'], ['short', 'Short Rest']] }] });
    const name = got?.name.trim();
    if (!name || !(Number(got.max) > 0)) return false;
    if (d.resources.some((r) => r.name === name)) { toast(`You already have a limited use called <b>${esc(name)}</b>.`); return false; }
    ch.res.push({ name, max: Number(got.max), reset: got.reset });
  } else if (a === 'rmres') ch.res = ch.res.filter((r) => r.name !== v);
  else if (a === 'export') {
    download(`${ch.name.replace(/[^\w-]+/g, '_') || 'character'}.json`, { character: ch, ...(portrait(ch.id)?.data ? { portrait: portrait(ch.id).data } : {}) });
    return false;
  } else if (a === 'delete') {
    if (!await confirmDelete(ch)) return false;
    location.hash = '#/chars';
    return 'gone';
  } else return false;
  return true;
}

// changes in inputs and selects ([data-f] fields, [data-act] toggles)
function set(ch, d, t) {
  const val = t.type === 'checkbox' ? t.checked : t.value;
  const num = Number(t.value) || 0;
  const f = t.dataset.f;
  if (f) {
    const [k, sub] = f.split('.');
    if (k === 'base') ch.base[sub] = Math.max(1, Math.min(30, num || 10));
    else if (k === 'bonus') ch.bonus[sub] = num;
    else if (k === 'coins') ch.coins[sub] = Math.max(0, num);
    else if (k === 'ac') ch.ac[sub] = sub === 'override' ? (num || null) : num;
    else if (k === 'hp') ch.hp[sub] = Math.max(0, num);
    else if (k === 'lvlhp') {
      const l = ch.levels[Number(sub)];
      l.hp = Math.max(1, Math.min(get(l.c) ? R.classInfo(get(l.c)).hitDie : 12, num));
    }
    else if (k === 'name') ch.name = String(val).trim() || 'Unnamed';
    else if (['player', 'notes'].includes(k)) ch[k] = val;
    else if (['hpAdj', 'speedMisc', 'exhaustion'].includes(k)) ch[k] = num;
    else return false;
    return true;
  }
  const a = t.dataset.act;
  if (a === 'prep') { const s = ch.spells.find((x) => x.id === t.dataset.v); if (s) s.prep = t.checked; }
  else if (['qty', 'eq', 'att', 'live', 'bonus'].includes(a)) {
    const it = ch.items[Number(t.dataset.i)];
    it[a] = ['eq', 'att', 'live'].includes(a) ? t.checked : a === 'qty' ? Math.max(0, num) : num;
    C.capHp(ch, get);
  } else if (a === 'addform') { if (t.value) ch.forms = [...new Set([...(ch.forms || []), t.value])]; }
  else if (['kind', 'base'].includes(a)) {
    ch.items[Number(t.dataset.i)][a] = t.value;
    C.capHp(ch, get);
  } else return false;
  return true;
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
const rollBtn = (label, bonus, kind = '', crit = 0, from = null) => `<button type="button" class="rb" data-act="roll" data-label="${esc(label)}" data-v="${bonus}"${kind ? ` data-kind="${kind}"` : ''}${crit ? ` data-crit="${crit}"` : ''}${from != null ? ` data-from="${from}"` : ''}>${R.signed(bonus)}</button>`;
const damageBtn = (label, dice, text, alt = 'crit') => `<button type="button" class="rb" data-act="dmg" data-label="${esc(label)}" data-v="${esc(dice)}" data-alt="${alt}">${esc(text)}</button>`;

// Items that always give Advantage or Disadvantage on a skill, shown next to it
const mark = (d, skill) => {
  const all = d.adv.filter((x) => x.on === skill && !x.when);
  return all.length ? `, ${all.some((x) => x.bad) ? 'Dis.' : 'Adv.'}` : '';
};

function sheetTab(ch, d) {
  const hp = ch.hp.cur ?? d.hpMax;
  const down = hp === 0;
  const open = openChoices(d);
  return `${open.length ? `<div class="box open">${section('choices', `${open.length === 1 ? '1 choice' : `${open.length} choices`} left`, '', `<ul>${open.map((c) => `<li><a href="${choiceHref(ch, c)}">${esc(choiceText(c))}</a></li>`).join('')}</ul>`, open.length <= 2)}</div>` : ''}
    <section class="vital"><div class="vtop">
      <div class="hpnum"><span class="lbl">Hit Points${hp > 0 && hp <= d.hpMax / 2 ? ', Bloodied' : ''}</span><div class="vval"><b>${hp}</b> / ${d.hpMax}${ch.hp.temp ? `<span class="temp">+${ch.hp.temp} temp</span>` : ''}</div></div>
      <div class="hd"><span class="lbl">Hit Point Dice</span><div class="vval">${d.hitDice.map((h) => `<button type="button" class="chip" data-act="hd" data-v="${h.die}"${h.used >= h.n ? ' disabled' : ''} aria-label="Spend a d${h.die}, ${h.n - h.used} of ${h.n} left">d${h.die} ${h.n - h.used}/${h.n}</button>`).join('')}</div></div></div>
      <div class="hpbar"><i data-bar="hp" style="transform:scaleX(${share(hp, d.hpMax)})"></i></div>
      <div class="tools"><input type="number" min="1" inputmode="numeric" placeholder="Amount" data-f="hpN" value="${esc(ui.hpN)}" aria-label="Amount">
      <button type="button" data-act="dmgtake">Damage</button><button type="button" data-act="healtake">Heal</button><button type="button" data-act="temp">Temp</button></div>
      ${d.form ? `<p class="conc">In the form of <b>${link(d.form)}</b>${ch.form.by ? ` (${esc(SHIFTS[ch.form.by].name)})` : ''} <button type="button" class="chip" data-act="leaveform">Leave</button></p>` : ''}
      ${down ? `<div class="death"><span>Death Save successes ${pips(3, ch.death.s, 'data-act="death" data-k="s"', 'Success ')}</span>
        <span>Failures ${pips(3, ch.death.f, 'data-act="death" data-k="f"', 'Failure ')}</span>
        ${ch.death.f >= 3 ? '<b>Dead</b>' : ch.death.s >= 3 ? '<b>Stable</b>' : '<button type="button" class="chip" data-act="deathroll">Roll Death Save</button>'}</div>` : ''}</section>
    ${ch.conc ? `<p class="conc">Concentrating on ${ch.conc.id && get(ch.conc.id) ? link(get(ch.conc.id)) : `<b>${esc(ch.conc.name)}</b>`} <button type="button" class="chip" data-act="endconc">End</button></p>` : ''}
    <div class="actions row4"><button type="button" class="btn" data-act="short">Short rest</button><button type="button" class="btn" data-act="long">Long rest</button>
      <button type="button" class="btn" data-act="initiative" aria-label="Roll initiative and add to Combat">Initiative</button>${d.total < 20 ? `<a class="btn" href="#/char/${esc(ch.id)}/levelup">Level up</a>` : ''}</div>
    <div class="stats">
      <div class="stat"><span class="lbl">AC</span><b>${d.ac}</b><span class="dim">${esc(d.acNote)}</span></div>
      <div class="stat"><span class="lbl">Initiative</span>${rollBtn('Initiative', d.init, 'initiative')}</div>
      <div class="stat"><span class="lbl">Speed</span><b>${d.speed}</b><span class="dim">ft</span>${Object.entries(d.speeds).map(([k, x]) => `<span class="dim">${k} ${x.ft}</span>`).join('')}</div>
      <div class="stat"><span class="lbl">Prof. Bonus</span><b>${R.signed(d.pb)}</b></div>
      <div class="stat"><span class="lbl">Passive Perc.</span><b>${d.passive}</b></div>
      <div class="stat"><span class="lbl">Inspiration</span><button type="button" class="pip big${ch.insp ? ' on' : ''}" data-act="insp" aria-label="Heroic Inspiration"></button></div>
    </div>
    ${ch.conds.length ? `<p class="warn">${conditionLinks(ch.conds)}</p>` : ''}
    ${ch.exhaustion ? `<p class="warn">Exhaustion ${ch.exhaustion}: −${d.exh} on d20 rolls and −${5 * ch.exhaustion} ft Speed, already counted.${ch.exhaustion >= 6 ? ' At level 6 you die.' : ''}</p>` : ''}
    ${section('conds', 'Conditions', ch.conds.concat(ch.exhaustion ? `Exhaustion ${ch.exhaustion}` : []).join(', ') || 'None', `${conditionChips(ch.conds, 'data-act="cond"')}
      <div class="exh"><a href="#/e/condition/exhaustion">Exhaustion</a> <span class="stepper"><button type="button" data-act="exh" data-v="-1" aria-label="One level less"${ch.exhaustion ? '' : ' disabled'}>${icon('minus')}</button><b>${ch.exhaustion || 0}</b><button type="button" data-act="exh" data-v="1" aria-label="One level more"${ch.exhaustion >= 6 ? ' disabled' : ''}>${icon('plus')}</button></span></div>`, false)}
    <div class="abil">${R.ABILITIES.map((a) => `<div class="ab"><span class="lbl"><span aria-hidden="true">${ab(a)}</span><span class="sr">${a}</span></span>
      ${rollBtn(`${a} check`, d.checks[a], 'check')}<span class="score">${d.scores[a]}</span>
      <button type="button" class="sv${d.saves[a].prof ? ' on' : ''}" data-act="roll" data-label="${a} save" data-kind="save" data-ab="${a}" data-v="${d.saves[a].bonus}">Save <b>${R.signed(d.saves[a].bonus)}</b></button></div>`).join('')}</div>
    <h3>Skills</h3><div class="skills">${Object.entries(d.skills).map(([s, k]) =>
      `<button type="button" class="sk" data-act="roll" data-label="${esc(s)}" data-kind="check" data-v="${k.bonus}" title="${esc(k.src)}"><span class="pr p${k.prof}"></span><b class="rb">${R.signed(k.bonus)}</b> <span class="skn">${esc(s)}${k.prof ? `<span class="sr"> (${['', 'proficient', 'Expertise'][k.prof]})</span>` : ''}</span> <span class="dim">${ab(k.ability)}${mark(d, s)}</span></button>`).join('')}</div>
    <p class="legend"><span>Tap to roll</span> <a href="#/dice">Past rolls</a> <span class="pr p1"></span> Proficient <span class="pr p2"></span> Expertise</p>
    <dl class="facts">${[['Languages', d.langs], ['Tools', d.tools], ...[['Advantage', false], ['Disadvantage', true]].map(([k, bad]) => [`${k} from items`, d.adv.filter((x) => x.bad === bad).map((x) => `${advText(x)} (${x.name})`)])].filter(([, l]) => l.length).map(([k, l]) => `<div><dt>${k}</dt><dd>${esc(l.join(', '))}</dd></div>`).join('')}</dl>
    ${section('sources', 'Proficiencies by source', '', sourcesHtml(d) || '<p class="empty">None yet.</p>', false)}
    ${d.form ? `<h3>Attacks</h3>${actsHtml(P.monsterActions(d.form.html), d.form.name, !ch.form.by && d.shape?.radiant)}${!ch.form.by && d.shape?.extra ? `<div class="atk"><b>Improved Lunar Radiance</b>${damageBtn('Improved Lunar Radiance', d.shape.extra, `${d.shape.extra} Radiant`)}<span class="dim">extra, once per turn on a hit</span></div>` : ''}${details('Stat block', `<div class="t-monster">${d.form.html}</div>`)}` : ''}
    ${d.attacks.length ? `<h3>Attacks</h3>${d.attacks.map((w) => `<div class="atk"><a href="#/e/${esc(w.id)}">${esc(w.name)}</a>
      ${rollBtn(`${w.name} attack`, w.hit, 'attack', w.crit, w.at)} ${w.ways.length > 1 ? `<div class="ways">${w.ways.map((x) => `<span><span class="dim">${esc(x.label)}</span> ${damageBtn(`${w.name} damage, ${x.label.toLowerCase()}`, x.roll, x.dmg)}</span>`).join('')}</div>` : damageBtn(`${w.name} damage`, w.ways[0].roll, w.dmg)}
      <span class="dim">${esc([w.mastery && `Mastery: ${w.mastery}`, w.props, ...w.notes].filter(Boolean).join('; '))}</span></div>`).join('')}` : ''}
    ${shapeHtml(ch, d)}${petsHtml(ch, d)}
    ${section('othershift', 'Polymorph and other forms', d.form && ch.form.by ? SHIFTS[ch.form.by].name : '', `<div class="checks"><button type="button" class="chip" data-act="othershift">Change form</button></div><p class="hint">For spells that change your form. Your sheet uses the new stats until the form ends.</p>`, false)}
    ${resourcesHtml(d)}
    ${d.slots.some(Boolean) || d.pact ? `<h3>Spell slots <a class="small" href="#/char/${esc(ch.id)}/spells">Open spells</a></h3>${slotsHtml(ch, d)}` : ''}`;
}

// An item's charges: one less, one more, or several at once
function chargesHtml(it, i, c, p) {
  const name = esc(c.name || it.e.name);
  if (c.roll) return `<button type="button" class="chip" data-act="rollcharges" data-v="${i}" aria-label="Roll the charges of ${name}">Roll ${esc(c.roll)} charges</button>`;
  const step = (by, off, what, word) => `<button type="button" data-act="charge" data-v="${i}" data-p="${p}" data-by="${by}"${off ? ' disabled' : ''} aria-label="${word} a charge of ${name}">${icon(what)}</button>`;
  return `<span class="charges"><span class="stepper">${step(-1, !c.left, 'minus', 'Spend')}<b>${c.left}/${c.max}</b>${step(1, c.left >= c.max, 'plus', 'Regain')}</span>${c.max > 5 ? `<button type="button" class="chip" data-act="spendcharges" data-v="${i}" data-p="${p}"${c.left ? '' : ' disabled'} aria-label="Spend charges of ${name}">Spend</button>` : ''}</span>`;
}
const regainText = (c) => (c.roll ? '' : !c.regain ? 'Doesn\'t recharge' : `Regains ${c.regain} at dawn`);

const crText = (e) => `CR ${e.cr}`;
// Attacks and saves of a form or companion. radiant: also offers Radiant damage
function actsHtml(acts, who, radiant = false) {
  return acts.map((a) => {
    const parts = a.parts.map((p) => damageBtn(`${who}: ${a.name}${p.only ? ' extra' : ''} damage`, p.dice, `${p.dice} ${p.type}`, a.hit != null ? 'crit' : a.half ? 'half' : 'none') + (p.only ? ` <span class="dim">${esc(p.only)}</span>` : '')).join(' ');
    const main = a.parts.filter((p) => !p.only);
    const moon = radiant && a.hit != null && main.length ? `${damageBtn(`${who}: ${a.name} damage, Radiant`, main.map((p) => p.dice).join(' + '), 'or Radiant')}` : '';
    return `<div class="atk"><b>${esc(a.name)}</b>${a.hit != null ? rollBtn(`${who}: ${a.name}`, a.hit, 'attack') : ''}${parts}${moon}${a.save ? `<span class="dim">DC ${a.save.dc} ${a.save.ability} save${a.half ? ', half on a success' : ''}</span>` : ''}</div>`;
  }).join('');
}
function shapeHtml(ch, d) {
  if (!d.shape) return '';
  const forms = (ch.forms || []).map(get).filter(Boolean).sort(byName);
  const s = d.shape;
  const more = all('monster').filter((e) => fitsShape(s, e) && !forms.includes(e)).sort((a, b) => b.cr_num - a.cr_num || byName(a, b));
  const use = d.resources.find((r) => r.name === 'Wild Shape');
  return section('shape', 'Wild Shape', use ? `${use.max - use.used} of ${use.max} uses left` : '', `${forms.map((e) => `<div class="line">${details(`${esc(e.name)} <span class="dim">${esc([crText(e), `AC ${Math.max(e.ac, s.ac)}`, !fitsShape(s, e) && 'too strong for your level'].filter(Boolean).join(', '))}</span>`, `<div class="t-monster">${e.html}</div>`)}
      ${d.form?.id === e.id ? '<b>Now</b>' : `<button type="button" class="chip" data-act="shape" data-v="${esc(e.id)}"${fitsShape(s, e) ? '' : ' disabled'} aria-label="Take the form of ${esc(e.name)}">Shift</button>`}${removeBtn('rmform', e.id, e.name)}</div>`).join('')}
    <div class="tools"><select data-act="addform" aria-label="Add a form you know"><option value="">Add a form you know…</option>${more.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}, ${crText(e)}</option>`).join('')}</select></div>
    <p class="hint">${forms.length > s.known ? `<b class="over">${forms.length} forms, but you know only ${s.known}.</b>` : `You know ${forms.length} of ${s.known} forms`}: Beasts up to CR ${{ 0.25: '1/4', 0.5: '1/2' }[s.cr] || s.cr}${s.fly ? '' : ' without a Fly Speed'}. Shifting gives ${s.temp} Temporary Hit Points and lasts ${Math.floor(s.level / 2)} ${s.level < 4 ? 'hour' : 'hours'}.</p>`, true);
}

// Dialog fields for a new creature: its kind, and the spell level if unknown
function petFields(d, src, i, lvl = null) {
  const { kinds } = spiritsOf(src)[i];
  const top = Math.max(src.level || 0, maxSlot(d));
  return [...(kinds.length ? [{ name: 'kind', label: 'Which kind', options: kinds.map((k) => [k, k]) }] : []),
    ...(lvl == null && src.level && top > src.level ? [{ name: 'lvl', label: 'Spell level', options: Array.from({ length: top - src.level + 1 }, (_, k) => [src.level + k, String(src.level + k)]) }] : [])];
}
function petHtml(p) {
  const st = p.e && statsOf(p.e);
  const uses = p.uses.map((u) => { const left = usesLeft(p, u); const b = (by, off, what, word) => `<button type="button" data-act="petuse" data-p="${esc(p.id)}" data-v="${esc(u.name)}" data-by="${by}"${off ? ' disabled' : ''} aria-label="${word} ${esc(u.name)}">${icon(what)}</button>`;
    return `<div class="res"><span>${esc(u.name)}</span><span class="stepper">${b(-1, !left, 'minus', 'Use')}<b>${left}/${u.max}</b>${b(1, left >= u.max, 'plus', 'Give back')}</span></div>`; }).join('');
  return `<div class="box pet"><div class="phead"><b>${esc(p.name)}</b> <span class="hpof"><b>${p.hp}</b>/${p.max}</span></div>
    <p class="dim">${esc([p.e && p.e.name !== p.name && p.e.name, p.kind, p.lvl && p.e?.source ? `level ${p.lvl}` : '', p.e && `AC ${p.e.ac}`, st && `Speed ${st.speed}`, ...Object.entries(st?.speeds || {}).map(([k, x]) => `${k} ${x.ft}`), p.hp === 0 && 'at 0 Hit Points'].filter(Boolean).join(', '))}</p>
    ${p.conds.length ? `<p class="warn">${conditionLinks(p.conds)}</p>` : ''}
    <div class="tools"><input type="number" min="1" inputmode="numeric" placeholder="Amount" data-petn="${esc(p.id)}" value="${esc(ui.petN[p.id] || '')}" aria-label="Amount for ${esc(p.name)}"><button type="button" data-act="pethurt" data-v="${esc(p.id)}">Damage</button><button type="button" data-act="petheal" data-v="${esc(p.id)}">Heal</button></div>
    ${p.e ? actsHtml(p.acts, p.name) : '<p class="hint">Its stat block is missing.</p>'}${uses}
    ${details('Conditions', conditionChips(p.conds, `data-act="petcond" data-p="${esc(p.id)}"`))}${p.e ? details('Stat block', `<div class="t-monster">${p.e.html}</div>`) : ''}
    <div class="actions"><button type="button" class="chip" data-act="namepet" data-v="${esc(p.id)}">Rename</button><button type="button" class="chip" data-act="rmpet" data-v="${esc(p.id)}">Dismiss</button></div></div>`;
}
function petsHtml(ch, d) {
  const can = summonsFor(ch, d, get);
  return section('pets', 'Companions', d.pets.map((p) => p.name).join(', '), `${d.pets.map(petHtml).join('')}
    <div class="checks">${can.map((x) => `<button type="button" class="chip" data-act="summon" data-v="${esc(x.src.id)}" data-i="${x.i}">${icon('plus')}${esc(x.name)}</button>`).join('')}<button type="button" class="chip" data-act="addpet">${icon('plus')}Any creature</button></div>
    <p class="hint">Familiars, summoned spirits and other creatures you control. Casting a summoning spell adds its creature here.</p>`, !!d.pets.length);
}

function resourcesHtml(d) {
  const charged = d.items.flatMap((it, i) => (it.attuned ? it.charges.map((c, p) => [it, i, c, p]) : []));
  if (!d.resources.length && !charged.length) return '';
  return `<h3>Limited uses</h3>${d.resources.map((r) => `<div class="res"><span>${esc(r.name)}${r.die ? ` <span class="dim">${esc(r.die)}</span>` : ''}</span>
    ${r.pool ? `<span><b>${r.max - r.used}</b> / ${r.max} <button type="button" class="chip" data-act="usepool" data-v="${esc(r.name)}">Spend</button></span>`
    : `<span>${pips(r.max, r.used, `data-act="use" data-v="${esc(r.name)}"`, `${esc(r.name)} use `)}</span>`}
    <span class="dim">${C.RESET_LABEL[r.reset] || ''}${r.custom ? removeBtn('rmres', r.name, r.name) : ''}</span></div>`).join('')}${charged.map(([it, i, c, p]) => `<div class="res"><span>${link(it.e)}${c.name ? `: ${esc(c.name)}` : ''}</span>${chargesHtml(it, i, c, p)}<span class="dim">${regainText(c)}</span></div>`).join('')}`;
}

function slotsHtml(ch, d) {
  return `<div class="slots">${d.slots.map((n, i) => (n ? `<div class="slot"><span class="lbl">${ORD[i]}</span>${pips(n, Math.min(n, ch.slotsUsed[i] || 0), `data-act="slot" data-v="${i}"`, `${ORD[i]} level slot `)}</div>` : '')).join('')}
    ${d.pact ? `<div class="slot"><span class="lbl">Pact (${ORD[d.pact.lvl - 1]})</span>${pips(d.pact.n, Math.min(d.pact.n, ch.pactUsed), 'data-act="pact"', 'Pact slot ')}<span class="dim">Short Rest</span></div>` : ''}</div>
    <p class="dim small">Filled = used</p>`;
}

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const pickNames = (g) => (g.kind === 'spell' ? g.sel.map((id) => get(id)?.name) : g.sel);
// Class features first, then subclass, class options, feats, species and background; each part by level.
function featuresTab(ch, d) {
  const secs = []; // [key, title, note, body, open by default]
  const open = (e, text) => `<p>${link(e, text)}</p>`;
  const PLACEHOLDER = /Subclass$|^Ability Score Improvement$|^Epic Boon$|^Arcane Tradition$/; // what was picked there has its own section
  const row = (c, f) => {
    // what was chosen for this feature: "Expertise  Stealth, Perception"
    const mine = d.grants.concat(d.opts, d.counted).filter((g) => g.fkey === f.key && g.cls === c.id && !['option', 'many'].includes(g.kind));
    const picked = [...new Set(mine.flatMap((g) => pickNames(g) || []))];
    return details(`<span class="lv">${f.level}</span><span>${esc(f.name)}${picked.length ? ` <span class="dim">${esc(picked.join(', '))}</span>` : ''}</span>`, `${chosenHtml(mine)}${f.html}<p><a href="#/e/${esc(f.id)}">Open feature</a></p>`);
  };
  const chosenHtml = (list) => list.flatMap((g) => (g.kind === 'one' || g.kind === 'style' ? g.options.filter((o) => o.html && g.sel.includes(o.name)) : []))
    .map((o) => `<div class="picked"><b>Your choice: ${esc(o.name)}</b>${o.html}</div>`).join('');
  const byLevel = (x, y) => x.level - y.level;
  for (const c of d.classes) {
    const own = d.gained.filter((f) => f.cls === c && !f.sub && !PLACEHOLDER.test(f.name)).sort(byLevel);
    const cells = Object.entries(c.row).filter(([k, v]) => !/^(Proficiency Bonus|.*Features)$/.test(k) && !/^[1-9](st|nd|rd|th)$/.test(k) && v && v !== '-' && v !== '—');
    secs.push([`class/${c.slug}`, `${esc(c.name)} ${c.level}`, count(own.length, 'feature'), `${cells.length ? `<dl class="facts inline">${cells.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
      ${own.map((f) => row(c, f)).join('')}${open(c.e, `Open ${c.name}`)}`, true]);
    if (c.sub) {
      const sub = d.gained.filter((f) => f.cls === c && f.sub).sort(byLevel);
      secs.push([`sub/${c.slug}`, esc(c.sub.name), count(sub.length, 'feature'), `${sub.map((f) => row(c, f)).join('')}${open(c.sub, `Open ${c.sub.name}`)}`, true]);
    }
  }
  const extras = new Map();
  for (const e of ch.extras.map(get).filter(Boolean)) extras.set(e.category || 'Other options', [...(extras.get(e.category || 'Other options') || []), e]);
  for (const [name, list] of extras) {
    secs.push([`extra/${name}`, esc(name.replace(/ Options$/, '')), String(list.length), list.sort(byName).map((e) => `<div class="line">${details(esc(e.name), `${e.html}${open(e, 'Open')}`)}${removeBtn('rmextra', e.id, e.name)}</div>`).join(''), true]);
  }
  for (const g of d.counted.filter((x) => x.kind === 'many' && x.sel.length)) {
    secs.push([`many/${g.key}`, esc(g.label), String(g.sel.length), g.options.filter((o) => g.sel.includes(o.name)).map((o) => details(esc(o.name), o.html)).join(''), true]);
  }
  if (d.feats.length) {
    secs.push(['feats', 'Feats', count(d.feats.length, 'feat'), d.feats.map((f) => {
      const got = [f.src, ...Object.entries(f.asi || {}).filter(([, v]) => v).map(([a, v]) => `${ab(a)} +${v}`), ...d.grants.concat(d.opts).filter((g) => g.feat === f.i && !g.fixed).flatMap(pickNames)].filter(Boolean).join(', ');
      return details(`<span>${esc(f.e?.name || f.id)} <span class="dim">${esc(got)}</span></span>`, `${f.e?.html || ''}${open(f.e, 'Open feat')}`);
    }).join(''), true]);
  }
  if (d.species) {
    const size = d.opts.find((g) => g.key === `${d.species.id}|size`)?.sel[0];
    secs.push(['species', `${esc(d.species.name)}`, 'Species', `<p class="dim">${esc([d.sp.type, size || d.sp.size, `Speed ${d.speed} ft`].filter(Boolean).join(', '))}</p>
      ${d.sp.traits.map((t) => { const mine = d.grants.concat(d.opts).filter((g) => g.group === 'Species' && g.trait === t.name); const got = mine.flatMap(pickNames); return details(`<span>${esc(t.name)}${got.length ? ` <span class="dim">${esc(got.join(', '))}</span>` : ''}</span>`, `${chosenHtml(mine)}<p>${t.html}</p>`); }).join('')}${open(d.species, `Open ${d.species.name}`)}`, false]);
  }
  if (d.bg) {
    const b = d.bgInfo;
    secs.push(['background', esc(d.bg.name), 'Background', `<dl class="facts">${[['Skills', b.skills.join(', ')], ['Tool', d.sources.find((s) => s.group === 'Background').tools.join(', ') || b.tool], ['Feat', b.featName]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${open(d.bg, `Open ${d.bg.name}`)}`, false]);
  }
  const btn = (v, text) => `<button type="button" class="chip" data-act="sections" data-v="${v}" data-k="${esc(secs.map(([k]) => k).join(','))}">${text}</button>`;
  return `<div class="actions end">${btn('open', 'Expand all')}${btn('close', 'Collapse all')}</div>
    ${secs.map((x) => section(...x)).join('')}
    <p class="hint">Missing something? Open it in <a href="#/list/feature">Class Features</a> and use "Add to character".</p>`;
}

function spellsTab(ch, d) {
  const maxLvl = maxSlot(d);
  const tally = (label, have, need) => (need ? `<span class="${have < need ? 'short' : have > need ? 'over' : ''}">${label} <b>${have}</b> of ${need}</span>` : '');
  const spells = ch.spells.map((s) => ({ ...s, e: get(s.id) })).filter((s) => s.e && !d.covered.has(s.id));
  const groups = {};
  for (const s of d.ownSpells.map((x) => ({ ...x, own: true })).concat(spells)) (groups[s.e.level] ||= []).push(s);
  const line = (s) => `${esc(s.e.name)} <span class="dim">${esc([s.own && s.feat, s.e.casting_time.split(',')[0], s.e.range, s.e.concentration && 'Concentration', s.ritualOnly ? 'only as a Ritual' : s.e.ritual && 'Ritual'].filter(Boolean).join(', '))}</span>`;
  const fromFeats = [...new Map(d.ownSpells.concat(d.anySpells).filter((s) => s.ability && !(s.cls && d.casting.some((c) => c.ability === s.ability))).map((s) => [`${s.feat} ${s.ability}`, s])).values()];
  const todo = openChoices(d).filter((c) => c.kind === 'spell' || (c.kind === 'one' && /\bSpells\b/.test(c.label))); // Circle of the Land Spells
  const blocked = (s) => castBlock(ch, d, s.e, s.own === true ? s : null);
  const some = d.form && Object.values(groups).flat().some((s) => blocked(s));
  return `${some ? `<p class="warn">${SHIFTS[ch.form.by] ? `You can't cast spells under ${esc(SHIFTS[ch.form.by].name)}.` : 'In Wild Shape, you can only cast spells with an active Cast button.'}</p>` : ''}${d.casting.length ? `<div class="cast">${d.casting.map((c) => `<div><b>${esc(c.name)}</b>${c.ability ? ` ${ab(c.ability)}, save DC <b>${c.dc}</b>, attack ${rollBtn(`${c.name} spell attack`, c.attack, 'attack')}` : ''}
</div>`).join('')}</div>
      <div class="tally">${tally('Cantrips', d.spellCount.cantrips, d.casting.reduce((t, c) => t + c.cantrips, 0))}${tally('Prepared', d.spellCount.prepared, d.casting.reduce((t, c) => t + c.prepared, 0))}</div>
      ${spells.some((s) => s.e.level > 0) ? '<p class="hint">Tick your prepared spells to cast them.</p>' : ''}` : '<p class="dim">No spellcasting class, but you can add spells from items and other sources.</p>'}
    ${fromFeats.length ? `<div class="cast">${fromFeats.map((c) => `<div><b>${esc(c.feat)}</b> ${ab(c.ability)}, save DC <b>${c.dc}</b>, attack ${rollBtn(`${c.feat} spell attack`, c.attack, 'attack')}</div>`).join('')}</div>` : ''}
    ${todo.map((c) => `<p class="todo"><a href="${choiceHref(ch, c)}">Choose ${esc(c.label)}</a></p>`).join('')}
    ${d.slots.some(Boolean) || d.pact ? slotsHtml(ch, d) : ''}
    ${Object.keys(groups).sort((a, b) => a - b).map((lv) => `<h3>${lv === '0' ? 'Cantrips' : `${ORD[lv - 1]} level`}</h3>${groups[lv].map((s) => `<div class="line">
      ${lv === '0' || s.own ? '' : `<input type="checkbox" data-act="prep" data-v="${esc(s.id)}"${s.prep ? ' checked' : ''} aria-label="${esc(s.e.name)} prepared" title="Prepared">`}
      ${details(line(s),
    `${s.e.html}<p>${link(s.e, 'Open spell')}</p>`)}${s.own || s.prep || !s.e.level || s.e.ritual ? `<button type="button" class="chip" data-act="cast" data-v="${esc(s.id)}"${s.own ? ` data-k="${esc(s.key)}"` : ''} aria-label="Cast ${esc(s.e.name)}"${blocked(s) ? ` disabled title="${esc(blocked(s))}"` : ''}>Cast</button>` : ''}${s.own ? '' : removeBtn('rmspell', s.id, s.e.name)}</div>${ui.cast?.id === s.id && ui.cast.own === (s.own ? s.key : undefined) ? castHtml(ch, d, s.e) : ''}`).join('')}`).join('')}
    ${d.anySpells.map((a) => { // Genie Magic, Divine Intervention: any spell of a list, chosen when it is cast
    const left = a.max - (ch.used[a.use] || 0);
    return section(a.key, esc(a.feat), left > 0 ? `${a.lists.join(' or ')} spell${a.lo < a.hi ? ` up to level ${a.hi}` : `, level ${a.hi}`}` : 'Used, back after a Long Rest', all('spell').filter((e) => e.level >= a.lo && e.level <= a.hi && (a.casting === 'Action' ? /^Action\b/ : /^(?!Reaction)/).test(e.casting_time) && a.lists.some((l) => e.classes.includes(l))).sort((x, y) => x.level - y.level).map((e) => `<div class="line">${details(`${line({ e })}${a.lo < a.hi ? ` <span class="dim">level ${e.level}</span>` : ''}`, `${e.html}<p>${link(e, 'Open spell')}</p>`)}<button type="button" class="chip" data-act="cast" data-v="${esc(e.id)}" data-k="${esc(a.key)}" aria-label="Cast ${esc(e.name)}"${left > 0 && !castBlock(ch, d, e, a) ? '' : ' disabled'}>Cast</button></div>${ui.cast?.id === e.id && ui.cast.own === a.key ? castHtml(ch, d, e) : ''}`).join(''), false);
  }).join('')}
    <h3>Add spells</h3>${d.casting.length ? `<div class="seg wrap" role="group" aria-label="Spell level">${Array.from({ length: maxLvl + 1 }, (_, i) => `<button type="button" data-act="spelllv" data-v="${i}" aria-pressed="${ui.spellLv === i}">${i ? ORD[i - 1] : 'Cantrips'}</button>`).join('')}
        <button type="button" data-act="spelllv" data-v="all" aria-pressed="${ui.spellLv == null}">All spells</button></div>` : ''}
    <input type="search" class="psearch" placeholder="Search spells…" data-act="spellq" value="${esc(ui.spellQ)}" aria-label="Search spells" autocomplete="off">
    <div id="results">${spellResults(ch, d)}</div>`;
}

// Pays for the spell and leaves its rolls under it
const ownSpell = (d, key) => d.ownSpells.concat(d.anySpells).find((s) => s.key === key);
// Spells anyone may cast on this character, plus its own feat
const shiftWays = (d) => Object.keys(SHIFTS).filter((k) => !SHIFTS[k].self || k !== 'feat/boon-of-fluid-forms' || d.feats.some((f) => f.e?.id === k));
async function shiftBy(ch, d, ways, undo) {
  const got = await pickShift(ch.name, d.total, ways);
  if (!got) return false;
  shiftInto(ch, d, got.e, got.by);
  toast(`You're a <b>${esc(got.e.name)}</b>, with ${ch.hp.temp || 0} Temporary Hit Points.`, undo);
  return true;
}
async function cast(ch, d, e, undo, own) { // own: the feat or trait it comes from
  const ways = P.castOptions(ch, d, e, own);
  if (own && !ways.length && (own.any || own.slots === false)) { toast(`No uses of <b>${esc(own.feat)}</b> left.`); return false; }
  const old = e.concentration && ch.conc ? `You stop concentrating on ${ch.conc.name}.` : '';
  let how = '';
  const spirit = spiritsOf(e).length > 0;
  const animals = e.id === 'spell/find-familiar' ? all('monster').filter((x) => /Beast/.test(x.creature_type) && x.cr_num === 0 && !/Swarm/.test(x.name)) : [];
  const changes = SHIFTS[e.id];
  const call = changes && !changes.self ? [{ name: 'who', label: 'Who changes form', options: [['', 'Someone else'], ['me', 'Me']] }] : spirit ? petFields(d, e, 0, 0) : animals.length ? [{ name: 'pet', label: 'Its form', options: animals.map((x) => [x.id, x.name]) }] : [];
  let got = {};
  if (ways.length || old || call.length) {
    got = await ask({ title: `Cast ${e.name}`, text: old, ok: 'Cast', fields: [...(ways.length ? [{ name: 'how', label: 'Use', options: ways }] : []), ...call] });
    if (!got) return false;
    how = got.how || '';
  }
  const slot = P.castSpell(ch, d, e, how, own);
  if (spirit) { makeRoom(ch, e); addPet(ch, e, { kind: got.kind, lvl: slot }); }
  else if (got.pet) { ch.pets = ch.pets.filter((p) => !p.familiar); addPet(ch, get(got.pet)).familiar = true; }
  ui.cast = { id: e.id, slot, how, own: own?.key };
  if (changes && (changes.self || got.who)) await shiftBy(ch, d, [e.id], () => { ui.cast = null; undo(); });
  else if (how || e.concentration || spirit || got.pet) toast(`Cast <b>${esc(e.name)}</b>${/^[spm]/.test(how) ? ` with a level ${slot} slot` : ''}.${e.concentration ? ' You\'re concentrating on it.' : ''}${spirit || got.pet ? ` <b>${esc(get(got.pet)?.name || spiritsOf(e)[0].name)}</b> is under Companions on the Sheet tab.` : ''}`, () => { ui.cast = null; undo(); });
  return true;
}

// What the spell just cast has to roll
function castHtml(ch, d, e) {
  const own = ownSpell(d, ui.cast.own);
  const c = own ? (own.ability ? own : null) : P.castingFor(d, e);
  const r = P.spellRolls(e, { slot: ui.cast.slot, level: d.total, mod: c ? d.mods[c.ability] : 0 });
  const KIND = { heal: 'healing', temp: 'Temporary Hit Points', damage: 'damage' };
  const text = (p) => `${p.dice} ${p.kind === 'damage' ? p.type || 'damage' : KIND[p.kind]}`;
  return `<div class="box castbox"><p><b>${e.level ? `Cast at level ${ui.cast.slot}` : 'Cast'}</b>${r.save ? `, ${c ? `DC ${c.dc} ` : ''}${r.save} save${r.half ? ', half on a success' : ''}` : ''}${r.count > 1 ? `, ${r.count} ${r.beams}: roll each one` : ''}</p>
    <div class="actions">${r.attack && c ? `<span>Attack ${rollBtn(`${e.name} attack`, c.attack, 'attack')}</span>` : ''}
      ${r.parts.map((p) => damageBtn(`${e.name} ${KIND[p.kind]}`, p.dice, text(p), p.kind !== 'damage' ? 'none' : r.attack ? 'crit' : r.half ? 'half' : 'none')).join('')}
      <button type="button" class="chip" data-act="castdone">Done</button></div>
    ${r.more && (!e.level || ui.cast.slot > e.level) ? `<p class="dim">${esc(r.more)}</p>` : ''}</div>`;
}

const maxSlot = (d) => Math.max(d.slots.reduce((m, n, i) => (n ? i + 1 : m), 0), d.pact?.lvl || 0);
// A chosen level lists that level of the character's own spell lists; "All spells" searches everything.
function spellResults(ch, d) {
  const q = ui.spellQ.trim().toLowerCase();
  if (!q && ui.spellLv == null) return `<p class="hint">${d.casting.length ? 'Pick a level or search all spells.' : 'Search by name.'}</p>`;
  const mine = new Set(d.classes.map((c) => c.name).concat(d.casting.flatMap((c) => c.lists)));
  const have = new Set(ch.spells.map((s) => s.id));
  const always = new Set(d.ownSpells.filter((s) => s.cls && s.slots).map((s) => s.id));
  const hits = ranked(all('spell'), q).filter((e) => ui.spellLv == null || (e.level === ui.spellLv && e.classes.some((c) => mine.has(c))));
  const list = ui.spellLv == null ? hits.slice(0, 25) : hits;
  return list.map((e) => `<div class="line"><span>${link(e)} <span class="dim">${esc([ui.spellLv == null && (e.level ? `${ORD[e.level - 1]} level` : 'Cantrip'), e.school, ui.spellLv == null ? e.classes.join(', ') : e.concentration && 'Concentration'].filter(Boolean).join(', '))}</span></span>
    ${always.has(e.id) ? '<span class="dim">Always prepared</span>' : have.has(e.id) ? '<span class="dim">Added</span>' : `<button type="button" class="chip" data-act="addspell" data-v="${esc(e.id)}" aria-label="Add ${esc(e.name)}">Add</button>`}</div>`).join('')
    + (hits.length > list.length ? `<p class="hint">${hits.length - list.length} more. Keep typing to narrow it down.</p>` : '') || '<p class="empty">No matches.</p>';
}

// What an item does for the numbers on the sheet, or what it still needs for that
function itemNote(it) {
  const text = effectText(it.fx, it.bonus);
  const todo = [!it.eq && 'equip it', !it.attuned && 'attune to it'].filter(Boolean).join(' and ');
  const ask1 = it.eq && it.bases.length > 1 && !it.armor && !it.weapon ? (it.baseOf === 'Armor' ? 'Choose which armor it is to get its Armor Class.' : 'Choose which weapon it is to get its attack.')
    : it.on && it.kinds.length && !it.kind ? 'Choose which one it is to count what it does.' : '';
  return `${text ? `<p class="inote${it.on ? '' : ' dim'}">${esc(text)}${it.on ? '' : `. To count it, ${todo}.`}</p>` : ''}${ask1 ? `<p class="inote warn">${ask1}</p>` : ''}`;
}

function gearTab(ch, d) {
  const att = d.attuned;
  return `<div class="coins">${['cp', 'sp', 'ep', 'gp', 'pp'].map((k) => `<label>${k.toUpperCase()}<input type="number" min="0" inputmode="numeric" data-f="coins.${k}" value="${ch.coins[k] || 0}"></label>`).join('')}</div>
    <p class="dim" data-live="ac">${att > d.attuneMax ? `<b class="over">Attuned to ${att} items, but you can only attune to ${d.attuneMax}.</b>` : `Attuned ${att} of ${d.attuneMax}.`} Armor Class ${d.ac} (${esc(d.acNote)}). Items count while they're equipped, and attuned if they need it.</p>
    ${d.items.length ? d.items.map((it, i) => {
    const e = it.e;
    const kind = e && (((it.armor || it.baseOf === 'Armor') && (it.armor || it.bases.length) && !it.fx.ac) || ((it.weapon || (it.baseOf === 'Weapon' && it.bases.length)) && !it.fx.hit) || it.fx.hand);
    const pick = (what, label, list) => `<label>${label} <select data-act="${what}" data-i="${i}"><option value="">Choose</option>${list.map(([v, name]) => `<option value="${esc(v)}"${it[what] === v ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>`;
    return `<div class="item"><div class="iname">${e ? link(e) : esc(it.name)}${it.note ? ` (${esc(it.note)})` : ''} ${e ? `<span class="dim">${esc(e.item_type || '')}</span>` : ''}</div>
      ${itemNote(it)}
      ${it.kinds.length ? pick('kind', 'Which one', it.kinds.map((k) => [k.name, `${k.name[0].toUpperCase()}${k.name.slice(1)}${k.note ? ` (${k.note})` : ''}`])) : ''}
      ${it.bases.length > 1 ? pick('base', it.baseOf, it.bases.map((id) => [id, get(id)?.name || id])) : ''}
      <label>Qty <input type="number" min="0" data-act="qty" data-i="${i}" value="${it.qty ?? 1}"></label>
      <label class="chk"><input type="checkbox" data-act="eq" data-i="${i}"${it.eq ? ' checked' : ''}> Equipped</label>
      ${e?.attunement ? `<label class="chk"><input type="checkbox" data-act="att" data-i="${i}"${it.att ? ' checked' : ''}> Attuned</label>` : ''}
      ${it.on && liveText(it.fx) ? `<label class="chk"><input type="checkbox" data-act="live" data-i="${i}"${it.live ? ' checked' : ''}> Active: ${esc(liveText(it.fx))}</label>` : ''}
      ${kind ? `<label>Bonus <input type="number" data-act="bonus" data-i="${i}" value="${it.bonus || 0}" title="Magic bonus, e.g. 1 for a +1 weapon"></label>` : ''}
      ${it.charges.map((c, p) => `<span class="ichg">${c.name ? `${esc(c.name)}, charges` : 'Charges'} ${chargesHtml(it, i, c, p)} <span class="dim">${regainText(c)}</span></span>`).join('')}
      ${removeBtn('rmitem', String(i), e?.name || it.name)}</div>`;
  }).join('') : '<p class="empty">No items yet.</p>'}
    <h3>Add items</h3><div class="tools"><input type="search" placeholder="Search items…" autocomplete="off" data-act="itemq" value="${esc(ui.itemQ)}" aria-label="Search items">
      <button type="button" data-act="customitem">Add your own</button></div>
    <div id="results">${itemResults()}</div>`;
}

function itemResults() {
  const q = ui.itemQ.trim().toLowerCase();
  if (!q) return '';
  return ranked(all('item'), q).slice(0, 25).map((e) => `<div class="line"><span>${link(e)} <span class="dim">${esc(e.item_type || '')}</span></span>
    <button type="button" class="chip" data-act="additem" data-v="${esc(e.id)}" aria-label="Add ${esc(e.name)}">Add</button></div>`).join('') || '<p class="empty">No matches.</p>';
}

function notesTab(ch) {
  const mine = Object.values(journal.all()).filter((j) => j.char === ch.id).sort(byDate);
  return `<label class="field">Notes<textarea rows="12" data-f="notes">${esc(ch.notes)}</textarea></label>
    <h3>Journal</h3>${mine.map((j) => `<div class="line"><span><a href="#/journal/${esc(j.id)}">${esc(heading(j))}</a> <span class="dim">${esc(dateText(j.date))}</span></span></div>`).join('') || '<p class="hint">No journal entries for this character yet.</p>'}
    <div class="actions more"><a class="btn" href="#/journal/new/${esc(ch.id)}">New journal entry</a></div>`;
}
