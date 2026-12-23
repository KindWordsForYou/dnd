import { readJSON, writeJSON } from './store.js';
import * as R from './rules.js';
import { attunementMax } from './play.js';

// Characters live in localStorage only ('dnd.chars': {id: character}). The stored character holds choices
// (base scores, levels with their Hit Point rolls, feats with their ability increases, ...); derive() computes the sheet.
const KEY = 'dnd.chars';
export const getChars = () => readJSON(KEY, {});
export const getChar = (id) => { const c = getChars()[id]; return c ? normalize(c) : null; };
export function saveChar(ch) {
  const all = getChars();
  all[ch.id] = ch;
  writeJSON(KEY, all);
}
export function deleteChar(id) {
  const all = getChars();
  delete all[id];
  writeJSON(KEY, all);
}

export function newChar(name = 'New character') {
  return {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, player: '',
    species: null, background: null,
    base: Object.fromEntries(R.ABILITIES.map((a) => [a, 10])), bgAsi: {}, bonus: {},
    levels: [], // one per character level: {c: class id, hp: Hit Point Die result (level 1: the maximum)}
    subs: {}, // class id -> subclass id
    feats: [], // {id, lvl: character level taken (0 = origin/other), src, asi: {ability: n}}
    skills: {}, // skill -> 1 proficient, 2 expertise, set by hand (background and class skills are added in derive)
    classSkills: [], // skills picked from the first class's list
    picks: {}, // other choices (skills, tools, languages, options, weapon masteries): grant key -> names; a feat's own are in feat.picks
    saves: {}, // extra saving throw proficiencies (ability -> 1)
    hp: { cur: null, temp: 0 }, hdUsed: {}, slotsUsed: Array(9).fill(0), pactUsed: 0, used: {}, res: [],
    spells: [], // {id, prep}
    items: [], // {id | name, qty, eq, att, bonus, note, from: 'class' | 'background' for starting equipment}
    start: {}, // starting equipment taken: 'class' | 'background' -> {opt: 'A' | ... | 'none', tool, gp}
    coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    extras: [], // other entry ids picked for this character (Invocations, Metamagic, ...)
    ac: { misc: 0, override: null }, speedMisc: 0, hpAdj: 0, insp: false, death: { s: 0, f: 0 }, exhaustion: 0, notes: '',
    conds: [], conc: null, // conditions by name; the spell concentrated on: {id, name}
  };
}
export const normalize = (ch) => ({ ...newChar(ch.name), picks: null, start: null, ...ch }); // null: saved before these existed, see adoptHandPicks and adoptGear

export const classLevels = (ch) => {
  const m = new Map();
  for (const l of ch.levels) m.set(l.c, (m.get(l.c) || 0) + 1);
  return m;
};

const RESOURCE_COLS = { Rages: 'long+1', 'Second Wind': 'long+1', 'Channel Divinity': 'long+1', 'Wild Shape': 'long+1',
  'Focus Points': 'short', 'Sorcery Points': 'long', 'Superiority Dice': 'short', 'Psionic Energy Dice': 'long+1',
  'Favored Enemy': 'long' }; // Ranger: free Hunter's Mark casts
const COUNT = { One: 1, Two: 2, Three: 3, Four: 4, Five: 5 };
export const RESET_LABEL = { short: 'Short Rest', long: 'Long Rest', 'long+1': 'Long Rest (1 per Short Rest)' };

/* ---------- choices from feature text ---------- */

const mergeSkill = (map, s, label) => { if (!map.has(s)) map.set(s, label); };
const lastPart = (key) => key.split('|').at(-1);
const pickedAt = (g) => g.at.at(-1) || 0; // the character level a choice belongs to (0: species, background, origin feats)
const WHAT = { exp: () => 'Expertise', tool: (n) => (n > 1 ? 'tools' : 'tool'), lang: (n) => (n > 1 ? 'languages' : 'language'), save: () => 'saving throw' };

// Hands out one kind of proficiency. have: Map name -> where it comes from, for what comes without a choice.
// picks: grants to choose for; alts: fixed grants that offer something else for whatever you already have by then.
// Fills in every pick's options with the reason a name is taken; returns the extra picks the alternatives open up.
// later(name, g): a feature gained after this pick gives the name too, so the pick was right when it was made.
function handOut(have, picks, alts, all, stored, field = () => 'options', later = () => false) {
  const owner = new Map(); // name -> the first grant that picked it
  const claim = (g) => { for (const s of g.sel.slice(0, g.n)) if (all.includes(s) && !have.has(s) && !owner.has(s)) owner.set(s, g); };
  picks.forEach(claim);
  const extra = [];
  for (const a of alts) {
    const dup = a.from.filter((s) => have.has(s) || (owner.has(s) && pickedAt(owner.get(s)) <= pickedAt(a)));
    a.from = a.from.filter((s) => !dup.includes(s));
    for (const s of a.from) { have.set(s, a.trait); owner.delete(s); }
    if (!dup.length) continue;
    const g = { ...a, fixed: false, alt: null, n: dup.length, from: a.alt.from, key: `${a.key}e`, label: `${a.trait}: replacement`, hint: `You already have ${dup.join(' and ')}. Pick something else.` };
    g.sel = stored(g);
    claim(g);
    extra.push([a, g]);
  }
  for (const g of picks.concat(extra.map(([, g2]) => g2))) {
    g[field(g)] = (field(g) === 'options' && g.from ? g.from : all).map((name) => ({ name, why: (!later(name, g) && have.get(name)) || (owner.has(name) && owner.get(name) !== g ? owner.get(name).label : null) }));
  }
  for (const [s, g] of owner) mergeSkill(have, s, g.label);
  return { owner, extra };
}

