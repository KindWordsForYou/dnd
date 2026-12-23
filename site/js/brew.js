import { esc } from './util.js';
import { toHtml } from './text.js';
import { ABILITIES, ABBR, DAMAGE_TYPES, mod, signed, nameBonus } from './rules.js';
import { SIZES } from './filters.js';

// The group's own items, spells and monsters. What is stored is the form's fields; entryOf() makes them an entry shaped like
// the built data, so sheets, lists and combat need nothing special. Fields may come from another player: nothing here trusts them.

export const XP = { 0: 10, '1/8': 25, '1/4': 50, '1/2': 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900,
  11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000, 22: 41000, 23: 50000,
  24: 62000, 25: 75000, 26: 90000, 27: 105000, 28: 120000, 29: 135000, 30: 155000 };
export const crNum = (cr) => { const [a, b] = String(cr).split('/').map(Number); return b ? a / b : a; };
export const CRS = Object.keys(XP).sort((a, b) => crNum(a) - crNum(b));
const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
export const CLASSES = ['Artificer', 'Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard'];
const RARITIES = ['Not Magical', 'Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact'];
const MASTERY = ['', 'Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex'];
const AREA = 8_000; // characters in a long text, so that a monster still fits what the server takes
export const DAMAGE = ['Slashing', 'Piercing', 'Bludgeoning', ...DAMAGE_TYPES.filter((t) => !['Slashing', 'Piercing', 'Bludgeoning'].includes(t))]; // the usual ones first
const isWeapon = (b) => b.kind === 'Weapon';

// Form fields: [key, label, type, choices or default, when it applies]. type: text | number | select | check | checks | area
export const FIELDS = {
  item: [
    ['name', 'Name', 'text'],
    ['kind', 'Kind', 'select', ['Wondrous Item', 'Weapon', 'Armor', 'Shield', 'Ring', 'Rod', 'Staff', 'Wand', 'Potion', 'Scroll', 'Adventuring Gear']],
    ['rarity', 'Rarity', 'select', RARITIES],
    ['bonus', 'Magic bonus', 'number', 0, (b) => ['Weapon', 'Armor', 'Shield'].includes(b.kind)],
    ['range', 'Range', 'select', ['Melee', 'Ranged'], isWeapon],
    ['cat', 'Category', 'select', ['Simple', 'Martial'], isWeapon],
    ['dice', 'Damage dice', 'text', '1d8', isWeapon],
    ['dmg', 'Damage type', 'select', DAMAGE, isWeapon],
    ['props', 'Properties', 'text', '', isWeapon],
    ['mastery', 'Mastery', 'select', MASTERY, isWeapon],
    ['weight', 'Armor type', 'select', ['Light', 'Medium', 'Heavy'], (b) => b.kind === 'Armor'],
    ['ac', 'Base Armor Class', 'number', 12, (b) => b.kind === 'Armor'],
    ['attune', 'Requires Attunement', 'check'],
    ['text', 'Description', 'area'],
  ],
  spell: [
    ['name', 'Name', 'text'],
    ['level', 'Level', 'select', [['0', 'Cantrip'], ...'123456789'].map((x) => (Array.isArray(x) ? x : [x, `Level ${x}`]))],
    ['school', 'School', 'select', SCHOOLS],
    ['time', 'Casting time', 'text', 'Action'],
    ['range', 'Range', 'text', '60 feet'],
    ['comp', 'Components', 'text', 'V, S'],
    ['duration', 'Duration', 'text', 'Instantaneous'],
    ['conc', 'Concentration', 'check'],
    ['ritual', 'Ritual', 'check'],
    ['classes', 'Classes', 'checks', CLASSES],
    ['text', 'Description', 'area'],
    ['more', 'With a higher slot, or a cantrip\'s upgrade', 'area'],
  ],
  monster: [
    ['name', 'Name', 'text'],
    ['size', 'Size', 'select', SIZES],
    ['ctype', 'Type', 'select', ['Aberration', 'Beast', 'Celestial', 'Construct', 'Dragon', 'Elemental', 'Fey', 'Fiend', 'Giant', 'Humanoid', 'Monstrosity', 'Ooze', 'Plant', 'Undead']],
    ['align', 'Alignment', 'text', 'Unaligned'],
    ['cr', 'Challenge Rating', 'select', CRS],
    ['ac', 'Armor Class', 'number', 12],
    ['hp', 'Hit Points', 'number', 10],
    ['speed', 'Speed', 'text', '30 ft.'],
    ...ABILITIES.map((a) => [a, a, 'number', 10]),
    ['saves', 'Proficient saving throws', 'checks', ABILITIES],
    ['skills', 'Skills', 'text'],
    ['immune', 'Resistances and Immunities', 'text'],
    ['senses', 'Senses', 'text'],
    ['langs', 'Languages', 'text'],
    ['traits', 'Traits', 'area'],
    ['actions', 'Actions', 'area'],
    ['bonusActions', 'Bonus Actions', 'area'],
    ['reactions', 'Reactions', 'area'],
    ['legendary', 'Legendary Actions', 'area'],
  ],
};
export const TYPES = [['item', 'Item'], ['spell', 'Spell'], ['monster', 'Monster']];

