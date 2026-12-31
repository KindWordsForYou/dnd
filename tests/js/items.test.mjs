import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../site/js/character.js';
import * as I from '../../site/js/items.js';

const p = (...list) => list.map((t) => `<p>${t}</p>`).join('\n');
const item = (id, item_type, html, attunement = false) => ({ id, type: 'item', name: id, item_type, attunement, html });
const armor = (name, type, ac) => ({ id: `equipment/armor/${name.toLowerCase().replace(/ /g, '-')}`, type: 'item', name, item_type: `Armor (${type})`, mundane: true, html: `<table><tr><th>Armor Class (AC)</th><td>${ac}</td></tr></table>` });
const weapon = (name, kind, Damage, Properties = '') => ({ id: `equipment/weapon/${name.toLowerCase().replace(/ /g, '-')}`, type: 'item', name, item_type: `Weapon (${kind})`, mundane: true, html: `<table>${Object.entries({ Damage, Properties, Mastery: 'Sap' }).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>` });
const MADE = 'attack rolls and damage rolls made with this magic weapon';
const CHARGES = 'This wand has 7 charges.';
const ENTRIES = [
  item('Cloak', 'Wondrous Item', p('You gain a +1 bonus to Armor Class and saving throws while you wear this cloak.'), true),
  item('Bracers', 'Wondrous Item', p('While wearing these bracers, you gain a +2 bonus to Armor Class if you are wearing no armor and using no Shield.'), true),
  item('Luckstone', 'Wondrous Item', p('While this polished agate is on your person, you gain a +1 bonus to ability checks and saving throws.'), true),
  item('Gauntlets', 'Wondrous Item', p('Your Strength is 19 while you wear these gauntlets. They have no effect on you if your Strength is 19 or higher without them.'), true),
  item('Amulet', 'Wondrous Item', p('Your Constitution is 19 while you wear this amulet.'), true),
  item('Dwarf Belt', 'Wondrous Item', p('<strong>Toughness.</strong> Your Constitution increases by 2, to a maximum of 20.'), true),
  item('Eyes', 'Wondrous Item', p('While wearing them, you gain a +5 bonus to Charisma (Deception) checks.')),
  item('Giant Belt', 'Wondrous Item', `${p('While wearing this belt, your Strength changes to a score granted by the belt.')}<table><tr><th>Belt</th><th>Strength</th><th>Rarity</th></tr><tr><td>Belt (hill)</td><td>21</td><td>Rare</td></tr><tr><td>Belt (frost) or Belt (stone)</td><td>23</td><td>Very Rare</td></tr></table>`, true),
  item('Ioun Stone', 'Wondrous Item', p('A stone.', '<strong>Agility (Very Rare)</strong><br/>\nYour Dexterity increases by 2, to a maximum of 20, while this sphere orbits your head.', '<strong>Protection (Rare)</strong><br/>\nYou gain a +1 bonus to Armor Class while this prism orbits your head.'), true),
  item('Band', 'Ring', p('A ring.', '<strong>Band (Uncommon, Requires Renown 3+).</strong> While wearing this ring, you have Advantage.', '<strong>Greater Band (Rare, Requires Renown 10+).</strong> In addition to the Uncommon property, you gain a +1 bonus to Armor Class while wearing this ring.',
    '<strong>Unmatched Band (Very Rare).</strong> In addition to the Uncommon and Rare properties, you gain a +1 bonus to saving throws while wearing this ring.'), true),
  item('Dwarven Plate', 'Armor (Half-Plate Armor or Plate Armor)', p('While wearing this armor, you gain a +2 bonus to Armor Class.')),
  item('Dragon Mail', 'Armor (Scale Mail)', p('While wearing this armor, you gain a +1 bonus to Armor Class, you have Advantage on saving throws against the breath weapons of Dragons.'), true),
  item('Plus Armor', 'Armor (Any Medium or Heavy, Except Hide Armor), Rare(+1)', p('You have a bonus to Armor Class while wearing this armor.')),
  item('Repulsion Shield', 'Armor (Shield)', p('You gain a +1 bonus to Armor Class while wielding this shield.')),
  item('Arrow Shield', 'Armor (Shield)', p('You gain a +2 bonus to Armor Class against ranged attack rolls while you wield this Shield.')),
  item('Rod', 'Rod', p('While in that Bright Light, you and your allies gain a +1 bonus to Armor Class and saving throws.', 'For example, you could gain a +2 bonus to Armor Class.', 'If you spend 48 hours studying the book, your Strength increases by 2, to a maximum of 30.', 'You gain a +5 bonus to Strength (Athletics) checks made to climb or swim.')),
  item('Pact Rod', 'Rod', p('While holding this rod, you gain a bonus to spell attack rolls and to the saving throw DCs of your Warlock spells. The bonus is determined by the rod’s rarity.'), true),
  item('Power Staff', 'Staff', p('While holding it, you gain a +2 bonus to Armor Class, saving throws, and spell attack rolls.'), true),
  item('Potion', 'Potion', p('While wearing nothing, your Strength is 25 while you glow.')),
  item('Wand', 'Wand', p(CHARGES, 'The wand regains 1d6 + 1 expended charges daily at dawn.')),
  item('Cap', 'Wondrous Item', p('This cap has 3 charges and regains all expended charges daily at dawn.')),
  item('Gem', 'Wondrous Item', p('This prism has 50 charges.')),
  item('Stealer', 'Weapon (Longsword)', p('The weapon has 1d8 + 1 charges.')),
  item('Eye and Hand', 'Wondrous Item', p('Two Artifacts.', '<strong>Properties of the Eye.</strong> While attuned to it:', '<strong>Spellcasting.</strong> The eye has 8 charges and regains 1d4 + 4 expended charges daily at dawn.',
    '<strong>Properties of the Hand.</strong> While attuned to it:', '<strong>Great Strength.</strong> Your Strength becomes 20 unless it is already 20 or higher.', '<strong>Spellcasting.</strong> The hand has 8 charges and regains 1d4 + 4 expended charges daily at dawn.',
    '<strong>Properties of the Eye and Hand.</strong> While attuned to both:', '<strong>Danger Sense.</strong> You have Advantage on Initiative rolls.'), true),
  item('Manta Cloak', 'Wondrous Item', p('While wearing this cloak, you can breathe underwater, and you have a Swim Speed of 60 feet.')),
  item('Slippers', 'Wondrous Item', p('You have a Climb Speed equal to your Speed.')),
  item('Orb', 'Wondrous Item', p('<strong>Flight.</strong> You have a Fly Speed of 60 feet and can hover.')),
  item('Striding Boots', 'Wondrous Item', p('While you wear these boots, your Speed becomes 30 feet unless your Speed is higher, and your Speed isn’t reduced.')),
  item('Speed Boots', 'Wondrous Item', p('While you wear these boots, you can take a Bonus Action to click them. If you do, the boots double your Speed.')),
  item('Wings', 'Wondrous Item', p('While wearing this cloak, you can take a Magic action. The wings give you a Fly Speed of 60 feet.')),
  item('Flying Potion', 'Potion', p('When you drink this potion, you gain a Fly Speed equal to your Speed for 1 hour and can hover.')),
  item('Elven Cloak', 'Wondrous Item', p('While you wear this cloak, checks made to perceive you have Disadvantage, and you have Advantage on Dexterity (Stealth) checks.')),
  item('Sentinel Shield', 'Armor (Shield)', p('While holding this Shield, you have Advantage on Initiative rolls and Wisdom (Perception) checks.')),
  item('Eagle Eyes', 'Wondrous Item', p('While wearing them, you have Advantage on Wisdom (Perception) checks that rely on sight.')),
  item('Mantle', 'Wondrous Item', p('You have Advantage on saving throws against spells while you wear this cloak.')),
  item('Demon Suit', 'Armor (Plate Armor)', p('While wearing the armor, you have Disadvantage on attack rolls against demons and on saving throws against their spells.')),
  item('Dream', 'Wondrous Item', p('While you have the Unconscious condition, you have Advantage on Wisdom saving throws.', 'Until the end of your next turn, you have Advantage on attack rolls and saving throws.')),
  item('Archmagi', 'Wondrous Item', p('<strong>Armor.</strong> If you aren’t wearing armor, your base Armor Class is 15 plus your Dexterity modifier.', '<strong>War Mage.</strong> Your spell save DC and spell attack bonus each increase by 2.'), true),
  item('Sun Blade', 'Weapon (Longsword)', p('This magic weapon functions as a Longsword with the Finesse property.', 'You gain a +2 bonus to attack rolls and damage rolls made with this weapon, which deals Radiant damage instead of Slashing damage.', 'When you hit an Undead with it, that target takes an extra 1d8 Radiant damage.'), true),
  item('Berserker Axe', 'Weapon (Greataxe or Halberd)', p(`You gain a +1 bonus to ${MADE}.`, 'You also have Disadvantage on attack rolls with weapons other than this one.'), true),
  item('Frost Brand', 'Weapon (Longsword)', p('When you hit with an attack roll using this magic weapon, the target takes an extra 1d6 Cold damage.'), true),
  item('Flame Tongue', 'Weapon (Any Melee Weapon)', p('While the weapon is ablaze, it deals an extra 2d6 Fire damage on a hit.'), true),
  item('Kas', 'Weapon (Longsword)', p('You gain a +3 bonus to attack rolls and damage rolls made with the sword, which scores a Critical Hit on a roll of 19 or 20 on the d20 and deals an extra 2d10 Slashing damage to Undead.')),
  item('Thrower', 'Weapon (Any Simple or Martial with the Thrown Property)', p('This magic weapon grants a +1 bonus to attack and damage rolls made with it, and it returns.', 'When you hit with a ranged attack using this weapon, it deals an extra 1d8 Force damage.')),
  item('Plus Weapon', 'Weapon (Any Simple or Martial), Uncommon (+1)', p(`You have a bonus to ${MADE}.`)),
  item('Striker', 'Staff', p('This staff can be wielded as a magic Quarterstaff that grants a +3 bonus to attack rolls and damage rolls made with it.'), true),
  item('Arrows', 'Weapon (Any Ammunition)', p('Magic.')),
  item('Helm', 'Wondrous Item', p('When you hit with a weapon, the target takes an extra 1d6 Fire damage.')),
  weapon('Longsword', 'Martial Melee', '1d8 Slashing', 'Versatile (1d10)'), weapon('Greataxe', 'Martial Melee', '1d12 Slashing', 'Heavy, Two-Handed'), weapon('Halberd', 'Martial Melee', '1d10 Slashing', 'Heavy, Reach, Two-Handed'),
  weapon('Quarterstaff', 'Simple Melee', '1d6 Bludgeoning', 'Versatile (1d8)'), weapon('Handaxe', 'Simple Melee', '1d6 Slashing', 'Light, Thrown (Range 20/60)'), weapon('Longbow', 'Martial Ranged', '1d8 Piercing', 'Heavy, Two-Handed'),
  armor('Plate Armor', 'Heavy', '18'), armor('Half Plate Armor', 'Medium', '15 + Dex modifier (max 2)'), armor('Scale Mail', 'Medium', '14 + Dex modifier (max 2)'), armor('Chain Mail', 'Heavy', '16'),
];
const BY = new Map(ENTRIES.map((e) => [e.id, e]));
const get = (id) => BY.get(id);
// Strength 16, Dexterity 14, Constitution 12, level 5; every item equipped and attuned unless told otherwise
function hero(...items) {
  const ch = C.newChar('Hero');
  Object.assign(ch.base, { Strength: 16, Dexterity: 14, Constitution: 12 });
  ch.levels = Array(5).fill({ c: 'none', hp: 6 });
  ch.items = items.map((x) => ({ qty: 1, eq: true, att: true, bonus: 0, ...(typeof x === 'string' ? { id: x } : x) }));
  return ch;
}
const sheet = (...items) => C.derive(hero(...items), get);