// Everything the character's features grant or ask for once, with what was picked for each.
// A grant: {key, kind, n, from, tools, fixed, label, src, group, at: [character levels], sel, options: [{name, why}], done}
// group: 'Start' | 'Background' | 'Species' | 'Class' | 'Feat'; why: the reason an option can't be picked.
// opts: "choose one of these" features (Divine Order, Elven Lineage), kind 'one'; 'style' is an option instead of a Fighting Style feat.
function collectGrants(ch, get, { species, bg, bgInfo, classes, feats, firstInfo }) {
  const picks = ch.picks || {};
  const stored = (g) => (g.feat == null ? picks[g.key] : ch.feats[g.feat].picks?.[lastPart(g.key)]) || [];
  const grants = [];
  const opts = [];
  const saves = new Map(); // class id -> abilities
  const push = (g) => grants.push({ ...g, sel: stored(g) });
  const add = (html, o, own) => {
    const g = R.proficiencyGrants(html);
    if (g.saves.length) saves.set(o.cls || '', [...(saves.get(o.cls || '') || []), ...g.saves]);

    const list = [...g.skills.map((x, i) => [x, i]), ...g.more.map((x, i) => [x, `m${i}`])];
    for (const [x, i] of list) {
      const own2 = (y) => (y?.cls ? { ...y, from: [...new Set([...(y.from || []), ...(own || [])])] } : y);
      const label = o.label === 'Expertise' || (list.filter(([y]) => !y.fixed).length < 2 && !(x.kind in WHAT) && !o.key.endsWith('|multi')) ? o.label : `${o.label}: ${WHAT[x.kind]?.(x.n) || 'skill'}`;
      push({ ...o, ...own2(x), alt: own2(x.alt), label, trait: o.label, key: `${o.key}|${i}` });
    }
  };
  // options the feature offers; what is picked counts like text of its own
  const offer = (choices, o, own) => {
    for (const c of choices) {
      const g = { ...o, kind: 'one', n: c.n, options: c.options.map((x) => ({ ...x, why: null })), what: c.what, trait: o.label, label: c.what ? `${o.label}: ${c.what}` : o.label, key: `${o.key}|${c.id}` };
      g.sel = stored(g).filter((s) => g.options.some((x) => x.name === s)).slice(0, g.n);
      opts.push(g);
      for (const s of g.sel) { const x = g.options.find((y) => y.name === s); if (x.html) add(x.html, { ...o, label: s, key: `${g.key}|${s}` }, own); }
    }
  };
  push({ key: 'langs', kind: 'lang', n: 2, from: R.LANGUAGES.standard, label: 'Starting languages', src: 'Every character', group: 'Start', at: [] });
  if (bg) bgInfo.toolGrants.forEach((x, i) => push({ ...x, key: `${bg.id}|t${i}`, label: x.fixed ? bg.name : 'Background tool', src: bg.name, group: 'Background', at: [] }));
  if (species) {
    const sp = R.speciesInfo(species);
    const o = { src: species.name, group: 'Species', at: [] };
    if (sp.sizes.length) offer([{ id: 'size', what: null, n: 1, options: sp.sizes.map((name) => ({ name })) }], { ...o, key: species.id, label: 'Size' });
    for (const t of sp.traits) {
      const o2 = { ...o, key: `${species.id}|${t.name}`, label: t.name };
      add(t.html, o2);
      offer(t.choices, o2);
    }
  }
  feats.forEach((f) => {
    if (!f.e) return;
    const o = { key: `feat${f.i}`, feat: f.i, label: f.e.name, src: f.e.name, group: 'Feat', note: f.src, at: f.lvl ? [f.lvl] : [] };
    add(f.e.html, o);
    offer(R.featureChoices(f.e.html), o);
  });

  const count = new Map();
  ch.levels.forEach((l, i) => {
    const k = (count.get(l.c) || 0) + 1;
    count.set(l.c, k);
    const c = classes.find((x) => x.id === l.c);
    if (!c?.info) return;
    const o = { cls: c.id, group: 'Class', at: [i + 1] };
    const own = c.info.skills.from;
    if (i === 0) {
      if (c.info.skills.n) grants.push({ ...o, key: 'class', kind: 'prof', n: c.info.skills.n, from: own, label: 'Class skills', src: c.name, sel: ch.classSkills });
      c.info.toolGrants.forEach((x, j) => push({ ...o, ...x, key: `${c.id}|tools|${j}`, label: x.fixed ? c.name : 'Class tools', src: c.name }));
    } else if (k === 1) add(c.info.multiclass, { ...o, key: `${c.id}|multi`, label: `${c.name} multiclass`, src: c.name }, own);
    // features named in the class table for this level (their text can sit at an earlier level: Expertise again at Rogue 6)
    const keys = new Set(R.featuresAt(c.info.rows, k).map(R.featureKey));
    for (const f of c.info.features) if (f.level === k) keys.add(f.key);
    for (const key of keys) {
      const f = c.info.features.filter((x) => x.key === key && x.level <= k).at(-1);
      if (f) add(f.html, { ...o, key: `${c.id}|${k}|${key}`, fkey: key, label: f.name, src: `${c.name} ${k}` }, own);
    }
    for (const f of c.subInfo?.features || []) if (f.level === k) add(f.html, { ...o, key: `${c.sub.id}|${k}|${f.key}`, fkey: f.key, label: f.name, src: c.sub.name }, own);
    for (const [list, id, src] of [[c.info.features, c.id, `${c.name} ${k}`], [c.subInfo?.features || [], c.sub?.id, c.sub?.name]]) {
      for (const f of list) if (f.level === k) offer(R.featureChoices(f.html), { ...o, key: `${id}|${k}|${f.key}`, fkey: f.key, label: f.name, src }, own);
    }
    const styles = [...c.info.features, ...(c.subInfo?.features || [])].filter((f) => f.level === k).flatMap((f) => R.styleOptions(f.html).map((x) => ({ ...x, why: null })));
    if (styles.length) {
      const g = { ...o, kind: 'style', key: `${c.id}|${k}|style`, fkey: 'fighting-style', n: 1, options: styles, label: 'Fighting Style', src: c.name };
      g.sel = ch.feats.some((f) => f.lvl === i + 1) ? [] : stored(g).filter((s) => styles.some((x) => x.name === s));
      opts.push(g);
    }
  });

  // proficiency first, then Expertise, which needs it
  const prof = new Map(); // skill -> where it comes from
  const exp = new Map();
  const given = (have, kind) => { for (const g of grants) if (g.fixed && !g.alt && g.kind === kind) g.from.forEach((s) => mergeSkill(have, s, g.trait || g.label)); };
  const hand = (have, o, min) => { for (const [s, v] of Object.entries(o)) if (v >= min) mergeSkill(have, s, 'set by hand'); };
  const settle = (have, kinds, all, field) => {
    const byChoice = new Set([...(bgInfo?.skills || []), ...Object.keys(ch.skills).filter((s) => ch.skills[s])]);
    const later = (s, g) => { // Boon of Skill at level 19 gives every skill: earlier picks stay valid
      const from = grants.filter((x) => x.fixed && !x.alt && kinds(x) && x.from.includes(s));
      return !byChoice.has(s) && from.length > 0 && from.every((x) => pickedAt(x) > pickedAt(g) && (g.sel.includes(s) || x.from.length === all.length));
    };
    const r = handOut(have, grants.filter((g) => !g.fixed && kinds(g)), grants.filter((g) => g.fixed && g.alt && kinds(g)), all, stored, field, later);
    for (const [a, g] of r.extra) grants.splice(grants.indexOf(a) + 1, 0, g);
    return r.owner;
  };
  for (const s of bgInfo?.skills || []) mergeSkill(prof, s, bg.name);
  given(prof, 'prof');
  hand(prof, ch.skills, 1);
  hand(exp, ch.skills, 2);
  const isProf = (g) => ['prof', 'both', 'up'].includes(g.kind);
  const owner = settle(prof, isProf, Object.keys(R.SKILLS));
  for (const g of grants) {
    if (g.fixed || !isProf(g)) continue;
    for (const s of g.sel.filter((x) => x in R.SKILLS).slice(0, g.n)) if (g.kind === 'both' || (g.kind === 'up' && owner.get(s) !== g)) mergeSkill(exp, s, g.label);
    if (g.kind === 'up') g.options.forEach((o) => { o.why = null; });
  }
  const tools = new Map();
  given(tools, 'tool');
  settle(tools, (g) => g.kind === 'tool' || g.tools, Object.keys(R.TOOLS), (g) => (g.tools ? 'toolOptions' : 'options'));
  const langs = new Map([['Common', 'every character']]);
  given(langs, 'lang');
  settle(langs, (g) => g.kind === 'lang', [...R.LANGUAGES.standard, ...R.LANGUAGES.rare]);
  // saving throws: the first class's, features (Slippery Mind), feats that grant one (Resilient), and manual extras
  const saveProf = new Map();
  for (const a of firstInfo?.saves || []) mergeSkill(saveProf, a, classes[0].name);
  for (const [cls, list] of saves) for (const a of list) mergeSkill(saveProf, a, classes.find((c) => c.id === cls)?.name || 'a feat');
  for (const f of feats) if (f.info?.saveProf) for (const [a, v] of Object.entries(f.asi || {})) if (v) mergeSkill(saveProf, a, f.e.name);
  hand(saveProf, ch.saves, 1);
  settle(saveProf, (g) => g.kind === 'save', R.ABILITIES);
  for (const g of grants) if (g.fixed && g.kind === 'exp') g.from.forEach((s) => mergeSkill(exp, s, g.label));
  const expOwner = new Map();
  const expPicks = grants.filter((g) => !g.fixed && g.kind === 'exp');
  for (const g of expPicks) for (const s of g.sel.slice(0, g.n)) if (prof.has(s) && !exp.has(s) && !expOwner.has(s)) expOwner.set(s, g);
  for (const g of expPicks) {
    g.options = (g.from || Object.keys(R.SKILLS)).filter((s) => prof.has(s) || g.sel.includes(s)).map((name) => ({ name,
      why: !prof.has(name) ? 'not proficient' : exp.has(name) ? `Expertise: ${exp.get(name)}` : expOwner.has(name) && expOwner.get(name) !== g ? `Expertise: ${expOwner.get(name).src}` : null }));
  }
  for (const [s, g] of expOwner) mergeSkill(exp, s, g.label);
  for (const g of grants) {
    if (g.fixed) { g.done = true; continue; }
    g.sel = g.sel.slice(0, g.n);
    const all = [...(g.options || []), ...(g.toolOptions || [])];
    g.left = g.n - g.sel.filter((s) => all.some((x) => x.name === s && !x.why)).length;
    g.done = g.left <= 0;
  }
  for (const g of opts) {
    g.left = g.n - g.sel.length;
    g.done = g.left <= 0;
  }
  return { grants, opts, prof, exp, saves, saveProf, tools: [...tools.keys()], langs: [...langs.keys()] };
}