export function blank(type) {
  const b = { type };
  const usual = { size: 'Medium', ctype: 'Humanoid', cr: '1' };
  for (const [k, , t, x] of FIELDS[type]) b[k] = t === 'check' ? false : t === 'checks' ? [] : t === 'select' ? usual[k] || String([].concat(x[0])[0]) : t === 'number' ? x : t === 'text' ? x || '' : '';
  return b;
}
// Only known fields, each of its own kind; null when it isn't homebrew at all
export function cleanBrew(o) {
  if (!o || typeof o !== 'object' || !Object.hasOwn(FIELDS, o.type)) return null;
  const b = blank(o.type);
  for (const [k, , t, x] of FIELDS[o.type]) {
    const v = o[k];
    if (v == null) continue;
    if (t === 'check') b[k] = v === true;
    else if (t === 'checks') b[k] = Array.isArray(v) ? x.filter((y) => v.includes(y)) : [];
    else if (t === 'number') b[k] = Number.isFinite(Number(v)) ? Math.round(Number(v)) : b[k];
    else if (t === 'select') b[k] = x.some((y) => String([].concat(y)[0]) === String(v)) ? String(v) : b[k];
    else b[k] = String(v).slice(0, t === 'area' ? AREA : 200);
  }
  b.name = b.name.trim() || 'Unnamed';
  return b;
}

