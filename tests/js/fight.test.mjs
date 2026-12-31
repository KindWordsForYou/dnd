import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../../site/js/fight.js';
import * as B from '../../site/js/statblock.js';
import * as Forms from '../../site/js/forms.js';
import * as C from '../../site/js/character.js';
import { monsterActions } from '../../site/js/play.js';
import { cleanSend, applySend, sendText } from '../../site/js/send.js';
import { entryOf, blank } from '../../site/js/brew.js';

const die = (n) => () => (n - 1) / 6 + 0.01; // every d6 shows n
const beast = (over = {}) => ({ ...entryOf('bear', { ...blank('monster'), name: 'Bear', ctype: 'Beast', cr: '1/4', ac: 11, hp: 19, speed: '40 ft., Climb 30 ft.', Strength: 17, Dexterity: 12, Constitution: 15, Intelligence: 2, saves: ['Dexterity'], skills: 'Perception +6',
  actions: 'Claw. Melee Attack Roll: +5, reach 5 ft. Hit: 8 (1d10 + 3) Slashing damage.', ...over }) });

test('turn order: companions act right after the one they follow', () => {
  const rows = [{ uid: 1, name: 'Mira', init: 12 }, { uid: 2, name: 'Ogre', init: 15 }, { uid: 3, name: 'Wolf', init: 12, follows: 1 }, { uid: 4, name: 'Abe', init: 12 }, { uid: 5, name: 'Lost', init: 20, follows: 99 }];
  assert.deepEqual(F.ordered(rows).map((r) => r.name), ['Lost', 'Ogre', 'Abe', 'Mira', 'Wolf']);
});

test('limited abilities: spent, rolled and back', () => {
  const html = `<p><strong><em>Breath (Recharge 5–6).</em></strong> x</p><p><strong><em>Resist (3/Day, or 4/Day in Lair).</em></strong> x</p>
    <p><strong>2/Day Each:</strong> Fly, Hold (level 5, or 6 at most)<br/><strong>1/Day:</strong> Wish</p><p>Legendary Action Uses: 3 (4 in Lair). x</p>`;
  const uses = B.limitedUses(html);
  assert.deepEqual(uses.map((u) => [u.name, u.max, u.lair, u.back]), [['Breath', 1, 0, 'recharge'], ['Resist', 3, 4, 'day'], ['Fly', 2, 0, 'day'], ['Hold (level 5, or 6 at most)', 2, 0, 'day'], ['Wish', 1, 0, 'day'], ['Legendary Actions', 3, 4, 'turn']]);
  const [breath, resist] = uses; const legend = uses.at(-1);
  const r = {};
  assert.deepEqual(F.refreshUses(r, uses, die(6)), []); // nothing spent, nothing rolled
  F.setUses(r, breath, 0); F.setUses(r, resist, 1); F.setUses(r, legend, 0);
  assert.deepEqual(F.refreshUses(r, uses, die(4)), [{ name: 'Breath', die: 4, back: false }]);
  assert.deepEqual([breath, resist, legend].map((u) => F.usesLeft(r, u)), [0, 1, 3]);
  assert.equal(F.refreshUses(r, uses, die(5))[0].back, true);
  r.lair = true;
  assert.deepEqual([breath, resist, legend].map((u) => F.usesLeft(r, u)), [1, 2, 4]);
});

test('conditions end on the right turn', () => {
  const rows = [{ uid: 1 }, { uid: 2 }];
  rows[0].ends = { Blinded: F.ending('end', 1, 1), Prone: F.ending('start', 2, 1), Stunned: F.ending('minute', 1, 2) };
  assert.deepEqual(F.tick(rows, 1, 'end'), []); // the end of its next turn, not of this one
  assert.deepEqual(F.tick(rows, 2, 'start').map((x) => x[1]), ['Prone']);
  assert.deepEqual(F.tick(rows, 1, 'end').map((x) => x[1]), ['Blinded']);
  assert.equal(rows[0].ends.Stunned.left, 8);
  F.keepEnds(rows[0], ['Stunned'], [{ uid: 2 }]);
  assert.deepEqual(rows[0].ends, {});
});

test('damage after a save, Resistance and Vulnerability', () => {
  assert.deepEqual([{}, { half: true }, { half: true, aff: 'resist' }, { aff: 'weak' }, { aff: 'immune' }].map((x) => B.damageTaken(27, x)), [27, 13, 6, 54, 0]);
  const st = B.statsOf({ html: '<p><strong>Resistances</strong> Cold<br/><strong>Immunities</strong> Fire, Poison; Charmed<br/><strong>Vulnerabilities</strong> Piercing damage from weapons that are blessed</p>' });
  assert.deepEqual(['Cold', 'Fire', 'Poison', 'Piercing', 'Acid', ''].map((t) => B.affinity(st, t)), ['resist', 'immune', 'immune', '', '', '']);
  const own = B.statsOf(entryOf('g', { ...blank('monster'), name: 'G', immune: 'Resistances Cold; Immune to Fire' }));
  assert.deepEqual([own.resist, own.immune], [['Cold'], ['Fire']]);
});

