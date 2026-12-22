const unset = (v) => v === undefined || v === null || v === '' || v === 'any';
const tri = (v, flag) => unset(v) || (v === 'yes') === !!flag;

// Scraped item type/rarity strings are messy ("Common.", "Weapon (Longbow or Shortbow)"), so
// filters work on values derived once per item instead of the raw text.
export const ITEM_KINDS = ['Armor', 'Weapon', 'Wondrous Item', 'Generic Variant', 'Adventuring Gear', 'Ammunition', 'Artisan Tool',
  'Currency', 'Eldritch Machine', 'Explosive', 'Gaming Set', 'Instrument', 'Mount', 'Poison', 'Potion', 'Ring', 'Rod', 'Scroll', 'Staff',
  'Tool', 'Vehicle', 'Wand', 'Other'];
export const RARITIES = ['Not Magical', 'Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary', 'Artifact', 'Varies', 'Unknown'];
export const ARMOR_CATS = ['Light', 'Medium', 'Heavy', 'Shield'];
export const WEAPON_RANGES = ['Melee', 'Ranged'];
export const WEAPON_CATS = ['Simple', 'Martial'];

// "(Any Ammunition)" is ammo; "(Any Simple or Martial with the Ammunition Property)" is a weapon.
const KIND_RE = { Armor: /^armor/, Weapon: /^weapon(?!.*ammunition\))/, Ammunition: /ammunition\)|^ammunition/, 'Wondrous Item': /wondrous/, Other: /$^/ };
const ARMOR = [
  ['Light', /light|padded|leather/], ['Medium', /medium|\bhide\b|chain shirt|scale mail|breastplate|halfplate/],
  ['Heavy', /heavy|ring mail|chain mail|splint|\bplate\b/], ['Shield', /shield/],
];
// [regex, range, category]; generic words ("any axe") add both categories.
const WEAPONS = [
  [/club|dagger|handaxe|javelin|light hammer|mace|quarterstaff|sickle|spear/, 'Melee', 'Simple'],
  [/dart|light crossbow|shortbow|sling/, 'Ranged', 'Simple'],
  [/battleaxe|flail|glaive|greataxe|greatsword|halberd|lance|longsword|maul|morningstar|pike|rapier|scimitar|shortsword|trident|war pick|warhammer|whip|\bsword\b/, 'Melee', 'Martial'],
  [/blowgun|hand crossbow|heavy crossbow|longbow|\bnet\b|musket|pistol/, 'Ranged', 'Martial'],
  [/\baxe\b/, 'Melee', 'Simple'], [/\baxe\b/, 'Melee', 'Martial'], [/\bbow\b/, 'Ranged', 'Simple'], [/\bbow\b/, 'Ranged', 'Martial'],
  [/melee/, 'Melee'], [/ranged/, 'Ranged'], [/simple/, null, 'Simple'], [/martial/, null, 'Martial'],
];
// shortcut: "Any Crossbow" is not recognized and counts as every range/category; add a row if it matters.
const pick = (found, all) => (found.size ? [...found] : all);
const cache = new WeakMap();

export function itemMeta(e) {
  if (cache.has(e)) return cache.get(e);
  const type = (e.item_type || '').toLowerCase().replace('half plate', 'halfplate');
  const text = `${type}, ${(e.rarity || '').toLowerCase()}`;
  const kind = ITEM_KINDS.find((k) => (KIND_RE[k] || new RegExp(k.toLowerCase())).test(type)) || 'Other';
  let rarities = [...new Set(text.match(/very rare|uncommon|common|rare|legendary|artifact/g) || [])]
    .map((r) => r.replace(/\b\w/g, (c) => c.toUpperCase()));
  if (!rarities.length) rarities = [/vari(es|able)/.test(text) ? 'Varies' : /none|mundane|non-?magical|not magical/.test(text) ? 'Not Magical' : 'Unknown'];
  const w = { range: new Set(), cat: new Set() };
  if (kind === 'Weapon') WEAPONS.forEach(([re, r, c]) => { if (re.test(type)) { if (r) w.range.add(r); if (c) w.cat.add(c); } });
  const armor = kind === 'Armor' ? ARMOR.filter(([, re]) => re.test(type)).map(([n]) => n) : [];
  const meta = {
    kind, rarities,
    armor: kind === 'Armor' ? (armor.length ? armor : ARMOR_CATS) : [],
    range: kind === 'Weapon' ? pick(w.range, WEAPON_RANGES) : [],
    cat: kind === 'Weapon' ? pick(w.cat, WEAPON_CATS) : [],
  };
  cache.set(e, meta);
  return meta;
}

