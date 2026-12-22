import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../../site/js/rules.js';
import * as C from '../../site/js/character.js';
import { featureEntries } from '../../site/js/features.js';

// Sanitized HTML shaped like the wiki's pages (see scraper/parse.py: parse_class_main, parse_generic).
const tr = (cells, tag = 'td') => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const levelRows = (fn) => Array.from({ length: 20 }, (_, i) => tr(fn(i + 1))).join('');
const pb = (l) => `+${R.profBonus(l)}`;
const core = (name, rows) => `<table>${tr([`Core ${name} Traits`], 'th')}${rows.map(([k, v]) => tr([`<strong>${k}</strong>`, v])).join('')}</table>`;

const FIGHTER_FEATS = { 1: 'Fighting Style, Second Wind, Weapon Mastery', 2: 'Action Surge (One Use), Tactical Mind', 3: 'Fighter Subclass',
  4: 'Ability Score Improvement', 6: 'Ability Score Improvement', 17: 'Action Surge (Two Uses), Indomitable (Three Uses)', 19: 'Epic Boon' };
const fighter = {
  id: 'fighter/main', type: 'class', name: 'Fighter', source: "Player's Handbook", subclasses: ['fighter/champion', 'fighter/eldritch-knight'], extras: [],
  table_html: `<table>${tr(['Level', 'Proficiency Bonus', 'Class Features', 'Second Wind', 'Weapon Mastery'], 'th')}${levelRows((l) => [l, pb(l), FIGHTER_FEATS[l] || 'Subclass Feature', l < 4 ? 2 : l < 10 ? 3 : 4, 3])}</table>`,
  base_html: core('Fighter', [['Primary Ability', 'Strength or Dexterity'], ['Hit Point Die', 'D10 per Fighter level'],
    ['Saving Throw Proficiencies', 'Strength and Constitution'], ['Skill Proficiencies', 'Choose 2: Acrobatics, Animal Handling, Athletics, History, Insight, Intimidation, Persuasion, Perception, or Survival'],
    ['Weapon Proficiencies', 'Simple and Martial weapons'], ['Armor Training', 'Light, Medium and Heavy armor and Shields']])
    + '<h1><span>Becoming a Fighter</span></h1><h2><span>As a Multiclass Fighter</span></h2><ul><li>Gain the following traits from the Core Fighter Traits table: Hit Point Die, proficiency with Martial weapons.</li><li>Gain level 1 features.</li></ul>'
    + '<h1><span>Fighter Class Features</span></h1><h3><span>Level 1: Second Wind <a></a></span></h3><p>Regain Hit Points.</p>'
    + '<h3><span>Level 2: Action Surge <a></a></span></h3><p>Once you use this feature, you can\'t do so again until you finish a Short or Long Rest.</p>'
    + '<h3><span>Level 3: Fighter Subclass</span></h3><p>Choose one.</p><h5><span>Fighter Subclasses</span></h5><table><tr><th>Name</th></tr></table>'
    + '<h3><span>Level 4: Ability Score Improvement</span></h3><p>You gain the Ability Score Improvement feat.</p>',
};
const ek = {
  id: 'fighter/eldritch-knight', type: 'subclass', name: 'Eldritch Knight', class: 'fighter/main', source: "Player's Handbook",
  html: '<h3><span>Level 3: Spellcasting</span></h3><p>Intelligence is your spellcasting ability for your Wizard spells.</p>'
    + `<table>${tr(['Fighter Level', 'Prepared Spells', '1st', '2nd', '3rd', '4th'], 'th')}${Array.from({ length: 18 }, (_, i) => tr([i + 3, 3, ...R.slotsFor(Math.ceil((i + 3) / 3)).slice(0, 4).map((n) => n || '-')])).join('')}</table>`
    + '<h3><span>Level 7: War Magic</span></h3><p>Cast and attack.</p>',
};
const champion = { id: 'fighter/champion', type: 'subclass', name: 'Champion', class: 'fighter/main', source: "Player's Handbook", html: '<h3><span>Level 3: Improved Critical</span></h3><p>19-20.</p>' };
const wizard = {
  id: 'wizard/main', type: 'class', name: 'Wizard', source: "Player's Handbook", subclasses: [], extras: [],
  table_html: `<table>${tr(['Level', 'Proficiency Bonus', 'Features', 'Cantrips', 'Prepared Spells', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'], 'th')}${levelRows((l) => {
    const s = R.slotsFor(l);
    return [l, pb(l), l === 1 ? 'Spellcasting , Ritual Adept' : 'Scholar', 3, 3 + l, ...s.map((n) => n || '-')];
  })}</table>`,
  base_html: core('Wizard', [['Primary Ability', 'Intelligence'], ['Hit Point Die', 'D6 per Wizard level'], ['Saving Throw Proficiencies', 'Intelligence and Wisdom'],
    ['Skill Proficiencies', 'Choose 2: Arcana, History, Insight, Investigation, Medicine, Nature, or Religion']])
    + '<h3><span>Level 1: Spellcasting</span></h3><p>Intelligence is your spellcasting ability for your Wizard spells.</p>',
};
const paladinRows = (l) => [l, R.slotsFor(Math.ceil(l / 2)).slice(0, 5).map((n) => n || '-')].flat();
const paladin = {
  id: 'paladin/main', type: 'class', name: 'Paladin', source: "Player's Handbook", subclasses: [], extras: [],
  table_html: `<table>${tr(['Level', 'Proficiency Bonus', 'Class Features'], 'th')}${levelRows((l) => [l, pb(l), l === 1 ? 'Lay On Hands, Spellcasting' : 'Subclass Feature'])}</table>`
    + `<table>${tr(['Level', '1st', '2nd', '3rd', '4th', '5th'], 'th')}${levelRows(paladinRows)}</table>`,
  base_html: core('Paladin', [['Primary Ability', 'Strength and Charisma'], ['Hit Point Die', 'D10 per Paladin level'], ['Saving Throw Proficiencies', 'Wisdom and Charisma']])
    + '<h3><span>Level 1: Lay On Hands</span></h3><p>Pool of healing.</p>',
};
const warlock = {
  id: 'warlock/main', type: 'class', name: 'Warlock', source: "Player's Handbook", subclasses: [], extras: ['warlock/eldritch-invocation'],
  table_html: `<table>${tr(['Level', 'Proficiency Bonus', 'Class Features'], 'th')}${levelRows((l) => [l, pb(l), 'Pact Magic'])}</table>`
    + `<table>${tr(['Level', 'Eldritch Invocations', 'Cantrips', 'Prepared Spells', 'Spell Slots', 'Slot Level'], 'th')}${levelRows((l) => [l, 1, 2, 2, R.pactFor(l).n, R.pactFor(l).lvl])}</table>`,
  base_html: core('Warlock', [['Primary Ability', 'Charisma'], ['Hit Point Die', 'D8 per Warlock level']]),
};
const invocations = {
  id: 'warlock/eldritch-invocation', type: 'rule', name: 'Eldritch Invocations', group: 'Warlock', source: "Player's Handbook",
  html: '<div><div>Table of Contents</div></div><h3><span>Agonizing Blast</span></h3><p>\n<em>Prerequisite: Level 2+ Warlock</em></p><p>Add Charisma.</p>'
    + '<h3><span>Armor of Shadows</span></h3><p>Source: Homebrew Book</p><p>Mage Armor.</p>',
};
const tough = { id: 'feat/tough', type: 'feat', name: 'Tough', category: 'Origin',
  html: '<p>Your Hit Point maximum increases by an amount equal to twice your character level when you gain this feat. Whenever you gain a character level thereafter, your Hit Point maximum increases by an additional 2 Hit Points.</p>' };
