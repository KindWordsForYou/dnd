// Game mechanics for the character builder (SRD 5.2.1 / 2024 rules), and parsers that read class, background,
// species and feat details from the sanitized wiki HTML. Plain string work, no DOM, so node tests can run it.

export const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
export const ABBR = { Strength: 'STR', Dexterity: 'DEX', Constitution: 'CON', Intelligence: 'INT', Wisdom: 'WIS', Charisma: 'CHA' };
export const SKILLS = {
  Acrobatics: 'Dexterity', 'Animal Handling': 'Wisdom', Arcana: 'Intelligence', Athletics: 'Strength', Deception: 'Charisma',
  History: 'Intelligence', Insight: 'Wisdom', Intimidation: 'Charisma', Investigation: 'Intelligence', Medicine: 'Wisdom',
  Nature: 'Intelligence', Perception: 'Wisdom', Performance: 'Charisma', Persuasion: 'Charisma', Religion: 'Intelligence',
  'Sleight of Hand': 'Dexterity', Stealth: 'Dexterity', Survival: 'Wisdom',
};
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINT_BUDGET = 27;

export const mod = (score) => Math.floor((score - 10) / 2);
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const profBonus = (level) => 2 + Math.floor((Math.max(1, level) - 1) / 4);
export const average = (die) => die / 2 + 1; // fixed Hit Points per level instead of rolling
// points spent on base scores, or null when a score is outside point buy's 8-15
export function pointBuy(scores) {
  const costs = ABILITIES.map((a) => POINT_COST[scores[a]]);
  return costs.some((c) => c === undefined) ? null : costs.reduce((t, c) => t + c, 0);
}

// Spell slots per slot level (1-9) for a full caster of each level; multiclass casters use it by combined caster level.
const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1]];
const pad9 = (a) => Array.from({ length: 9 }, (_, i) => a[i] || 0);
export const slotsFor = (casterLevel) => pad9(casterLevel >= 1 ? FULL[Math.min(20, casterLevel) - 1] : []);
// Warlock Pact Magic: [slots, slot level] per Warlock level
const PACT = [[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
  [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];
export const pactFor = (level) => (level >= 1 ? { n: PACT[Math.min(20, level) - 1][0], lvl: PACT[Math.min(20, level) - 1][1] } : null);

/* ---------- HTML helpers ---------- */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function plain(html) {
  return String(html ?? '').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => (k[0] === '#'
      ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : ENT[k] ?? m))
    .replace(/[\s\u00a0]+/g, ' ').replace(/ ([,.;:)])/g, '$1').replace(/\( /g, '(').trim();
}

// Every table as rows of plain cell text.
export function tables(html) {
  return [...String(html ?? '').matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)].map(([, t]) =>
    [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, r]) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => plain(c))));
}

// Split at headings: [{depth, title, html}], each running to the next heading of the same or a higher rank.
export function sections(html) {
  const s = String(html ?? '');
  const heads = [...s.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)]
    .map((m) => ({ depth: Number(m[1]), title: plain(m[2]), start: m.index, body: m.index + m[0].length }));
  return heads.map((h, i) => {
    const next = heads.slice(i + 1).find((n) => n.depth <= h.depth);
    return { depth: h.depth, title: h.title, html: s.slice(h.body, next ? next.start : s.length).trim() };
  });
}

