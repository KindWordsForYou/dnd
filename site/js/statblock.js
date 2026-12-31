import { ABILITIES, ABBR, DAMAGE_TYPES, plain, signed, mod, straight, wordNum } from './rules.js';
import { once } from './feats.js';
import { parseDice, sumDice } from './dice.js';
import { monsterSaves } from './play.js';
import { esc } from './util.js';

// Reads scores, Speeds, Resistances and limited uses from stat blocks. Also turns the ones printed in spells
// and subclasses (Summon Beast, Steel Defender) into monster entries.

const TYPE = DAMAGE_TYPES.join('|');
const text = (html) => straight(plain(html)).replace(/\s+/g, ' ').replace(/−/g, '-').trim();

/* ---------- a monster ---------- */

const fact = (html, label) => text(new RegExp(`<strong>(?:${label})</strong>([\\s\\S]*?)(?:<br|</p>|$)`).exec(html)?.[1] || '');
// Plain damage types only: "Fire, Poison; Charmed" -> [Fire, Poison]. Skips "Piercing damage from weapons wielded by ..."
const typesIn = (s) => s.split(/[,;]|\band\b/).map((x) => x.trim()).filter((x) => DAMAGE_TYPES.includes(x));

// {scores, saves, skills, speed, speeds: {Fly: {ft, hover}}, passive, resist, immune, weak: [damage types], hpDice, uses}
export const statsOf = once((e) => {
  const html = String(e?.html || '');
  const cells = [...html.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => text(m[1]));
  const scores = Object.fromEntries(ABILITIES.map((a) => [a, Number(cells[cells.indexOf(ABBR[a]) + 1]) || 10]));
  const speed = fact(html, 'Speed');
  const both = fact(html, 'Resistances and Immunities').split(/(?=\b(?:Resist|Immun|Vulnerab))/i); // homebrew has one line for all
  const types = (label, re) => typesIn(fact(html, label)).concat(both.filter((x) => re.test(x)).flatMap((x) => typesIn(x.replace(/^\w+(?: to)?:?/, ''))));
  return {
    scores, saves: monsterSaves(html), speed: Number(/^\D{0,3}(\d+)/.exec(speed)?.[1]) || 0,
    skills: Object.fromEntries([...fact(html, 'Skills').matchAll(/([A-Z][A-Za-z ]+?) ([+-]\d+)/g)].map((m) => [m[1].trim(), Number(m[2])])),
    speeds: Object.fromEntries([...speed.matchAll(/(Fly|Swim|Climb|Burrow) (\d+) ft\.?( \(hover\))?/g)].map((m) => [m[1], { ft: Number(m[2]), hover: !!m[3] }])),
    pb: Number(/PB \+(\d)/.exec(text(html))?.[1]) || 2, passive: Number(/Passive Perception (\d+)/.exec(text(html))?.[1]) || 10,
    resist: types('Resistances?', /^Resist/i), immune: types('Immunities', /^Immun/i), weak: types('Vulnerabilities', /^Vulnerab/i),
    hpDice: /^\d+ \((\d+d\d+(?: [+-] \d+)?)\)/.exec(fact(html, 'HP'))?.[1] || '', uses: limitedUses(html),
  };
});

// 'resist' | 'immune' | 'weak' | ''
export const affinity = (st, type) => (!type || !st ? '' : st.immune.includes(type) ? 'immune' : st.resist.includes(type) && !st.weak.includes(type) ? 'resist' : st.weak.includes(type) && !st.resist.includes(type) ? 'weak' : '');
// The save halves first, then Resistance or Vulnerability applies
export function damageTaken(n, { half = false, aff = '' } = {}) {
  const x = half ? Math.floor(n / 2) : n;
  return aff === 'immune' ? 0 : aff === 'resist' ? Math.floor(x / 2) : aff === 'weak' ? x * 2 : x;
}
// Halves the total of [{n, type}], so odd parts don't each round down
export function halve(parts) {
  let spare = Math.floor(parts.reduce((t, p) => t + p.n, 0) / 2) - parts.reduce((t, p) => t + Math.floor(p.n / 2), 0);
  return parts.map((p) => { const more = p.n % 2 && spare > 0 ? 1 : 0; spare -= more; return { ...p, n: Math.floor(p.n / 2) + more }; });
}
// affs: one per part
export const damageOf = (parts, { half = false, affs = [] } = {}) => (half ? halve(parts) : parts).reduce((t, p, i) => t + damageTaken(p.n, { aff: affs[i] || '' }), 0);

