import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../site/js/character.js';
import * as F from '../../site/js/feats.js';
import * as P from '../../site/js/play.js';
import { parseDice, rollDice } from '../../site/js/dice.js';

const feat = (name, html, category = 'Fighting Style') => ({ id: `feat/${name.toLowerCase().replace(/ /g, '-')}`, type: 'feat', name, category, html });
const row = (o) => `<table>${Object.entries(o).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;
const weapon = (name, kind, Damage, Properties) => ({ id: `w/${name}`, type: 'item', name, item_type: `Weapon (${kind})`, mundane: true, html: row({ Damage, Properties, Mastery: 'Sap' }) });
const spell = (name, level, classes, school = 'Evocation', ritual = false) => ({ id: `spell/${name.toLowerCase().replace(/ /g, '-')}`, type: 'spell', name, level, classes, school, ritual, html: '' });
const a = (id, name) => `<a href="#/e/spell/${id}">${name}</a>`;
const ASK = "Intelligence, Wisdom, or Charisma is your spellcasting ability for this feat's spells (choose when you select this feat).";
const ENTRIES = [
  feat('Archery', '<p>You gain a +2 bonus to attack rolls you make with Ranged weapons.</p>'),
  feat('Defense', "<p>While you're wearing Light, Medium, or Heavy armor, you gain a +1 bonus to Armor Class.</p>"),
  feat('Dueling', "<p>When you're holding a Melee weapon in one hand and no other weapons, you gain a +2 bonus to damage rolls with that weapon.</p>"),
  feat('Great Weapon Fighting', '<p>When you roll damage for an attack you make with a Melee weapon that you are holding with two hands, you can treat any 1 or 2 on a damage die as a 3.</p>'),
  feat('Two Weapon Fighting', "<p>When you make an extra attack as a result of using a weapon that has the Light property, you can add your ability modifier to the damage of that attack if you aren't already adding it to the damage.</p>"),
  feat('Thrown Weapon Fighting', '<p>When you hit with a ranged attack roll using a weapon that has the Thrown property, you gain a +2 bonus to the damage roll.</p>'),
  feat('Unarmed Fighting', "<p>When you hit with your Unarmed Strike and deal damage, you can deal Bludgeoning damage equal to 1d6 plus your Strength modifier instead of the normal damage of an Unarmed Strike. If you aren't holding any weapons or a Shield when you make the attack roll, the d6 becomes a d8.</p>"),
  feat('Great Weapon Master', '<p><strong>Heavy Weapon Mastery.</strong> When you hit a creature with a weapon that has the Heavy property as part of the Attack action on your turn, you can cause the weapon to deal extra damage to the target. The extra damage equals your Proficiency Bonus.</p>', 'General'),
  feat('Speedy', '<p><strong>Speed Increase.</strong> Your Speed increases by 10 feet.</p>', 'General'),
  feat('Charger', '<p>When you take the Dash action, your Speed increases by 10 feet for that action.</p>', 'General'),
  feat('Weapon Master', '<p>Your training with weapons allows you to use the mastery property of one kind of Simple or Martial weapon of your choice, provided you have proficiency with it.</p>', 'General'),
  feat('Magic Initiate', `<p><strong>Two Cantrips.</strong> You learn two cantrips of your choice from the Cleric, Druid, or Wizard spell list. ${ASK}</p><p><strong>Level 1 Spell.</strong> Choose a level 1 spell from the same list you selected for this feat's cantrips. You always have that spell prepared. You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have.</p>`, 'Origin'),
  feat('Fey Touched', `<p>Increase your Intelligence, Wisdom, or Charisma score by 1, to a maximum of 20.</p><p>Choose one level 1 spell from the Divination or Enchantment school of magic. You always have that spell and the ${a('misty-step', 'Misty Step')} spell prepared. You can cast each of these spells without expending a spell slot. Once you cast either spell in this way, you can't cast that spell in this way again until you finish a Long Rest.</p>`, 'General'),
  feat('Mark', `<p>You know the ${a('light', 'Light')} cantrip. When you reach character level 3, you also always have the ${a('misty-step', 'Misty Step')} spell prepared. You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Short or Long Rest. ${ASK}</p>`, 'Dragonmark'),
  feat('Ritual Caster', '<p>Choose a number of level 1 spells equal to your Proficiency Bonus that have the Ritual tag. You always have those spells prepared.</p>', 'General'),
  weapon('Greatsword', 'Martial Melee', '2d6 Slashing', 'Heavy, Two-Handed'), weapon('Longsword', 'Martial Melee', '1d8 Slashing', 'Versatile (1d10)'),
  weapon('Longbow', 'Martial Ranged', '1d8 Piercing', 'Ammunition (Range 150/600; Arrow), Heavy, Two-Handed'), weapon('Handaxe', 'Simple Melee', '1d6 Slashing', 'Light, Thrown (Range 20/60)'),
  { id: 'chain', type: 'item', name: 'Chain Mail', item_type: 'Armor (Heavy)', html: row({ 'Armor Class (AC)': '16' }) },
  { id: 'sage', type: 'background', name: 'Sage', html: '<p><strong>Feat:</strong> <a href="#/e/feat/magic-initiate">Magic Initiate</a> (Wizard)</p>' },
  feat('Cold Caster', `<p>Increase your Intelligence, Wisdom, or Charisma score by 1, to a maximum of 20.</p><p>You learn the ${a('fire-bolt', 'Fire Bolt')} cantrip. If you already know it, you learn a different Wizard cantrip of your choice.</p>`, 'General'),
  feat('Genie Magic', '<p>As a Magic action, you can cast a level 1 spell of your choice from the Wizard spell list that has a casting time of an action. Once you use this benefit, you can’t do so again until you finish a Long Rest.</p><p>When you reach level 11, the spell you cast with this feat is cast as though using a level 2 spell slot. When you reach level 17, the spell is cast as though using a level 3 spell slot.</p>', 'General'),
  feat('Potent Dragonmark', '<p>You have one extra spell slot to cast the spells granted by your Dragonmark feat. The spell slot’s level is half your level (round up), to a maximum of level 5.</p>', 'General'),
  { id: 'elf', type: 'species', name: 'Elf', html: `<p><strong>Speed:</strong> 30 feet</p><p><strong>Elven Lineage.</strong> You are part of a lineage. Choose a lineage from the Elven Lineages table.</p><p>When you reach character levels 3 and 5, you learn a higher-level spell, as shown on the table. You always have that spell prepared. You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest.</p><p>${ASK}</p><p><strong>Mobility.</strong> Your Speed increases by 10 feet, and climbing is easy.</p><h4>Elven Lineages</h4><table><tr><th>Lineage</th><th>Level 1</th><th>Level 3</th></tr><tr><td>High Elf</td><td>You know the ${a('light', 'Light')} cantrip. Whenever you finish a Long Rest, you can replace that cantrip with a different cantrip from the Wizard spell list.</td><td>${a('misty-step', 'Misty Step')}</td></tr><tr><td>Drow</td><td>You also know the ${a('guidance', 'Guidance')} cantrip.</td><td>${a('sleep', 'Sleep')}</td></tr></table>` },
  { id: 'gnome', type: 'species', name: 'Gnome', html: `<p><strong>Gnome Magic.</strong> You always have the ${a('sleep', 'Sleep')} spell prepared. You can cast it without a spell slot a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.</p>` },
  spell('Light', 0, ['Cleric', 'Wizard']), spell('Fire Bolt', 0, ['Wizard']), spell('Guidance', 0, ['Cleric', 'Druid']), spell('Bless', 1, ['Cleric'], 'Enchantment'),
  spell('Sleep', 1, ['Wizard'], 'Enchantment'), spell('Alarm', 1, ['Wizard'], 'Abjuration', true), spell('Misty Step', 2, ['Wizard'], 'Conjuration'),
];
const BY = new Map(ENTRIES.map((e) => [e.id, e]));
const get = (id) => BY.get(id);
const LEVEL = { c: 'none', hp: 10 };
// Strength 16, Dexterity 14, Wisdom 14; level 5 unless told otherwise
function hero(feats, items = [], levels = 5) {
  const ch = C.newChar('Hero');
  Object.assign(ch.base, { Strength: 16, Dexterity: 14, Wisdom: 14 });
  ch.levels = Array(levels).fill(LEVEL);
  ch.feats = feats.map((id) => ({ id: `feat/${id}`, lvl: 0, src: 'Other', asi: {} }));
  ch.items = items.map((id) => ({ id: get(id) ? id : `w/${id}`, qty: 1, eq: true, bonus: 0 }));
  return ch;
}
const attack = (ch) => { const [w] = C.derive(ch, get).attacks; return [w.hit, ...w.ways.map((x) => `${x.label}: ${x.roll}`)]; };