// "Level 3: Improved Critical" -> "improved-critical"; "Extra Attack (2)" -> "extra-attack"
export const featureKey = (s) => s.replace(/^Level \d+:\s*/i, '').replace(/\s*\(.*?\)\s*$/, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// "Level 1: Second Wind" sections of a class or subclass page: [{level, name, key, html}]
export function levelFeatures(html) {
  return sections(html).map((s) => ({ ...s, m: /^Level (\d+):\s*(.+)$/.exec(s.title) })).filter((s) => s.m)
    .map((s) => ({ level: Number(s.m[1]), name: s.m[2].trim(), key: featureKey(s.m[2]), html: s.html }));
}

const ABIL_RE = new RegExp(ABILITIES.join('|'), 'g');
export const abilitiesIn = (text) => [...new Set(String(text ?? '').match(ABIL_RE) || [])];
export function skillsIn(text) {
  const t = String(text ?? '');
  return Object.keys(SKILLS).filter((k) => new RegExp(`\\b${k}\\b`).test(t));
}

// "Label: value" lines of background and species pages: label -> value html. The wiki writes them as
// <strong>Label:</strong>, <strong>Label</strong>: or plain Label:, one per <br> or <p>.
export function fields(html) {
  const out = {};
  for (const line of String(html ?? '').split(/<br\s*\/?>|<\/p>/)) {
    const m = /^\s*(?:<p>)?\s*(?:<strong>)?\s*([A-Z][A-Za-z' ]{1,40}?)\s*(?::\s*<\/strong>|<\/strong>\s*:|:)\s*([\s\S]*)$/.exec(line);
    if (m && !(m[1] in out)) out[m[1]] = m[2].trim();
  }
  return out;
}

/* ---------- classes ---------- */

const LEVEL_COL = /^(?:[\w ]+ )?Level$/; // "Level", "Fighter Level"
const SLOT_COL = /^([1-9])(?:st|nd|rd|th)?$/;

// Every table with a Level column merged into level -> {column: value}
export function levelTable(html) {
  const rows = {};
  for (const t of tables(html)) {
    const hi = t.findIndex((r) => r.some((c) => LEVEL_COL.test(c)));
    if (hi < 0) continue;
    const head = t[hi];
    const li = head.findIndex((c) => LEVEL_COL.test(c));
    for (const r of t.slice(hi + 1)) {
      const lv = parseInt(r[li], 10);
      if (!(lv >= 1 && lv <= 20) || r.length !== head.length) continue;
      const o = (rows[lv] ||= {});
      head.forEach((h, i) => { if (i !== li && !(h in o)) o[h] = r[i]; });
    }
  }
  return rows;
}

export const slotRow = (row) => {
  const out = Array(9).fill(0);
  for (const [k, v] of Object.entries(row || {})) {
    const m = SLOT_COL.exec(k);
    if (m) out[m[1] - 1] = parseInt(v, 10) || 0;
  }
  return out;
};

// 'full' | 'half' | 'third' | 'pact' | null, from the highest slot level in the table
export function casterType(rows) {
  const lvls = Object.keys(rows).map(Number);
  if (!lvls.length) return null;
  const last = rows[Math.max(...lvls)];
  if ('Slot Level' in last) return 'pact';
  const max = slotRow(last).reduce((m, n, i) => (n ? i + 1 : m), 0);
  return max >= 6 ? 'full' : max === 5 ? 'half' : max >= 1 ? 'third' : null;
}

const featureCol = (row) => Object.keys(row || {}).find((k) => /Features$/.test(k));
export const featuresAt = (rows, lv) => {
  const v = rows[lv]?.[featureCol(rows[lv])];
  return v && v !== '-' && v !== '—' ? v.split(/\s*,\s*/).filter(Boolean) : [];
};

const cache = new WeakMap();
// Everything the builder needs from a class entry (cached per entry).
export function classInfo(c) {
  if (cache.has(c)) return cache.get(c);
  const core = {};
  const t = tables(c.base_html).find((x) => /^Core .*Traits$/i.test(x[0]?.[0] || ''));
  for (const r of (t || []).slice(1)) if (r.length >= 2) core[r[0]] = r[1];
  const prim = core['Primary Ability'] || '';
  const skillText = core['Skill Proficiencies'] || '';
  const rows = levelTable(c.table_html);
  const multi = sections(c.base_html).find((s) => /^As a Multiclass/i.test(s.title));
  const subLevel = Object.keys(rows).map(Number).sort((a, b) => a - b)
    .find((lv) => featuresAt(rows, lv).some((f) => /Subclass$/.test(f) && !/Subclass Feature/.test(f)));
  const info = {
    primary: { list: abilitiesIn(prim), mode: / and /.test(prim) && !/ or /.test(prim) ? 'and' : 'or', text: prim },
    hitDie: parseInt(/d(\d+)/i.exec(core['Hit Point Die'] || '')?.[1], 10) || 8,
    saves: abilitiesIn(core['Saving Throw Proficiencies']),
    skills: { n: parseInt(/Choose (?:any )?(\d+)/i.exec(skillText)?.[1], 10) || 0,
      from: /\bany\b/i.test(skillText) ? Object.keys(SKILLS) : skillsIn(skillText) },
    weapons: core['Weapon Proficiencies'] || '', armor: core['Armor Training'] || '', tools: core['Tool Proficiencies'] || '',
    equipment: core['Starting Equipment'] || '',
    multiclass: multi ? plain(multi.html.split('</li>')[0]) : '',
    rows, caster: casterType(rows), subclassLevel: subLevel || 3,
    features: levelFeatures(c.base_html),
  };
  cache.set(c, info);
  return info;
}

// Subclass: its level features and, for Eldritch Knight style subclasses, its own spell slot table.
export function subclassInfo(s) {
  if (cache.has(s)) return cache.get(s);
  const rows = levelTable(s.html);
  const info = { rows, caster: casterType(rows), features: levelFeatures(s.html) };
  cache.set(s, info);
  return info;
}

// Feats a class feature lets you take: [feat categories] or null
export function featGrant(feature) {
  if (/^Ability Score Improvement/.test(feature)) return ['General'];
  if (/^Epic Boon/.test(feature)) return ['Epic Boon', 'General'];
  if (/^Fighting Style/.test(feature)) return ['Fighting Style'];
  return null;
}

// Multiclassing: 13+ in the primary ability of every current class and of the new one.
export function meetsPrimary(primary, scores) {
  if (!primary.list.length) return true;
  const ok = primary.list.map((a) => (scores[a] || 0) >= 13);
  return primary.mode === 'and' ? ok.every(Boolean) : ok.some(Boolean);
}

// classes: [{name, primary, level}] currently held; target: {name, primary}
export function multiclassProblems(classes, target, scores) {
  const bad = [];
  for (const c of [...classes, target]) {
    if (!meetsPrimary(c.primary, scores)) bad.push(`${c.name} needs ${c.primary.text || c.primary.list.join(` ${c.primary.mode} `)} 13+`);
  }
  return [...new Set(bad)];
}

// classes: [{caster: type|null, level, row: that class's table row (own slots), subCaster, subRow}]
// One spellcasting class uses its own table; several combine caster levels (half round up, third round down).
export function spellSlots(classes) {
  const casters = classes.map((c) => ({ type: c.caster || c.subCaster, level: c.level, own: slotRow(c.caster ? c.row : c.subRow) }))
    .filter((c) => c.type && c.type !== 'pact');
  if (!casters.length) return Array(9).fill(0);
  if (casters.length === 1) {
    const c = casters[0];
    if (c.own.some(Boolean)) return c.own;
    return slotsFor(c.type === 'full' ? c.level : Math.ceil(c.level / (c.type === 'half' ? 2 : 3)));
  }
  const lvl = casters.reduce((t, c) => t + (c.type === 'full' ? c.level : c.type === 'half' ? Math.ceil(c.level / 2) : Math.floor(c.level / 3)), 0);
  return slotsFor(lvl);
}

/* ---------- backgrounds, species, feats ---------- */

export function backgroundInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const f = fields(e.html);
  const link = /href="#\/e\/(feat\/[^"]+)"/.exec(f.Feat || '');
  const info = {
    abilities: abilitiesIn(plain(f['Ability Scores'] || f['Ability Score'])), feat: link ? link[1] : null, featName: plain(f.Feat),
    skills: skillsIn(plain(f['Skill Proficiencies'])), tool: plain(f['Tool Proficiency'] || f['Tool Proficiencies']),
    equipment: plain(f.Equipment),
  };
  cache.set(e, info);
  return info;
}