// Proficiencies bundled by where they come from: [{group, name, skills, exp, tools, langs, saves, armor, weapons, grants}]
function profSources(ch, { species, bg, bgInfo, classes, feats, grants, opts, first, saveOf }) {
  const out = [];
  const add = (group, name, o) => out.push({ group, name, skills: [], exp: [], tools: [], langs: [], saves: [], armor: '', weapons: '', grants: [], ...o });
  const collect = (list) => {
    const got = (kinds, names) => [...new Set(list.filter((g) => kinds.includes(g.kind)).flatMap((g) => (g.fixed ? g.from : g.sel)).filter((s) => !names || s in names))];
    return { grants: list.filter((g) => !g.fixed), skills: got(['prof', 'both', 'up'], R.SKILLS), tools: got(['prof', 'both', 'up', 'tool'], R.TOOLS), exp: got(['exp', 'both']), langs: got(['lang']), saves: got(['save']) };
  };
  if (bg) add('Background', bg.name, { ...collect(grants.filter((g) => g.group === 'Background')), skills: bgInfo.skills });
  if (species) add('Species', species.name, collect(grants.filter((g) => g.group === 'Species')));
  for (const c of classes) {
    const got = collect(grants.filter((g) => g.group === 'Class' && g.cls === c.id));
    // armor and weapons: the class traits, then features by level; of a feature with options, only the one picked
    const features = [...(c.info?.features || []), ...(c.subInfo?.features || [])].filter((f) => f.level <= c.level && !R.featureChoices(f.html).some((x) => x.id === 'pick')).map((f) => f.html);
    const picked = opts.filter((g) => g.cls === c.id).flatMap((g) => g.options.filter((o) => o.html && g.sel.includes(o.name)).map((o) => o.html));
    const more = [...(c === first ? [] : [c.info?.multiclass]), ...features, ...picked].filter(Boolean).map(R.trainingIn);
    const join = (k) => [c === first ? c.info?.[k] : '', ...more.map((t) => t[k])].filter(Boolean).join('; ');
    add('Class', c.name, { ...got, armor: join('armor'), weapons: join('weapons'), saves: [...new Set([...(c === first ? c.info?.saves || [] : []), ...(saveOf.get(c.id) || []), ...got.saves])] });
  }
  for (const f of feats) {
    const got = collect(grants.filter((g) => g.feat === f.i));
    const saves = f.info?.saveProf ? Object.keys(f.asi || {}).filter((a) => f.asi[a]) : [];
    if (got.grants.length || [got.skills, got.exp, got.tools, got.langs, saves].some((x) => x.length)) add('Feat', f.e.name, { ...got, saves, note: f.src });
  }
  const start = collect(grants.filter((g) => g.group === 'Start'));
  add('Start', 'Every character', { ...start, langs: ['Common', ...start.langs] });
  const hand = Object.keys(ch.skills).filter((s) => ch.skills[s]);
  const saves = R.ABILITIES.filter((a) => ch.saves[a]);
  if (hand.length || saves.length) add('By hand', '', { skills: hand, exp: hand.filter((s) => ch.skills[s] === 2), saves });
  return out;
}

const featStep = (f) => (f.lvl ? 'class' : f.src === 'Background' ? 'background' : f.src === 'Species' ? 'species' : 'details');

