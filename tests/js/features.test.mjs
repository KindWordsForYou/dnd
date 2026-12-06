import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters, castKind, components, itemMeta } from '../../site/js/filters.js';
import { shareHash, parseShare } from '../../site/js/share.js';
import { budgets, difficulty, rollInit } from '../../site/js/encounter.js';

const names = (r) => r.map((e) => e.name);

test('spell casting time and components', () => {
  assert.equal(castKind('Bonus Action'), 'Bonus Action');
  assert.equal(castKind('Action or Ritual'), 'Action');
  assert.equal(castKind('1 minute'), 'Longer');
  assert.deepEqual(components('V, S, M (a diamond worth 300+ GP)'), { V: true, S: true, M: true, costly: true });
  assert.deepEqual(components('S, M (a bit of fleece)'), { V: false, S: true, M: true, costly: false });
  const spells = [
    { name: 'Revivify', casting_time: 'Action', components: 'V, S, M (a diamond worth 300+ GP, which the spell consumes)' },
    { name: 'Shield', casting_time: 'Reaction', components: 'V, S' },
    { name: 'Misty Step', casting_time: 'Bonus Action', components: 'V' },
  ];
  assert.deepEqual(names(applyFilters(spells, { costly: true })), ['Revivify']);
  assert.deepEqual(names(applyFilters(spells, { somatic: 'no' })), ['Misty Step']);
  assert.deepEqual(names(applyFilters(spells, { castTime: 'Reaction' })), ['Shield']);
});

test('mundane items: magic filter and kinds', () => {
  const items = [
    { name: 'Longsword', item_type: 'Weapon (Martial Melee)', rarity: 'Mundane', mundane: true },
    { name: 'Arrows', item_type: 'Ammunition', rarity: 'Mundane', mundane: true },
    { name: 'Flame Tongue', item_type: 'Weapon (Any Melee Weapon)', rarity: 'Rare' },
  ];
  assert.deepEqual(names(applyFilters(items, { magic: 'yes' })), ['Flame Tongue']);
  assert.deepEqual(names(applyFilters(items, { magic: 'no', itemType: 'Weapon', weaponCat: 'Martial' })), ['Longsword']);
  assert.equal(itemMeta(items[1]).kind, 'Ammunition');
  assert.deepEqual(itemMeta(items[0]).rarities, ['Not Magical']);
});

test('monster filters and CR sort', () => {
  const m = [
    { name: 'Goblin', cr: '1/4', cr_num: 0.25, creature_type: 'Fey', size: 'Small or Medium' },
    { name: 'Aboleth', cr: '10', cr_num: 10, creature_type: 'Aberration', size: 'Large' },
    { name: 'Rat', cr: '0', cr_num: 0, creature_type: 'Beast', size: 'Tiny' },
  ];
  assert.deepEqual(names(applyFilters(m, { sort: 'cr' })), ['Rat', 'Goblin', 'Aboleth']);
  assert.deepEqual(names(applyFilters(m, { size: 'Medium' })), ['Goblin']);
  assert.deepEqual(names(applyFilters(m, { cr: '1/4' })), ['Goblin']);
  assert.deepEqual(names(applyFilters(m, { sort: 'none' })), ['Goblin', 'Aboleth', 'Rat']);
});

test('share link round trip and bad input', () => {
  const h = shareHash('My Wizard', ['spell/fireball', 'item/bag-of-holding']);
  assert.deepEqual(parseShare(h), { name: 'My Wizard', ids: ['spell/fireball', 'item/bag-of-holding'] });
  assert.equal(parseShare('#/share/%7Bbad'), null);
  assert.deepEqual(parseShare('#/share/' + encodeURIComponent('{"n":"x","i":[1,"a"]}')), { name: 'x', ids: ['a'] });
});

test('encounter budget', () => {
  assert.deepEqual(budgets(4, 1), { low: 200, moderate: 300, high: 400 });
  assert.equal(budgets(5, 3).moderate, 1125);
  assert.equal(difficulty(250, budgets(4, 1)), 'Moderate');
  assert.equal(difficulty(500, budgets(4, 1)), 'Above High');
  assert.equal(rollInit(3, () => 0.999), 23);
});