const asiFeat = { id: 'feat/ability-score-improvement', type: 'feat', name: 'Ability Score Improvement', category: 'General',
  html: "<p><em>Prerequisite: Level 4+</em></p><p>Increase one ability score of your choice by 2, or increase two ability scores of your choice by 1. This feat can't increase an ability score above 20.</p><p><strong>Repeatable.</strong> You can take this feat more than once.</p>" };
const gwm = { id: 'feat/great-weapon-master', type: 'feat', name: 'Great Weapon Master', category: 'General',
  html: '<p><em>Prerequisite: Level 4+, Strength 13+</em></p><p><strong>Ability Score Increase.</strong> Increase your Strength score by 1, to a maximum of 20.</p>' };
const resilient = { id: 'feat/resilient', type: 'feat', name: 'Resilient', category: 'General',
  html: '<p><em>Prerequisite: Level 4+</em></p><p><strong>Ability Score Increase.</strong> Choose one ability in which you lack saving throw proficiency. Increase the chosen ability score by 1, to a maximum of 20.</p><p><strong>Saving Throw Proficiency.</strong> You gain saving throw proficiency with the chosen ability.</p>' };
const boon = { id: 'feat/boon-of-fortitude', type: 'feat', name: 'Boon of Fortitude', category: 'Epic Boon',
  html: '<p><em>Prerequisite: Level 19+</em></p><p><strong>Ability Score Increase.</strong> Increase one ability score of your choice by 1, to a maximum of 30.</p><p><strong>Fortified Health.</strong> Your Hit Point maximum increases by 40.</p>' };
const acolyte = { id: 'background/acolyte', type: 'background', name: 'Acolyte',
  html: '<p>Temple.</p><p><strong>Ability Scores:</strong> Intelligence, Wisdom, Charisma<br/>\n<strong>Feat:</strong> <a href="#/e/feat/tough">Tough</a><br/>\n<strong>Skill Proficiencies:</strong> Insight and Religion<br/>\n<strong>Tool Proficiency:</strong> Calligrapher\'s Supplies<br/>\n<strong>Equipment:</strong> 50 GP</p>' };
const dwarf = { id: 'species/dwarf', type: 'species', name: 'Dwarf',
  html: '<h3><span>Dwarf Traits</span></h3><p><strong>Creature Type:</strong> Humanoid<br/>\n<strong>Size:</strong> Medium (about 4-5 feet tall)<br/>\n<strong>Speed:</strong> 30 feet</p><p><strong><a href="#/e/glossary/darkvision">Darkvision</a>.</strong> 120 feet.</p><p><strong>Dwarven Toughness.</strong> Your Hit Point maximum increases by 1, and it increases by 1 again whenever you gain a level.</p>' };
const chain = { id: 'equipment/armor/chain-mail', type: 'item', name: 'Chain Mail', item_type: 'Armor (Heavy)', html: '<table><tr><th>Armor Class (AC)</th><td>16</td></tr></table>' };
const halfplate = { id: 'equipment/armor/half-plate', type: 'item', name: 'Half Plate Armor', item_type: 'Armor (Medium)', html: '<table><tr><th>Armor Class (AC)</th><td>15 + Dex modifier (max 2)</td></tr></table>' };
const shield = { id: 'equipment/armor/shield', type: 'item', name: 'Shield', item_type: 'Armor (Shield)', html: '<table><tr><th>Armor Class (AC)</th><td>+2</td></tr></table>' };
const rapier = { id: 'equipment/weapon/rapier', type: 'item', name: 'Rapier', item_type: 'Weapon (Martial Melee)',
  html: '<table><tr><th>Damage</th><td>1d8 Piercing</td></tr><tr><th>Properties</th><td><a href="#/e/weapon-property/finesse">Finesse</a></td></tr></table>' };

const ENTRIES = [fighter, ek, champion, wizard, paladin, warlock, invocations, tough, asiFeat, gwm, resilient, boon, acolyte, dwarf, chain, halfplate, shield, rapier];
const BY = new Map(ENTRIES.map((e) => [e.id, e]));
const get = (id) => BY.get(id);

test('plain text and tables', () => {
  assert.equal(R.plain('<a>Spellcasting</a> , <a>Ritual Adept</a>'), 'Spellcasting, Ritual Adept');
  assert.equal(R.plain('Devil&#8217;s Sight &amp; more'), 'Devil\u2019s Sight & more');
  assert.deepEqual(R.tables('<table><tr><th>A</th></tr><tr><td><b>1</b></td></tr></table>'), [[['A'], ['1']]]);
});

test('class info from the core traits and level tables', () => {
  const f = R.classInfo(fighter);
  assert.deepEqual(f.primary, { list: ['Strength', 'Dexterity'], mode: 'or', text: 'Strength or Dexterity' });
  assert.equal(f.hitDie, 10);
  assert.deepEqual(f.saves, ['Strength', 'Constitution']);
  assert.equal(f.skills.n, 2);
  assert.ok(f.skills.from.includes('Animal Handling') && !f.skills.from.includes('Arcana'));
  assert.equal(f.subclassLevel, 3);
  assert.equal(f.caster, null);
  assert.match(f.multiclass, /^Gain the following traits.*Martial weapons\.$/);
  assert.deepEqual(f.features.map((x) => [x.level, x.key]), [[1, 'second-wind'], [2, 'action-surge'], [3, 'fighter-subclass'], [4, 'ability-score-improvement']]);
  assert.deepEqual(R.featuresAt(f.rows, 2), ['Action Surge (One Use)', 'Tactical Mind']);
  assert.deepEqual(R.classInfo(paladin).primary.mode, 'and');
  assert.equal(R.classInfo(wizard).caster, 'full');
  assert.equal(R.classInfo(paladin).caster, 'half');
  assert.equal(R.classInfo(warlock).caster, 'pact');
  assert.equal(R.subclassInfo(ek).caster, 'third');
  assert.deepEqual(R.featuresAt(R.classInfo(wizard).rows, 1), ['Spellcasting', 'Ritual Adept']);
});

