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
  assert.deepEqual(R.weaponOf(rapier), { dice: '1d8', type: 'Piercing', props: 'Finesse', finesse: true, ranged: false });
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
