import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDice, rollDice, sumDice, diceIn } from '../../site/js/dice.js';
import * as P from '../../site/js/play.js';
import * as C from '../../site/js/character.js';
import { armorOf, weaponOf, itemBonus } from '../../site/js/rules.js';
import { itemMeta, applyFilters } from '../../site/js/filters.js';
import { budgets, budgetsFor } from '../../site/js/encounter.js';
import { entryOf, blank, cleanBrew, attackLine, CRS } from '../../site/js/brew.js';
import { toHtml } from '../../site/js/text.js';

const max = () => 0.999;
const min = () => 0;

test('dice expressions', () => {
  assert.equal(rollDice('2d6 + 1d4 − 1', max).total, 15);
  assert.deepEqual([rollDice('4d6kh3', max).total, rollDice('d%', max).total, rollDice('7', max).total], [18, 100, 7]);
  assert.equal(rollDice('2d8+3', min).crit, 7);
  for (const bad of ['', 'd', '2d', '0d6', '2d6 3', 'x', '1d6+', '9999d6', '1d0']) assert.equal(parseDice(bad), null, bad);
  assert.deepEqual([sumDice('8d6', '2d6'), sumDice('1d10+8', '2d4'), sumDice('1d4', '-1')], ['10d6', '1d10 + 2d4 + 8', '1d4 - 1']);
  assert.deepEqual([diceIn('1d8+3 Slashing'), diceIn('1 Piercing')], ['1d8+3', '1']);
});

const spell = (o) => ({ id: 'spell/x', type: 'spell', name: 'X', level: 3, classes: ['Wizard'], ...o, html: `<p><strong>Casting Time:</strong> Action<br/></p>${o.html}` });
const fireball = spell({ html: '<p>Each creature makes a Dexterity saving throw, taking 8d6 Fire damage on a failed save or half as much damage on a successful one.</p><p><strong>Using a Higher-Level Spell Slot.</strong> The damage increases by 1d6 for each spell slot level above 3.</p>' });

test('what a spell rolls, with slots and character levels', () => {
  const r = P.spellRolls(fireball, { slot: 5 });
  assert.deepEqual([r.save, r.half, r.attack, r.parts], ['Dexterity', true, false, [{ kind: 'damage', dice: '10d6', mod: false, type: 'Fire' }]]);
  const cure = spell({ level: 1, html: '<p>A creature regains a number of Hit Points equal to 2d8 plus your spellcasting ability modifier.</p><p>Using a Higher-Level Spell Slot. The healing increases by 2d8 for each spell slot level above 1.</p>' });
  assert.deepEqual(P.spellRolls(cure, { slot: 2, mod: 4 }).parts.map((p) => [p.kind, p.dice]), [['heal', '4d8 + 4']]);
  const bolt = spell({ level: 0, html: '<p>Make a ranged spell attack. On a hit, the target takes 1d10 Fire damage.</p><p>Cantrip Upgrade. The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10).</p>' });
  assert.deepEqual([1, 5, 16, 17].map((level) => P.spellRolls(bolt, { level }).parts[0].dice), ['1d10', '2d10', '3d10', '4d10']);
  assert.equal(P.spellRolls(bolt).attack, true);
});

const caster = () => ({ ch: C.newChar('Mira'), d: { slots: [4, 2, 0, 0, 0, 0, 0, 0, 0], pact: { n: 2, lvl: 3 }, casting: [] } });
test('casting uses a slot and starts concentration', () => {
  const { ch, d } = caster();
  const web = spell({ level: 2, name: 'Web', concentration: true, ritual: true, html: '' });
  assert.deepEqual(P.castOptions(ch, d, web).map(([v]) => v), ['s2', 'p', 'r', 'n']);
  assert.equal(P.castSpell(ch, d, web, 's2'), 2);
  assert.deepEqual([ch.slotsUsed[1], ch.conc.name], [1, 'Web']);
  assert.equal(P.castSpell(ch, d, web, 'p'), 3);
  assert.equal(ch.pactUsed, 1);
  P.castSpell(ch, d, web, 's2');
  assert.deepEqual(P.castOptions(ch, d, web).map(([v]) => v), ['p', 'r', 'n']); // no level 2 slot left
  assert.deepEqual(P.castOptions(ch, d, { ...web, level: 0 }), []);
});