test('worn items change Armor Class, saves and checks', () => {
  const none = sheet();
  assert.deepEqual([none.ac, none.saves.Wisdom.bonus, none.init], [12, 0, 2]);
  const d = sheet('Cloak', 'Luckstone', 'Eyes');
  assert.deepEqual([d.ac, d.acNote, d.saves.Wisdom.bonus], [13, 'Unarmored, items +1', 2]);
  assert.deepEqual([d.checks.Strength, d.skills.Deception.bonus, d.skills.Arcana.bonus, d.init, d.passive], [4, 6, 1, 3, 11]);
});

test('an item counts only when equipped, and attuned if it needs that', () => {
  assert.equal(sheet({ id: 'Cloak', eq: false }).ac, 12);
  assert.equal(sheet({ id: 'Cloak', att: false }).ac, 12);
  assert.equal(sheet({ id: 'Eyes', att: false }).skills.Deception.bonus, 5);
  assert.equal(sheet('Cloak', 'Cloak').ac, 13, 'two of the same');
  assert.equal(sheet('Cloak', 'Band').ac, 13, 'a kind nobody chose');
});

test('scores', () => {
  const d = sheet('Gauntlets', 'Dwarf Belt');
  assert.deepEqual([d.scores.Strength, d.ownScores.Strength, d.scores.Constitution, d.mods.Constitution], [19, 16, 14, 2]);
  assert.equal(d.hpMax, sheet().hpMax + 5);
  const strong = hero('Gauntlets');
  strong.base.Strength = 20;
  assert.equal(C.derive(strong, get).scores.Strength, 20, 'no lower than one’s own');
  assert.equal(sheet('Dwarf Belt', 'Amulet').scores.Constitution, 19, 'a set score doesn’t grow');
});