test('damage of several types: halved as a whole, resisted by type', () => {
  const parts = [{ n: 7, type: 'Slashing' }, { n: 5, type: 'Fire' }];
  assert.equal(B.damageOf(parts), 12);
  assert.equal(B.damageOf(parts, { half: true }), 6); // not 3 + 2
  assert.equal(B.damageOf(parts, { affs: ['', 'immune'] }), 7);
  assert.equal(B.damageOf(parts, { affs: ['resist', 'weak'] }), 13);
  const s = cleanSend({ to: 'a', kind: 'damage', n: 99, parts: [...parts, { n: 0 }, { n: 1, type: '<b>' }] });
  assert.deepEqual([s.n, sendText(s)], [13, '7 Slashing + 5 Fire + 1 damage']);
  assert.deepEqual(cleanSend({ to: 'a', kind: 'damage', parts: [parts[1]] }), { to: 'a', kind: 'damage', n: 5, type: 'Fire' });
});

test('saving throws of creatures', () => {
  assert.equal(F.rollSave(3, 'Dexterity', [], () => 0.5).total, 14);
  assert.equal(F.rollSave(3, 'Dexterity', ['Stunned']).auto, true);
  assert.equal(F.rollSave(3, 'Wisdom', ['Stunned']).auto, false);
});