export function speciesInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const f = fields(e.html);
  // "<p><strong>Darkvision.</strong> text</p>"; the name can hold a glossary link, and the period can sit outside the tag
  const traits = [];
  for (const m of String(e.html).matchAll(/<p><strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/p>/g)) {
    const name = plain(m[1]);
    const dotAfter = /^\s*\./.test(m[2]);
    if (name.endsWith('.') || dotAfter) traits.push({ name: name.replace(/\.$/, ''), html: m[2].replace(/^\s*\./, '').trim() });
  }
  const info = { type: plain(f['Creature Type']), size: plain(f.Size), speed: parseInt(plain(f.Speed), 10) || 30, traits };
  cache.set(e, info);
  return info;
}

export function featInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const html = String(e.html ?? '');
  const pre = plain(/<em>\s*Prerequisite:?([\s\S]*?)<\/em>/i.exec(html)?.[1] || '');
  const t = plain(html);
  let asi = null;
  if (/increase one ability score of your choice by 2, or increase two ability scores of your choice by 1/i.test(t)) {
    asi = { mode: 'asi', from: ABILITIES, max: Number(/maximum of (\d+)|above (\d+)/i.exec(t)?.slice(1).find(Boolean)) || 20 };
  } else {
    const m = /\bIncrease (?:your|one|the|one of your) ([\w ,]*?)(?:scores? )?(?:of your choice )?by (\d+)(?:,? to a maximum of (\d+))?/i.exec(t);
    if (m) asi = { mode: 'pick', from: abilitiesIn(m[1]).length ? abilitiesIn(m[1]) : ABILITIES, amount: Number(m[2]), max: Number(m[3]) || 20 };
  }
  const ab = /((?:(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?:,? or |,? and |, )?)+) (\d+)\+/.exec(pre);
  const info = {
    prereq: pre, level: Number(/Level (\d+)\+/i.exec(pre)?.[1]) || 0,
    abilities: ab ? { list: abilitiesIn(ab[1]), mode: / and /.test(ab[1]) ? 'and' : 'or', min: Number(ab[2]) } : null,
    repeatable: /<strong>Repeatable\.?<\/strong>/i.test(html), asi,
    saveProf: /saving throw proficiency (?:with|in) the chosen ability/i.test(t),
  };
  cache.set(e, info);
  return info;
}