test('spell slots: single class uses its table, multiclass combines caster levels', () => {
  const info = (c, level, sub) => ({ caster: R.classInfo(c).caster, level, row: R.classInfo(c).rows[level], subCaster: sub && R.subclassInfo(sub).caster, subRow: sub && R.subclassInfo(sub).rows[level] });
  assert.deepEqual(R.spellSlots([info(wizard, 5)]), R.slotsFor(5));
  assert.deepEqual(R.spellSlots([info(paladin, 5)]).slice(0, 3), [4, 2, 0]);
  assert.deepEqual(R.spellSlots([info(fighter, 7, ek)]).slice(0, 3), [4, 2, 0]);
  // Wizard 3 + Paladin 3 (round up: 2) = caster level 5
  assert.deepEqual(R.spellSlots([info(wizard, 3), info(paladin, 3)]), R.slotsFor(5));
  // Wizard 2 + Eldritch Knight 5 (round down: 1) = 3
  assert.deepEqual(R.spellSlots([info(wizard, 2), info(fighter, 5, ek)]), R.slotsFor(3));
  // Pact Magic doesn't add slots
  assert.deepEqual(R.spellSlots([info(warlock, 5)]), Array(9).fill(0));
  assert.deepEqual(R.pactFor(11), { n: 3, lvl: 5 });
});

test('multiclass prerequisites', () => {
  const scores = { Strength: 14, Dexterity: 10, Constitution: 12, Intelligence: 12, Wisdom: 10, Charisma: 15 };
  const held = [{ name: 'Fighter', primary: R.classInfo(fighter).primary }];
  assert.deepEqual(R.multiclassProblems(held, { name: 'Paladin', primary: R.classInfo(paladin).primary }, scores), []);
  assert.deepEqual(R.multiclassProblems(held, { name: 'Wizard', primary: R.classInfo(wizard).primary }, scores), ['Wizard needs Intelligence 13+']);
  assert.deepEqual(R.multiclassProblems(held, { name: 'Paladin', primary: R.classInfo(paladin).primary }, { ...scores, Strength: 12 }),
    ['Fighter needs Strength or Dexterity 13+', 'Paladin needs Strength and Charisma 13+']);
});

test('feat, background and species parsing', () => {
  assert.deepEqual(R.featInfo(asiFeat).asi, { mode: 'asi', from: R.ABILITIES, max: 20 });
  assert.equal(R.featInfo(asiFeat).repeatable, true);
  assert.deepEqual(R.featInfo(gwm).asi, { mode: 'pick', from: ['Strength'], amount: 1, max: 20 });
  assert.deepEqual(R.featInfo(gwm).abilities, { list: ['Strength'], mode: 'or', min: 13 });
  assert.equal(R.featInfo(gwm).level, 4);
  assert.deepEqual(R.featInfo(resilient).asi.from, R.ABILITIES);
  assert.equal(R.featInfo(resilient).saveProf, true);
  assert.equal(R.featInfo(boon).asi.max, 30);
  assert.equal(R.featInfo(tough).asi, null);
  assert.deepEqual(R.featProblems(R.featInfo(gwm), 4, { Strength: 12 }), ['needs Strength 13+']);
  assert.deepEqual(R.featProblems(R.featInfo(gwm), 3, { Strength: 13 }), ['needs level 4']);
  const bg = R.backgroundInfo(acolyte);
  assert.deepEqual(bg.abilities, ['Intelligence', 'Wisdom', 'Charisma']);
  assert.equal(bg.feat, 'feat/tough');
  assert.deepEqual(bg.skills, ['Insight', 'Religion']);
  assert.equal(bg.tool, "Calligrapher's Supplies");
  const sp = R.speciesInfo(dwarf);
  assert.equal(sp.speed, 30);
  assert.deepEqual(sp.traits.map((t) => t.name), ['Darkvision', 'Dwarven Toughness']);
});

test('background fields in the wiki\'s other layouts', () => {
  const b = R.backgroundInfo({ html: '<p><strong>Ability Score:</strong> Dexterity, Intelligence, Charisma</p><p>Feat: <a href="#/e/feat/mark-of-shadow">Mark of Shadow</a></p>'
    + '<p><strong>Skill Proficiencies</strong>: Insight and Investigation<br/><strong>Tool Proficiencies:</strong> Disguise Kit</p>' });
  assert.deepEqual([b.abilities.length, b.feat, b.skills, b.tool], [3, 'feat/mark-of-shadow', ['Insight', 'Investigation'], 'Disguise Kit']);
  const piercer = R.featInfo({ html: '<p><strong>Ability Score Increase.</strong> Increase your Strength or Dexterity by 1, to a maximum of 20.</p>' });
  assert.deepEqual(piercer.asi.from, ['Strength', 'Dexterity']);
});

test('hit point bonuses and armor from text', () => {
  assert.equal(R.hpBonus(tough.html, { total: 5 }), 10);
  assert.equal(R.hpBonus(dwarf.html, { total: 5, gained: 1 }), 5);
  assert.equal(R.hpBonus('Your Hit Point maximum increases by 3, and it increases by 1 whenever you gain another Sorcerer level.', { total: 9, classLevel: 6, gained: 3 }), 6);
  assert.equal(R.hpBonus(boon.html, { total: 20 }), 40);
  assert.equal(R.hpBonus('<p>Nothing here.</p>', { total: 3 }), 0);
  assert.deepEqual(R.unarmoredDefense("While you aren't wearing any armor, your base Armor Class equals 10 plus your Dexterity and Constitution modifiers."), ['Dexterity', 'Constitution']);
  assert.deepEqual(R.armorOf(halfplate), { base: 15, dex: true, maxDex: 2 });
  assert.deepEqual(R.armorOf(shield), { shield: 2 });
  assert.deepEqual(R.armorOf({ item_type: 'Armor (Shield)', html: '<p>Magic.</p>' }), { shield: 2 });
  assert.equal(R.nameBonus('+2 Shield'), 2);
  assert.deepEqual(R.weaponOf(rapier), { dice: '1d8', type: 'Piercing', mastery: '', props: 'Finesse', finesse: true, ranged: false });
});

test('feature entries for search and links', () => {
  const f = featureEntries(ENTRIES, new Set(["Player's Handbook"]));
  const ids = f.map((e) => e.id);
  assert.ok(ids.includes('feature/fighter/second-wind'));
  assert.ok(ids.includes('feature/fighter/eldritch-knight/war-magic'));
  const ib = f.find((e) => e.id === 'feature/warlock/eldritch-invocation/agonizing-blast');
  assert.equal(ib.level, 2);
  assert.equal(ib.category, 'Eldritch Invocations');
  assert.equal(ib.href, '#/class/warlock/eldritch-invocation/agonizing-blast');
  // an unknown "Source:" line falls back to the page's source, so the source filter still has a toggle for it
  assert.equal(f.find((e) => e.name === 'Armor of Shadows').source, "Player's Handbook");
  const mm = featureEntries([{ id: 'sorcerer/main', type: 'class', name: 'Sorcerer', base_html: '', subclasses: [], extras: ['sorcerer/metamagic'] },
    { id: 'sorcerer/metamagic', type: 'rule', name: 'Metamagic Options', html: '<h2><span>Metamagic Options</span></h2><p>Pick.</p><h3><span>Careful Spell</span></h3><p>a</p><h3><span>Quickened Spell</span></h3><p>b</p>' }]);
  assert.deepEqual(mm.map((e) => e.id), ['feature/sorcerer/metamagic/careful-spell', 'feature/sorcerer/metamagic/quickened-spell']);
  const sw = f.find((e) => e.id === 'feature/fighter/second-wind');
  assert.deepEqual([sw.level, sw.classes, sw.href], [1, ['Fighter'], '#/class/fighter/base/second-wind']);
});

