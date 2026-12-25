import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../../site/js/character.js';
import * as P from '../../site/js/play.js';
import * as S from '../../site/js/subclass.js';

// Short made-up features with the wording the class pages use (see scraper/parse.py)
const a = (name) => `<a href="#/e/spell/${name.toLowerCase().replace(/[ /]/g, '-')}">${name}</a>`;
const tr = (cells, tag = 'td') => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
const table = (head, ...rows) => `<table>${tr(head, 'th')}${rows.map((r) => tr(r)).join('')}</table>`;
const feature = (level, name, html) => `<h3><span>Level ${level}: ${name}</span></h3>${html}`;
const spell = (name, level, classes, more = {}) => ({ id: `spell/${name.toLowerCase().replace(/[ /]/g, '-')}`, type: 'spell', name, level, classes, school: 'Evocation', casting_time: 'Action', html: '', ...more });
const klass = (slug, name, ability, features, cols = [], subs = []) => ({
  id: `${slug}/main`, type: 'class', name, subclasses: subs, extras: [],
  table_html: table(['Level', 'Class Features', 'Cantrips', 'Prepared Spells', '1', '2', '3', '4', '5', '6', '7', '8', '9', ...cols.map((c) => c[0])],
    ...Array.from({ length: 20 }, (_, i) => [i + 1, '-', 3, 4, 4, i > 1 ? 3 : '-', i > 3 ? 3 : '-', '-', '-', '-', '-', '-', '-', ...cols.map((c) => c[1])])),
  base_html: table([`Core ${name} Traits`], ['Hit Point Die', 'D8']) + feature(1, 'Spellcasting', `<p>${ability} is your spellcasting ability for your ${name} spells.</p>`) + features,
});
const sub = (id, html) => ({ id, type: 'subclass', name: id.split('/')[1], class: `${id.split('/')[0]}/main`, html });
const THEREAFTER = (c, t) => `<p>When you reach a ${c} level specified in the ${t} Spells table, you thereafter always have the listed spells prepared.</p>`;