// [{name, max, lair: max in its lair, back: 'turn' | 'day' | 'rest' | 'recharge', on: lowest d6 roll that recharges it}]
export function limitedUses(html) {
  const out = [];
  const add = (u) => { if (!out.some((x) => x.name === u.name)) out.push(u); };
  for (const [, p] of String(html || '').matchAll(/<p>([\s\S]*?)<\/p>/g)) {
    const t = text(p);
    const legendary = /^Legendary Action Uses: (\d+)(?: \((\d+) in Lair\))?/i.exec(t);
    if (legendary) add({ name: 'Legendary Actions', max: Number(legendary[1]), lair: Number(legendary[2]) || 0, back: 'turn' });
    const lead = /^\s*<strong><em>([\s\S]*?)<\/em><\/strong>/.exec(p);
    const m = lead && /^(.+?) \(([^()]*)\)\.?$/.exec(text(lead[1]));
    if (m) {
      const day = /(\d+)\/Day(?:, or (\d+)\/Day in Lair)?/i.exec(m[2]);
      const roll = /Recharge (\d)/.exec(m[2]);
      const rest = /Recharges? after a .*Rest/i.test(m[2]);
      if (day) add({ name: m[1], max: Number(day[1]), lair: Number(day[2]) || 0, back: 'day' });
      else if (roll) add({ name: m[1], max: 1, lair: 0, back: 'recharge', on: Number(roll[1]) });
      else if (rest) add({ name: m[1], max: 1, lair: 0, back: 'rest' });
    }
    for (const s of p.matchAll(/<strong>(\d+)\/Day(?: Each)?:<\/strong>([\s\S]*?)(?=<br|<strong>|$)/gi)) {
      for (const spell of text(s[2]).split(/,\s*(?![^(]*\))/)) if (spell) add({ name: spell.replace(/\.$/, '').trim(), max: Number(s[1]), lair: 0, back: 'day' });
    }
  }
  return out;
}

/* ---------- stat blocks inside spells and subclasses ---------- */

const NAMES = "[A-Z][A-Za-z]*(?: [A-Z][A-Za-z]*)*";
const ONLY = new RegExp(`(${NAMES}(?:(?:, or |, and |, | or | and )${NAMES})*) [Oo]nly\\b`);
const listed = (s) => s.split(/, or |, and |, | or | and /);
const DICE = String.raw`\d+d\d+(?:\s*[+-]\s*(?:\d+d\d+|\d+))*`;

