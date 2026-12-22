import { readJSON, writeJSON } from './store.js';
import * as R from './rules.js';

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
    saves: {}, // extra saving throw proficiencies (ability -> 1)
    hp: { cur: null, temp: 0 }, hdUsed: {}, slotsUsed: Array(9).fill(0), pactUsed: 0, used: {}, res: [],
    spells: [], // {id, prep}
    items: [], // {id | name, qty, eq, att, bonus}
    coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    extras: [], // other entry ids picked for this character (Invocations, Metamagic, ...)
    ac: { misc: 0, override: null }, speedMisc: 0, hpAdj: 0, insp: false, death: { s: 0, f: 0 }, exhaustion: 0, notes: '',
  };
}
export const normalize = (ch) => ({ ...newChar(ch.name), ...ch });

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
  const feats = [...ch.feats].sort((x, y) => (x.lvl || 0) - (y.lvl || 0)).map((f) => {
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

  // saving throws: the first class's, feats that grant one (Resilient), and manual extras
  const firstCls = ch.levels.length ? get(ch.levels[0].c) : null;
  const saveProf = new Set(firstCls ? R.classInfo(firstCls).saves : []);
  for (const f of feats) if (f.info?.saveProf) Object.keys(f.asi || {}).forEach((a) => saveProf.add(a));
  for (const [a, on] of Object.entries(ch.saves)) if (on) saveProf.add(a);
  const saves = Object.fromEntries(R.ABILITIES.map((a) => [a, { prof: saveProf.has(a), bonus: mods[a] + (saveProf.has(a) ? pb : 0) }]));

  const jack = has(/^Jack of All Trades/);
  const bgInfo = bg ? R.backgroundInfo(bg) : null;
  const auto = new Set([...(bgInfo?.skills || []), ...ch.classSkills]);
  const skills = Object.fromEntries(Object.entries(R.SKILLS).map(([s, a]) => {
    const p = Math.max(ch.skills[s] || 0, auto.has(s) ? 1 : 0);
    return [s, { ability: a, prof: p, bonus: mods[a] + (p ? p * pb : jack ? Math.floor(pb / 2) : 0) }];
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
    casting.push({ name: c.name, lists, ability, dc: ability ? 8 + pb + mods[ability] : null, attack: ability ? pb + mods[ability] : null,
      cantrips: parseInt(row.Cantrips, 10) || 0, prepared: parseInt(row['Prepared Spells'] || row['Spells Known'], 10) || 0 });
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
    return { name: it.e.name, id: it.e.id, ability: ab, hit: m + pb, dmg: `${w.dice}${m ? R.signed(m) : ''} ${w.type}`.trim(), props: w.props };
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
    if (grant && !ch.feats.some((f) => f.lvl === i + 1)) pending.push({ lvl: i + 1, cls: e.name, classLevel: k, kinds: grant });
  });
  const subPending = classes.filter((c) => c.info && c.level >= c.info.subclassLevel && !c.sub).map((c) => c.name);

  const sp = species ? R.speciesInfo(species) : null;
  const alert = feats.some((f) => /Initiative Proficiency/.test(f.e?.html || ''));
  return {
    total, classes, scores, mods, pb, saves, skills, feats, gained, bg, bgInfo, species, sp,
    hpMax, hpBase, hpBonuses, hitDice, slots, pact, casting, ac, acNote, attacks, resources, items, pending, subPending,
    init: mods.Dexterity + (alert ? pb : 0), speed: (sp?.speed || 30) + (ch.speedMisc || 0),
    passive: 10 + skills.Perception.bonus,
  };
}

/* ---------- changes ---------- */

// One more level in class c. opts: {hp, sub, feat: {id, asi}, skills: [names] (first level only)}
export function levelUp(ch, d, c, opts, get) {
  const first = !ch.levels.length;
  const info = R.classInfo(get(c));
  ch.levels.push({ c, hp: first ? info.hitDie : Math.max(1, Math.min(info.hitDie, Number(opts.hp) || R.average(info.hitDie))) });
  if (opts.sub) ch.subs[c] = opts.sub;
  if (opts.feat?.id) ch.feats.push({ id: opts.feat.id, lvl: ch.levels.length, src: `Level ${ch.levels.length}`, asi: opts.feat.asi || {} });
  if (first) ch.classSkills = opts.skills || [];
  // current Hit Points rise by what the maximum rose (null means full)
  const max = derive(ch, get).hpMax;
  if (ch.hp.cur != null) ch.hp.cur = Math.min(max, ch.hp.cur + Math.max(0, max - (d?.hpMax || 0)));
  return ch;
}

// Undo the last level: its feat, and the subclass when the class is gone or back below its subclass level.
export function levelDown(ch, get) {
  const last = ch.levels.pop();
  if (!last) return ch;
  const n = ch.levels.length + 1;
  ch.feats = ch.feats.filter((f) => f.lvl !== n);
  if (n === 1) ch.classSkills = [];
  const left = classLevels(ch).get(last.c) || 0;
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

// Damage goes to Temporary Hit Points first.
export function damage(ch, d, n) {
  const cur = ch.hp.cur ?? d.hpMax;
  const fromTemp = Math.min(ch.hp.temp || 0, n);
  ch.hp.temp = (ch.hp.temp || 0) - fromTemp;
  ch.hp.cur = Math.max(0, cur - (n - fromTemp));
}
export function heal(ch, d, n) {
  ch.hp.cur = Math.min(d.hpMax, (ch.hp.cur ?? d.hpMax) + n);
  if (ch.hp.cur > 0) ch.death = { s: 0, f: 0 };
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