test('concentration and conditions', () => {
  assert.deepEqual([1, 21, 22, 90].map(P.concentrationDC), [10, 10, 11, 30]);
  assert.ok(P.endsConcentration(['Prone', 'Stunned']) && !P.endsConcentration(['Prone']));
  assert.deepEqual(P.rollNotes(['Poisoned', 'Prone'], 'attack'), ['Poisoned: Disadvantage', 'Prone: Disadvantage']);
  assert.deepEqual([P.rollNotes(['Restrained'], 'save', 'Dexterity'), P.rollNotes(['Restrained'], 'save', 'Wisdom')], [['Restrained: Disadvantage'], []]);
  assert.equal(P.attunementMax(['<p>You can now attune to up to five magic items at once.</p>', 'attuned to it']), 5);
  assert.equal(P.attunementMax([]), 3);
});

test('damage at 0 Hit Points and Death Saves', () => {
  const ch = C.newChar();
  const d = { hpMax: 20 };
  assert.deepEqual(C.damage(ch, d, 25), { fell: true, fails: 0 });
  assert.deepEqual([C.damage(ch, d, 3).fails, ch.death.f], [1, 1]);
  assert.equal(C.deathSave(ch, 1), 'dead');
  ch.death = { s: 0, f: 0 };
  assert.deepEqual([C.deathSave(ch, 10), C.deathSave(ch, 11, -2), C.deathSave(ch, 19)], ['success', 'failure', 'success']);
  assert.equal(C.deathSave(ch, 12), 'stable');
  assert.equal(C.damage(ch, d, 1).fails, 1);
  assert.equal(ch.death.s, 0); // no longer Stable
  assert.equal(C.deathSave(ch, 20), 'up');
  assert.deepEqual([ch.hp.cur, ch.death], [1, { s: 0, f: 0 }]);
  assert.equal((C.damage(ch, d, 21), ch.death.f), 3); // as much as the maximum left over
  const temp = { ...C.newChar(), hp: { cur: 10, temp: 5 } };
  assert.deepEqual([C.damage(temp, d, 7), temp.hp], [{ fell: false, fails: 0 }, { cur: 8, temp: 0 }]);
});

test('Exhaustion is part of the numbers, but not of Passive Perception', () => {
  const fresh = C.derive(C.newChar(), () => null);
  const d = C.derive({ ...C.newChar(), exhaustion: 2 }, () => null);
  assert.deepEqual([d.skills.Stealth.bonus, d.saves.Wisdom.bonus, d.checks.Strength, d.init, d.speed, d.passive, d.mods.Strength],
    [fresh.skills.Stealth.bonus - 4, fresh.saves.Wisdom.bonus - 4, -4, fresh.init - 4, 20, fresh.passive, 0]);
});

const monster = () => ({ ...blank('monster'), name: 'Mire Wolf', cr: '3', hp: 40, ac: 14, Strength: 16, Constitution: 14, saves: ['Constitution'],
  traits: 'Pack Tactics. The wolf has Advantage.', actions: `${attackLine({ name: 'Bite', bonus: 5, range: '5', dice: '7 (1d8 + 3)', type: 'Piercing' })}\nHowl (Recharge 5-6). Wisdom Saving Throw: DC 13. Failure: 10 (3d6) Psychic damage. Success: Half damage.` });