test('Hit Points follow when an item comes off', () => {
  const ch = hero('Amulet');
  ch.hp.cur = C.derive(ch, get).hpMax;
  ch.items[0].eq = false;
  assert.equal(C.capHp(ch, get).hp.cur, sheet().hpMax);
  ch.hp.cur = null; // full
  assert.equal(C.capHp(ch, get).hp.cur, null);
});

test('one item, several kinds', () => {
  assert.deepEqual(I.itemKinds(get('Giant Belt')).map((k) => [k.name, k.note]), [['hill', 'Strength 21'], ['frost or stone', 'Strength 23']]);
  assert.equal(sheet({ id: 'Giant Belt', kind: 'frost or stone' }).scores.Strength, 23);
  assert.equal(sheet({ id: 'Ioun Stone', kind: 'Agility' }).scores.Dexterity, 16);
  assert.equal(sheet({ id: 'Ioun Stone', kind: 'Agility' }, { id: 'Ioun Stone', kind: 'Protection' }).ac, 14);
  const d = sheet({ id: 'Band', kind: 'Unmatched Band' }); // includes the Rare property
  assert.deepEqual([d.ac, d.saves.Wisdom.bonus], [13, 1]);
  assert.equal(sheet({ id: 'Band', kind: 'Greater Band' }).saves.Wisdom.bonus, 0);
});