const ENTRIES = [
  klass('cleric', 'Cleric', 'Wisdom', feature(10, 'Divine Intervention', "<p>As a Magic action, choose any Cleric spell of level 5 or lower that doesn't require a Reaction to cast. You can't use this feature again until you finish a Long Rest.</p>"), [['Channel Divinity', 2]]),
  klass('druid', 'Druid', 'Wisdom', feature(1, 'Druidic', `<p>While learning this tongue, you also unlocked a gift; you always have the ${a('Speak with Animals')} spell prepared.</p>`)),
  klass('fighter', 'Fighter', 'Intelligence', ''),
  klass('paladin', 'Paladin', 'Charisma', feature(6, 'Aura of Protection', '<p>You and your allies in the aura gain a bonus to saving throws equal to your Charisma modifier (minimum bonus of +1).</p>')),
  klass('warlock', 'Warlock', 'Charisma', feature(11, 'Mystic Arcanum', '<p>Choose one level 6 Warlock spell as this arcanum.</p><p>You can cast your arcanum spell once without expending a spell slot, and you must finish a Long Rest before you can cast it in this way again.</p><p>As shown in the Warlock Features table, you gain another Warlock spell of your choice that can be cast in this way when you reach Warlock levels 13 (level 7 spell) and 15 (level 8 spell).</p>')),
  // the table stands under its own heading
  sub('cleric/light-domain', feature(3, 'Light Spells', THEREAFTER('Cleric', 'Light Domain'))
    + feature(3, 'Warding Flare', '<p>You can use this feature a number of times equal to your Wisdom modifier (minimum of once). You regain all expended uses when you finish a Long Rest.</p>')
    + `<h3><span>Light Domain Spells</span></h3>${table(['Cleric Level', 'Prepared Spells'], ['3', `${a('Faerie Fire')}, ${a('Scorching Ray')}`], ['5', a('Fireball')])}`),
  sub('druid/land', feature(3, 'Land Spells', `<p>Whenever you finish a Long Rest, choose one type of land: arid or polar. Consult the table for your type of land; you have the spells listed for your Druid level and lower prepared.</p><h5><span>Arid Land</span></h5>${table(['Druid Level', 'Circle Spells'], ['3', a('Scorching Ray')])}<h5><span>Polar Land</span></h5>${table(['Druid Level', 'Circle Spells'], ['3', a('Hold Person')])}`)
    + feature(6, 'Natural Recovery', '<p>You can cast one of the level 1+ spells that you have prepared from your Circle Spells feature without expending a spell slot, and you must finish a Long Rest before you do so again.</p>')),
  sub('fighter/envoy', feature(3, 'Envoy', `<p>You can cast the ${a('Alarm')} spell but only as a Ritual. Charisma is your spellcasting ability for it.</p>`)
    + feature(3, 'Superiority', '<p><strong>Superiority Dice.</strong> You have four Superiority Dice, which are d8s. You regain all expended Superiority Dice when you finish a Short or Long Rest.</p><p>You gain an additional Superiority Die when you reach Fighter levels 7 (five dice total) and 15 (six dice total).</p>')
    + feature(3, 'Improved Critical', '<p>Your attack rolls with weapons and Unarmed Strikes can score a Critical Hit on a roll of 19 or 20 on the d20.</p>')
    + feature(3, 'Quick', '<p>When you roll Initiative, you can add your Charisma modifier to the roll.</p>')),
  sub('fighter/psi', feature(3, 'Psionic Power', `<p>It is represented by your Psionic Energy Dice, which fuel powers.</p>${table(['Fighter Level', 'Die Size', 'Number'], ['3', 'D6', '4'], ['5', 'D8', '6'])}<p>You regain one of your expended Psionic Energy Dice when you finish a Short Rest, and you regain all of them when you finish a Long Rest.</p>`)),
  sub('warlock/fey', feature(3, 'Fey Spells', `${THEREAFTER('Warlock', 'Fey')}${table(['Warlock Level', 'Spells'], ['3', a('Misty Step')])}`)
    + feature(3, 'Fey Steps', `<p>You can cast ${a('Misty Step')} without expending a spell slot a number of times equal to your Charisma modifier (minimum of once), and you regain all expended uses when you finish a Long Rest.</p>`)),
  { id: 'feature/warlock/eldritch-invocation/shadows', type: 'feature', name: 'Armor of Shadows', cls: 'warlock/main', extra: 'warlock/eldritch-invocation', level: 0, html: `<p>You can cast ${a('Mage Armor')} on yourself without expending a spell slot.</p>` },
  spell('Faerie Fire', 1, ['Druid']), spell('Scorching Ray', 2, ['Wizard']), spell('Fireball', 3, ['Wizard']), spell('Hold Person', 2, ['Druid']), spell('Alarm', 1, ['Wizard'], { ritual: true }),
  spell('Speak with Animals', 1, ['Druid'], { ritual: true }), spell('Misty Step', 2, ['Warlock']), spell('Mage Armor', 1, ['Wizard']), spell('Eyebite', 6, ['Warlock']), spell('Etherealness', 7, ['Warlock']),
  { id: 'sword', type: 'item', name: 'Sword', item_type: 'Weapon (Martial Melee)', mundane: true, html: '<table><tr><th>Damage</th><td>1d8 Slashing</td></tr></table>' },
];
const BY = new Map(ENTRIES.map((e) => [e.id, e]));
const get = (id) => BY.get(id);
// Wisdom and Charisma 16, the rest 10
function hero(cls, level, subclass) {
  const ch = C.newChar('Hero');
  for (const k of Object.keys(ch.base)) ch.base[k] = 10;
  Object.assign(ch.base, { Wisdom: 16, Charisma: 16 });
  ch.levels = Array.from({ length: level }, () => ({ c: `${cls}/main`, hp: 5 }));
  if (subclass) ch.subs[`${cls}/main`] = `${cls}/${subclass}`;
  return ch;
}
const names = (d) => d.ownSpells.map((s) => s.e.name).sort();
const uses = (d, name) => { const r = d.resources.find((x) => x.name === name); return r && [r.max, r.reset]; };
const own = (d, name) => d.ownSpells.find((s) => s.e.name === name);

test('spells from a subclass table are always prepared at their class level', () => {
  assert.deepEqual(names(C.derive(hero('cleric', 2, 'light-domain'), get)), []);
  assert.deepEqual(names(C.derive(hero('cleric', 3, 'light-domain'), get)), ['Faerie Fire', 'Scorching Ray']);
  const ch = hero('cleric', 5, 'light-domain');
  const d = C.derive(ch, get);
  assert.deepEqual(names(d), ['Faerie Fire', 'Fireball', 'Scorching Ray']);
  assert.deepEqual([own(d, 'Fireball').ability, own(d, 'Fireball').dc], ['Wisdom', 14]);
  assert.ok(P.castOptions(ch, d, own(d, 'Fireball').e, own(d, 'Fireball')).some(([v]) => v === 's3'));
  // added by hand before: shown and counted once
  ch.spells = [{ id: 'spell/fireball', prep: true }];
  assert.equal(C.derive(ch, get).spellCount.prepared, 0);
});