test('homebrew works like built entries', () => {
  const m = entryOf('m1', monster());
  assert.deepEqual([m.id, m.xp, m.cr_num, m.init], ['brew/m1', 700, 3, 0]);
  assert.deepEqual(P.monsterActions(m.html), [
    { name: 'Bite', group: 'Actions', hit: 5, save: null, half: false, parts: [{ dice: '1d8 + 3', type: 'Piercing', only: '' }] },
    { name: 'Howl (Recharge 5-6)', group: 'Actions', hit: null, save: { ability: 'Wisdom', dc: 13 }, half: true, parts: [{ dice: '3d6', type: 'Psychic', only: '' }] }]);
  assert.deepEqual([P.monsterSaves(m.html).Constitution, P.monsterSaves(m.html).Strength], [4, 3]);
  const bow = entryOf('w1', { ...blank('item'), name: 'Frost Bow', kind: 'Weapon', range: 'Ranged', cat: 'Martial', dice: '1d8', dmg: 'Cold', rarity: 'Rare', bonus: 1, attune: true });
  assert.deepEqual([weaponOf(bow).dice, weaponOf(bow).type, weaponOf(bow).ranged, itemBonus(bow), itemMeta(bow).kind, itemMeta(bow).rarities], ['1d8', 'Cold', true, 1, 'Weapon', ['Rare']]);
  assert.deepEqual(armorOf(entryOf('a1', { ...blank('item'), kind: 'Armor', weight: 'Medium', ac: 14 })), { base: 14, dex: true, maxDex: 2 });
  assert.deepEqual(armorOf(entryOf('a2', { ...blank('item'), kind: 'Shield' })), { shield: 2 });
  const s = entryOf('s1', { ...blank('spell'), name: 'Ice Lance', level: '2', classes: ['Wizard'], conc: true, text: 'Make a ranged spell attack. On a hit, the target takes 3d8 Cold damage.', more: 'The damage increases by 1d8 for each spell slot level above 2.' });
  assert.deepEqual([P.spellRolls(s, { slot: 4 }).parts[0].dice, s.concentration, applyFilters([s], { cls: 'Wizard', level: 2 }).length], ['5d8', true, 1]);
  assert.equal(CRS[1], '1/8');
});

test('homebrew from other players cannot carry markup or odd values', () => {
  const evil = entryOf('x', { type: 'monster', name: '<img src=x onerror=alert(1)>', hp: '<b>', ac: { a: 1 }, cr: 'zz', speed: '<script>', actions: '<img src=x>. Hits.', saves: 'all', extra: 1 }, 'Eve');
  assert.ok(!/<(?:img|script|b>)/.test(evil.html));
  assert.deepEqual([evil.hp, evil.ac, evil.cr, evil.source], [10, 12, '1', 'Homebrew by Eve']);
  assert.deepEqual([entryOf('../x', monster()), entryOf('x', null), cleanBrew({ type: 'constructor' })], [null, null, null]);
});

test('written text: formatting, links, no markup', () => {
  const torm = { id: 'campaign/torm', name: 'Torm' };
  const o = { find: (n) => (n === 'Torm' ? torm : undefined), names: ['Torm'] };
  assert.equal(toHtml('# Day **one**\nWe met [[Torm|the god]].\n- gold\n- *more* gold\n\nTorm left. Tormented!', o),
    '<h3>Day <strong>one</strong></h3>\n<p>We met <a href="#/e/campaign/torm">the god</a>.</p>\n<ul><li>gold</li><li><em>more</em> gold</li></ul>\n<p><a href="#/e/campaign/torm">Torm</a> left. Tormented!</p>');
  assert.equal(toHtml('<b onclick="x">[[<i>]]</b> 2 * 3 * 4'), '<p>&lt;b onclick=&quot;x&quot;&gt;&lt;i&gt;&lt;/b&gt; 2 * 3 * 4</p>');
  assert.equal(toHtml(''), '');
});

test('budget for characters of different levels', () => {
  assert.deepEqual(budgetsFor([3, 3]), budgets(2, 3));
  assert.deepEqual(budgetsFor([1, 5]), { low: 550, moderate: 825, high: 1200 });
});
