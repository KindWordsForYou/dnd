import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters } from '../../site/js/filters.js';

const spells = [
  { name: 'Fireball', level: 3, classes: ['Sorcerer', 'Wizard'], school: 'Evocation', concentration: false, ritual: false },
  { name: 'Counterspell', level: 3, classes: ['Wizard'], school: 'Abjuration', concentration: false, ritual: false },
  { name: 'Fire Bolt', level: 0, classes: ['Wizard'], school: 'Evocation', concentration: false, ritual: false },
  { name: 'Bless', level: 1, classes: ['Cleric'], school: 'Enchantment', concentration: true, ritual: false },
];
const names = (r) => r.map((e) => e.name);

test('class and level', () => {
  assert.deepEqual(names(applyFilters(spells, { cls: 'Wizard', level: 3 })), ['Counterspell', 'Fireball']);
});
test('level 0 filter is not ignored', () => {
  assert.deepEqual(names(applyFilters(spells, { level: 0 })), ['Fire Bolt']);
});
test('sort by level then name', () => {
  assert.deepEqual(names(applyFilters(spells, { sort: 'level' })), ['Fire Bolt', 'Bless', 'Counterspell', 'Fireball']);
});
test('sort za', () => {
  assert.equal(names(applyFilters(spells, { sort: 'za' }))[0], 'Fireball');
});
test('q substring, case-insensitive', () => {
  assert.deepEqual(names(applyFilters(spells, { q: 'fire' })), ['Fire Bolt', 'Fireball']);
});
test('concentration', () => {
  assert.deepEqual(names(applyFilters(spells, { concentration: true })), ['Bless']);
});
test('items attunement no', () => {
  const items = [
    { name: 'Ring', attunement: true, cursed: false, rarity: 'Rare', item_type: 'Ring' },
    { name: 'Bead', attunement: false, cursed: true, rarity: 'Common', item_type: 'Wondrous Item' },
  ];
  assert.deepEqual(names(applyFilters(items, { attunement: 'no' })), ['Bead']);
  assert.deepEqual(names(applyFilters(items, { cursed: 'yes' })), ['Bead']);
  assert.deepEqual(names(applyFilters(items, { rarity: 'Rare', itemType: 'Ring', attunement: 'yes', cursed: 'no' })), ['Ring']);
  assert.equal(applyFilters(items, { attunement: 'any' }).length, 2);
});
test('category', () => {
  assert.equal(applyFilters([{ name: 'a', category: 'Origin' }, { name: 'b', category: 'General' }], { category: 'Origin' }).length, 1);
});
