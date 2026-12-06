const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ENT[c]);

// Wide wiki tables scroll inside their own box so the page never scrolls sideways.
export function wrapTables(root) {
  root.querySelectorAll('table').forEach((t) => {
    const w = document.createElement('div');
    w.className = 'scroll';
    t.replaceWith(w);
    w.append(t);
  });
}

export function meta(e) {
  if (e.type === 'spell') {
    return e.level === 0 ? `${e.school} Cantrip (${e.classes.join(', ')})`
      : `Level ${e.level} ${e.school}${e.ritual ? ' (Ritual)' : ''} (${e.classes.join(', ')})`;
  }
  if (e.type === 'item' && e.mundane) return e.item_type;
  if (e.type === 'monster') return `${e.size} ${e.creature_type}, ${e.alignment} · CR ${e.cr} (${e.xp.toLocaleString()} XP)`;
  if (e.type === 'rule' && e.group === 'Glossary') return e.category === 'Rule' ? 'Rules Glossary' : e.category;
  if (e.type === 'item') return `${e.item_type}, ${e.rarity}${e.attunement ? ' (Requires Attunement)' : ''}`;
  if (e.type === 'feat') return e.category;
  if (e.type === 'subclass') return 'Subclass';
  return '';
}
