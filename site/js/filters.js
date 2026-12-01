const unset = (v) => v === undefined || v === null || v === '' || v === 'any';
const tri = (v, flag) => unset(v) || (v === 'yes') === !!flag;

export function applyFilters(entries, f = {}) {
  const q = (f.q || '').toLowerCase();
  const out = entries.filter((e) =>
    (!q || e.name.toLowerCase().includes(q)) &&
    (unset(f.level) || e.level === Number(f.level)) &&
    (unset(f.school) || e.school === f.school) &&
    (unset(f.cls) || (e.classes || []).includes(f.cls)) &&
    (!f.concentration || e.concentration) &&
    (!f.ritual || e.ritual) &&
    (unset(f.rarity) || e.rarity === f.rarity) &&
    (unset(f.itemType) || e.item_type === f.itemType) &&
    tri(f.attunement, e.attunement) &&
    tri(f.cursed, e.cursed) &&
    (unset(f.category) || e.category === f.category));
  const byName = (a, b) => a.name.localeCompare(b.name);
  const sorts = {
    za: (a, b) => byName(b, a),
    level: (a, b) => (a.level ?? 0) - (b.level ?? 0) || byName(a, b),
  };
  return out.sort(sorts[f.sort] || byName);
}