const facts = (rows) => rows.filter(([, v]) => v).map(([k, v]) => `<strong>${k}</strong> ${esc(v)}`).join('<br>\n');
const table = (rows) => `<table>${rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
// "Bite. Melee Attack Roll: ..." per line, the way stat blocks are laid out
const block = (title, text) => (text.trim() ? `<h4>${title}</h4>\n<hr/>\n${text.trim().split(/\n+/).map((line) => {
  const m = /^(.{1,60}?)\.\s+(.*)$/.exec(line.trim());
  const more = toHtml(m ? m[2] : line).replace(/^<p>|<\/p>$/g, '');
  return m ? `<p><strong><em>${esc(m[1])}.</em></strong> ${more}</p>` : `<p>${more}</p>`;
}).join('\n')}` : '');

const MAKE = {
  item(b) {
    const w = isWeapon(b);
    const armor = { Light: `${b.ac} + Dex modifier`, Medium: `${b.ac} + Dex modifier (max 2)`, Heavy: String(b.ac) }[b.weight];
    const head = w ? table([['Damage', `${b.dice} ${b.dmg}`], ['Properties', b.props], ['Mastery', b.mastery]])
      : b.kind === 'Armor' ? table([['Armor Class (AC)', armor]]) : b.kind === 'Shield' ? table([['Armor Class (AC)', '+2']]) : '';
    return { item_type: w ? `Weapon (${b.cat} ${b.range})` : b.kind === 'Armor' ? `Armor (${b.weight})` : b.kind === 'Shield' ? 'Armor (Shield)' : b.kind,
      rarity: b.rarity === 'Not Magical' ? 'Mundane' : b.rarity, mundane: b.rarity === 'Not Magical', attunement: b.attune, cursed: false,
      bonus: b.bonus || nameBonus(b.name), html: head + toHtml(b.text) };
  },
  spell(b) {
    const level = Number(b.level);
    const more = b.more.trim() ? toHtml(b.more).replace('<p>', `<p><strong>${level ? 'Using a Higher-Level Spell Slot' : 'Cantrip Upgrade'}.</strong> `) : '';
    const time = b.ritual && !/ritual/i.test(b.time) ? `${b.time} or Ritual` : b.time;
    const duration = b.conc && !/concentration/i.test(b.duration) ? `Concentration, ${b.duration}` : b.duration;
    return { level, school: b.school, classes: b.classes, casting_time: time, range: b.range, components: b.comp, duration, concentration: b.conc, ritual: b.ritual,
      html: `<p>${[['Casting Time:', time], ['Range:', b.range], ['Components:', b.comp], ['Duration:', duration]].map(([k, v]) => `<strong>${k}</strong> ${esc(v)}`).join('<br>\n')}</p>\n${toHtml(b.text)}\n${more}` };
  },
  monster(b) {
    const cr = crNum(b.cr);
    const pb = 2 + Math.floor((Math.max(1, cr) - 1) / 4);
    const m = Object.fromEntries(ABILITIES.map((a) => [a, mod(b[a])]));
    const cells = (a) => `<td><strong>${ABBR[a]}</strong></td><td>${b[a]}</td><td>${signed(m[a])}</td><td>${signed(m[a] + (b.saves.includes(a) ? pb : 0))}</td>`;
    const row = (list) => `<tr>${list.map(cells).join('')}</tr>`;
    return { size: b.size, creature_type: b.ctype, alignment: b.align, cr: b.cr, cr_num: cr, xp: XP[b.cr], ac: b.ac, hp: Math.max(1, b.hp), init: m.Dexterity,
      html: `<p><strong>AC</strong> ${b.ac} <strong>Initiative</strong> ${signed(m.Dexterity)} (${10 + m.Dexterity})<br>\n<strong>HP</strong> ${Math.max(1, b.hp)}<br>\n<strong>Speed</strong> ${esc(b.speed)}</p>
<table><thead><tr>${'<th></th><th></th><th>MOD</th><th>SAVE</th>'.repeat(3)}</tr></thead><tbody>${row(ABILITIES.slice(0, 3))}${row(ABILITIES.slice(3))}</tbody></table>
<p>${facts([['Skills', b.skills], ['Resistances and Immunities', b.immune], ['Senses', b.senses], ['Languages', b.langs], ['CR', `${b.cr} (XP ${XP[b.cr].toLocaleString('en-US')}; PB ${signed(pb)})`]])}</p>
${block('Traits', b.traits)}${block('Actions', b.actions)}${block('Bonus Actions', b.bonusActions)}${block('Reactions', b.reactions)}${block('Legendary Actions', b.legendary)}` };
  },
};

// id: letters, digits, - and _ only. by: the player it came from, '' for one's own.
export function entryOf(id, raw, by = '') {
  const b = cleanBrew(raw);
  if (!b || !/^[\w-]{1,40}$/.test(id)) return null;
  return { id: `brew/${id}`, type: b.type, name: b.name, url: '', source: by ? `Homebrew by ${by}` : 'Homebrew', brew: id, by, ...MAKE[b.type](b) };
}

// A stat block line for an attack
export const attackLine = ({ name, bonus, range, dice, type }) => `${name}. ${/\//.test(range) ? 'Ranged' : 'Melee'} Attack Roll: ${signed(Number(bonus) || 0)}, ${/\//.test(range) ? 'range' : 'reach'} ${range} ft. Hit: ${dice} ${type} damage.`;