export const CAST_TIMES = ['Action', 'Bonus Action', 'Reaction', 'Longer'];
export function castKind(ct) {
  const c = (ct || '').toLowerCase();
  return c.startsWith('bonus action') ? 'Bonus Action' : c.startsWith('reaction') ? 'Reaction' : c.startsWith('action') ? 'Action' : 'Longer';
}
// "V, S, M (a diamond worth 300+ GP)": letters before the material note, and whether the material has a price.
export function components(c = '') {
  const head = c.split('(')[0];
  return { V: /\bV\b/.test(head), S: /\bS\b/.test(head), M: /\bM\b/.test(head), costly: /\d[\d,]*\+?\s*GP/i.test(c) };
}
export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];

export function applyFilters(entries, f = {}) {
  const q = (f.q || '').toLowerCase();
  const out = entries.filter((e) =>
    (!q || e.name.toLowerCase().includes(q)) &&
    (unset(f.level) || e.level === Number(f.level)) &&
    (unset(f.school) || e.school === f.school) &&
    (unset(f.cls) || (e.classes || []).includes(f.cls)) &&
    (!f.concentration || e.concentration) &&
    (!f.ritual || e.ritual) &&
    (unset(f.castTime) || castKind(e.casting_time) === f.castTime) &&
    tri(f.verbal, components(e.components).V) && tri(f.somatic, components(e.components).S) &&
    tri(f.material, components(e.components).M) && (!f.costly || components(e.components).costly) &&
    tri(f.magic, !e.mundane) &&
    (unset(f.cr) || e.cr === String(f.cr)) &&
    (unset(f.ctype) || e.creature_type === f.ctype) &&
    (unset(f.size) || (e.size || '').includes(f.size)) &&
    (unset(f.type) || f.typeOf?.(e) === f.type) &&
    (unset(f.rarity) || itemMeta(e).rarities.includes(f.rarity)) &&
    (unset(f.itemType) || itemMeta(e).kind === f.itemType) &&
    (unset(f.armorCat) || itemMeta(e).armor.includes(f.armorCat)) &&
    (unset(f.weaponRange) || itemMeta(e).range.includes(f.weaponRange)) &&
    (unset(f.weaponCat) || itemMeta(e).cat.includes(f.weaponCat)) &&
    tri(f.attunement, e.attunement) &&
    tri(f.cursed, e.cursed) &&
    (unset(f.category) || e.category === f.category));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const rank = (e) => { const i = e.name.toLowerCase().indexOf(q); return i === 0 ? 0 : /[^a-z0-9'’]/i.test(e.name[i - 1] || '') ? 1 : 2; };
  const sorts = {
    za: (a, b) => byName(b, a),
    level: (a, b) => (a.level ?? 0) - (b.level ?? 0) || byName(a, b),
    cr: (a, b) => (a.cr_num ?? 0) - (b.cr_num ?? 0) || byName(a, b),
    // names that start with the query, then names with a word that does, then the rest
    best: (a, b) => rank(a) - rank(b) || byName(a, b),
    none: () => 0, // keep the given order (recently viewed)
  };
  return out.sort(sorts[f.sort] || byName);
}