// Prerequisites a character fails for a feat: [] when it qualifies. Other conditions (spellcasting, armor) only show as text.
export function featProblems(info, level, scores) {
  const bad = [];
  if (info.level && level < info.level) bad.push(`needs level ${info.level}`);
  const a = info.abilities;
  if (a) {
    const ok = a.list.map((x) => (scores[x] || 0) >= a.min);
    if (!(a.mode === 'and' ? ok.every(Boolean) : ok.some(Boolean))) bad.push(`needs ${a.list.join(` ${a.mode} `)} ${a.min}+`);
  }
  return bad;
}

/* ---------- derived numbers from feature text ---------- */

// Hit Point maximum bonus described in a feat, trait or feature.
// ctx: total character level, classLevel (of the feature's class), gained (level at which it was gained)
export function hpBonus(text, ctx) {
  const t = plain(text);
  if (/Hit Point maximum increases by an amount equal to twice your character level/i.test(t)) return 2 * ctx.total;
  let m = /Hit Point maximum increases by (\d+),? and it increases by (\d+) (?:again )?whenever you gain (?:a|another) (?:(\w+) )?level/i.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) * Math.max(0, (m[3] ? ctx.classLevel : ctx.total) - (ctx.gained || 1));
  m = /Hit Point maximum increases by (\d+)\./i.exec(t);
  return m ? Number(m[1]) : 0;
}

// "base Armor Class equals 10 plus your Dexterity and Constitution modifiers" -> ['Dexterity', 'Constitution']
export function unarmoredDefense(text) {
  const m = /base Armor Class equals 10 plus your (\w+)(?: and (\w+))? modifiers?/i.exec(plain(text));
  return m ? abilitiesIn(m.slice(1).join(' ')) : null;
}

const cell = (html, k) => new RegExp(`<th>${k.replace(/[()]/g, '\\$&')}</th><td>([\\s\\S]*?)</td>`).exec(html || '')?.[1];
// mundane armor row: {base, dex, maxDex} or {shield}
export function armorOf(e) {
  const v = plain(cell(e?.html, 'Armor Class (AC)'));
  if (!v) return /^Armor \(Shield\)/.test(e?.item_type || '') ? { shield: 2 } : null; // magic shields: +2, their +N is the item bonus
  if (/^\+\d/.test(v)) return { shield: parseInt(v, 10) };
  const base = parseInt(v, 10);
  return base ? { base, dex: /Dex/i.test(v), maxDex: Number(/max (\d+)/i.exec(v)?.[1]) || null } : null;
}

// mundane weapon row: {dice, type, props, finesse, ranged}
export function weaponOf(e) {
  if (!/^Weapon/.test(e?.item_type || '')) return null;
  const dmg = plain(cell(e.html, 'Damage'));
  if (!dmg) return null;
  const props = plain(cell(e.html, 'Properties'));
  const m = /^(\d+d\d+|\d+)\s*(.*)$/.exec(dmg);
  return { dice: m ? m[1] : dmg, type: m ? m[2] : '', props: props === '-' || props === '—' ? '' : props,
    finesse: /Finesse/.test(props), ranged: /Ranged/.test(e.item_type) };
}

// "+1 Shield" / "+2 Longsword" -> 1 / 2: the default magic bonus of an item
export const nameBonus = (name) => Number(/^\+(\d)\b/.exec(name || '')?.[1]) || 0;

export const rollD = (sides, rnd = Math.random) => 1 + Math.floor(rnd() * sides);