const cellsOf = (row) => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1]);
// One per stat block: [{name, kinds, rows: [[cell html]]}]. kinds: choices such as Air, Land, Water
export const spiritsOf = once((e) => {
  const tables = [...String(e?.html || '').matchAll(/<table>([\s\S]*?)<\/table>/g)].map((t) => [...t[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => cellsOf(r[1])));
  return tables.filter((rows) => rows.some((r) => /^(?:Armor Class|AC):?/.test(text(r[0]))) && rows.some((r) => /^(?:Hit Points|HP):?/.test(text(r[0]))) && rows.some((r) => r.length === 6)).map((rows) => {
    const all = rows.map((r) => text(r.join(' ')));
    const kinds = [];
    for (const t of all) for (const m of t.matchAll(new RegExp(ONLY, 'g'))) for (const k of listed(m[1])) if (!kinds.includes(k)) kinds.push(k);
    const sizes = [...(all.find((t) => /^Hit Points/.test(t)) || '').matchAll(/\d+ \(([^()]+)\)/g)].map((m) => m[1]);
    if (!kinds.length && sizes.length > 1) kinds.push(...sizes); // Animate Objects
    if (!kinds.length && all.some((t) => /damage of a type this spirit has Resistance to/.test(t))) kinds.push(...typesIn((all.find((t) => /^Resistance/.test(t)) || '').replace(/^Resistance ?s?:?/, ''))); // Summon Dragon
    return { name: text(rows[0][0]), kinds, rows };
  });
});

const average = (dice) => Math.max(0, Math.floor(parseDice(dice).reduce((t, x) => t + x.sign * (x.sides ? x.n * (x.sides + 1) / 2 : x.n), 0)));

// Fills in the summoner's numbers. c: {level: of the spell, atk, dc, spellMod, mods, classLevel}
function fill(s, c, kind) {
  let t = s.replace(/half (?:this|the) spell's level \(round down\)/g, String(Math.floor(c.level / 2)))
    .replace(/(\w+) times your \w+ level/gi, (_, n) => String(wordNum(n) * c.classLevel)).replace(/(\d+) × your \w+ level/g, (_, n) => String(n * c.classLevel))
    .replace(/(?:this|the) spell's level|the spell level/g, String(c.level))
    .replace(/your spellcasting ability modifier/g, String(c.spellMod)).replace(new RegExp(`your (${ABILITIES.join('|')}) modifier`, 'g'), (_, a) => String(c.mods[a]))
    .replace(/Bonus equals your spell attack modifier/g, signed(c.atk)).replace(/(?:DC equals )?your spell save DC/gi, (m) => (/^DC/.test(m) ? `DC ${c.dc}` : String(c.dc)))
    .replace(/(Saving Throw:) (\d+),/g, '$1 DC $2,').replace(/\bplus (?=-?\d)/g, '+ ').replace(/\+ -/g, '- ')
    .replace(/Hit:(?=\d)/g, 'Hit: ');
  // "Fire (Fiend only), Necrotic (Undead only)": the one of this kind
  t = t.replace(new RegExp(`(?:(?:${TYPE}) \\([^()]*\\)(?:, or |, | or )?){2,}`, 'g'), (m) => {
    const each = [...m.matchAll(new RegExp(`(${TYPE}) \\(([^()]*)\\)`, 'g'))];
    return `${(each.find((x) => listed(x[2].replace(/ only$/i, '')).includes(kind)) || each[0])[1]}`;
  }).replace(/ of (?=(?:[A-Z][a-z]+) damage)/g, ' ');
  // Animate Objects: "Force damage equal to 1d4 + 3 (Medium or smaller), 2d6 + 3 + 4 (Large), or ..."
  t = t.replace(new RegExp(`(${TYPE}) damage equal to (.*?\\))\\.`, 'g'), (m, type, list) => {
    const each = [...list.matchAll(new RegExp(`(${DICE}) \\(([^()]*)\\)`, 'g'))];
    return each.length ? `${(each.find((x) => x[2] === kind) || each[0])[1]} ${type} damage.` : m;
  }).replace(/damage of a type this spirit has Resistance to(?: \([^()]*\))?/g, `${kind} damage`);
  // "If it moved 20+ feet, the target takes an extra 2d6 Slashing damage": the condition moves to the end
  t = t.replace(/(^|\. )If ([^.]*?), (?:the target|it)(?: instead)? takes (an extra [^.]*?damage)( and)?/g, (_, a, when, what, and) => `${a}The target takes ${what} if ${when}${and ? ', and' : ''}`);
  return t.replace(new RegExp(`(${DICE}) (${TYPE})((?:, (?:${TYPE}))*)(?:,? or (${TYPE}))? damage`, 'g'), (_, dice, type, more, last) => {
    const other = [...more.split(', ').filter(Boolean), ...(last ? [last] : [])];
    return `${average(dice)} (${sumDice(dice)}) ${type} damage${other.length ? ` (or ${other.join(' or ')})` : ''}`;
  });
}

// List parts for one kind: "Climb 30 ft. (Land only)"
const mine = (part, kind) => { const m = ONLY.exec(part); return !m || listed(m[1]).includes(kind); };
const bare = (part) => part.replace(new RegExp(` ?\\((?:hover; )?${ONLY.source}\\)`), (m) => (/hover/.test(m) ? ' (hover)' : '')).replace(new RegExp(`[;,]? ${ONLY.source}`), '').replace(/ hover\b(?!\))/, ' (hover)').trim();

function hpOf(t, c, kind) {
  const s = t.replace(/^HP /, '').replace(/\([^()]*(?:hit dice|Mending)[^()]*\)/gi, '').replace(/\([^()]*\[[^\]]*\][^()]*\)/g, '');
  const each = [...s.matchAll(/(\d+) \(([^()]+)\)/g)];
  const base = each.length ? Number((each.find((m) => m[2] === kind || listed(m[2].replace(/ only$/i, '')).includes(kind)) || each[0])[1]) : Number(/\d+/.exec(s)?.[0]) || 1;
  const rest = each.length ? s.slice(each.at(-1).index + each.at(-1)[0].length) : s.replace(/^\D*\d+/, '');
  const above = /\+ (\d+) for each spell level above (\d)/.exec(rest);
  const per = /\+ (\d+) per spell level/.exec(rest);
  const flat = !above && !per && /\+ (\d+)/.exec(rest);
  return base + (above ? above[1] * Math.max(0, c.level - above[2]) : per ? per[1] * c.level : flat ? Number(flat[1]) : 0);
}

// Builds a monster-like entry. i: index of the stat block in e; kind: one of its kinds
export function spiritEntry(e, i, kind, c) {
  const b = spiritsOf(e)[i];
  if (!b) return null;
  const k = b.kinds.includes(kind) ? kind : b.kinds[0] || '';
  const facts = {}; let ability = []; let group = ''; const parts = {};
  for (const r of b.rows.slice(1)) {
    const t = text(r[0]);
    if (r.length === 6) { if (/^\d/.test(t)) ability = r.map(text); continue; }
    if (/^(Traits|Actions|Bonus Actions|Reactions)$/.test(t)) { group = t; continue; }
    const f = /^(Armor Class|AC|Hit Points|HP|Speed|Resistance ?s?|Immunities|Vulnerabilities|Senses|Languages)\b:? ?(.*)$/.exec(t);
    if (!group && f) { facts[f[1].replace(/ /g, '')] = f[2].replace(new RegExp(`^${f[1]} `), ''); continue; }
    if (!group) { if (!facts.kind && /<em>/.test(r[0])) facts.kind = t; continue; }
    const m = /^(.+?)(?: \(([^()]*)\))? ?\.\s+(.*)$/.exec(t);
    if (!m || (m[2] && !mine(m[2], k))) continue;
    const note = (m[2] || '').replace(new RegExp(`${ONLY.source}(?:; )?`), '');
    (parts[group] ||= []).push(`<p><strong><em>${esc(m[1])}${note ? ` (${esc(note)})` : ''}.</em></strong> ${esc(fill(m[3], c, k))}</p>`);
  }
  const list = (s, sep) => (s || '').split(sep).filter((x) => mine(x, k)).map(bare).filter(Boolean);
  const ac = fill(facts.ArmorClass || facts.AC || '10', c, k).replace(/\+ (\d+) per spell level/, (_, n) => `+ ${n * c.level}`)
    .replace(new RegExp(` ?[+] (\\d+) \\(([^()]*)\\)`), (_, n, who) => (mine(who, k) ? ` + ${n}` : ''));
  const armor = parseDice(/^\d+(?: [+-] \d+)*/.exec(ac)?.[0] || '10').reduce((t, x) => t + x.sign * x.n, 0);
  const hp = hpOf(fill(facts.HitPoints || facts.HP || '1', c, k), c, k);
  const [walk = '', ...ways] = list((facts.Speed || '').replace(/ft(?=$|,)/g, 'ft.'), /[;,] (?=(?:(?:Fly|Swim|Climb|Burrow) )?\d)/).filter((x) => c.level >= (Number(/requires level (\d)/.exec(x)?.[1]) || 0)).map((x) => x.replace(/ \(requires[^)]*\)/, ''));
  const speed = [walk, ...ways.map((x) => (/^\d/.test(x) ? `Fly ${x}` : x))].join(', ');
  const cell = (a, j) => { const m = /^(\d+) \(([+-]?\d+)\/([+-]?\d+)\)/.exec(ability[j] || '') || [0, 10, '+0', '+0']; return `<td><strong>${ABBR[a]}</strong></td><td>${m[1]}</td><td>${signed(mod(Number(m[1])))}</td><td>${signed(Number(m[3]))}</td>`; };
  const line = (label, v) => (v ? `<strong>${label}</strong> ${esc(v)}` : '');
  const types = (s) => list(s, /, (?=[A-Z])|; /).flatMap((x) => x.split(' and ')).join(', ');
  const html = `<p><strong>AC</strong> ${armor}<br>\n<strong>HP</strong> ${hp}<br>\n<strong>Speed</strong> ${esc(speed || '0 ft.')}</p>
<table><tbody><tr>${ABILITIES.slice(0, 3).map(cell).join('')}</tr><tr>${ABILITIES.slice(3).map((a, j) => cell(a, j + 3)).join('')}</tr></tbody></table>
<p>${[line('Vulnerabilities', types(facts.Vulnerabilities)), line('Resistances', types(facts.Resistances || facts.Resistance)), line('Immunities', types(facts.Immunities)), line('Senses', facts.Senses), line('Languages', facts.Languages)].filter(Boolean).join('<br>\n')}</p>
${Object.entries(parts).map(([g, l]) => `<h4>${g}</h4>\n${l.join('\n')}`).join('\n')}`;
  const type = /\b(Aberration|Beast|Celestial|Construct|Dragon|Elemental|Fey|Fiend|Giant|Humanoid|Monstrosity|Ooze|Plant|Undead)\b/.exec(facts.kind || '')?.[1] || '';
  return { id: e.id, type: 'monster', name: b.name, kind: k, source: e.name, creature_type: type, ac: armor, hp, init: mod(Number(/^\d+/.exec(ability[1] || '')?.[0]) || 10), html };
}