// Weapon kinds with mastery (their number can grow with the class level) and class options such as Eldritch Invocations.
function countedChoices(ch, c, get) {
  const out = [];
  const charLevels = ch.levels.map((l, i) => (l.c === c.id ? i + 1 : 0)).filter(Boolean);
  const grow = (fn) => { // fn: class level -> how many are known; at: the character levels where that rises
    const at = charLevels.filter((_, i) => fn(i + 1) > fn(i));
    return { n: fn(c.level), at };
  };
  const wm = c.info.features.find((f) => f.key === 'weapon-mastery');
  if (wm && wm.level <= c.level) {
    const text = R.wordNum(/of (\w+) kinds? of/i.exec(R.plain(wm.html))?.[1]);
    const key = `${c.id}|mastery`;
    const g = { kind: 'mastery', key, cls: c.id, step: 'class', label: 'Weapon Mastery', fkey: 'weapon-mastery', src: c.name,
      melee: /Melee weapons of your choice/i.test(R.plain(wm.html)), ...grow((lv) => (lv < wm.level ? 0 : parseInt(c.info.rows[lv]?.['Weapon Mastery'], 10) || text)) };
    g.sel = ((ch.picks || {})[key] || []).slice(0, g.n);
    g.left = g.n - g.sel.length;
    out.push(g);
  }
  for (const xid of c.e.extras || []) {
    const x = get(xid);
    if (!x || xid.endsWith('/spell-list')) continue;
    const stem = (s) => s.replace(/ Options$/, '').replace(/s$/, ''); // "Eldritch Invocation Options" ~ column "Eldritch Invocations"
    const col = Object.keys(c.row).find((k) => stem(k) === stem(x.name));
    const f = c.info.features.find((y) => stem(y.name) === stem(x.name));
    if (!col && !f) continue;
    const each = f ? R.wordNum(/gain (\w+) /i.exec(R.plain(f.html))?.[1]) : 0;
    const g = { kind: 'option', key: xid, cls: c.id, clsLevel: c.level, step: 'class', label: f?.name || x.name, fkey: f?.key, src: c.name,
      ...grow((lv) => {
        if (lv < 1) return 0;
        if (col) return parseInt(c.info.rows[lv]?.[col], 10) || 0;
        let times = 0;
        for (let i = 1; i <= lv; i++) if (R.featuresAt(c.info.rows, i).some((y) => R.featureKey(y) === f.key)) times++;
        return times * each;
      }) };
    if (!g.n) continue;
    g.sel = ch.extras.filter((id) => id.startsWith(`feature/${xid}/`));
    g.left = Math.max(0, g.n - g.sel.length);
    out.push(g);
  }
  // lists in the feature text: maneuvers, Arcane Shot options, magic item plans
  for (const [e, info, src] of [[c.e, c.info, c.name], [c.sub, c.subInfo, c.sub?.name]]) {
    for (const l of e ? R.optionLists(info.features, e.base_html || e.html, c.info.rows) : []) {
      const key = `${e.id}|${l.id}`;
      const g = { kind: 'many', key, cls: c.id, clsLevel: c.level, step: 'class', label: l.label.replace(/ Options$/, 's'), fkey: l.fkey, src, ...grow(l.known), options: l.options.map((o) => ({ ...o, why: null })) };
      if (!g.n || !g.at.length) continue;
      g.sel = ((ch.picks || {})[key] || []).filter((s) => l.options.some((o) => o.name === s)).slice(0, g.n);
      g.left = g.n - g.sel.length;
      out.push(g);
    }
  }
  for (const g of out) g.done = g.left <= 0;
  return out;
}

// Starting equipment of the first class or the background. any: the item in the chosen option that is one tool of a kind.
function kitChoice(ch, d, slot, name, kits) {
  const cur = ch.start?.[slot];
  const kit = kits.find((k) => k.id === cur?.opt) || null;
  const own = d.grants.filter((g) => g.kind === 'tool' && !g.fixed && (slot === 'class' ? g.cls === d.classes[0].id && g.key.startsWith(`${g.cls}|tools|`) : g.group === 'Background')).flatMap((g) => g.sel);
  const toolsFor = (k) => { // "same as above" is the tool picked for the proficiency, once there is one
    const any = k?.items.find((it) => it.tools);
    if (!any) return null;
    const mine = own.filter((t) => any.tools.includes(t));
    return { name: any.name, mine, from: any.same && mine.length ? mine : any.tools };
  };
  const any = toolsFor(kit);
  return { kind: 'kit', key: `kit|${slot}`, step: 'equipment', at: [], slot, label: `${name} equipment`, kits, kit, none: cur?.opt === 'none', toolsFor, any,
    tool: any?.from.includes(cur.tool) ? cur.tool : null, done: cur?.opt === 'none' || (!!kit && (!any || any.from.includes(cur.tool))) };
}

// Everything the character has to decide, in build order: {key, kind, step, at, label, done, ...}
function collectChoices(ch, d) {
  const out = [];
  const pick = (kind, step, label, done, o = {}) => out.push({ kind, step, label, done, key: kind, at: [], ...o });
  const featOf = (idx, o) => {
    const f = d.feats.find((x) => x.i === idx);
    return { ...o, kind: 'feat', idx: f ? idx : null, done: !!f && asiValid(f.info, f.asi) };
  };
  if (!d.total) pick('class', 'class', 'Class', false);
  const levels = new Map();
  ch.levels.forEach((l, i) => {
    const lvl = i + 1;
    const k = (levels.get(l.c) || 0) + 1;
    levels.set(l.c, k);
    const c = d.classes.find((x) => x.id === l.c);
    if (!c?.info) return;
    if (k === c.info.subclassLevel) out.push({ kind: 'subclass', key: `sub|${c.id}`, step: 'class', at: [lvl], cls: c.id, label: `${c.name} subclass`, done: !!c.sub });
    out.push(...d.counted.filter((g) => g.at.at(-1) === lvl && g.cls === l.c));
    const kinds = R.featuresAt(c.info.rows, k).concat((c.subInfo?.features || []).filter((f) => f.level === k).map((f) => f.name)).map(R.featGrant).find(Boolean);
    const idx = ch.feats.findIndex((f) => f.lvl === lvl);
    if (kinds) {
      const style = kinds[0] === 'Fighting Style' ? d.opts.find((g) => g.kind === 'style' && g.at[0] === lvl) : null; // Blessed Warrior instead of a feat
      const c2 = featOf(idx, { key: `feat|${lvl}`, step: 'class', at: [lvl], lvl, kinds, style, label: kinds[0] === 'Fighting Style' ? 'Fighting Style feat' : `${kinds[0]} feat` });
      out.push(style?.sel.length ? { ...c2, done: true } : c2);
    }
  });
  pick('background', 'background', 'Background', !!d.bg);
  if (d.bg) pick('bgasi', 'background', 'Ability increases', bgAsiValid(d.bgInfo.abilities, ch.bgAsi));
  pick('species', 'species', 'Species', !!d.species);
  if (d.sp?.traits.some((t) => /\bOrigin feat of your choice/i.test(R.plain(t.html)))) {
    out.push(featOf(ch.feats.findIndex((f) => f.src === 'Species'), { key: 'feat|species', step: 'species', at: [], lvl: 0, src: 'Species', kinds: ['Origin'], label: 'Origin feat' }));
  }
  pick('scores', 'abilities', 'Ability scores', !!ch.method || R.ABILITIES.some((a) => ch.base[a] !== 10));
  out.push(...d.grants.filter((g) => !g.fixed).map((g) => ({ ...g, step: 'skills' })));
  for (const [slot, name, info] of [['class', d.classes[0]?.name, d.classes[0]?.info], ['background', d.bg?.name, d.bgInfo]]) {
    if (info?.kits.length) out.push(kitChoice(ch, d, slot, name, info.kits));
  }
  for (const g of d.opts) if (g.kind === 'one') out.push({ ...g, step: g.group === 'Species' ? 'species' : g.group === 'Class' ? 'class' : featStep(ch.feats[g.feat]) });
  if (d.casting.length) {
    const need = (k) => d.casting.reduce((t, c) => t + c[k], 0);
    const less = (kind, label, n, have) => { if (n) out.push({ kind, key: kind, step: 'spells', at: [], label, n, have, done: have >= n }); };
    less('cantrips', 'Cantrips', need('cantrips'), d.spellCount.cantrips);
    less('prepared', 'Prepared spells', need('prepared'), d.spellCount.prepared);
  }
  ch.feats.forEach((f, i) => {
    if (out.some((c) => c.kind === 'feat' && c.idx === i)) return;
    out.push(featOf(i, { key: `feat#${i}`, step: featStep(f), at: f.lvl ? [f.lvl] : [], lvl: f.lvl || 0, given: true, src: f.src, kinds: [], label: f.src === 'Background' ? 'Background feat' : 'Feat' }));
  });
  return out;
}