const row = (...cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const spirit = { id: 'spell/call', type: 'spell', name: 'Call Thing', level: 2, concentration: true, classes: ['Druid'], html: `<p>x</p><table>${row('Thing Spirit')}${row('<em>Small Beast, Neutral</em>')}${row('Armor Class: 11 + the spell’s level')}${row('Hit Points: 30 (Land only) or 20 (Air only) + 5 for each spell level above 2')}
  ${row('Speed: 30 ft.; Climb 30 ft. (Land only); Fly 60 ft. (Air only)')}${row('Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha')}${row('18 (+4/+4)', '11 (+0/+0)', '16 (+3/+3)', '4 (-3/-3)', '14 (+2/+2)', '5 (-3/-3)')}${row('Senses: Passive Perception 12')}
  ${row('Actions')}${row('Bite. Melee Attack Roll: Bonus equals your spell attack modifier, reach 5 ft. Hit: 1d8 + 4 + the spell’s level Piercing damage.')}${row('Dive (Air Only). Wisdom Saving Throw: DC equals your spell save DC, one target. Failure: 2d6 Cold damage.')}</table>` };

test('a summoned creature gets its numbers from the caster', () => {
  const c = { level: 4, atk: 7, dc: 15, spellMod: 4, mods: {}, classLevel: 7 };
  assert.deepEqual(B.spiritsOf(spirit).map((x) => [x.name, x.kinds]), [['Thing Spirit', ['Land', 'Air']]]);
  const land = B.spiritEntry(spirit, 0, 'Land', c);
  const air = B.spiritEntry(spirit, 0, 'Air', c);
  assert.deepEqual([land.ac, land.hp, air.hp], [15, 40, 30]);
  assert.deepEqual([Object.keys(B.statsOf(land).speeds), Object.keys(B.statsOf(air).speeds)], [['Climb'], ['Fly']]);
  assert.deepEqual(monsterActions(land.html).map((a) => [a.name, a.hit, a.parts[0].dice]), [['Bite', 7, '1d8 + 8']]);
  assert.deepEqual(monsterActions(air.html)[1].save, { ability: 'Wisdom', dc: 15 });
});

const bear = beast();
const druid = { id: 'druid/main', type: 'class', name: 'Druid', html: '', base_html: '' };
const get = (id) => ({ 'spell/call': spirit, 'brew/bear': bear, 'druid/main': druid })[id];

test('a form keeps the mind and the better of both numbers', () => {
  const ch = C.newChar('T');
  Object.assign(ch.base, { Strength: 8, Wisdom: 16 });
  const d = C.derive(ch, get);
  ch.form = { id: 'brew/bear' };
  const f = C.derive(ch, get);
  assert.deepEqual([f.mods.Strength, f.mods.Wisdom, f.ac, f.speed, f.speeds.Climb.ft], [3, 3, 11, 40, 30]);
  assert.deepEqual([f.skills.Perception.bonus, f.passive - d.passive, f.saves.Dexterity.bonus, f.hpMax], [6, 6 - d.skills.Perception.bonus, 3, d.hpMax]);
  ch.hp.cur = 0;
  assert.equal(Forms.settleForms(ch).form, null);
});

test('Polymorph replaces everything but Hit Points, Shapechange keeps the mind', () => {
  const ch = C.newChar('T');
  Object.assign(ch.base, { Wisdom: 16, Intelligence: 14 });
  ch.conc = { id: 'spell/polymorph', name: 'Polymorph' };
  const d = C.derive(ch, get);
  Forms.shiftInto(ch, d, bear, 'spell/polymorph');
  const f = C.derive(ch, get);
  assert.deepEqual([f.scores.Intelligence, f.scores.Wisdom, f.skills.Perception.bonus, f.saves.Dexterity.bonus, f.ac, f.hpMax, ch.hp.temp], [2, 10, 6, 3, 11, d.hpMax, 19]);
  assert.match(Forms.castBlock(ch, f, spirit), /Polymorph/);
  ch.hp.temp = 0;
  assert.equal(Forms.settleForms(ch).form, null); // ends with its Temporary Hit Points
  Forms.shiftInto(ch, d, bear, 'spell/polymorph');
  ch.conc = null;
  Forms.settleForms(ch);
  assert.deepEqual([ch.form, ch.hp.temp], [null, 0]); // or with the caster's concentration, which also removes them
  Forms.shiftInto(ch, d, bear, 'spell/shapechange');
  const g = C.derive(ch, get);
  assert.deepEqual([g.scores.Intelligence, g.scores.Strength, Forms.castBlock(ch, g, spirit)], [14, 17, '']);
  ch.hp.temp = 4;
  Forms.shiftInto(ch, g, beast({ hp: 80 }), 'spell/shapechange');
  assert.equal(ch.hp.temp, 4); // only the first form gives them
  assert.ok(Forms.fitsShift('spell/polymorph', bear, 1) && !Forms.fitsShift('spell/mass-polymorph', bear, 1) && !Forms.fitsShift('spell/polymorph', beast({ cr: '5' }), 4));
});

test('spells in Wild Shape', () => {
  const block = (gained, own, components = 'V, S') => Forms.castBlock({ form: { id: 'x' } }, { form: bear, gained }, { components }, own);
  const moon = { name: 'Moon Spells', html: '<p>You can cast the spells from this feature while you’re in a Wild Shape form.</p>' };
  assert.match(block([moon]), /Wild Shape/);
  assert.equal(block([moon], { feat: 'Moon Spells' }), '');
  assert.equal(block([{ name: 'Beast Spells' }]), '');
  assert.match(block([{ name: 'Beast Spells' }], null, 'V, S, M (a pearl worth 100+ GP)'), /material/);
});

test('which Beasts a Druid can become', () => {
  const rules = { cr: 0.25, fly: false };
  assert.ok(Forms.fitsShape(rules, bear));
  for (const x of [{ speed: '10 ft., Fly 60 ft.' }, { cr: '1' }, { ctype: 'Dragon' }]) assert.ok(!Forms.fitsShape(rules, beast(x)), JSON.stringify(x));
});

test('companions: hurt, healed and gone with the spell', () => {
  const ch = C.newChar('T');
  ch.conc = { id: 'spell/call', name: 'Call Thing' };
  Forms.addPet(ch, spirit, { kind: 'Land', lvl: 3 });
  Forms.addPet(ch, bear);
  const pets = () => C.derive(ch, get).pets;
  assert.deepEqual(pets().map((p) => [p.name, p.hp, p.solo]), [['Thing Spirit', 35, false], ['Bear', 19, true]]);
  Forms.hurtPet(ch, pets()[0], -40); Forms.hurtPet(ch, pets()[1], -4);
  assert.deepEqual(pets().map((p) => p.hp), [0, 15]);
  ch.conc = null;
  Forms.settleForms(ch);
  assert.deepEqual(pets().map((p) => p.name), ['Bear']);
  ch.pets.push({ id: 'x', src: 'brew/lost', name: 'Rex', hp: 3 });
  assert.equal(pets()[1].name, 'Rex'); // its source is gone
});

test('what a DM sends is checked and applied', () => {
  for (const bad of [null, {}, { kind: 'damage', n: 0 }, { kind: 'cond', name: '<b>' }, { kind: 'item', name: ' ' }, { kind: 'coins', coins: { gp: -4 } }]) assert.equal(cleanSend(bad), null);
  assert.equal(cleanSend({ to: 'a', kind: 'item', name: 'Rope', id: 'javascript:x' }).id, '');
  const ch = C.newChar('T');
  ch.hp.cur = 1;
  const run = (o, how) => applySend(ch, get, cleanSend({ to: ch.id, ...o }), how);
  run({ kind: 'temp', n: 9 });
  assert.equal(run({ kind: 'damage', n: 9, type: 'Fire' }, { half: true }).n, 4);
  run({ kind: 'cond', name: 'Prone' }); run({ kind: 'cond', name: 'Prone' });
  run({ kind: 'coins', coins: { gp: 5 } }); run({ kind: 'item', name: 'Odd key', qty: 2 });
  assert.deepEqual([ch.hp.temp, ch.conds, ch.coins.gp, ch.items.at(-1).name, ch.items.at(-1).qty], [5, ['Prone'], 5, 'Odd key', 2]);
  run({ kind: 'cond', name: 'Prone', on: false });
  assert.deepEqual(ch.conds, []);
  assert.equal(sendText(cleanSend({ kind: 'coins', coins: { cp: 3, gp: 20 } })), '20 GP, 3 CP');
});