function build() {
  const ch = C.newChar('Test');
  ch.base = { Strength: 15, Dexterity: 14, Constitution: 13, Intelligence: 12, Wisdom: 10, Charisma: 8 };
  ch.species = 'species/dwarf';
  ch.background = 'background/acolyte';
  ch.bgAsi = { Wisdom: 2, Intelligence: 1 };
  ch.feats.push({ id: 'feat/tough', lvl: 0, src: 'Background', asi: {} });
  C.levelUp(ch, C.derive(ch, get), 'fighter/main', { skills: ['Athletics', 'Perception'] }, get);
  return ch;
}

test('level 1: maximum Hit Die, Constitution, Tough and Dwarven Toughness', () => {
  const ch = build();
  const d = C.derive(ch, get);
  assert.equal(d.total, 1);
  assert.deepEqual(d.pending, [{ lvl: 1, cls: 'Fighter', classLevel: 1, kinds: ['Fighting Style'] }]);
  assert.deepEqual(d.subPending, []);
  assert.equal(ch.levels[0].hp, 10);
  // 10 + 1 (Con 13) + 2 Tough + 1 Dwarf
  assert.equal(d.hpMax, 14);
  assert.equal(d.scores.Wisdom, 12);
  assert.equal(d.scores.Intelligence, 13);
  assert.equal(d.pb, 2);
  assert.equal(d.saves.Strength.bonus, 4);
  assert.equal(d.saves.Wisdom.bonus, 1);
  assert.equal(d.skills.Athletics.bonus, 4); // class pick
  assert.equal(d.skills.Insight.bonus, 3); // background
  assert.equal(d.skills.Stealth.bonus, 2);
  assert.deepEqual(d.resources.map((r) => [r.name, r.max, r.reset]), [['Second Wind', 2, 'long+1']]);
});

test('level up with a rolled die, a feat increase, multiclass and level down', () => {
  const ch = build();
  C.levelUp(ch, C.derive(ch, get), 'fighter/main', { hp: 7 }, get);
  C.levelUp(ch, C.derive(ch, get), 'fighter/main', { hp: 4, sub: 'fighter/eldritch-knight' }, get);
  let d = C.derive(ch, get);
  // 10 + 7 + 4 + 3 × 1 Con + 6 Tough + 3 Dwarf
  assert.equal(d.hpMax, 33);
  assert.deepEqual(d.slots.slice(0, 2), [2, 0]);
  assert.equal(d.casting[0].ability, 'Intelligence');
  assert.deepEqual(d.casting[0].lists, ['Fighter', 'Wizard']);
  assert.deepEqual(d.resources.map((r) => r.name), ['Second Wind', 'Action Surge']);
  assert.equal(d.resources[1].reset, 'short');
  // level 4: ASI +1 Con, +1 Str; Constitution 14 raises every level by 1
  C.levelUp(ch, d, 'fighter/main', { hp: 6, feat: { id: 'feat/ability-score-improvement', asi: { Constitution: 1, Strength: 1 } } }, get);
  d = C.derive(ch, get);
  assert.equal(d.scores.Constitution, 14);
  assert.equal(d.scores.Strength, 16);
  assert.equal(d.hpMax, 10 + 7 + 4 + 6 + 4 * 2 + 8 + 4);
  // multiclass Wizard 1: d6 roll, not maximum; wizard 1 + EK 4 (one third rounded down = 1) = caster level 2
  C.levelUp(ch, d, 'wizard/main', { hp: 3 }, get);
  d = C.derive(ch, get);
  assert.equal(d.total, 5);
  assert.equal(d.pb, 3);
  assert.deepEqual(d.saves.Intelligence.prof, false); // saves come from the first class only
  assert.deepEqual(d.slots.slice(0, 2), [3, 0]);
  assert.deepEqual(d.hitDice.map((h) => [h.die, h.n]), [[10, 4], [6, 1]]);
  // undo: the wizard level, then the feat level
  C.levelDown(ch, get);
  C.levelDown(ch, get);
  d = C.derive(ch, get);
  assert.equal(d.total, 3);
  assert.equal(d.scores.Constitution, 13);
  assert.equal(ch.subs['fighter/main'], 'fighter/eldritch-knight');
  C.levelDown(ch, get);
  assert.equal(ch.subs['fighter/main'], undefined);
});

test('rests, damage, hit dice, armor class and attacks', () => {
  const ch = build();
  C.levelUp(ch, C.derive(ch, get), 'fighter/main', { hp: 6 }, get);
  let d = C.derive(ch, get);
  ch.hp.temp = 5;
  C.damage(ch, d, 8);
  assert.deepEqual([ch.hp.cur, ch.hp.temp], [d.hpMax - 3, 0]);
  ch.used['Second Wind'] = 2;
  ch.used['Action Surge'] = 1;
  C.shortRest(ch, d);
  assert.deepEqual([ch.used['Second Wind'], ch.used['Action Surge']], [1, 0]);
  assert.equal(C.spendHitDie(ch, d, 10, 1), 2);
  d = C.derive(ch, get);
  assert.equal(d.hitDice[0].used, 1);
  C.longRest(ch, d);
  assert.deepEqual([ch.hp.cur, ch.used, ch.hdUsed], [d.hpMax, {}, {}]);
  // armor: Half Plate (Dex 14 -> +2, max 2) + Shield; Chain Mail ignores Dex
  ch.items.push({ id: halfplate.id, eq: true }, { id: shield.id, eq: true }, { id: rapier.id, eq: true, bonus: 1 });
  d = C.derive(ch, get);
  assert.equal(d.ac, 19);
  ch.items[0] = { id: chain.id, eq: true };
  assert.equal(C.derive(ch, get).ac, 18);
  // Rapier: finesse, Str 15 (+2) vs Dex 14 (+2): Strength; +1 magic, +2 proficiency
  assert.deepEqual(C.derive(ch, get).attacks.map((a) => [a.hit, a.dmg]), [[5, '1d8+3 Piercing']]);
});