test('magic armor and Shields', () => {
  const plate = 'equipment/armor/plate-armor';
  assert.equal(sheet('Dwarven Plate').ac, 12, 'not chosen yet');
  assert.equal(sheet({ id: 'Dwarven Plate', base: plate }).ac, 20);
  assert.equal(sheet({ id: 'Dwarven Plate', base: 'equipment/armor/half-plate-armor' }).ac, 19);
  assert.equal(sheet('Dragon Mail').ac, 17, 'only one armor it can be');
  assert.equal(sheet({ id: 'Dragon Mail', att: false }).ac, 16, 'still armor');
  assert.equal(sheet({ id: 'Plus Armor', base: plate, bonus: 2 }).ac, 20);
  assert.ok(!I.armorBases(get('Plus Armor')).includes('equipment/armor/hide-armor'));
  assert.equal(sheet('Repulsion Shield').ac, 15);
  assert.equal(sheet({ id: 'Repulsion Shield', bonus: 1 }).ac, 15, 'typed in as well');
  assert.equal(sheet('Bracers').ac, 14);
  assert.equal(sheet('Bracers', 'Repulsion Shield').ac, 15);
  assert.equal(sheet('Bracers', plate).ac, 18);
});

test('bonuses that don’t always apply are left out', () => {
  for (const id of ['Arrow Shield', 'Rod', 'Potion']) assert.deepEqual(I.itemEffects(get(id)), {}, id);
});

test('spell attacks and save DCs', () => {
  assert.deepEqual(I.itemEffects(get('Power Staff')), { ac: 2, saves: 2, attack: 2 });
  assert.deepEqual(I.itemEffects(get('Pact Rod')), { hand: true, dcOf: 'Warlock' });
  const all = I.wornEffects([I.wornItem({ id: 'Pact Rod', eq: true, att: true, bonus: 2 }, get)]);
  assert.deepEqual([all.attack, all.dc, all.dcOf], [2, 0, { Warlock: 2 }]);
});

