import { esc } from '../util.js';
import * as R from '../rules.js';
import * as C from '../character.js';
import { spellFits } from '../feats.js';
import { get, all, byName, link, ab, ORD, icon, details, removeBtn, toast, ask, redraw } from './charui.js';
import { store, visible } from '../store.js';
import { keptLine } from './account.js';

// The character builder: seven steps that stay open for edits later, and the level-up page. Both show the same
// choice blocks, drawn from derive().choices.
export const STEPS = [['class', 'Class'], ['background', 'Background'], ['species', 'Species'], ['abilities', 'Abilities'], ['skills', 'Skills'], ['equipment', 'Equipment'], ['details', 'Details']];
const ui = { at: '', fold: new Map(), peek: {}, q: {}, change: new Set(), lu: null, jump: null };
const pickers = new Map(); // picker key -> () => rows html, for live search without a full redraw

const SKILL_KINDS = ['prof', 'exp', 'both', 'up', 'tool', 'lang', 'save'];
const FEAT_KINDS = ['feat', 'one', 'spell', 'mastery']; // a feat and what it asks for
const key = (s) => s.replace(/"/g, '');
const stepHref = (ch, s) => `#/char/${esc(ch.id)}/build/${s}`;
export const choiceHref = (ch, c) => (c.step === 'spells' ? `#/char/${esc(ch.id)}/spells` : stepHref(ch, c.step));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function openChoices(d) { return d.choices.filter((c) => !c.done); }
export function choiceText(c) {
  if (c.kind === 'cantrips' || c.kind === 'prepared') return `${c.label}: ${c.n - c.have} more`;
  return c.src && c.group !== 'Start' && SKILL_KINDS.includes(c.kind) ? `${c.label} (${c.src})` : c.label;
}

/* ---------- pieces ---------- */

// Searchable list; a row opens to its text and the button that takes it.
// entries: [{id, name, sub, why: reason against it, off: can't be taken, body: () => html, on: taken}]
function picker(k, entries, { placeholder = 'Search by name', multi = false } = {}) {
  const rows = () => {
    const q = (ui.q[k] || '').trim().toLowerCase();
    const hits = q ? entries.filter((e) => `${e.name} ${e.sub || ''}`.toLowerCase().includes(q)) : entries;
    return hits.map((e) => {
      const open = ui.peek[k] === e.id;
      const verb = e.on ? (multi ? `Remove ${e.name}` : `Keep ${e.name}`) : e.why ? `Choose ${e.name} anyway` : `Choose ${e.name}`;
      return `<div class="prow${open ? ' open' : ''}${e.on ? ' on' : ''}"><button type="button" class="phead" data-act="peek" data-k="${esc(k)}" data-v="${esc(e.id)}" aria-expanded="${open}">
        <span class="ptext"><span class="pname">${esc(e.name)}</span>${e.sub ? `<span class="psub">${esc(e.sub)}</span>` : ''}${e.why ? `<span class="pwhy">${esc(e.why)}</span>` : ''}</span>${e.on ? icon('check') : ''}${icon('down')}</button>
        ${open ? `<div class="pbody"><button type="button" class="btn primary" data-act="choose" data-k="${esc(k)}" data-v="${esc(e.id)}"${e.off ? ' disabled' : ''}>${esc(e.off ? `Choose ${e.name}` : verb)}</button><div class="content">${e.body()}</div></div>` : ''}</div>`;
    }).join('') || '<p class="empty">No matches.</p>';
  };
  pickers.set(k, rows);
  return `${entries.length > 8 ? `<input type="search" class="psearch" data-q="${esc(k)}" value="${esc(ui.q[k] || '')}" placeholder="${esc(placeholder)}…" aria-label="${esc(placeholder)}" autocomplete="off">` : ''}
    <div class="plist" data-list="${esc(k)}">${rows()}</div>`;
}

// One decision: a heading that folds, its current value, and the controls.
function block(c, value, body) {
  const k = key(c.key);
  // one unfinished choice opens by itself; the next one follows when it is done (see landed)
  if (!ui.fold.has(k) && !c.done && !ui.busy) ui.fold.set(k, true);
  const open = ui.fold.get(k) ?? false;
  if (open && !c.done) ui.busy = true;
  return `<section class="choice${c.done ? ' done' : ''}" data-c="${esc(k)}"><h4><button type="button" class="chead" data-act="fold" data-v="${esc(k)}" aria-expanded="${open}">
      ${icon(c.done ? 'check' : 'open')}<span class="ctext"><span class="cname">${esc(c.label)}</span><span class="cval">${esc(value)}</span></span>${icon('down')}</button></h4>
    ${open ? `<div class="cbody">${body()}</div>` : ''}</section>`;
}

const optText = (name, sub) => `<span class="otext">${esc(name)}${sub ? `<span class="osub">${esc(sub)}</span>` : ''}</span>`;
const optHtml = (g, o, full) => {
  const on = g.sel.includes(o.name);
  const off = !on && (o.why || full);
  return `<label class="opt${on ? ' on' : ''}${off ? ' off' : ''}${on && o.why ? ' bad' : ''}"><input type="${g.n === 1 ? 'radio' : 'checkbox'}" name="${esc(key(g.key))}" data-pick="${esc(g.key)}" value="${esc(o.name)}"${on ? ' checked' : ''}${off ? ' disabled' : ''}>
    ${optText(o.name, o.why || o.sub)}</label>`;
};
const optGrid = (g, list, label) => `<div class="opts" role="group" aria-label="${esc(label)}">${list.map((o) => optHtml(g, o, g.n > 1 && g.left <= 0)).join('')}</div>`;

const HINT = {
  exp: 'Doubles your Proficiency Bonus for a skill you\'re proficient in.',
  both: 'Gives proficiency and Expertise.',
  up: 'Gives proficiency, or Expertise if you already have it.',
};
const picksText = (c) => (c.sel.length ? `${c.sel.join(', ')}${c.left > 0 ? `, ${c.left} left` : ''}` : `Choose ${c.n}`);
// options in groups with a heading each; a single group needs none
function grouped(c, list, of) {
  const groups = list.reduce((m, o) => m.set(of(o), [...(m.get(of(o)) || []), o]), new Map());
  return [...groups].map(([name, l]) => `${groups.size > 1 ? `<h5>${esc(name)}</h5>` : ''}${optGrid(c, l, `${c.label}: ${name}`)}`).join('');
}

function grantBlock(c, d) {
  return block(c, picksText(c), () => {
    const bonus = (s, times) => R.signed(d.mods[R.SKILLS[s]] + times * d.pb);
    const sub = { exp: (s) => `${bonus(s, 1)} to ${bonus(s, 2)}`, save: (s) => R.signed(d.mods[s] + d.pb), tool: () => '', lang: () => '' }[c.kind]
      || ((s) => `${ab(R.SKILLS[s])} ${bonus(s, c.kind === 'both' || (c.kind === 'up' && d.skills[s].prof === 2) ? 2 : 1)}`);
    const opts = c.options.map((o) => ({ ...o, sub: sub(o.name) }));
    const kindOf = { tool: (o) => R.TOOLS[o.name], lang: (o) => (R.LANGUAGES.rare.includes(o.name) ? 'Rare languages' : 'Standard languages') }[c.kind] || (() => '');
    const hint = c.hint || HINT[c.kind];
    return `${hint ? `<p class="hint">${esc(hint)}</p>` : ''}
      ${c.kind === 'exp' && !opts.length ? '<p class="hint">Choose your skills first.</p>' : ''}
      ${grouped(c, opts, kindOf)}
      ${c.tools ? `<details${c.sel.some((s) => s in R.TOOLS) ? ' open' : ''}><summary>Take a tool instead</summary>${grouped(c, c.toolOptions, (o) => R.TOOLS[o.name])}</details>` : ''}`;
  });
}

// "Choose one of these" features (one) and growing lists such as maneuvers (many). Options with text open to it.
function oneBlock(c, d) {
  return block(c, picksText(c), () => {
    if (!c.options.some((o) => o.html)) {
      const spell = (a) => `DC ${8 + d.pb + d.mods[a]}, ${R.signed(d.pb + d.mods[a])}`;
      return optGrid(c, c.options.map((o) => ({ ...o, sub: /spellcasting/.test(c.what) ? spell(o.name) : o.name in d.mods ? R.signed(d.mods[o.name]) : '' })), c.label);
    }
    const full = c.n > 1 && c.left <= 0;
    const rows = c.options.map((o) => { const on = c.sel.includes(o.name); const early = o.level > c.clsLevel; return { id: o.name, name: o.name, on, off: !on && (early || full), why: !on && early ? `needs ${c.src} level ${o.level}` : '', body: () => o.html }; });
    return `${c.n > 1 ? `<p class="hint">${c.sel.length} of ${c.n} chosen.${full ? ' Remove one to pick another.' : ''}</p>` : ''}${picker(c.key, c.n > 1 ? rows.sort((a, b) => b.on - a.on || !!a.why - !!b.why || byName(a, b)) : rows, { multi: c.n > 1 })}`;
  });
}

// Spells from a feat. A spell the character has already can still be taken, with a warning.
function spellBlock(c, ch, d) {
  const names = c.sel.map((id) => get(id)?.name);
  return block(c, picksText({ ...c, sel: names }), () => {
    if (c.wait) return `<p class="hint">Choose ${esc(c.wait)} first.</p>`;
    const full = c.n > 1 && c.left <= 0;
    const known = (id) => (ch.spells.some((s) => s.id === id) ? 'already on your spell list' : d.ownSpells.find((s) => s.id === id)?.feat);
    const rows = all('spell').filter((e) => spellFits(c, e)).map((e) => {
      const on = c.sel.includes(e.id);
      const had = !on && known(e.id);
      return { id: e.id, name: e.name, on, off: !on && full, why: !had ? '' : /^already/.test(had) ? had : `you have it from ${had}`,
        sub: [c.min < c.max && `Level ${e.level}`, e.school, e.casting_time.split(',')[0], e.concentration && 'Concentration', e.ritual && 'Ritual'].filter(Boolean).join(', '), body: () => e.html };
    }).sort((a, b) => b.on - a.on || byName(a, b));
    const hint = c.hint || (c.def ? 'You can swap it after a Long Rest.' : '');
    return `${hint ? `<p class="hint">${esc(hint)}</p>` : ''}${c.n > 1 ? `<p class="hint">${c.sel.length} of ${c.n} chosen.${full ? ' Remove one to pick another.' : ''}</p>` : ''}${picker(c.key, rows, { placeholder: 'Search spells', multi: c.n > 1 })}`;
  });
}

function masteryBlock(c, d) {
  const value = c.sel.length ? `${c.sel.join(', ')}${c.left > 0 ? `, ${c.left} left` : ''}` : `Choose ${plural(c.n, 'weapon')}`;
  return block(c, value, () => {
    // proficiency by the class texts: "Simple weapons and Martial weapons that have the Finesse or Light property"
    const texts = d.sources.filter((s) => s.group === 'Class').flatMap((s) => s.weapons.split('; '));
    const knows = (kind, w) => texts.some((t) => {
      if (/Simple/.test(kind)) return /Simple/i.test(t) || t === texts[0];
      const only = /Martial weapons that have the ([\w ]+?) propert/i.exec(t);
      return only ? only[1].split(' or ').some((p) => w.props.includes(p.trim())) : /Martial/i.test(t);
    });
    const list = all('item').filter((e) => e.mundane).map((e) => ({ name: e.name, kind: e.item_type, w: R.weaponOf(e) }))
      .filter((x) => x.w?.mastery && (!c.melee || /Melee/.test(x.kind))).map((x) => ({ ...x, sub: x.w.mastery, can: knows(x.kind, x.w) }));
    const part = (label, f) => { const l = list.filter(f); return l.length ? `<h5>${label}</h5>${optGrid(c, l, `${c.label}: ${label}`)}` : ''; };
    return `<p class="hint">You can swap these after a Long Rest.</p>
      ${part('Simple weapons', (x) => x.can && /Simple/.test(x.kind))}${part('Martial weapons', (x) => x.can && /Martial/.test(x.kind))}
      ${list.some((x) => !x.can) ? `<details><summary>Not proficient</summary>${part('Other weapons', (x) => !x.can)}</details>` : ''}`;
  });
}

// +/- rows for increases that share a number of points. scope: 'bg' or a feat index
function asiSteppers(scope, from, cur, total, d) {
  const used = Object.values(cur).reduce((t, v) => t + (v || 0), 0);
  return `<p class="hint">${used === total ? 'All points placed.' : `${plural(total - used, 'point')} left. At most +2 to one ability.`}</p>
    <div class="asi">${from.map((a) => {
    const v = cur[a] || 0;
    const btn = (by, off, word) => `<button type="button" data-act="asi" data-k="${scope}" data-a="${a}" data-v="${by}"${off ? ' disabled' : ''} aria-label="${word} ${a}">${icon(by > 0 ? 'plus' : 'minus')}</button>`;
    return `<div class="asirow"><span>${a}</span><span class="num">${d.ownScores[a]} <span class="dim">(${R.signed(R.mod(d.ownScores[a]))})</span></span>
      <span class="stepper">${btn(-1, v <= 0, 'Lower')}<b>${v ? `+${v}` : '0'}</b>${btn(1, v >= 2 || used >= total || d.ownScores[a] >= 20, 'Raise')}</span></div>`;
  }).join('')}</div>`;
}

function featBlock(c, ch, d) {
  const f = c.idx == null ? null : ch.feats[c.idx];
  const style = !f && c.style?.sel.length ? c.style.options.find((o) => o.name === c.style.sel[0]) : null; // Blessed Warrior instead of a feat
  if (style && !ui.change.has(c.key)) return block(c, style.name, () => `${details(`What ${esc(style.name)} does`, style.html)}<div class="actions"><button type="button" class="chip" data-act="change" data-v="${esc(c.key)}">Choose something else</button></div>`);
  const e = f && get(f.id);
  const info = e && R.featInfo(e);
  const changing = !f || ui.change.has(c.key);
  const raised = Object.entries(f?.asi || {}).filter(([, v]) => v).map(([a, v]) => `${ab(a)} +${v}`).join(', ');
  const value = !f ? 'Choose a feat' : `${e?.name || f.id}${raised ? `, ${raised}` : ''}${c.done ? '' : ', place the ability increase'}`;
  return block(c, value, () => {
    if (changing) return `${f ? `<div class="actions"><button type="button" class="chip" data-act="keep" data-v="${esc(c.key)}">Keep ${esc(e?.name || f.id)}</button></div>` : ''}${featPicker(c.key, c.kinds, c.lvl || 1, ch, d, f?.id, c.style)}`;
    const asi = !info?.asi ? '' : info.asi.mode === 'asi' ? asiSteppers(c.idx, info.asi.from, f.asi || {}, 2, d)
      : info.asi.from.length === 1 ? `<p>${info.asi.from[0]} +${info.asi.amount}.</p>`
        : `<p class="hint">Raise one ability by ${info.asi.amount}.</p><div class="opts" role="group" aria-label="Ability increase">${info.asi.from.map((a) => {
          const on = !!f.asi?.[a];
          return `<label class="opt${on ? ' on' : ''}"><input type="radio" name="asi${c.idx}" data-asi="${c.idx}" value="${a}"${on ? ' checked' : ''}>${optText(a, on ? `now ${d.ownScores[a]}` : `${d.ownScores[a]} to ${Math.min(info.asi.max, d.ownScores[a] + info.asi.amount)}`)}</label>`;
        }).join('')}</div>`;
    return `${asi}${details(`What ${esc(e?.name || f.id)} does`, e?.html)}
      ${d.grants.some((g) => g.feat === c.idx && !g.fixed) && c.step !== 'levelup' ? `<p class="hint">Choose its proficiencies under <a href="${stepHref(ch, 'skills')}">Skills</a>.</p>` : ''}
      ${f.src === 'Background' ? '' : `<div class="actions">${c.kinds.length ? `<button type="button" class="chip" data-act="change" data-v="${esc(c.key)}">Change feat</button>` : ''}<button type="button" class="chip" data-act="rmfeat" data-v="${c.idx}">Remove feat</button></div>`}`;
  });
}

function featPicker(k, kinds, lvl, ch, d, current, style) {
  const owned = new Set(ch.feats.map((f) => f.id));
  const list = all('feat').filter((e) => !kinds.length || kinds.includes(e.category)).map((e) => {
    const info = R.featInfo(e);
    const bad = R.featProblems(info, lvl, d.scores);
    if (owned.has(e.id) && e.id !== current && !info.repeatable) bad.unshift('already taken');
    return { id: e.id, name: e.name, sub: kinds.length === 1 ? (info.prereq || '') : [e.category, info.prereq].filter(Boolean).join(', '), why: bad.join(', '), on: e.id === current, body: () => e.html };
  }).sort((a, b) => !!a.why - !!b.why || kinds.indexOf(get(a.id).category) - kinds.indexOf(get(b.id).category) || byName(a, b));
  const instead = (style?.options || []).map((o) => ({ id: `style:${o.name}`, name: o.name, sub: 'Instead of a feat', on: !current && style.sel.includes(o.name), body: () => o.html }));
  return picker(k, [...instead, ...list], { placeholder: 'Search feats' });
}

const subclassesOf = (c) => (c?.subclasses || []).map(get).filter((s) => s && visible(s)).sort(byName);
function subclassBlock(c, ch, d) {
  const cls = d.classes.find((x) => x.id === c.cls);
  const changing = !cls.sub || ui.change.has(c.key);
  return block(c, cls.sub?.name || 'Choose a subclass', () => (changing
    ? picker(c.key, subclassesOf(cls.e).map((s) => ({ id: s.id, name: s.name, sub: s.source, on: s.id === cls.sub?.id, body: () => s.html })))
    : `<p>${link(cls.sub, `Read ${cls.sub.name}`)}</p><div class="actions"><button type="button" class="chip" data-act="change" data-v="${esc(c.key)}">Change subclass</button></div>`));
}

function optionBlock(c, ch) {
  const names = c.sel.map((id) => get(id)?.name || id);
  return block(c, names.length ? `${names.join(', ')}${c.left > 0 ? `, ${c.left} left` : ''}` : `Choose ${c.n}`, () => `<p class="hint">${c.sel.length} of ${c.n} chosen.</p>
    ${picker(c.key, all('feature').filter((e) => e.extra === c.key).map((e) => ({ id: e.id, name: e.name, on: ch.extras.includes(e.id),
    why: e.level > c.clsLevel ? `needs ${c.src} level ${e.level}` : c.left <= 0 && !ch.extras.includes(e.id) ? 'all of these are chosen' : '', body: () => e.html }))
    .sort((a, b) => b.on - a.on || !!a.why - !!b.why || byName(a, b)), { multi: true })}`);
}

function kitBlock(c) {
  const value = c.none ? 'None' : !c.kit ? 'Choose one' : `${c.kit.items.length ? `Option ${c.kit.id}` : `${c.kit.gp} GP`}${c.any ? `, ${c.tool || `choose the ${c.any.name}`}` : ''}`;
  const row = (id, name, sub) => {
    const on = id === 'none' ? c.none : c.kit?.id === id;
    return `<label class="opt${on ? ' on' : ''}"><input type="radio" name="${esc(c.key)}" data-kit="${c.slot}" value="${id}"${on ? ' checked' : ''}>${optText(name, sub)}</label>`;
  };
  return block(c, value, () => `<div class="opts wide" role="group" aria-label="${esc(c.label)}">${c.kits.map((k) => (k.items.length ? row(k.id, `Option ${k.id}`, k.text) : row(k.id, `Option ${k.id}: ${k.gp} GP`, ''))).join('')}
      ${row('none', 'None', 'Add your own on the Gear tab')}</div>
    ${c.any ? `<h5>${esc(c.any.name)}</h5><div class="opts" role="group" aria-label="${esc(c.any.name)}">${c.any.from.map((t) => `<label class="opt${t === c.tool ? ' on' : ''}"><input type="radio" name="${esc(c.key)}|tool" data-kittool="${c.slot}" value="${esc(t)}"${t === c.tool ? ' checked' : ''}>${optText(t, c.any.mine.includes(t) ? 'Proficient' : '')}</label>`).join('')}</div>` : ''}`);
}

function choiceHtml(c, ch, d) {
  if (c.kind === 'kit') return kitBlock(c);
  if (SKILL_KINDS.includes(c.kind)) return grantBlock(c, d);
  if (c.kind === 'one' || c.kind === 'many') return oneBlock(c, d);
  if (c.kind === 'mastery') return masteryBlock(c, d);
  if (c.kind === 'spell') return spellBlock(c, ch, d);
  if (c.kind === 'feat') return featBlock(c, ch, d);
  if (c.kind === 'subclass') return subclassBlock(c, ch, d);
  if (c.kind === 'option') return optionBlock(c, ch);
  return '';
}

/* ---------- steps ---------- */

const facts = (pairs) => `<dl class="facts">${pairs.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

function classEntries(first, d) {
  const held = d.classes.map((c) => ({ name: c.name, primary: c.info?.primary || { list: [] } }));
  return all('class').filter((e) => first || !d.classes.some((c) => c.id === e.id)).map((e) => {
    const info = R.classInfo(e);
    return { id: e.id, name: e.name, sub: `${info.primary.text}, d${info.hitDie} Hit Points${info.caster ? ', spells' : ''}`,
      why: first ? '' : R.multiclassProblems(held, { name: e.name, primary: info.primary }, d.scores).join('; '), on: first && d.classes[0]?.id === e.id,
      body: () => (first ? facts([['Skills', `${info.skills.n} of ${esc(info.skills.from.length === 18 ? 'any' : info.skills.from.join(', '))}`], ['Saves', esc(info.saves.join(', '))], ['Armor', esc(info.armor)], ['Weapons', esc(info.weapons)]])
        : `<p>${esc(info.multiclass)}</p>`) + info.description };
  });
}

function classStep(ch, d) {
  if (!d.total) return `<h3>Choose a class</h3>${picker('class', classEntries(true, d))}`;
  if (ui.change.has('class') && d.total === 1) return `<h3>Choose a different class</h3><div class="actions"><button type="button" class="chip" data-act="keep" data-v="class">Keep ${esc(d.classes[0].name)}</button></div>${picker('class', classEntries(true, d))}`;
  const count = new Map();
  const levels = ch.levels.map((l, i) => {
    const e = get(l.c);
    const k = (count.get(l.c) || 0) + 1;
    count.set(l.c, k);
    const die = e ? R.classInfo(e).hitDie : 8;
    const mine = d.choices.filter((c) => c.at.at(-1) === i + 1);
    const skills = mine.filter((c) => c.step === 'skills' && !c.done);
    return `<section class="level"><header><h3>Level ${i + 1}${d.classes.length > 1 ? `: ${esc(e?.name || l.c)} ${k}` : ''}</h3>
        ${i ? `<label class="hproll">d${die} roll <input type="number" min="1" max="${die}" inputmode="numeric" data-f="lvlhp.${i}" value="${l.hp}" aria-label="Hit Point roll for level ${i + 1}"></label>` : `<span class="hproll">${l.hp} Hit Points</span>`}</header>
      ${skills.length ? `<p class="todo"><a href="${stepHref(ch, 'skills')}">Choose in the Skills step: ${esc(skills.map((c) => c.label).join(', '))}</a></p>` : ''}
      ${mine.filter((c) => c.step === 'class').map((c) => choiceHtml(c, ch, d)).join('')}</section>`;
  });
  return `${levels.join('')}
    <p class="dim" data-live="hp">Hit Point maximum <b>${d.hpMax}</b>: ${d.hpBase} from dice and Constitution${d.hpBonuses.map((b) => `, ${R.signed(b.n)} ${esc(b.name)}`).join('')}</p>
    <div class="actions">${d.total < 20 ? `<a class="btn" href="#/char/${esc(ch.id)}/levelup">Level up</a>` : ''}
      ${d.total === 1 ? '<button type="button" class="btn" data-act="change" data-v="class">Change class</button>' : `<button type="button" class="btn" data-act="leveldown">Undo level ${d.total}</button>`}</div>`;
}

function backgroundStep(ch, d) {
  if (!d.bg || ui.change.has('background')) {
    return `<h3>Choose a background</h3>${d.bg ? `<div class="actions"><button type="button" class="chip" data-act="keep" data-v="background">Keep ${esc(d.bg.name)}</button></div>` : ''}
      ${picker('background', all('background').map((e) => { const b = R.backgroundInfo(e); return { id: e.id, name: e.name, on: ch.background === e.id, sub: [b.abilities.map(ab).join(' '), b.skills.join(', '), b.featName].filter(Boolean).join('; '), body: () => e.html }; }),
    { placeholder: 'Search by name, ability, skill or feat' })}`;
  }
  const b = d.bgInfo;
  const asi = d.choices.find((c) => c.kind === 'bgasi');
  const from = b.abilities.length ? b.abilities : R.ABILITIES;
  const placed = from.filter((a) => ch.bgAsi[a]).map((a) => `${ab(a)} +${ch.bgAsi[a]}`).join(', ');
  return `<div class="chosen"><h3>${link(d.bg)}</h3><button type="button" class="chip" data-act="change" data-v="background">Change</button></div>
    ${facts([['Skills', esc(b.skills.join(', '))], ['Tool', esc(d.sources.find((s) => s.group === 'Background')?.tools.join(', ') || b.tool)], ['Feat', esc(b.featName)], ['Equipment', esc(b.equipment)]])}
    ${block(asi, placed || 'Place 3 points', () => asiSteppers('bg', from, ch.bgAsi, 3, d))}
    ${d.choices.filter((c) => FEAT_KINDS.includes(c.kind) && c.step === 'background').map((c) => choiceHtml(c, ch, d)).join('')}`;
}

function speciesStep(ch, d) {
  if (!d.species || ui.change.has('species')) {
    return `<h3>Choose a species</h3>${d.species ? `<div class="actions"><button type="button" class="chip" data-act="keep" data-v="species">Keep ${esc(d.species.name)}</button></div>` : ''}
      ${picker('species', all('species').map((e) => { const s = R.speciesInfo(e); return { id: e.id, name: e.name, on: ch.species === e.id, sub: s.traits.map((t) => t.name).join(', '), body: () => e.html }; }), { placeholder: 'Search by name or trait' })}`;
  }
  const skills = d.choices.filter((c) => c.group === 'Species' && c.step === 'skills');
  const size = d.opts.find((g) => g.key === `${d.species.id}|size`)?.sel[0];
  return `<div class="chosen"><h3>${link(d.species)}</h3><button type="button" class="chip" data-act="change" data-v="species">Change</button></div>
    ${facts([['Type', esc(d.sp.type)], ['Size', esc(size || d.sp.size)], ['Speed', `${d.speed} ft`]])}
    ${d.choices.filter((c) => c.step === 'species').concat(skills).map((c) => choiceHtml(c, ch, d)).join('')}
    <h3>Traits</h3>${d.sp.traits.map((t) => details(esc(t.name), `<p>${t.html}</p>`)).join('')}`;
}

const METHODS = [['array', 'Standard array'], ['buy', 'Point buy'], ['manual', 'Rolled or custom']];
const sorted = (l) => [...l].sort((a, b) => b - a).join();
function methodOf(ch) {
  if (ch.method) return ch.method;
  const vals = R.ABILITIES.map((a) => ch.base[a]);
  if (vals.every((v) => v === 10)) return null;
  if (sorted(vals) === sorted(R.STANDARD_ARRAY)) return 'array';
  return (R.pointBuy(ch.base) ?? 99) <= R.POINT_BUDGET ? 'buy' : 'manual';
}
const suggested = (d) => R.SUGGESTED_ARRAY[d.classes[0]?.name];
function setMethod(ch, d, m) {
  if (m === 'array' && sorted(R.ABILITIES.map((a) => ch.base[a])) !== sorted(R.STANDARD_ARRAY)) R.ABILITIES.forEach((a, i) => { ch.base[a] = (suggested(d) || R.STANDARD_ARRAY)[i]; });
  if (m === 'buy' && (methodOf(ch) === null || (R.pointBuy(ch.base) ?? 99) > R.POINT_BUDGET)) R.ABILITIES.forEach((a) => { ch.base[a] = 8; });
  ch.method = m;
}

function abilitiesStep(ch, d) {
  const m = methodOf(ch);
  const pts = R.pointBuy(ch.base);
  const left = R.POINT_BUDGET - (pts ?? 0);
  const cost = (v) => R.pointBuy({ ...Object.fromEntries(R.ABILITIES.map((x) => [x, 8])), Strength: v });
  const control = (a) => {
    const v = ch.base[a];
    if (m === 'array') return `<select data-f="array.${a}" aria-label="${a} base score">${R.STANDARD_ARRAY.map((x) => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select>`;
    if (m === 'buy') {
      return `<span class="stepper"><button type="button" data-act="buy" data-a="${a}" data-v="-1"${v <= 8 ? ' disabled' : ''} aria-label="Lower ${a}">${icon('minus')}</button><b>${v}</b>
        <button type="button" data-act="buy" data-a="${a}" data-v="1"${v >= 15 || cost(v + 1) - cost(v) > left ? ' disabled' : ''} aria-label="Raise ${a}">${icon('plus')}</button></span>`;
    }
    return `<input type="number" min="1" max="30" inputmode="numeric" data-f="base.${a}" value="${v}" aria-label="${a} base score">`;
  };
  const parts = (a) => [ch.bgAsi[a] && `+${ch.bgAsi[a]} ${esc(d.bg?.name || 'background')}`, ...d.feats.filter((f) => f.asi?.[a]).map((f) => `+${f.asi[a]} ${esc(f.e?.name || 'feat')}`), ch.bonus[a] && `${R.signed(ch.bonus[a])} other`, d.scores[a] !== d.ownScores[a] && `${R.signed(d.scores[a] - d.ownScores[a])} items`].filter(Boolean).join(', ');
  const help = { array: 'Picking a score swaps it with the ability that had it.', buy: `${left} of ${R.POINT_BUDGET} points left.`, manual: 'Enter your rolls without background or feat bonuses.' };
  return `<h3>Base scores</h3><div class="seg" role="group" aria-label="How to set base scores">${METHODS.map(([k, n]) => `<button type="button" data-act="method" data-v="${k}" aria-pressed="${m === k}">${n}</button>`).join('')}</div>
    ${!m ? `<p class="hint">Pick a method.</p>` : `<p class="hint">${help[m]}</p>
    <div class="scores">${R.ABILITIES.map((a) => `<div class="score"><span class="sname">${a}${d.classes[0]?.info?.primary.list.includes(a) ? ' <span class="kind">Primary</span>' : ''}<span class="dim" data-live="p-${a}">${parts(a)}</span></span>
      ${control(a)}<span class="stotal" data-live="t-${a}"><b>${d.scores[a]}</b> ${R.signed(d.mods[a])}</span></div>`).join('')}</div>
    ${m === 'array' && suggested(d) && suggested(d).some((v, i) => ch.base[R.ABILITIES[i]] !== v) ? `<div class="actions"><button type="button" class="chip" data-act="suggest">Use the suggested order for a ${esc(d.classes[0].name)}</button></div>` : ''}
    <details${R.ABILITIES.some((a) => ch.bonus[a]) ? ' open' : ''}><summary>Other bonuses</summary><div class="numbers">${R.ABILITIES.map((a) => `<label>${ab(a)}<input type="number" inputmode="numeric" data-f="bonus.${a}" value="${ch.bonus[a] || 0}" aria-label="${a} other bonus"></label>`).join('')}</div></details>`}`;
}

// What a source gives outright: fixed skills, tools, saves, armor and weapons (its choices are shown apart)
const GROUP = { Background: 'background', Species: 'species', Class: 'class', Feat: 'feat' };
const sourceTitle = (s) => (s.name ? `${esc(s.name)}${GROUP[s.group] ? ` <span class="kind">${GROUP[s.group]}${s.group === 'Feat' && s.note ? `, ${esc(s.note.toLowerCase())}` : ''}</span>` : ''}` : 'By hand');
const sourceFacts = (s, skills) => facts([['Skills', esc(skills.join(', '))], ['Expertise', esc(s.exp.join(', '))], ['Saves', esc(s.saves.join(', '))], ['Tools', esc(s.tools.join(', '))], ['Languages', esc(s.langs.join(', '))], ['Armor', esc(s.armor)], ['Weapons', esc(s.weapons)]]);
export function sourcesHtml(d) {
  return d.sources.filter((s) => s.skills.length || s.exp.length || s.tools.length || s.langs.length || s.saves.length || s.armor || s.weapons)
    .map((s) => `<div class="source"><h4>${sourceTitle(s)}</h4>${sourceFacts(s, s.skills)}</div>`).join('');
}

const chooseFirst = (ch, step) => `<p class="todo"><a href="${stepHref(ch, step)}">Choose a ${step} first</a></p>`;
function skillsStep(ch, d) {
  return `${d.bg ? '' : chooseFirst(ch, 'background')}${d.species ? '' : chooseFirst(ch, 'species')}${d.total ? '' : chooseFirst(ch, 'class')}
    ${d.sources.filter((s) => s.name && (s.grants.length || ['skills', 'exp', 'tools', 'langs', 'saves', 'armor', 'weapons'].some((k) => s[k].length))).map((s) => {
    // only what comes without a choice; the picks show in their own blocks
    const picked = new Set(s.grants.filter((g) => g.kind !== 'exp').flatMap((g) => g.sel));
    const pickedExp = new Set(s.grants.filter((g) => ['exp', 'both'].includes(g.kind)).flatMap((g) => g.sel));
    const rest = (k) => s[k].filter((x) => !picked.has(x));
    const given = { ...s, exp: s.exp.filter((x) => !pickedExp.has(x)), tools: rest('tools'), langs: rest('langs'), saves: rest('saves') };
    const mine = s.grants.map((g) => d.choices.find((c) => c.key === g.key)).filter(Boolean);
    const levels = new Set(mine.map((c) => c.label)).size < mine.length; // Expertise at Rogue 1 and 6
    return `<section class="source"><h3>${sourceTitle(s)}</h3>${sourceFacts(given, s.skills.filter((x) => !picked.has(x)))}
      ${mine.map((c) => choiceHtml(levels && c.src !== s.name ? { ...c, label: `${c.label}, ${c.src}` } : c, ch, d)).join('')}</section>`;
  }).join('')}
    <details class="byhand"${d.sources.some((s) => !s.name) ? ' open' : ''}><summary>Add skills or saves by hand</summary><p class="hint">Tap once for proficient, twice for Expertise.</p>
      <div class="checks">${Object.keys(R.SKILLS).map((s) => { const v = ch.skills[s] || 0; return `<button type="button" class="chip p${v}" data-act="skill" data-v="${esc(s)}">${esc(s)}${v ? `<span class="sr">, </span> <small>${['', 'proficient', 'Expertise'][v]}</small>` : ''}</button>`; }).join('')}</div>
      <h4>Saving throws</h4><div class="checks">${R.ABILITIES.map((a) => `<button type="button" class="chip p${ch.saves[a] ? 1 : 0}" data-act="save" data-v="${a}" aria-pressed="${!!ch.saves[a]}">${a}</button>`).join('')}</div></details>`;
}

function equipmentStep(ch, d) {
  const items = d.items.map((it) => `${it.qty > 1 ? `${it.qty} ` : ''}${it.e ? link(it.e, it.e.name.replace(/^(.+), (.+)$/, '$2 $1')) : esc(it.name)}${it.note ? ` (${esc(it.note)})` : ''}`);
  const coins = ['pp', 'gp', 'ep', 'sp', 'cp'].filter((k) => ch.coins[k]).map((k) => `${ch.coins[k]} ${k.toUpperCase()}`);
  return `${d.total ? '' : chooseFirst(ch, 'class')}${d.bg ? '' : chooseFirst(ch, 'background')}
    ${d.choices.filter((c) => c.step === 'equipment').map((c) => choiceHtml(c, ch, d)).join('')}
    <h3>What you have</h3>${facts([['Items', items.join(', ')], ['Coins', coins.join(', ')]])}${items.length || coins.length ? '' : '<p class="hint">Nothing yet.</p>'}
    <div class="actions"><a class="btn" href="#/char/${esc(ch.id)}/gear">Add or change items</a></div>`;
}

function detailsStep(ch, d) {
  const extra = d.choices.filter((c) => FEAT_KINDS.includes(c.kind) && c.step === 'details');
  return `<label class="field">Character name<input data-f="name" value="${esc(ch.name)}" maxlength="80" autocomplete="off"></label>
    <label class="field">Player<input data-f="player" value="${esc(ch.player)}" maxlength="80" autocomplete="off"></label>
    <h3>Extra feats</h3><p class="hint">For feats from your DM or an item.</p>
    ${extra.map((c) => choiceHtml(c, ch, d)).join('')}
    ${ui.change.has('addfeat') ? `<div class="actions"><button type="button" class="chip" data-act="keep" data-v="addfeat">Cancel</button></div>${featPicker('addfeat', [], d.total || 1, ch, d)}`
    : '<div class="actions"><button type="button" class="chip" data-act="change" data-v="addfeat">Add a feat</button></div>'}
    <h3>Adjustments</h3><div class="numbers">
      <label>Max Hit Points<input type="number" data-f="hpAdj" value="${ch.hpAdj || 0}"></label>
      <label>Armor Class<input type="number" data-f="ac.misc" value="${ch.ac.misc || 0}"></label>
      <label>Set Armor Class<input type="number" data-f="ac.override" value="${ch.ac.override || ''}" placeholder="auto"></label>
      <label>Speed (ft)<input type="number" step="5" data-f="speedMisc" value="${ch.speedMisc || 0}"></label></div>
    <h3>Custom limited uses</h3>${ch.res.map((r) => `<div class="line"><span>${esc(r.name)}, ${plural(r.max, 'use')}</span>${removeBtn('rmres', r.name, r.name)}</div>`).join('')}
    <div class="actions"><button type="button" class="chip" data-act="addres">Add a limited use</button></div>
    <h3>This character</h3>${keptLine()}
    <div class="actions"><button type="button" class="btn" data-act="export">Export</button><button type="button" class="btn" data-act="delete">Delete character</button></div>`;
}

export function buildView(ch, d, step) {
  const at = `${ch.id}/${step}`;
  if (ui.at !== at) { ui.at = at; ui.fold.clear(); ui.change.clear(); ui.peek = {}; ui.q = {}; }
  ui.busy = false;
  const i = STEPS.findIndex(([k]) => k === step);
  const left = (k) => openChoices(d).filter((c) => c.step === k).length;
  const next = STEPS[i + 1];
  const body = { class: classStep, background: backgroundStep, species: speciesStep, abilities: abilitiesStep, skills: skillsStep, equipment: equipmentStep, details: detailsStep }[step](ch, d);
  return `<nav class="steps" aria-label="Build steps">${STEPS.map(([k, n]) => {
    const l = left(k);
    const early = (k === 'skills' && !(d.total && d.bg && d.species)) || (k === 'equipment' && !(d.total && d.bg)) || (k === 'details' && ch.name === 'New character'); // nothing left yet, but not done either
    return `<a href="${stepHref(ch, k)}"${k === step ? ' aria-current="step"' : ''}><span class="mark${l || early ? '' : ' ok'}">${l ? `${l}<span class="sr"> left in</span>` : early ? '' : `${icon('check')}<span class="sr">Complete:</span>`}</span>${n}</a>`;
  }).join('')}</nav>
    <div class="step">${body}</div>
    <div class="foot">${next ? `<a class="btn primary" href="${stepHref(ch, next[0])}">Next: ${next[1]}</a>` : d.total ? `<a class="btn primary" href="#/char/${esc(ch.id)}">Open the sheet</a>` : `<a class="btn primary" href="${stepHref(ch, 'class')}">Choose a class</a>`}
      <span class="dim">${left(step) ? `${plural(left(step), 'choice')} left in this step` : ''}</span></div>`;
}

/* ---------- changes ---------- */

// A new background brings its origin feat (replacing the old background's) and resets its ability increases.
function setBackground(ch, id) {
  if (ch.background === id) return;
  const old = ch.background && get(ch.background);
  const oldFeat = old ? R.backgroundInfo(old).feat : null;
  ch.feats = ch.feats.filter((f) => !(f.src === 'Background' && f.id === oldFeat));
  C.dropKit(ch, 'background');
  ch.background = id;
  ch.bgAsi = {};
  const info = get(id) ? R.backgroundInfo(get(id)) : null;
  if (info?.feat && get(info.feat)) ch.feats.unshift(newFeat(info.feat, 0, 'Background'));
}
function newFeat(id, lvl, src) {
  const asi = R.featInfo(get(id)).asi;
  return { id, lvl, src, asi: asi?.mode === 'pick' && asi.from.length === 1 ? { [asi.from[0]]: asi.amount } : {} };
}

// A choice that just became complete folds to its result, which makes room for the next one.
function landed(ch, k) {
  if (!C.derive(ch, get).choices.find((c) => c.key === k)?.done) return;
  ui.fold.delete(key(k));
  ui.jump = k;
}
const optionOf = (d, k) => d.opts.concat(d.counted).find((g) => g.key === k && ['one', 'many', 'spell'].includes(g.kind));
function choose(ch, d, k, v) {
  const swap = (old, f) => { if (old?.id === v) return; if (old) ch.feats[ch.feats.indexOf(old)] = f; else ch.feats.push(f); };
  if (k === 'class') { if (d.classes[0]?.id !== v) C.setFirstClass(ch, v, get); }
  else if (k === 'background') setBackground(ch, v);
  else if (k === 'species') {
    if (ch.species !== v) ch.feats = ch.feats.filter((f) => f.src !== 'Species');
    ch.species = v;
  } else if (k === 'addfeat') ch.feats.push(newFeat(v, 0, 'Other'));
  else if (k === 'feat|species') swap(ch.feats.find((f) => f.src === 'Species'), newFeat(v, 0, 'Species'));
  else if (k.startsWith('feat|')) {
    const lvl = Number(k.slice(5));
    const style = d.opts.find((g) => g.kind === 'style' && g.at[0] === lvl);
    if (v.startsWith('style:')) { ch.feats = ch.feats.filter((f) => f.lvl !== lvl); C.setPick(ch, style, v.slice(6), true); }
    else { swap(ch.feats.find((f) => f.lvl === lvl), newFeat(v, lvl, `Level ${lvl}`)); if (style?.sel.length) C.setPick(ch, style, style.sel[0], false); }
  } else if (k.startsWith('sub|')) ch.subs[k.slice(4)] = v;
  else if (optionOf(d, k)) { const g = optionOf(d, k); C.setPick(ch, g, v, g.n === 1 || !g.sel.includes(v)); }
  else ch.extras = ch.extras.includes(v) ? ch.extras.filter((x) => x !== v) : ch.extras.concat(v); // class options
  ui.change.delete(k);
  ui.peek[k] = null;
  ui.q[k] = '';
  ui.jump = ['class', 'background', 'species'].includes(k) ? 'top' : k;
  if (ui.jump === k) landed(ch, k);
}

// Clicks on builder controls: true when the character changed, 'view' when only the view did, undefined when not ours
export async function buildClick(ch, d, t) {
  const { act: a, k, v } = t.dataset;
  if (a === 'peek') { ui.peek[k] = ui.peek[k] === v ? null : v; return 'view'; }
  if (a === 'fold') { ui.fold.set(v, t.getAttribute('aria-expanded') !== 'true'); return 'view'; }
  if (a === 'change') { ui.change.add(v); return 'view'; }
  if (a === 'keep') { ui.change.delete(v); return 'view'; }
  if (a === 'choose') { choose(ch, d, k, v); return true; }
  if (a === 'method') { setMethod(ch, d, v); return true; }
  if (a === 'suggest') { R.ABILITIES.forEach((x, i) => { ch.base[x] = suggested(d)[i]; }); return true; }
  if (a === 'buy') { ch.base[t.dataset.a] = Math.max(8, Math.min(15, ch.base[t.dataset.a] + Number(v))); ch.method = 'buy'; return true; }
  if (a === 'asi') {
    const o = k === 'bg' ? ch : ch.feats[Number(k)];
    const f = k === 'bg' ? 'bgAsi' : 'asi';
    o[f] = { ...o[f], [t.dataset.a]: Math.max(0, Math.min(2, (o[f]?.[t.dataset.a] || 0) + Number(v))) };
    return true;
  }
  if (a === 'skill') { ch.skills[v] = ((ch.skills[v] || 0) + 1) % 3; return true; }
  if (a === 'save') { ch.saves[v] = ch.saves[v] ? 0 : 1; return true; }
  if (a === 'rmfeat') { ui.fold.clear(); ch.feats.splice(Number(v), 1); return true; }
  if (a === 'leveldown') {
    const name = get(ch.levels.at(-1).c)?.name || '';
    if (!await ask({ title: `Undo level ${ch.levels.length}?`, text: `This removes the ${name} level and everything you chose for it.`, ok: 'Undo level', danger: true })) return false;
    C.levelDown(ch, get);
    return true;
  }
  return undefined;
}

// Changes in builder inputs: true when handled
export function buildChange(ch, d, t) {
  if (t.dataset.pick) {
    const g = d.grants.concat(d.counted, d.opts).find((x) => x.key === t.dataset.pick);
    if (!g) return false;
    C.setPick(ch, g, t.value, t.checked);
    if (t.checked && !t.matches(':focus-visible')) landed(ch, g.key); // arrow keys pick while moving through a list: leave it open
    return true;
  }
  if (t.dataset.kit || t.dataset.kittool) {
    const c = d.choices.find((x) => x.key === `kit|${t.dataset.kit || t.dataset.kittool}`);
    if (!c) return false;
    const items = store.byType.get('item') || []; // hidden sources too: a kit is always complete
    if (t.dataset.kit) C.takeKit(ch, c, t.value, items);
    else C.setKitTool(ch, c, t.value, items);
    if (!t.matches(':focus-visible')) landed(ch, c.key);
    return true;
  }
  if (t.dataset.asi) {
    const f = ch.feats[Number(t.dataset.asi)];
    f.asi = { [t.value]: R.featInfo(get(f.id)).asi.amount };
    return true;
  }
  const [k, a] = (t.dataset.f || '').split('.');
  if (k === 'array') {
    const v = Number(t.value);
    const other = R.ABILITIES.find((x) => x !== a && ch.base[x] === v);
    if (other) ch.base[other] = ch.base[a];
    ch.base[a] = v;
    ch.method = 'array';
    return true;
  }
  return false;
}

export function buildInput(main, t) {
  if (!t.dataset.q) return false;
  ui.q[t.dataset.q] = t.value;
  const box = main.querySelector(`[data-list="${CSS.escape(t.dataset.q)}"]`);
  if (box) box.innerHTML = pickers.get(t.dataset.q)?.() || '';
  return true;
}

// After a pick from a long list the page is much shorter: bring what was chosen back into view.
export function settle(main) {
  if (!ui.jump) return;
  if (ui.jump === 'top') window.scrollTo(0, 0);
  else {
    const box = main.querySelector(`[data-c="${CSS.escape(key(ui.jump))}"]`);
    if (document.activeElement === document.body) box?.querySelector('.chead').focus({ preventScroll: true }); // its list just folded away
    box?.scrollIntoView({ block: 'nearest' });
  }
  ui.jump = null;
}

/* ---------- level up ---------- */

const RANK = { subclass: 0, feat: 1, one: 1.5, spell: 1.7, prof: 2, both: 2, up: 2, tool: 2, lang: 2, save: 2, exp: 3, mastery: 4, option: 5, many: 5 };

// The level is taken on a draft copy, so every choice shows its real effect; the character changes when it is confirmed.
export function renderLevelUp(main, ch, head) {
  const d0 = C.derive(ch, get);
  if (!d0.total) { location.replace(stepHref(ch, 'class')); return ch.name; }
  if (d0.total >= 20) {
    main.innerHTML = `<p class="empty">${esc(ch.name)} is already level 20.</p>`;
    return ch.name;
  }
  const start = (c) => {
    const draft = C.normalize(JSON.parse(JSON.stringify(ch)));
    C.levelUp(draft, d0, c, {}, get);
    ui.lu = { id: ch.id, at: JSON.stringify(ch), c, draft, hp: '', err: '', warned: false, multi: false };
    ui.at = 'levelup'; ui.fold.clear(); ui.change.clear(); ui.peek = {}; ui.q = {};
  };
  if (ui.lu?.id !== ch.id || ui.lu.at !== JSON.stringify(ch) || ui.at !== 'levelup') start(ch.levels.at(-1).c);
  const lvl = d0.total + 1;

  const mine = (d) => d.choices.filter((c) => c.at.includes(lvl)).map((c) => ({ ...c, step: 'levelup' })).sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  const draw = () => {
    const s = ui.lu;
    ui.busy = false;
    const d = C.derive(s.draft, get);
    const c = d.classes.find((x) => x.id === s.c);
    const before = d0.classes.find((x) => x.id === s.c);
    const list = mine(d);
    const left = list.filter((x) => !x.done);
    const rolled = Number(s.hp) >= 1 && Number(s.hp) <= c.info.hitDie;
    const gained = d.gained.filter((f) => f.cls.id === s.c && f.level === c.level);
    const names = new Set(gained.map((f) => f.key));
    const again = R.featuresAt(c.info.rows, c.level).filter((n) => !names.has(R.featureKey(n)) && !/Subclass/i.test(n));
    const rows = { ...c.row, ...(c.info.caster ? {} : c.subRow) };
    const old = { ...(before?.row || {}), ...(c.info.caster ? {} : before?.subRow || {}) };
    const blank = (v) => !v || v === '-' || v === '—';
    const change = (label, from, to) => [esc(label), `${from ? `${esc(from)} to ` : ''}<b>${esc(to)}</b>`];
    // class table columns, then the numbers that follow from the whole character
    const diff = Object.entries(rows).filter(([k, v]) => !/Features$|^Proficiency Bonus$|^\d(st|nd|rd|th)?$/.test(k) && !blank(v) && v !== old[k])
      .map(([k, v]) => change(k, blank(old[k]) ? '' : old[k], v));
    d.slots.forEach((n, i) => { if (n !== d0.slots[i]) diff.push(change(`${ORD[i]}-level slots`, d0.slots[i], n)); });
    if (d.pb !== d0.pb) diff.push(change('Proficiency Bonus', R.signed(d0.pb), R.signed(d.pb)));
    redraw(main, `${head(ch, d0)}<div class="char step">
      <h3>Level ${lvl}</h3>
      <div class="seg wrap" role="group" aria-label="Class for this level">${d0.classes.map((x) => `<button type="button" data-lu="cls" data-v="${esc(x.id)}" aria-pressed="${x.id === s.c}">${esc(x.name)} ${x.level + 1}</button>`).join('')}
        ${before ? '' : `<button type="button" data-lu="cls" data-v="${esc(s.c)}" aria-pressed="true">${esc(c.name)} 1</button>`}
        <button type="button" data-lu="multi" aria-expanded="${s.multi}">Multiclass</button></div>
      ${s.multi ? picker('lu-class', classEntries(false, d0)) : `
      ${!before ? `<p class="hint">${esc(c.info.multiclass)}</p>` : ''}
      <h3>Hit Points</h3>
      <div class="hpup"><label>d${c.info.hitDie} roll <input type="number" min="1" max="${c.info.hitDie}" inputmode="numeric" data-lu="hp" value="${esc(s.hp)}" aria-describedby="hpline"></label>
        <button type="button" class="chip" data-lu="avg">Take ${R.average(c.info.hitDie)}</button><button type="button" class="chip" data-lu="rollhp">Roll</button></div>
      <p id="hpline" class="${s.err ? 'warn' : 'hint'}" role="status">${hpLine(s, d, d0, rolled, c.info.hitDie)}</p>
      ${list.length ? `<h3>Choices</h3>${list.map((x) => choiceHtml(x, s.draft, d)).join('')}` : ''}
      <h3>What you gain</h3>${diff.length ? facts(diff) : ''}
      ${gained.map((f) => details(`${esc(f.name)}${f.sub ? ` <span class="kind">${esc(c.sub.name)}</span>` : ''}`, f.html)).join('')}
      ${again.length ? `<p class="dim">Also: ${esc(again.join(', '))}</p>` : ''}
      ${!gained.length && !again.length && !diff.length ? '<p class="empty">No new features at this level.</p>' : ''}
      <div class="foot"><button type="button" class="btn primary" data-lu="go">${s.warned && left.length ? 'Level up, choose later' : `Take ${esc(c.name)} level ${c.level}`}</button>
        <span class="dim">${left.length ? `Still open: ${esc(left.map((x) => x.label).join(', '))}` : ''}</span></div>`}</div>`);
    settle(main);
  };

  main.onchange = (ev) => {
    const t = ev.target;
    if (t.dataset.lu === 'hp' || t.dataset.q) return;
    if (buildChange(ui.lu.draft, C.derive(ui.lu.draft, get), t)) { ui.lu.warned = false; draw(); }
  };
  main.oninput = (ev) => { // the roll updates its Hit Point line while typing, without a redraw
    if (buildInput(main, ev.target) || ev.target.dataset.lu !== 'hp') return;
    setHp(ev.target.value);
    const s = ui.lu;
    const d = C.derive(s.draft, get);
    const die = R.classInfo(get(s.c)).hitDie;
    main.querySelector('#hpline').innerHTML = hpLine(s, d, d0, Number(s.hp) >= 1 && Number(s.hp) <= die, die);
  };
  const setHp = (v) => {
    const s = ui.lu;
    const die = R.classInfo(get(s.c)).hitDie;
    s.hp = v;
    s.err = '';
    if (Number(v) >= 1 && Number(v) <= die) s.draft.levels.at(-1).hp = Number(v);
  };
  main.onclick = async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const s = ui.lu;
    const what = b.dataset.lu;
    if (what === 'cls') start(b.dataset.v);
    else if (what === 'multi') s.multi = !s.multi;
    else if (b.dataset.act === 'choose' && b.dataset.k === 'lu-class') { start(b.dataset.v); window.scrollTo(0, 0); }
    else if (what === 'avg') setHp(String(R.average(R.classInfo(get(s.c)).hitDie)));
    else if (what === 'rollhp') setHp(String(R.rollD(R.classInfo(get(s.c)).hitDie)));
    else if (what === 'go') {
      const d = C.derive(s.draft, get);
      const die = R.classInfo(get(s.c)).hitDie;
      if (!(Number(s.hp) >= 1 && Number(s.hp) <= die)) {
        s.err = `Enter your d${die} roll (1 to ${die}), or take ${R.average(die)}.`;
        draw();
        const box = main.querySelector('[data-lu="hp"]');
        box.focus({ preventScroll: true });
        box.scrollIntoView({ block: 'center' });
        return;
      }
      const left = mine(d).find((x) => !x.done);
      if (left && !s.warned) {
        s.warned = true;
        ui.fold.set(key(left.key), true);
        ui.jump = left.key;
        draw();
        return;
      }
      C.raiseHp(s.draft, d0, ch.hp.cur, get);
      C.saveChar(s.draft);
      ui.lu = null;
      toast(`<b>${esc(ch.name)}</b> is now level ${lvl}.`);
      location.hash = `#/char/${ch.id}`;
      return;
    } else {
      const r = await buildClick(s.draft, C.derive(s.draft, get), b);
      if (!r) return;
      if (r === true) s.warned = false;
    }
    draw();
  };
  draw();
  return `${ch.name}: level up`;
}

// "24 to 31: 5 rolled, +2 Constitution" for the level being taken (feat and subclass included)
function hpLine(s, d, d0, rolled, die) {
  if (s.err) return esc(s.err);
  if (!rolled) return 'Enter your roll or take the average.';
  const con = d.mods.Constitution;
  const before = new Map(d0.hpBonuses.map((b) => [b.name, b.n]));
  const parts = [`${s.hp} rolled`, `${R.signed(con)} Constitution`];
  if (con !== d0.mods.Constitution) parts.push(`${R.signed((con - d0.mods.Constitution) * d0.total)} for earlier levels`);
  for (const b of d.hpBonuses) if (b.n !== (before.get(b.name) || 0)) parts.push(`${R.signed(b.n - (before.get(b.name) || 0))} ${esc(b.name)}`);
  return `Maximum ${d0.hpMax} to <b>${d.hpMax}</b>: ${parts.join(', ')}.`;
}