test('ability increase rules', () => {
  const asi = R.featInfo(asiFeat);
  assert.ok(C.asiValid(asi, { Strength: 2 }));
  assert.ok(C.asiValid(asi, { Strength: 1, Wisdom: 1 }));
  assert.ok(!C.asiValid(asi, { Strength: 1 }));
  assert.ok(!C.asiValid(R.featInfo(gwm), { Dexterity: 1 }));
  assert.ok(C.bgAsiValid(['Intelligence', 'Wisdom', 'Charisma'], { Wisdom: 2, Charisma: 1 }));
  assert.ok(C.bgAsiValid(['Intelligence', 'Wisdom', 'Charisma'], { Wisdom: 1, Charisma: 1, Intelligence: 1 }));
  assert.ok(!C.bgAsiValid(['Intelligence', 'Wisdom', 'Charisma'], { Strength: 2, Charisma: 1 }));
  // background increases stop at 20; feats at their own maximum
  const ch = build();
  ch.base.Wisdom = 19;
  assert.equal(C.derive(ch, get).scores.Wisdom, 20);
  assert.equal(R.pointBuy({ Strength: 15, Dexterity: 14, Constitution: 13, Intelligence: 12, Wisdom: 10, Charisma: 8 }), 27);
  assert.equal(R.pointBuy({ Strength: 16, Dexterity: 8, Constitution: 8, Intelligence: 8, Wisdom: 8, Charisma: 8 }), null);
});

/* ---------- choices ---------- */

const ROGUE_FEATS = { 1: 'Expertise, Sneak Attack, Weapon Mastery', 3: 'Rogue Subclass', 4: 'Ability Score Improvement', 6: 'Expertise', 15: 'Slippery Mind' };
const rogue = {
  id: 'rogue/main', type: 'class', name: 'Rogue', source: "Player's Handbook", subclasses: [], extras: [],
  table_html: `<table>${tr(['Level', 'Proficiency Bonus', 'Class Features'], 'th')}${levelRows((l) => [l, pb(l), ROGUE_FEATS[l] || 'Subclass Feature'])}</table>`,
  base_html: core('Rogue', [['Primary Ability', 'Dexterity'], ['Hit Point Die', 'D8 per Rogue level'], ['Saving Throw Proficiencies', 'Dexterity and Intelligence'],
    ['Skill Proficiencies', 'Choose 4: Acrobatics, Athletics, Deception, Insight, Intimidation, Investigation, Perception, Persuasion, Sleight of Hand, or Stealth.'], ['Tool Proficiencies', "Thieves' Tools"]])
    + "<h2><span>As a Multiclass Rogue</span></h2><ul><li>Gain the following traits: Hit Point Die, proficiency in one skill of your choice from the Rogue's skill list, and training with Light Armor.</li></ul>"
    + '<h3><span>Level 1: Expertise</span></h3><p>You gain Expertise in two of your skill proficiencies of your choice. Sleight of Hand and Stealth are recommended if you have proficiency in them.</p><p>At Rogue Level 6, you gain Expertise in two more of your skill proficiencies of your choice.</p>'
    + '<h3><span>Level 1: Weapon Mastery</span></h3><p>Your training with weapons allows you to use the mastery properties of two kinds of weapons of your choice with which you have proficiency.</p>'
    + '<h3><span>Level 15: Slippery Mind</span></h3><p>You gain proficiency in Wisdom and Charisma saving throws.</p>',
};
const criminal = { id: 'background/criminal', type: 'background', name: 'Criminal',
  html: "<p><strong>Ability Scores:</strong> Dexterity, Constitution, Intelligence<br/><strong>Skill Proficiencies:</strong> Sleight of Hand and Stealth<br/><strong>Tool Proficiency:</strong> Thieves' Tools</p>" };
const human = { id: 'species/human', type: 'species', name: 'Human',
  html: '<h3><span>Human Traits</span></h3>\n<p><strong>Creature Type:</strong> Humanoid<br/>\n<strong>Speed:</strong> 30 feet</p><p><strong>Skillful.</strong> You gain proficiency in one skill of your choice.</p><p><strong>Versatile.</strong> You gain an <a>Origin feat</a> of your choice.</p>' };
const skilled = { id: 'feat/skilled', type: 'feat', name: 'Skilled', category: 'Origin', html: '<p>You gain proficiency in any combination of three skills or tools of your choice.</p>' };
for (const e of [rogue, criminal, human, skilled]) BY.set(e.id, e);

const grantOf = (html) => R.proficiencyGrants(html).skills;
test('proficiency grants from feature text', () => {
  assert.deepEqual(grantOf('<p><strong>Keen Senses.</strong> You have proficiency in the Insight, Perception, or Survival skill.</p>'), [{ kind: 'prof', n: 1, from: ['Insight', 'Perception', 'Survival'] }]);
  assert.deepEqual(grantOf('<p>You gain proficiency in the Insight and Medicine skills and proficiency with the Herbalism Kit.</p>'), [{ kind: 'prof', n: 2, from: ['Insight', 'Medicine'], fixed: true }]);
  assert.deepEqual(grantOf('<p>Choose one of the following skills in which you have proficiency: Arcana, History, or Religion. You have Expertise in the chosen skill.</p>'), [{ kind: 'exp', n: 1, from: ['Arcana', 'History', 'Religion'] }]);
  assert.deepEqual(grantOf('<p>Choose one of the following skills: Arcana or History. If you lack proficiency in the chosen skill, you gain proficiency in it, and if you already have proficiency in it, you gain Expertise in it.</p>'), [{ kind: 'up', n: 1, from: ['Arcana', 'History'] }]);
  const k = grantOf("<p>You gain proficiency with one type of Artisan's Tools of your choice and in two of the following skills of your choice: Arcana, History, Nature, or Religion. You have Expertise in those two skills.</p>");
  assert.deepEqual([k.length, k[0].kind, k[0].n, k[0].from.length], [1, 'both', 2, 4]);
  assert.equal(grantOf(skilled.html)[0].tools, true);
  assert.deepEqual(R.proficiencyGrants('<p>Your discipline grant you proficiency in all saving throws.</p>').saves, R.ABILITIES);
  // no grant: temporary benefits, and text that only mentions proficiency
  assert.deepEqual(grantOf('<p>When you finish a Long Rest, choose a skill in which you have proficiency. You have Expertise in that skill until you finish your next Long Rest.</p>'), []);
  assert.deepEqual(grantOf('<p>If you fail an ability check using a skill or tool with which you have proficiency, you can roll one die.</p>'), []);
  assert.equal(R.speciesInfo(human).type, 'Humanoid');
});

function thief(levels = 1) {
  const ch = C.newChar('Thief');
  ch.background = 'background/criminal';
  ch.species = 'species/human';
  for (let i = 0; i < levels; i++) C.levelUp(ch, null, 'rogue/main', i ? {} : { skills: ['Acrobatics', 'Deception', 'Insight', 'Perception'] }, get);
  return ch;
}
const grant = (ch, key) => C.derive(ch, get).grants.find((g) => g.key === key);

