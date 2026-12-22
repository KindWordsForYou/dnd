const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ENT[c]);

// Go to another view of the same page (a tab): it takes the place of the current one, so Back leaves the page in one step.
export function swapTo(href) {
  history.replaceState(history.state, '', href);
  window.dispatchEvent(new CustomEvent('dnd-refresh', { detail: { top: true } }));
}

// Wide wiki tables scroll inside their own box so the page never scrolls sideways.
export function wrapTables(root) {
  root.querySelectorAll('table').forEach((t) => {
    const w = document.createElement('div');
    w.className = 'scroll';
    t.replaceWith(w);
    w.append(t);
  });
}

// "Fighter, level 3" / "Champion (Fighter), level 3" / "Eldritch Invocations (Warlock)"
export function featureLine(e) {
  const cls = e.classes[0];
  const where = e.category === cls ? cls : `${e.category} (${cls})`;
  return e.level ? `${where}, level ${e.level}` : where;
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
  if (e.type === 'feature') return featureLine(e);
  return '';
}