// Pick or drop one name for a grant. One-of choices swap; fuller ones ignore a pick beyond their number.
export function setPick(ch, g, name, on) {
  let sel = g.sel.filter((s) => s !== name && ![...(g.options || []), ...(g.toolOptions || [])].some((o) => o.name === s && o.why)); // blocked picks make room
  if (on) {
    if (g.n === 1) sel = [];
    if (sel.length < g.n) sel = sel.concat(name);
  }
  if (g.key === 'class') ch.classSkills = sel;
  else if (g.feat != null) { const f = ch.feats[g.feat]; f.picks = { ...f.picks, [lastPart(g.key)]: sel }; }
  else ch.picks = { ...ch.picks, [g.key]: sel };
  return ch;
}

/* ---------- starting equipment ---------- */

// One line of an option as an item on the character. A focus that is also a weapon, "Arcane Focus (Quarterstaff)", becomes the weapon.
function kitItem(ch, slot, it, tool, items) {
  const other = it.note && R.findItem(it.note, items);
  const e = other || R.findItem(tool || it.name, items);
  const note = other ? it.name : it.note;
  const armor = e && R.armorOf(e);
  // armor, shield and weapons are ready to use, unless the character already wears or holds the same
  const worn = ch.items.filter((x) => x.eq && x.id);
  const body = (id) => { const a = R.armorOf(items.find((x) => x.id === id)); return a && !a.shield; };
  const eq = !!e && !worn.some((x) => x.id === e.id) && (armor ? !!armor.shield || !worn.some((x) => body(x.id)) : !!R.weaponOf(e));
  return { ...(e ? { id: e.id } : { name: tool || it.name }), qty: it.qty, eq, att: false, bonus: 0, from: slot, ...(note ? { note } : {}), ...(it.tools ? { any: true } : {}) };
}

// Gives back what the class or background put on the character: its items and gold.
export function dropKit(ch, slot) {
  const cur = ch.start?.[slot];
  if (!cur) return ch;
  ch.items = ch.items.filter((it) => it.from !== slot);
  if (cur.gp) ch.coins = { ...ch.coins, gp: Math.max(0, (ch.coins.gp || 0) - cur.gp) };
  const { [slot]: _, ...rest } = ch.start;
  ch.start = rest;
  return ch;
}

// Takes an option of a 'kit' choice (id 'A', 'B', ... or 'none'), in place of the one taken before. items: all item entries
export function takeKit(ch, c, id, items) {
  dropKit(ch, c.slot);
  const kit = c.kits.find((k) => k.id === id);
  if (!kit) { ch.start = { ...ch.start, [c.slot]: { opt: 'none' } }; return ch; }
  const any = c.toolsFor(kit);
  const tool = any?.mine[0] || null;
  for (const it of kit.items) if (!it.tools || tool) ch.items.push(kitItem(ch, c.slot, it, it.tools && tool, items));
  ch.coins = { ...ch.coins, gp: (ch.coins.gp || 0) + kit.gp };
  ch.start = { ...ch.start, [c.slot]: { opt: id, gp: kit.gp, ...(tool ? { tool } : {}) } };
  return ch;
}

// Which Gaming Set, Musical Instrument or Artisan's Tools the option taken includes
export function setKitTool(ch, c, tool, items) {
  const it = kitItem(ch, c.slot, c.kit.items.find((x) => x.tools), tool, items);
  const i = ch.items.findIndex((x) => x.from === c.slot && x.any);
  ch.items = i < 0 ? ch.items.concat(it) : ch.items.map((x, j) => (j === i ? it : x));
  ch.start = { ...ch.start, [c.slot]: { ...ch.start[c.slot], tool } };
  return ch;
}

// Characters saved before starting equipment existed: whoever has gear, gold or levels already is not asked for it.
export function adoptGear(ch) {
  if (ch.start) return false;
  const settled = ch.items.length > 0 || Object.values(ch.coins).some(Boolean) || ch.levels.length > 1;
  ch.start = settled ? { ...(ch.levels.length ? { class: { opt: 'none' } } : {}), ...(ch.background ? { background: { opt: 'none' } } : {}) } : {};
  return true;
}

// Characters saved before choices existed have them as hand-set skills: move those into the matching grants, so
// nothing has to be entered twice. The numbers on the sheet stay the same.
export function adoptHandPicks(ch, get) {
  if (ch.picks) return false;
  ch.picks = {};
  for (const want of ['prof', 'exp']) {
    for (const [s, v] of Object.entries(ch.skills)) {
      if (!v || (want === 'exp' && v !== 2)) continue;
      const hand = ch.skills[s];
      ch.skills = { ...ch.skills, [s]: 0 };
      const d = derive(ch, get);
      const has = d.skills[s].prof;
      const g = has >= (want === 'exp' ? 2 : 1) ? null : d.grants.find((x) => !x.fixed && !x.done && x.kind === want && x.options.some((o) => o.name === s && !o.why));
      if (g) setPick(ch, g, s, true);
      // still needed by hand: proficiency no grant covers, or Expertise that waits for the second pass
      const now = derive(ch, get).skills[s].prof;
      if (now < hand) ch.skills[s] = hand;
    }
  }
  return true;
}