test('Rogue picks Expertise at levels 1 and 6, only in proficient skills', () => {
  const ch = thief(6);
  const [one, six] = ['rogue/main|1|expertise|0', 'rogue/main|6|expertise|0'];
  assert.deepEqual([grant(ch, one).n, grant(ch, six).n, grant(ch, one).done], [2, 2, false]);
  assert.deepEqual(grant(ch, one).options.map((o) => o.name), ['Acrobatics', 'Deception', 'Insight', 'Perception', 'Sleight of Hand', 'Stealth']);
  C.setPick(ch, grant(ch, one), 'Stealth', true);
  C.setPick(ch, grant(ch, one), 'Perception', true);
  C.setPick(ch, grant(ch, one), 'Insight', true); // a third is ignored
  assert.deepEqual(grant(ch, one).sel, ['Stealth', 'Perception']);
  assert.equal(C.derive(ch, get).skills.Stealth.bonus, 6);
  assert.ok(grant(ch, six).options.find((o) => o.name === 'Stealth').why);
  // losing the proficiency reopens the choice and drops the bonus
  C.setPick(ch, grant(ch, 'class'), 'Perception', false);
  const d = C.derive(ch, get);
  assert.deepEqual([d.skills.Perception.prof, d.grants.find((g) => g.key === one).left], [0, 1]);
  // undoing level 6 forgets its picks
  C.setPick(ch, grant(ch, six), 'Insight', true);
  C.levelDown(ch, get);
  assert.deepEqual(Object.keys(ch.picks), [one]);
});

test('skills are bundled by source, and one source blocks another', () => {
  const ch = thief();
  ch.feats.push({ id: 'feat/skilled', lvl: 0, src: 'Species', asi: {} });
  assert.equal(grant(ch, 'class').options.find((o) => o.name === 'Stealth').why, 'Criminal');
  C.setPick(ch, grant(ch, 'species/human|Skillful|0'), 'Arcana', true);
  C.setPick(ch, grant(ch, 'species/human|Skillful|0'), 'History', true); // one-of choices swap
  C.setPick(ch, grant(ch, 'feat0|0'), 'Nature', true);
  C.setPick(ch, grant(ch, 'feat0|0'), 'Lute', true);
  const d = C.derive(ch, get);
  assert.deepEqual(d.sources.map((s) => [s.group, s.name, s.skills, s.tools]), [
    ['Background', 'Criminal', ['Sleight of Hand', 'Stealth'], ["Thieves' Tools"]],
    ['Species', 'Human', ['History'], []],
    ['Class', 'Rogue', ['Acrobatics', 'Deception', 'Insight', 'Perception'], ["Thieves' Tools"]],
    ['Feat', 'Skilled', ['Nature'], ['Lute']], ['Start', 'Every character', [], []]]);
  assert.equal(d.choices.find((c) => c.key === 'feat|species').done, true);
  assert.deepEqual(d.choices.filter((c) => !c.done).map((c) => c.label), ['Weapon Mastery', 'Ability increases', 'Ability scores', 'Starting languages', 'Skilled', 'Expertise']);
});

test('later saves, multiclass skill', () => {
  assert.equal(C.derive(thief(14), get).saves.Wisdom.prof, false);
  assert.equal(C.derive(thief(15), get).saves.Wisdom.prof, true);
  const ch = build();
  C.levelUp(ch, null, 'rogue/main', {}, get);
  assert.equal(grant(ch, 'rogue/main|multi|0').n, 1);
  assert.equal(grant(ch, 'class').n, 2); // still the Fighter's
});

test('characters from before choices existed keep their numbers', () => {
  const ch = thief();
  ch.skills = { Stealth: 2, Perception: 2, Arcana: 1, Nature: 1 };
  delete ch.picks;
  const old = C.normalize(ch);
  const bonuses = (c) => Object.values(C.derive(c, get).skills).map((k) => k.bonus);
  const before = bonuses(old);
  assert.equal(C.adoptHandPicks(old, get), true);
  assert.deepEqual(bonuses(old), before);
  assert.deepEqual(old.picks, { 'species/human|Skillful|0': ['Arcana'], 'rogue/main|1|expertise|0': ['Stealth', 'Perception'] });
  assert.deepEqual(Object.entries(old.skills).filter(([, v]) => v), [['Nature', 1]]); // no grant left for it
  assert.equal(C.adoptHandPicks(old, get), false);
});

const moreOf = (html) => R.proficiencyGrants(html).more;
const ARTISAN = Object.keys(R.TOOLS).filter((x) => R.TOOLS[x] === "Artisan's Tools");
test('tool and language grants from text', () => {
  assert.deepEqual(R.toolGrants('Thieves’ Tools, Tinker’s Tools, and one type of Artisan’s Tools of your choice'), [
    { kind: 'tool', n: 2, from: ["Tinker's Tools", "Thieves' Tools"], fixed: true }, { kind: 'tool', n: 1, from: ARTISAN }]);
  assert.deepEqual(R.toolGrants('Choose 3 Musical Instruments').map((g) => [g.n, g.from.length]), [[3, 10]]);
  assert.deepEqual(R.toolGrants("Choose one type of Artisan's Tools or Musical Instrument").map((g) => [g.n, g.from.length]), [[1, 27]]);
  assert.deepEqual(R.toolGrants('Choose one kind of Gaming Set').map((g) => [g.n, g.from.length]), [[1, 4]]);
  assert.deepEqual(R.toolGrants('Smith’s Tools (as welding tools)'), [{ kind: 'tool', n: 1, from: ["Smith's Tools"], fixed: true }]);
  assert.deepEqual(moreOf("<p>You gain proficiency with three different Artisan's Tools of your choice from the Fast Crafting table.</p><table><tr><th>Tools</th></tr><tr><td>Mason's Tools</td></tr><tr><td>Smith's Tools</td></tr></table>"),
    [{ kind: 'tool', n: 3, from: ["Mason's Tools", "Smith's Tools"] }]);
  assert.deepEqual(moreOf("<p>You know Thieves' Cant and one other language of your choice, which you choose from the language tables.</p>"),
    [{ kind: 'lang', n: 1, from: ["Thieves' Cant"], fixed: true }, { kind: 'lang', n: 1, from: null }]);
  // only mentioned, not granted
  assert.deepEqual(moreOf("<p>You can use Thieves' Tools or another kind of Artisan's Tools with which you have proficiency as a Spellcasting Focus. When you choose languages for this feature, choose from the tables.</p>"), []);
});

const iron = '<p>You gain proficiency in Wisdom saving throws. If you already have this proficiency, you instead gain proficiency in Intelligence or Charisma saving throws (your choice).</p>';
const lore = '<p>You gain proficiency in the Stealth and Nature skills. If you already have one of these proficiencies, you instead gain proficiency in a different skill of your choice from the skills available to Rogues at level 1.</p>';
const tongue = { id: 'feat/tongue', type: 'feat', name: 'Tongue', category: 'Origin', html: '<p>You know Draconic. If you already know Draconic when you select this feat, you instead learn one language of your choice from the language tables.</p>' };
const allSkills = { id: 'feat/all-skills', type: 'feat', name: 'Boon', category: 'Epic Boon', html: '<p>You gain proficiency in all skills.</p>' };
const archer = { id: 'rogue/archer', type: 'subclass', name: 'Archer', html: `<h3>Level 3: Lore</h3>${lore}<h3>Level 9: Iron Mind</h3>${iron}` };
for (const e of [tongue, allSkills, archer]) BY.set(e.id, e);