test('a chosen land gives its spells, and Natural Recovery casts one of them for free', () => {
  const ch = hero('druid', 6, 'land');
  assert.deepEqual(names(C.derive(ch, get)), ['Speak with Animals']);
  const g = C.derive(ch, get).opts.find((x) => x.options.some((o) => o.name === 'Polar Land'));
  C.setPick(ch, g, 'Polar Land', true);
  const d = C.derive(ch, get);
  assert.deepEqual(names(d), ['Hold Person', 'Speak with Animals']);
  P.castSpell(ch, d, own(d, 'Hold Person').e, 'f', own(d, 'Hold Person'));
  assert.ok(!P.castOptions(ch, C.derive(ch, get), own(d, 'Hold Person').e, own(d, 'Hold Person')).some(([v]) => v === 'f'));
});

test('a free casting joins the spell the table already gives', () => {
  const d = C.derive(hero('warlock', 3, 'fey'), get);
  assert.deepEqual(names(d), ['Misty Step']);
  assert.deepEqual([own(d, 'Misty Step').free, own(d, 'Misty Step').max, own(d, 'Misty Step').slots], ['long', 3, true]);
});

test('Mystic Arcanum opens a spell at each of its levels; invocations give free spells', () => {
  const ch = hero('warlock', 13);
  ch.extras = ['feature/warlock/eldritch-invocation/shadows'];
  const picks = C.derive(ch, get).opts.filter((g) => g.kind === 'spell');
  assert.deepEqual(picks.map((g) => [g.min, g.at[0]]), [[6, 11], [7, 13]]);
  C.setPick(ch, picks[1], 'spell/etherealness', true);
  const d = C.derive(ch, get);
  assert.deepEqual([own(d, 'Etherealness').free, own(d, 'Etherealness').max], ['long', 1]);
  assert.deepEqual(P.castOptions(ch, d, own(d, 'Mage Armor').e, own(d, 'Mage Armor')).map(([v]) => v), ['f']);
  C.levelDown(ch, get);
  assert.equal(own(C.derive(ch, get), 'Etherealness'), undefined);
});

test('ritual only, any spell of a list', () => {
  const ch = hero('fighter', 3, 'envoy');
  const d = C.derive(ch, get);
  assert.equal(own(d, 'Alarm').ability, 'Charisma');
  assert.deepEqual(P.castOptions(ch, d, own(d, 'Alarm').e, own(d, 'Alarm')).map(([v]) => v), ['r']);
  const [any] = C.derive(hero('cleric', 10), get).anySpells;
  assert.deepEqual([any.lo, any.hi, any.max, any.lists], [1, 5, 1, ['Cleric']]);
});

test('limited uses and dice pools', () => {
  assert.deepEqual(uses(C.derive(hero('cleric', 3, 'light-domain'), get), 'Warding Flare'), [3, 'long']);
  assert.deepEqual([3, 7, 15].map((n) => uses(C.derive(hero('fighter', n, 'envoy'), get), 'Superiority Dice') || uses(C.derive(hero('fighter', n, 'envoy'), get), 'Superiority')), [[4, 'short'], [5, 'short'], [6, 'short']]);
  assert.deepEqual([3, 5].map((n) => uses(C.derive(hero('fighter', n, 'psi'), get), 'Psionic Energy Dice')), [[4, 'long+1'], [6, 'long+1']]);
});

test('bonuses that always apply', () => {
  const pal = (n) => C.derive(hero('paladin', n), get).saves.Dexterity.bonus;
  assert.deepEqual([pal(5), pal(6)], [0, 3]);
  const ch = hero('fighter', 3, 'envoy');
  ch.items = [{ id: 'sword', qty: 1, eq: true, bonus: 0 }];
  const d = C.derive(ch, get);
  assert.deepEqual([d.init, d.attacks[0].crit], [3, 19]);
});

test("an armor model's weapon, and only its own paragraphs", () => {
  const html = '<p><strong>Thunder Pulse.</strong> The pulse counts as a Simple Melee weapon and deals 1d8 Thunder damage on a hit.</p>';
  assert.deepEqual(S.modelWeapon(html, ''), { name: 'Thunder Pulse', ranged: false, props: '', type: 'Thunder', dice: '1d8', bonus: 0 });
  assert.equal(S.modelWeapon(html, '<p>The damage die of your Thunder Pulse increases to 1d10 Thunder damage.</p>').dice, '1d10');
  const f = { name: 'Perfected', html: '<p>All.</p><p><strong>Guardian.</strong> Pull.</p><p>Thrice.</p><p><strong>Infiltrator.</strong> Glow.</p>' };
  assert.equal(S.withoutOptions(f, ['Guardian']).html, '<p>All.</p><p><strong>Infiltrator.</strong> Glow.</p>');
});