// The sheet: every number the character view shows. get: id -> entry (store.byId.get)
export function derive(ch, get) {
  const total = ch.levels.length;
  const lvls = classLevels(ch);
  const classes = [...lvls].map(([id, level]) => {
    const e = get(id);
    const info = e ? R.classInfo(e) : null;
    const sub = ch.subs[id] ? get(ch.subs[id]) : null;
    const subInfo = sub ? R.subclassInfo(sub) : null;
    return { id, e, name: e?.name || id, slug: id.split('/')[0], info, level, sub, subInfo,
      row: info?.rows[level] || {}, subRow: subInfo?.rows[level] || {} };
  });

  // ability scores: base, background (to 20), feats in the order taken (to each feat's maximum), then other bonuses
  const bg = ch.background ? get(ch.background) : null;
  const species = ch.species ? get(ch.species) : null;
  const scores = {};
  for (const a of R.ABILITIES) scores[a] = Math.max(ch.base[a] || 0, Math.min(20, (ch.base[a] || 0) + (ch.bgAsi[a] || 0)));
  const feats = ch.feats.map((f, i) => ({ ...f, i })).sort((x, y) => (x.lvl || 0) - (y.lvl || 0)).map((f) => {
    const e = get(f.id);
    return { ...f, e, info: e ? R.featInfo(e) : null };
  });
  for (const f of feats) {
    const max = f.info?.asi?.max || 20;
    for (const [a, v] of Object.entries(f.asi || {})) scores[a] = Math.max(scores[a], Math.min(max, scores[a] + v));
  }
  for (const a of R.ABILITIES) scores[a] += ch.bonus[a] || 0;
  const mods = Object.fromEntries(R.ABILITIES.map((a) => [a, R.mod(scores[a])]));
  const pb = R.profBonus(total);

  // features gained so far, per class (base and subclass), plus feat and species text
  const gained = [];
  for (const c of classes) {
    for (const f of c.info?.features || []) if (f.level <= c.level) gained.push({ ...f, cls: c, id: `feature/${c.slug}/${f.key}` });
    for (const f of c.subInfo?.features || []) if (f.level <= c.level) gained.push({ ...f, cls: c, sub: true, id: `feature/${c.sub.id}/${f.key}` });
  }
  const has = (re) => gained.some((f) => re.test(f.name));

  const bgInfo = bg ? R.backgroundInfo(bg) : null;
  const firstInfo = classes[0]?.info || null;
  const { grants, opts, prof, exp, saves: granted, saveProf, tools, langs } = collectGrants(ch, get, { species, bg, bgInfo, classes, feats, firstInfo });
  const effects = opts.flatMap((g) => g.options.filter((o) => o.html && g.sel.includes(o.name)).map((o) => ({ name: o.name, cls: g.cls, ...R.optionEffects(o.html) })));
  const counted = classes.filter((c) => c.info).flatMap((c) => countedChoices(ch, c, get));
  const masteries = new Set(counted.filter((g) => g.kind === 'mastery').flatMap((g) => g.sel));


  const saves = Object.fromEntries(R.ABILITIES.map((a) => [a, { prof: saveProf.has(a), bonus: mods[a] + (saveProf.has(a) ? pb : 0) }]));

  const jack = has(/^Jack of All Trades/i);
  const skills = Object.fromEntries(Object.entries(R.SKILLS).map(([s, a]) => {
    const p = exp.has(s) ? 2 : prof.has(s) ? 1 : 0;
    const extra = effects.filter((x) => x.checks.includes(s)); // Thaumaturge, Magician: + Wisdom modifier, at least 1
    return [s, { ability: a, prof: p, src: [prof.get(s), exp.has(s) && `Expertise: ${exp.get(s)}`, ...extra.map((x) => x.name)].filter(Boolean).join(', '),
      bonus: mods[a] + (p ? p * pb : jack ? Math.floor(pb / 2) : 0) + extra.length * Math.max(1, mods.Wisdom) }];
  }));

  // Hit Points: each level's die result + Constitution modifier (at least 1), then feat/trait/feature bonuses
  const con = mods.Constitution;
  const hpBase = ch.levels.reduce((t, l) => t + Math.max(1, (l.hp || 0) + con), 0);
  const hpBonuses = [];
  const bonus = (name, text, ctx) => { const n = R.hpBonus(text, ctx); if (n) hpBonuses.push({ name, n }); };
  if (species && total) for (const t of R.speciesInfo(species).traits) bonus(t.name, t.html, { total, gained: 1 });
  for (const f of feats) if (f.e && total) bonus(f.e.name, f.e.html, { total, gained: f.lvl || 1 });
  for (const f of gained) bonus(f.name, f.html, { total, classLevel: f.cls.level, gained: f.level });
  if (ch.hpAdj) hpBonuses.push({ name: 'Other', n: ch.hpAdj });
  const hpMax = total ? Math.max(1, hpBase + hpBonuses.reduce((t, b) => t + b.n, 0)) : 0;

  const dice = {};
  for (const c of classes) {
    const d = c.info?.hitDie || 8;
    dice[d] = (dice[d] || 0) + c.level;
  }
  const hitDice = Object.entries(dice).map(([d, n]) => ({ die: Number(d), n, used: Math.min(n, ch.hdUsed[d] || 0) }))
    .sort((a, b) => b.die - a.die);

  // spellcasting
  const slots = R.spellSlots(classes.map((c) => ({ caster: c.info?.caster, level: c.level, row: c.row, subCaster: c.subInfo?.caster, subRow: c.subRow })));
  const pactCls = classes.find((c) => c.info?.caster === 'pact');
  const pact = pactCls ? (parseInt(pactCls.row['Spell Slots'], 10)
    ? { n: parseInt(pactCls.row['Spell Slots'], 10), lvl: parseInt(pactCls.row['Slot Level'], 10) } : R.pactFor(pactCls.level)) : null;
  const casting = [];
  for (const c of classes) {
    const own = c.info?.caster ? c.info : c.subInfo?.caster ? c.subInfo : null;
    if (!own) continue;
    const row = c.info?.caster ? c.row : c.subRow;
    const text = gained.filter((f) => f.cls === c && /Spellcasting|Pact Magic/.test(f.name)).map((f) => f.html).join(' ');
    const ability = R.abilitiesIn(/(\w+) is (?:your|the) spellcasting ability/i.exec(R.plain(text))?.[1])[0] || null;
    // spell lists: the class's own, plus any named in its Spellcasting text ("your Wizard spells")
    const lists = [...new Set([c.name, ...[...R.plain(text).matchAll(/\b([A-Z][a-z]+) spell(?:s|\b)/g)].map((m) => m[1])])];
    const more = effects.filter((x) => x.cls === c.id && x.cantrips); // Thaumaturge, Blessed Warrior
    casting.push({ name: c.name, lists: [...new Set([...lists, ...more.map((x) => x.cantrips.list)])], ability, dc: ability ? 8 + pb + mods[ability] : null, attack: ability ? pb + mods[ability] : null,
      cantrips: (parseInt(row.Cantrips, 10) || 0) + more.reduce((t, x) => t + x.cantrips.n, 0), prepared: parseInt(row['Prepared Spells'] || row['Spells Known'], 10) || 0 });
  }

  // Armor Class: equipped armor and shield, else the best Unarmored Defense, plus other bonuses
  const items = ch.items.map((it) => ({ ...it, e: it.id ? get(it.id) : null }));
  let armor = null; let shield = 0;
  for (const it of items) {
    if (!it.eq || !it.e) continue;
    const a = R.armorOf(it.e);
    if (a?.shield) shield = Math.max(shield, a.shield + (it.bonus || 0));
    else if (a) armor = { ...a, bonus: it.bonus || 0, name: it.e.name };
  }
  let ac;
  let acNote;
  if (armor) {
    ac = armor.base + armor.bonus + (armor.dex ? (armor.maxDex == null ? mods.Dexterity : Math.min(armor.maxDex, mods.Dexterity)) : 0);
    acNote = armor.name;
  } else {
    ac = 10 + mods.Dexterity;
    acNote = 'Unarmored';
    for (const f of gained) {
      const ab = R.unarmoredDefense(f.html);
      if (ab && 10 + ab.reduce((t, a) => t + mods[a], 0) > ac) { ac = 10 + ab.reduce((t, a) => t + mods[a], 0); acNote = f.name; }
    }
  }
  ac += shield + (ch.ac.misc || 0);
  if (ch.ac.override) { ac = ch.ac.override; acNote = 'Set by hand'; }

  const attacks = items.filter((it) => it.eq && it.e && R.weaponOf(it.e)).map((it) => {
    const w = R.weaponOf(it.e);
    const ab = w.ranged ? 'Dexterity' : w.finesse && mods.Dexterity > mods.Strength ? 'Dexterity' : 'Strength';
    const m = mods[ab] + (it.bonus || 0);
    return { name: it.e.name, id: it.e.id, ability: ab, hit: m + pb, dmg: `${w.dice}${m ? R.signed(m) : ''} ${w.type}`.trim(), props: w.props,
      mastery: masteries.has(it.e.name) ? w.mastery : '' };
  });

  // limited-use features: class table columns, "(Two Uses)" features, Bardic Inspiration, Lay On Hands, then custom ones
  const resources = [];
  for (const c of classes) {
    for (const [col, reset] of Object.entries(RESOURCE_COLS)) {
      const n = parseInt(c.row[col] ?? c.subRow[col], 10);
      if (n > 0) resources.push({ name: col, max: n, reset });
    }
    const uses = {};
    for (let lv = 1; lv <= c.level; lv++) {
      for (const f of R.featuresAt(c.info?.rows || {}, lv)) {
        const m = /^(.+?)\s*\((\w+) Uses?\)$/.exec(f);
        if (m && COUNT[m[2]]) uses[m[1]] = COUNT[m[2]];
      }
    }
    for (const [name, max] of Object.entries(uses)) {
      const f = c.info.features.find((x) => x.key === R.featureKey(name));
      resources.push({ name, max, reset: /finish a Short (or Long )?Rest/i.test(R.plain(f?.html)) ? 'short' : 'long' });
    }
    if (c.info?.features.some((f) => f.name === 'Bardic Inspiration' && f.level <= c.level)) {
      resources.push({ name: 'Bardic Inspiration', max: Math.max(1, mods.Charisma), reset: has(/^Font of Inspiration/) ? 'short' : 'long' });
    }
    if (c.info?.features.some((f) => /^Lay On Hands$/i.test(f.name) && f.level <= c.level)) {
      resources.push({ name: 'Lay On Hands', max: 5 * c.level, reset: 'long', pool: true });
    }
  }
  for (const r of ch.res) resources.push({ ...r, custom: true });
  for (const r of resources) r.used = Math.min(r.max, ch.used[r.name] || 0);

  // choices left for later at level up: feats owed by a class level, subclasses not picked
  const pending = [];
  const reached = new Map();
  ch.levels.forEach((l, i) => {
    const k = (reached.get(l.c) || 0) + 1;
    reached.set(l.c, k);
    const e = get(l.c);
    const grant = e ? R.featuresAt(R.classInfo(e).rows, k).map(R.featGrant).find(Boolean) : null;
    if (grant && !ch.feats.some((f) => f.lvl === i + 1) && !opts.some((g) => g.kind === 'style' && g.at[0] === i + 1 && g.sel.length)) pending.push({ lvl: i + 1, cls: e.name, classLevel: k, kinds: grant });
  });
  const subPending = classes.filter((c) => c.info && c.level >= c.info.subclassLevel && !c.sub).map((c) => c.name);

  const sp = species ? R.speciesInfo(species) : null;
  const alert = feats.some((f) => /Initiative Proficiency/.test(f.e?.html || ''));
  const out = {
    grants, opts, counted, tools, langs, sources: profSources(ch, { species, bg, bgInfo, classes, feats, grants, opts, first: classes[0], saveOf: granted }),
    total, classes, scores, mods, pb, saves, skills, feats, gained, bg, bgInfo, species, sp,
    hpMax, hpBase, hpBonuses, hitDice, slots, pact, casting, ac, acNote, attacks, resources, items, pending, subPending,
    init: mods.Dexterity + (alert ? pb : 0), speed: Math.max(sp?.speed || 30, ...effects.map((x) => x.speed)) + (ch.speedMisc || 0),
    passive: 10 + skills.Perception.bonus,
  };
  const known = ch.spells.map((s) => ({ prep: s.prep, level: get(s.id)?.level }));
  out.spellCount = { cantrips: known.filter((s) => s.level === 0).length, prepared: known.filter((s) => s.prep && s.level > 0).length };
  // Exhaustion: every d20 roll and the Speed go down. Passive Perception isn't rolled and stays.
  out.exh = 2 * (ch.exhaustion || 0);
  out.checks = Object.fromEntries(R.ABILITIES.map((a) => [a, mods[a] - out.exh]));
  if (out.exh) {
    for (const x of Object.values(skills).concat(Object.values(saves))) x.bonus -= out.exh;
    for (const w of attacks) w.hit -= out.exh;
    for (const c of casting) if (c.attack != null) c.attack -= out.exh;
    out.init -= out.exh;
    out.speed = Math.max(0, out.speed - 5 * ch.exhaustion);
  }
  out.attuneMax = attunementMax(gained.map((f) => f.html));
  out.choices = collectChoices(ch, out);
  return out;
}