test('what an item says it does', () => {
  assert.equal(I.effectText(I.itemEffects(get('Power Staff'))), '+2 Armor Class, saving throws and spell attacks');
  assert.equal(I.effectText(I.itemEffects(get('Gauntlets'))), 'Strength 19');
  assert.equal(I.effectText(I.itemEffects(get('Pact Rod')), 1), '+1 spell attacks and Warlock spell save DC');
});

test('charges', () => {
  const one = (max, regain) => [{ name: '', max, regain }];
  assert.deepEqual(['Wand', 'Cap', 'Gem', 'Stealer', 'Cloak'].map((id) => I.itemCharges(get(id))), [one(7, '1d6 + 1'), one(3, 'all'), one(50, null), one('1d8 + 1', null), []]);
  const ch = hero({ id: 'Wand', spent: 5 }, { id: 'Cap', spent: 2 }, { id: 'Gem', spent: 9 }, { id: 'Wand', spent: 1 }, 'Wand', 'Stealer');
  const d = C.derive(ch, get);
  assert.deepEqual(d.items.map((it) => it.charges[0].left), [2, 1, 41, 6, 7, 0]);
  assert.equal(d.items[5].charges[0].roll, '1d8 + 1');
  assert.deepEqual(I.dawn(ch, d.items, () => 0), [['Wand', 2], ['Cap', 2], ['Wand', 1]]);
  assert.deepEqual(ch.items.map((it) => it.spent), [3, 0, 9, 0, undefined, undefined]);
  ch.items[5].max = 4;
  assert.deepEqual(C.derive(ch, get).items[5].charges, [{ name: '', max: 4, roll: '', regain: null, left: 4 }]);
});

test('the Eye and the Hand of Vecna', () => {
  const names = (x) => x.items[0].charges.map((c) => `${c.name} ${c.left}/${c.max}`);
  const none = sheet('Eye and Hand');
  assert.deepEqual([names(none), none.scores.Strength], [[], 16]);
  const eye = sheet({ id: 'Eye and Hand', kind: 'Eye' });
  assert.deepEqual([names(eye), eye.scores.Strength, eye.attuned], [['Eye 8/8'], 16, 1]);
  const hand = sheet({ id: 'Eye and Hand', kind: 'Hand' });
  assert.deepEqual([names(hand), hand.scores.Strength, hand.initNotes], [['Hand 8/8'], 20, []]);
  const ch = hero({ id: 'Eye and Hand', kind: 'Eye and Hand' });
  let d = C.derive(ch, get);
  assert.deepEqual([names(d), d.scores.Strength, d.initNotes, d.attuned], [['Eye 8/8', 'Hand 8/8'], 20, ['Eye and Hand: Advantage'], 2]);
  I.setCharges(ch.items[0], d.items[0].charges[1], 1);
  d = C.derive(ch, get);
  assert.deepEqual(names(d), ['Eye 8/8', 'Hand 1/8']);
  assert.deepEqual(I.dawn(ch, d.items, () => 0), [['Eye and Hand: Hand', 5]]);
  assert.deepEqual(names(C.derive(ch, get)), ['Eye 8/8', 'Hand 6/8']);
});

test('Speeds', () => {
  const d = sheet('Manta Cloak', 'Slippers', 'Orb');
  assert.deepEqual([d.speed, d.speeds], [30, { Swim: { ft: 60, hover: false }, Climb: { ft: 30, hover: false }, Fly: { ft: 60, hover: true } }]);
  const slow = hero('Striding Boots');
  slow.speedMisc = -10;
  assert.equal(C.derive(slow, get).speed, 30);
  slow.speedMisc = 10;
  assert.equal(C.derive(slow, get).speed, 40);
  assert.deepEqual(I.itemEffects(get('Flying Potion')), {});
});

test('magic that is switched on', () => {
  const off = sheet('Speed Boots', 'Wings', 'Slippers');
  assert.deepEqual([off.speed, off.speeds.Fly], [30, undefined]);
  const ch = hero({ id: 'Speed Boots', live: true }, { id: 'Wings', live: true }, 'Slippers');
  ch.exhaustion = 1;
  let d = C.derive(ch, get);
  assert.deepEqual([d.speed, d.speeds.Fly.ft, d.speeds.Climb.ft], [55, 55, 55]);
  d = C.derive(C.longRest(ch, d), get);
  assert.deepEqual([d.speed, d.speeds.Fly], [30, undefined]);
});