test('"if you already have it" opens a replacement choice', () => {
  const ch = thief(9);
  ch.subs['rogue/main'] = 'rogue/archer';
  let d = C.derive(ch, get);
  const rep = d.grants.find((g) => g.key === 'rogue/archer|3|lore|0e'); // Criminal already gives Stealth
  assert.deepEqual([rep.n, d.skills.Nature.prof, d.skills.Nature.src], [1, 1, 'Lore']);
  assert.match(rep.hint, /already have Stealth/);
  C.setPick(ch, rep, 'Athletics', true);
  assert.equal(C.derive(ch, get).skills.Athletics.prof, 1);
  assert.equal(d.saves.Wisdom.prof, true);
  assert.equal(grant(ch, 'rogue/archer|9|iron-mind|m0e'), undefined);
  ch.saves = { Wisdom: 1 };
  C.setPick(ch, grant(ch, 'rogue/archer|9|iron-mind|m0e'), 'Charisma', true);
  d = C.derive(ch, get);
  assert.deepEqual([d.saves.Charisma.prof, d.saves.Intelligence.prof], [true, true]); // Intelligence is the Rogue's own
  // languages: only a replacement when the language came first
  ch.feats.push({ id: 'feat/tongue', lvl: 0, src: 'Other', asi: {} });
  assert.deepEqual(C.derive(ch, get).langs.includes('Draconic'), true);
  C.setPick(ch, grant(ch, 'langs'), 'Elvish', true);
  assert.equal(grant(ch, 'feat0|m0e'), undefined);
  assert.equal(grant(ch, 'langs').options.find((o) => o.name === 'Draconic').why, 'Tongue');
  ch.picks.langs = ['Draconic', 'Elvish'];
  C.setPick(ch, grant(ch, 'feat0|m0e'), 'Sylvan', true);
  assert.deepEqual(C.derive(ch, get).langs, ['Common', 'Draconic', 'Elvish', 'Sylvan']);
});

test('a later feature with the same skill leaves an earlier pick valid', () => {
  const ch = thief(19);
  ch.feats.push({ id: 'feat/all-skills', lvl: 19, src: 'Level 19', asi: {} });
  assert.equal(grant(ch, 'class').done, true);
});

const opt = (n, t) => `<p><strong>${n}.</strong> ${t}</p>`;
const order = `<p>You have dedicated yourself to one of the following sacred roles of your choice.</p>${opt('Protector', 'Trained for battle, you gain proficiency with Martial weapons and training with Heavy armor.')}${opt('Thaumaturge', 'You know one extra cantrip from the Cleric spell list. In addition, your mystical connection to the divine gives you a bonus to your Intelligence (Arcana or Religion) checks. The bonus equals your Wisdom modifier (minimum of +1).')}`;
test('choose-one features from text', () => {
  assert.deepEqual(R.featureChoices(order).map((c) => [c.id, c.n, c.options.map((o) => o.name)]), [['pick', 1, ['Protector', 'Thaumaturge']]]);
  assert.deepEqual(R.featureChoices('<p>Choose one of those types: Acid, Cold, or Fire.</p>')[0].options.map((o) => o.name), ['Acid', 'Cold', 'Fire']);
  assert.deepEqual(R.featureChoices('<p>Intelligence, Wisdom, or Charisma is your spellcasting ability for this spell (choose when you select this feat).</p>')[0].options.length, 3);
  // picked in play, not once
  assert.deepEqual(R.featureChoices(`<p>Whenever you activate your Rage, you gain one of the following options of your choice.</p>${opt('Falcon', 'Fly.')}${opt('Lion', 'Roar.')}`), []);
  assert.deepEqual(R.featureChoices('<p>Choose one of the following damage types: Acid or Cold. At the start of each of your turns, you can change the damage type.</p>'), []);
  assert.deepEqual(R.trainingIn(order), { armor: 'Heavy armor', weapons: 'Martial weapons' });
  assert.deepEqual(R.optionEffects(order), { speed: 0, cantrips: { n: 1, list: 'Cleric' }, checks: ['Arcana', 'Religion'] });
});

const elf = { id: 'species/elf', type: 'species', name: 'Elf', html: '<p><strong>Creature Type:</strong> Humanoid<br/><strong>Size:</strong> Medium (5 feet tall) or Small (3 feet tall), chosen when you select this species<br/><strong>Speed:</strong> 30 feet</p>'
  + opt('Elven Lineage', 'Choose a lineage from the Elven Lineages table.') + opt('Trance', 'You sleep less.')
  + `<h5><span>Elven Lineages</span></h5><table>${tr(['Lineage', 'Level 1'], 'th')}${tr(['Wood Elf', 'Your Speed increases to 35 feet.'])}${tr(['Night Elf', 'You have proficiency in the Stealth skill, and in Dim Light or Darkness you can hide.'])}</table>` };
const gnome = { id: 'species/gnome', type: 'species', name: 'Gnome', html: '<p><strong>Speed:</strong> 30 feet</p>' + opt('Gnomish Lineage', 'Choose one of the following options:') + opt('Forest Gnome', 'Illusions.') + opt('Rock Gnome', 'Clocks.') };
BY.set(elf.id, elf);
test('species lineages and size', () => {
  assert.deepEqual(R.speciesInfo(gnome).traits.map((x) => [x.name, x.choices.map((c) => c.options.map((o) => o.name))]), [['Gnomish Lineage', [['Forest Gnome', 'Rock Gnome']]]]);
  const ch = C.newChar();
  ch.species = 'species/elf';
  const o = (key) => C.derive(ch, get).opts.find((g) => g.key === key);
  assert.deepEqual(o('species/elf|size').options.map((x) => x.name), ['Medium', 'Small']);
  C.setPick(ch, o('species/elf|Elven Lineage|pick'), 'Wood Elf', true);
  assert.equal(C.derive(ch, get).speed, 35);
  C.setPick(ch, o('species/elf|Elven Lineage|pick'), 'Night Elf', true);
  const d = C.derive(ch, get);
  assert.deepEqual([d.speed, d.skills.Stealth.prof], [30, 1]);
});

test('lists that grow with the class level', () => {
  const f = [{ key: 'superiority', level: 3, html: '<p>You learn three maneuvers of your choice from the “Maneuver Options” section later.</p><p>You learn two additional maneuvers of your choice when you reach Fighter levels 7, 10, and 15.</p>' }];
  const [l] = R.optionLists(f, `<h3>Maneuver Options</h3>${opt('Ambush', 'Hide.')}${opt('Parry', 'Block.')}`, {});
  assert.deepEqual([2, 3, 6, 7, 10, 20].map(l.known), [0, 3, 3, 5, 7, 9]);
  assert.deepEqual(l.options.map((o) => o.name), ['Ambush', 'Parry']);
});

/* ---------- starting equipment ---------- */