/* ---------- changes ---------- */

// One more level in class c. opts: {hp, sub, feat: {id, asi}, skills: [names] (first level only)}
export function levelUp(ch, d, c, opts, get) { // d: the sheet before the level
  const first = !ch.levels.length;
  const info = R.classInfo(get(c));
  ch.levels.push({ c, hp: first ? info.hitDie : Math.max(1, Math.min(info.hitDie, Number(opts.hp) || R.average(info.hitDie))) });
  if (opts.sub) ch.subs[c] = opts.sub;
  if (opts.feat?.id) ch.feats.push({ id: opts.feat.id, lvl: ch.levels.length, src: `Level ${ch.levels.length}`, asi: opts.feat.asi || {} });
  if (first) ch.classSkills = opts.skills || [];
  // current Hit Points rise by what the maximum rose (null means full)
  return raiseHp(ch, d, ch.hp.cur, get);
}
// Current Hit Points after a level: cur (before it) plus what the maximum rose; null means full.
export function raiseHp(ch, d, cur, get) {
  const max = derive(ch, get).hpMax;
  if (cur != null) ch.hp.cur = Math.min(max, cur + Math.max(0, max - (d?.hpMax || 0)));
  return ch;
}

// The class of a character that is still level 1 (or has none yet): starts that level over.
export function setFirstClass(ch, c, get) {
  if (ch.levels.length > 1) return ch;
  if (ch.levels.length) levelDown(ch, get);
  return levelUp(ch, null, c, {}, get);
}