test('dice with a lowest value', () => {
  assert.deepEqual(parseDice('2d6m3+4'), [{ sign: 1, n: 2, sides: 6, min: 3 }, { sign: 1, n: 4, sides: 0 }]);
  const r = rollDice('2d6m3+4', () => 0);
  assert.deepEqual([r.total, r.crit, r.how], [10, 16, '(1 as 3 + 1 as 3) + 4']);
  assert.equal(rollDice('2d6m3', () => 0.999).total, 12);
});

test('Great Weapon Master and Great Weapon Fighting', () => {
  assert.deepEqual(attack(hero([], ['Greatsword'])), [6, 'Hit: 2d6+3']);
  assert.deepEqual(attack(hero(['great-weapon-master'], ['Greatsword'])), [6, 'Attack action: 2d6+6', 'Other attacks: 2d6+3']);
  assert.deepEqual(attack(hero(['great-weapon-master', 'great-weapon-fighting'], ['Greatsword'])), [6, 'Attack action: 2d6m3+6', 'Other attacks: 2d6m3+3']);
  // the text says Heavy, so a Longbow counts for the first, but it isn't a Melee weapon
  assert.deepEqual(attack(hero(['great-weapon-master', 'great-weapon-fighting'], ['Longbow'])), [5, 'Attack action: 1d8+5', 'Other attacks: 1d8+2']);
  assert.deepEqual(attack(hero(['great-weapon-fighting'], ['Longsword'])), [6, 'One hand: 1d8+3', 'Two hands: 1d10m3+3']);
  assert.deepEqual(attack(hero(['great-weapon-master'], ['Greatsword'], 9)), [7, 'Attack action: 2d6+7', 'Other attacks: 2d6+3']);
});