test('Advantage and Disadvantage', () => {
  const d = sheet('Elven Cloak', 'Sentinel Shield', 'Eagle Eyes', 'Mantle', 'Demon Suit', 'Dream');
  const notes = (on, from) => I.itemNotes(d.adv, on, from);
  assert.deepEqual(notes('Stealth'), ['Elven Cloak: Advantage']);
  assert.deepEqual(notes('Perception'), ['Sentinel Shield: Advantage', 'Eagle Eyes: Advantage (checks that rely on sight)']);
  assert.deepEqual(notes('save'), ['Mantle: Advantage against spells', 'Demon Suit: Disadvantage against their spells']);
  assert.deepEqual(notes('attack'), ['Demon Suit: Disadvantage against demons']);
  assert.deepEqual(d.initNotes, ['Sentinel Shield: Advantage']);
  assert.equal(d.passive, 15);
  assert.equal(sheet('Eagle Eyes').passive, 10, 'only for sight');
  const axe = sheet({ id: 'Berserker Axe', base: 'equipment/weapon/halberd' }, 'equipment/weapon/longsword');
  assert.deepEqual(axe.attacks.map((w) => I.itemNotes(axe.adv, 'attack', w.at)), [[], ['Berserker Axe: Disadvantage']]);
  assert.deepEqual(I.itemNotes(axe.adv, 'attack'), [], 'a spell is no weapon');
});

test('magic weapons', () => {
  const attack = (...x) => { const [w] = sheet(...x).attacks; return w && [w.hit, ...w.ways.map((y) => `${y.dmg} | ${y.roll}`)]; };
  const sword = 'equipment/weapon/longsword';
  assert.deepEqual(attack('Sun Blade'), [8, '1d8+5 Radiant | 1d8+5', '1d10+5 Radiant | 1d10+5']);
  assert.equal(sheet('Sun Blade').attacks[0].props, 'Versatile (1d10), Finesse');
  assert.deepEqual(attack({ id: 'Sun Blade', att: false }), [6, '1d8+3 Slashing | 1d8+3', '1d10+3 Slashing | 1d10+3'], 'an ordinary Longsword');
  assert.equal(attack('Berserker Axe'), undefined, 'not chosen yet');
  assert.deepEqual(attack('Frost Brand')[1], '1d8+3 Slashing + 1d6 Cold | 1d8+3+1d6');
  assert.deepEqual(attack({ id: 'Flame Tongue', base: sword })[1], '1d8+3 Slashing | 1d8+3');
  assert.deepEqual(attack({ id: 'Flame Tongue', base: sword, live: true })[1], '1d8+3 Slashing + 2d6 Fire | 1d8+3+2d6');
  assert.deepEqual(attack('Striker')[0], 9);
  assert.deepEqual(attack({ id: 'Plus Weapon', base: sword, bonus: 2 })[0], 8);
  assert.deepEqual(attack({ id: 'Thrower', bonus: 1 }), [7, '1d6+4 Slashing | 1d6+4'], 'one weapon fits; typed in as well');
  assert.equal(attack('Arrows'), undefined);
  assert.equal(attack('Helm'), undefined);
  assert.deepEqual(I.itemEffects(get('Helm')), {});
  const kas = sheet('Kas').attacks[0];
  assert.deepEqual([kas.crit, kas.hit, kas.dmg, kas.notes], [19, 9, '1d8+6 Slashing', ['Critical Hit on 19 to 20']]);
  assert.ok(!I.weaponBases(get('Flame Tongue'), get).includes('equipment/weapon/longbow'));
  assert.ok(I.weaponBases(get('Plus Weapon'), get).includes('equipment/weapon/longbow'));
});

test('a robe instead of armor', () => {
  assert.deepEqual([sheet('Archmagi').ac, sheet('Archmagi').acNote], [17, 'Archmagi']);
  assert.equal(sheet('Archmagi', 'equipment/armor/plate-armor').ac, 18);
  assert.deepEqual(I.itemEffects(get('Archmagi')), { base: 15, attack: 2, dc: 2 });
});