// Undo the last level: its feat, and the subclass when the class is gone or back below its subclass level.
export function levelDown(ch, get) {
  const last = ch.levels.pop();
  if (!last) return ch;
  const n = ch.levels.length + 1;
  ch.feats = ch.feats.filter((f) => f.lvl !== n);
  if (n === 1) { ch.classSkills = []; dropKit(ch, 'class'); }
  const left = classLevels(ch).get(last.c) || 0;
  const gone = [`${last.c}|${left + 1}|`].concat(ch.subs[last.c] ? `${ch.subs[last.c]}|${left + 1}|` : [], left ? [] : [`${last.c}|`]);
  ch.picks = Object.fromEntries(Object.entries(ch.picks || {}).filter(([k]) => !gone.some((p) => k.startsWith(p))));
  const e = get(last.c);
  if (!left || (e && left < R.classInfo(e).subclassLevel)) delete ch.subs[last.c];
  if (ch.hp.cur != null) ch.hp.cur = Math.min(ch.hp.cur, derive(ch, get).hpMax);
  return ch;
}

export function shortRest(ch, d) {
  ch.pactUsed = 0;
  for (const r of d.resources) {
    if (r.reset === 'short') ch.used[r.name] = 0;
    else if (r.reset === 'long+1') ch.used[r.name] = Math.max(0, (ch.used[r.name] || 0) - 1);
  }
  ch.death = { s: 0, f: 0 };
  return ch;
}

export function longRest(ch, d) {
  ch.hp = { cur: d.hpMax, temp: 0 };
  ch.hdUsed = {};
  ch.slotsUsed = Array(9).fill(0);
  ch.pactUsed = 0;
  ch.used = {};
  ch.death = { s: 0, f: 0 };
  ch.exhaustion = Math.max(0, (ch.exhaustion || 0) - 1);
  ch.conc = null; // sleeping ends it
  return ch;
}

// Spend one Hit Point Die of size die during a Short Rest: heal the roll + Constitution modifier.
export function spendHitDie(ch, d, die, roll) {
  const hd = d.hitDice.find((h) => h.die === die);
  if (!hd || hd.used >= hd.n) return 0;
  ch.hdUsed[die] = hd.used + 1;
  const heal = Math.max(0, roll + d.mods.Constitution);
  ch.hp.cur = Math.min(d.hpMax, (ch.hp.cur ?? d.hpMax) + heal);
  return heal;
}

// Damage goes to Temporary Hit Points first. At 0 Hit Points it costs Death Saves instead: one, or all three when it is
// as much as the maximum. Returns {fell: dropped to 0, fails: failed Death Saves}.
export function damage(ch, d, n) {
  const cur = ch.hp.cur ?? d.hpMax;
  const fromTemp = Math.min(ch.hp.temp || 0, n);
  const rest = n - fromTemp;
  ch.hp.temp = (ch.hp.temp || 0) - fromTemp;
  ch.hp.cur = Math.max(0, cur - rest);
  const over = rest - cur; // what is left after reaching 0
  const before = ch.death.f;
  if (over >= d.hpMax && rest > 0) ch.death = { ...ch.death, f: 3 };
  else if (!cur && rest > 0) ch.death = { s: ch.death.s >= 3 ? 0 : ch.death.s, f: Math.min(3, ch.death.f + 1) }; // no longer Stable
  return { fell: cur > 0 && ch.hp.cur === 0, fails: ch.death.f - before };
}
export function heal(ch, d, n) {
  ch.hp.cur = Math.min(d.hpMax, (ch.hp.cur ?? d.hpMax) + n);
  if (ch.hp.cur > 0) ch.death = { s: 0, f: 0 };
}

// A Death Saving Throw: the die and what gets added to it. Returns 'up' | 'success' | 'failure' | 'failures' | 'stable' | 'dead'.
export function deathSave(ch, die, bonus = 0) {
  if (die === 20) { ch.hp.cur = 1; ch.death = { s: 0, f: 0 }; return 'up'; }
  const good = die !== 1 && die + bonus >= 10;
  ch.death = good ? { ...ch.death, s: Math.min(3, ch.death.s + 1) } : { ...ch.death, f: Math.min(3, ch.death.f + (die === 1 ? 2 : 1)) };
  if (ch.death.f >= 3) return 'dead';
  if (ch.death.s >= 3) return 'stable';
  return good ? 'success' : die === 1 ? 'failures' : 'failure';
}

// Ability score increase choices for a feat: valid when it spends exactly what the feat gives.
export function asiValid(info, asi) {
  if (!info?.asi) return true;
  const vals = Object.entries(asi || {}).filter(([, v]) => v);
  if (vals.some(([a]) => !info.asi.from.includes(a))) return false;
  const pts = vals.map(([, v]) => v).sort();
  if (info.asi.mode === 'asi') return (pts.length === 1 && pts[0] === 2) || (pts.length === 2 && pts[0] === 1 && pts[1] === 1);
  return pts.length === 1 && pts[0] === info.asi.amount;
}

// Background increases: +2/+1 or +1/+1/+1 among the background's three abilities.
export function bgAsiValid(abilities, asi) {
  const vals = Object.entries(asi || {}).filter(([, v]) => v);
  if (vals.some(([a]) => abilities.length && !abilities.includes(a))) return false;
  const pts = vals.map(([, v]) => v).sort().join(',');
  return pts === '1,2' || pts === '1,1,1';
}