test('the other fighting styles', () => {
  assert.deepEqual(attack(hero(['archery'], ['Longbow'])), [7, 'Hit: 1d8+2']);
  assert.deepEqual(attack(hero(['archery'], ['Handaxe'])), [6, 'Hit: 1d6+3']); // thrown, but not a Ranged weapon
  assert.deepEqual(attack(hero(['dueling'], ['Longsword'])), [6, 'One hand: 1d8+5', 'Two hands: 1d10+3']);
  assert.deepEqual(attack(hero(['dueling'], ['Greatsword'])), [6, 'Hit: 2d6+3']);
  assert.deepEqual(attack(hero(['two-weapon-fighting'], ['Handaxe'])), [6, 'Hit: 1d6+3', 'Extra attack: 1d6+3']);
  assert.deepEqual(attack(hero(['thrown-weapon-fighting'], ['Handaxe'])), [6, 'Hit: 1d6+3', 'Thrown: 1d6+5']);
  assert.deepEqual(attack(hero(['unarmed-fighting'])), [6, 'Hit: 1d6+3', 'No weapon or Shield held: 1d8+3']);
  assert.deepEqual([C.derive(hero(['defense'], ['chain']), get).ac, C.derive(hero(['defense']), get).ac], [17, 12]);
  assert.deepEqual([C.derive(hero(['speedy']), get).speed, C.derive(hero(['charger']), get).speed], [40, 30]);
});

test('Weapon Master picks one weapon', () => {
  const ch = hero(['weapon-master'], ['Longsword']);
  const c = C.derive(ch, get).choices.find((x) => x.kind === 'mastery');
  assert.equal(c.done, false);
  C.setPick(ch, c, 'Longsword', true);
  assert.equal(C.derive(ch, get).attacks[0].mastery, 'Sap');
});

