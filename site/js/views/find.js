import { store, visible } from '../store.js';
import { esc } from '../util.js';
import { fillPics } from '../images.js';
import { renderDetail } from './detail.js';
import { TYPE_LABEL } from './list.js';
import { ranked } from './charui.js';

// "Look up": a search whose results open in the same place, as a panel beside something else

export const readable = (e) => e && visible(e) && !['class', 'subclass'].includes(e.type); // those are pages of their own
// find: {q: the search, trail: [ids opened one from another]}. Returns a function that redraws it.
// alone: links in it open in it. The planner sees to that itself, for all its panels
export function mountFind(el, find, alone = false) {
  const hits = () => {
    const s = find.q.trim().toLowerCase();
    if (!s) return '<p class="hint">Rules, spells, monsters, items and your own pages.' + (alone ? '' : ' Links in the other panels open here too.') + '</p>';
    return ranked([...store.byId.values()].filter((e) => readable(e) && e.type !== 'feature'), s).slice(0, 20)
      .map((e) => `<div class="line"><span><a href="#/e/${esc(e.id)}">${esc(e.name)}</a> <span class="dim">${esc(e.page ? 'Campaign' : TYPE_LABEL[e.type] || '')}</span></span></div>`).join('') || '<p class="empty">No matches.</p>';
  };
  const show = () => {
    const e = store.byId.get(find.trail.at(-1));
    el.innerHTML = e ? '<div class="actions"><button type="button" class="chip" data-back>Back</button></div><div class="entry"></div>'
      : `<input type="search" class="psearch" placeholder="Look something up" aria-label="Look something up" autocomplete="off" value="${esc(find.q)}"><div class="hits">${hits()}</div>`;
    if (e) { renderDetail(el.querySelector('.entry'), e); fillPics(el); }
    el.scrollTop = 0;
  };
  el.oninput = (ev) => { if (ev.target.type === 'search') { find.q = ev.target.value; el.querySelector('.hits').innerHTML = hits(); } };
  if (alone) {
    el.addEventListener('click', (ev) => {
      const a = !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && ev.target.closest('a[href^="#/e/"]');
      const id = a && decodeURIComponent(a.getAttribute('href').slice(4));
      if (!id || !readable(store.byId.get(id))) return;
      ev.preventDefault();
      find.trail.push(id);
      show();
    });
  }
  el.onclick = (ev) => { if (ev.target.closest('[data-back]')) { find.trail.pop(); show(); el.querySelector('input, [data-back]').focus({ preventScroll: true }); } };
  show();
  return show;
}