const row = (o) => `<table>${Object.entries(o).map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;
const gear = (name, item_type = 'Adventuring Gear', html = '') => ({ id: `equipment/${name}`, type: 'item', name, item_type, mundane: true, html });
const GEAR = [gear('Chain Mail', 'Armor (Heavy)', row({ 'Armor Class (AC)': '16' })), gear('Shield', 'Armor (Shield)', row({ 'Armor Class (AC)': '+2' })),
  gear('Spear', 'Weapon (Simple Melee)', row({ Damage: '1d6 Piercing', Properties: 'Thrown', Mastery: 'Sap' })),
  gear('Quarterstaff', 'Weapon (Simple Melee)', row({ Damage: '1d6 Bludgeoning', Properties: 'Versatile', Mastery: 'Topple' })),
  gear('Pouch'), gear('Handaxe'), gear('Clothes, Fine'), gear('Case, Map or Scroll'), gear('Oil'), gear('Torch'), gear('Dice', 'Gaming Set'), gear('Playing Cards', 'Gaming Set')];
const guardKits = 'Choose A or B: (A) Spear, Gaming Set (same as above), 2 Pouches, Fine Clothes, Oil (3 flasks), 12 GP; or (B) 50 GP';
const knight = { ...fighter, id: 'knight/main', name: 'Knight', base_html: fighter.base_html.replace('</table>', `${tr(['<strong>Starting Equipment</strong>', 'Choose A, B, or C: (A) Chain Mail, Shield, Spear, and 4 GP; (B) Arcane Focus (Quarterstaff), Spellbook and 11 GP; or (C) 155 GP'])}</table>`) };
const guard = { id: 'background/guard', type: 'background', name: 'Guard',
  html: `<p><strong>Ability Scores:</strong> Strength, Intelligence, Wisdom<br/><strong>Skill Proficiencies:</strong> Athletics and Perception<br/><strong>Tool Proficiency:</strong> Choose one kind of Gaming Set<br/><strong>Equipment:</strong> ${guardKits}</p>` };
const gearGet = (id) => [knight, guard, ...GEAR].find((e) => e.id === id) || get(id);
const kitOf = (ch, slot) => C.derive(ch, gearGet).choices.find((c) => c.key === `kit|${slot}`);
const recruit = () => { const ch = C.newChar('Recruit'); C.setFirstClass(ch, 'knight/main', gearGet); ch.background = 'background/guard'; return ch; };
const names = (ch) => ch.items.map((it) => `${it.qty} ${gearGet(it.id)?.name || it.name}`);

test('starting equipment text', () => {
  const [a, b] = R.startingEquipment(guardKits);
  assert.deepEqual([a.id, a.gp, b.id, b.gp, b.items.length], ['A', 12, 'B', 50, 0]);
  assert.deepEqual(a.items.map((it) => [it.name, it.qty]), [['Spear', 1], ['Gaming Set', 1], ['Pouches', 2], ['Fine Clothes', 1], ['Oil', 3]]);
  assert.deepEqual([a.items[1].same, a.items[1].tools.length], [true, 4]);
  const [monk] = R.startingEquipment("(A) 5 Daggers, Artisan’s Tools or Musical Instrument chosen for the tool proficiency above, Explorer’s Pack and 11 GP; or (B) 50 GP.");
  assert.deepEqual(monk.items.map((it) => it.name), ['Daggers', "Artisan's Tools or Musical Instrument", "Explorer's Pack"]);
  assert.equal(monk.gp, 11);
  assert.deepEqual(['Torches', 'Handaxes', 'Pouches', 'Fine Clothes', 'Map or Scroll Case', 'Spellbook'].map((n) => R.findItem(n, GEAR)?.name), ['Torch', 'Handaxe', 'Pouch', 'Clothes, Fine', 'Case, Map or Scroll', undefined]);
});

test('taking starting equipment, switching and dropping it', () => {
  const ch = recruit();
  ch.items.push({ name: 'Heirloom', qty: 1 });
  ch.coins.gp = 1;
  assert.equal(kitOf(ch, 'class').done, false);
  C.takeKit(ch, kitOf(ch, 'class'), 'A', GEAR);
  assert.deepEqual(names(ch), ['1 Heirloom', '1 Chain Mail', '1 Shield', '1 Spear']);
  assert.equal(ch.coins.gp, 5);
  assert.equal(kitOf(ch, 'class').done, true);
  const d = C.derive(ch, gearGet);
  assert.equal(d.ac, 18); // worn and held right away
  assert.deepEqual(d.attacks.map((a) => a.name), ['Spear']);
  C.takeKit(ch, kitOf(ch, 'class'), 'B', GEAR);
  assert.deepEqual(names(ch), ['1 Heirloom', '1 Quarterstaff', '1 Spellbook']);
  assert.equal(ch.items[1].note, 'Arcane Focus');
  assert.equal(ch.coins.gp, 12);
  C.takeKit(ch, kitOf(ch, 'class'), 'none', GEAR);
  assert.deepEqual([names(ch), ch.coins.gp, kitOf(ch, 'class').done], [['1 Heirloom'], 1, true]);
  C.takeKit(ch, kitOf(ch, 'class'), 'C', GEAR);
  ch.coins.gp = 20; // spent
  C.setFirstClass(ch, 'wizard/main', gearGet);
  assert.deepEqual([names(ch), ch.coins.gp, ch.start], [['1 Heirloom'], 0, {}]);
});

test('a kit with one tool of a kind follows the tool proficiency', () => {
  const ch = recruit();
  C.takeKit(ch, kitOf(ch, 'background'), 'A', GEAR);
  assert.equal(kitOf(ch, 'background').done, false);
  assert.equal(kitOf(ch, 'background').any.from.length, 4);
  C.setKitTool(ch, kitOf(ch, 'background'), 'Dice', GEAR);
  assert.equal(kitOf(ch, 'background').done, true);
  const pick = (name) => { const d = C.derive(ch, gearGet); C.setPick(ch, d.grants.find((g) => g.group === 'Background' && g.kind === 'tool'), name, true); };
  pick('Playing Cards'); // proficient with something else now: asks again
  assert.deepEqual([kitOf(ch, 'background').done, kitOf(ch, 'background').any.from], [false, ['Playing Cards']]);
  C.setKitTool(ch, kitOf(ch, 'background'), 'Playing Cards', GEAR);
  assert.equal(ch.items.filter((it) => it.any).length, 1);
  C.takeKit(ch, kitOf(ch, 'background'), 'B', GEAR);
  assert.deepEqual([ch.items, ch.coins.gp], [[], 50]);
  C.takeKit(ch, kitOf(ch, 'background'), 'A', GEAR); // filled in from the proficiency
  assert.deepEqual([kitOf(ch, 'background').tool, kitOf(ch, 'background').done], ['Playing Cards', true]);
});

test('characters from before starting equipment existed', () => {
  const saved = (o) => { const ch = { ...recruit(), ...o }; delete ch.start; return C.normalize(ch); };
  const geared = saved({ items: [{ name: 'Sword', qty: 1 }] });
  assert.equal(C.adoptGear(geared), true);
  assert.deepEqual([kitOf(geared, 'class').done, kitOf(geared, 'background').done, geared.items.length], [true, true, 1]);
  const empty = saved({});
  C.adoptGear(empty);
  assert.equal(kitOf(empty, 'class').done, false);
  assert.equal(C.adoptGear(empty), false);
});