const choice = (ch, k, i = 0) => C.derive(ch, get).choices.find((c) => c.key === `feat${i}|${k}`);
const pick = (ch, k, v, i) => C.setPick(ch, choice(ch, k, i), v, true);
test('Magic Initiate: list, ability, cantrips and a level 1 spell', () => {
  const ch = hero(['magic-initiate']);
  assert.deepEqual(C.derive(ch, get).choices.filter((c) => c.feat === 0).map((c) => [c.label, c.n, c.done]), [
    ['Magic Initiate: spellcasting ability', 1, false], ['Magic Initiate: spell list', 1, false], ['Magic Initiate: cantrips', 2, false], ['Magic Initiate: level 1 spell', 1, false]]);
  assert.equal(choice(ch, 'spell0').wait, 'the spell list');
  pick(ch, 'list', 'Cleric');
  assert.deepEqual(ENTRIES.filter((e) => F.spellFits(choice(ch, 'spell0'), e)).map((e) => e.name), ['Light', 'Guidance']);
  pick(ch, 'spell0', 'spell/light');
  pick(ch, 'spell0', 'spell/guidance');
  pick(ch, 'spell1', 'spell/bless');
  pick(ch, 'ability', 'Wisdom');
  const d = C.derive(ch, get);
  assert.deepEqual(d.choices.filter((c) => c.feat === 0 && !c.done), []);
  assert.deepEqual(d.ownSpells.map((s) => [s.id, s.dc, s.attack, s.use]), [['spell/light', 13, 5, null], ['spell/guidance', 13, 5, null], ['spell/bless', 13, 5, 'Bless (Magic Initiate)']]);
  assert.deepEqual(d.spellCount, { cantrips: 0, prepared: 0 }); // on top of what the class gives
  // another list: only what is on it too stays
  pick(ch, 'list', 'Wizard');
  assert.deepEqual([choice(ch, 'spell0').sel, choice(ch, 'spell1').sel], [['spell/light'], []]);
});

test('Magic Initiate from a background has its list; a second one needs another', () => {
  const ch = hero(['magic-initiate', 'magic-initiate']);
  ch.background = 'sage';
  ch.feats[0].src = 'Background';
  assert.equal(choice(ch, 'list'), undefined);
  assert.deepEqual(choice(ch, 'spell0').lists, ['Wizard']);
  assert.deepEqual(choice(ch, 'list', 1).options.map((o) => !!o.why), [false, false, true]);
});

test('a feat spell is free once per rest', () => {
  const ch = hero(['fey-touched']);
  ch.feats[0].asi = { Wisdom: 1 };
  pick(ch, 'spell0', 'spell/sleep');
  let d = C.derive(ch, get);
  assert.deepEqual(d.ownSpells.map((s) => [s.id, s.ability]), [['spell/misty-step', 'Wisdom'], ['spell/sleep', 'Wisdom']]);
  const own = d.ownSpells[0];
  assert.deepEqual(P.castOptions(ch, d, own.e, own).map(([v]) => v), ['f', 'n']);
  P.castSpell(ch, d, own.e, 'f', own);
  d = C.derive(ch, get);
  assert.deepEqual(d.resources.map((r) => [r.name, r.used]), [['Misty Step (Fey Touched)', 1], ['Sleep (Fey Touched)', 0]]);
  assert.deepEqual(P.castOptions(ch, d, own.e, own).map(([v]) => v), ['n']);
  C.shortRest(ch, d);
  assert.equal(ch.used[own.use], 1);
  C.longRest(ch, d);
  assert.deepEqual(P.castOptions(ch, d, own.e, own).map(([v]) => v), ['f', 'n']);
});

test('feat spells that wait for a level, and picks that grow', () => {
  const ids = (n) => C.derive(hero(['mark'], [], n), get).ownSpells.map((s) => [s.id, s.free]);
  assert.deepEqual([ids(2), ids(3)], [[['spell/light', null]], [['spell/light', null], ['spell/misty-step', 'short']]]);
  const n = (levels) => choice(hero(['ritual-caster'], [], levels), 'spell0');
  assert.deepEqual([n(4).n, n(5).n, F.spellFits(n(4), get('spell/alarm')), F.spellFits(n(4), get('spell/sleep'))], [2, 3, true, false]);
});

test('a cantrip you already know is replaced by one of your choice', () => {
  const ch = hero(['cold-caster']);
  assert.deepEqual([C.derive(ch, get).ownSpells.map((s) => s.id), choice(ch, 'instead')], [['spell/fire-bolt'], undefined]);
  ch.spells = [{ id: 'spell/fire-bolt', prep: false }];
  assert.deepEqual(ENTRIES.filter((e) => F.spellFits(choice(ch, 'instead'), e)).map((e) => e.name), ['Light']);
  assert.equal(choice(ch, 'instead').done, false);
  pick(ch, 'instead', 'spell/light');
  assert.deepEqual(C.derive(ch, get).ownSpells.map((s) => s.id), ['spell/light']);
});

test('Genie Magic: any spell once per Long Rest, stronger at levels 11 and 17', () => {
  const ch = hero(['genie-magic']);
  const own = (n) => { ch.levels = Array(n).fill(LEVEL); return C.derive(ch, get).anySpells[0]; };
  assert.deepEqual([own(5).up, own(11).up, own(17).up], [1, 2, 3]);
  const d = C.derive(ch, get);
  assert.deepEqual(P.castOptions(ch, d, get('spell/sleep'), own(17)).map(([v]) => v), ['f']);
  assert.equal(P.castSpell(ch, d, get('spell/sleep'), 'f', own(17)), 3);
  assert.deepEqual(P.castOptions(ch, d, get('spell/sleep'), own(17)), []);
});

test('Potent Dragonmark: a slot for the spells of the mark only', () => {
  const ch = hero(['mark', 'potent-dragonmark', 'fey-touched']);
  const d = C.derive(ch, get);
  const [mark, fey] = [0, 2].map((i) => d.ownSpells.find((s) => s.key === `feat${i}|spell/misty-step`));
  assert.deepEqual([d.markSlot, P.castOptions(ch, d, mark.e, mark).map(([v]) => v), P.castOptions(ch, d, fey.e, fey).map(([v]) => v)], [3, ['f', 'm', 'n'], ['f', 'n']]);
  assert.equal(P.castSpell(ch, d, mark.e, 'm', mark), 3);
  assert.deepEqual(P.castOptions(ch, d, mark.e, mark).map(([v]) => v), ['f', 'n']);
  C.shortRest(ch, C.derive(ch, get));
  assert.equal(P.castOptions(ch, d, mark.e, mark)[1][0], 'm');
});

test('species spells follow the lineage and the level', () => {
  const ch = hero([], [], 2);
  ch.species = 'elf';
  const find = (k) => C.derive(ch, get).choices.find((c) => c.key === `elf|Elven Lineage|${k}`);
  const spells = () => C.derive(ch, get).ownSpells.map((s) => [s.id, s.ability, s.free]);
  assert.deepEqual(spells(), []);
  C.setPick(ch, find('ability'), 'Wisdom', true);
  C.setPick(ch, find('pick'), 'Drow', true);
  assert.deepEqual(spells(), [['spell/guidance', 'Wisdom', null]]);
  ch.levels = Array(3).fill(LEVEL);
  assert.deepEqual(spells(), [['spell/guidance', 'Wisdom', null], ['spell/sleep', 'Wisdom', 'long']]);
  // the High Elf's cantrip can be swapped; until then it is the one in the table
  C.setPick(ch, find('pick'), 'High Elf', true);
  assert.deepEqual([find('spell0').sel, find('spell0').done], [['spell/light'], true]);
  C.setPick(ch, find('spell0'), 'spell/fire-bolt', true);
  assert.deepEqual(spells().map(([id]) => id), ['spell/misty-step', 'spell/fire-bolt']);
});

test('free castings equal to the Proficiency Bonus', () => {
  const ch = hero([]);
  ch.species = 'gnome';
  const d = C.derive(ch, get);
  const [own] = d.ownSpells;
  assert.deepEqual(d.resources.map((r) => [r.name, r.max]), [['Sleep (Gnome Magic)', 3]]);
  for (let i = 0; i < 3; i++) P.castSpell(ch, d, own.e, 'f', own);
  assert.deepEqual(P.castOptions(ch, d, own.e, own).map(([v]) => v), ['n']);
});

test('Speed from traits and class features', () => {
  const ch = hero(['speedy']);
  ch.species = 'elf';
  assert.equal(C.derive(ch, get).speed, 50); // 30, Mobility, Speedy
  const barb = '<p>Your speed increases by 10 feet while you aren\'t wearing Heavy armor.</p>';
  const monk = '<p>Your speed increases by 10 feet while you aren’t wearing armor or wielding a Shield. It grows.</p>';
  assert.deepEqual([F.speedBonus(barb), F.speedBonus(barb, { armor: true }), F.speedBonus(barb, { armor: true, heavy: true })], [10, 10, 0]);
  assert.deepEqual([F.speedBonus(monk), F.speedBonus(monk, { armor: true }), F.speedBonus(monk, { shield: true })], [10, 0, 0]);
  for (const t of ['When you use your Step of the Wind, your Speed increases by 20 feet until the end of the turn.', 'You can customize it. Infiltrator. Your Speed increases by 5 feet.', 'Your Speed increases by 10 feet until the end of your turn.']) assert.equal(F.speedBonus(t), 0, t);
});
