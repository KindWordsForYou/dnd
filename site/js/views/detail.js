import { store, getFavorites, toggleFavorite } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';

export function renderDetail(main, e) {
  if (!e) {
    main.innerHTML = '<p class="empty">Entry not found (it may be hidden by the source filter or missing from the data).</p>';
    return 'Not found';
  }
  const cls = e.type === 'subclass' ? store.byId.get(e.class) : null;
  const m = meta(e) || (cls ? `${cls.name} subclass` : '');
  main.innerHTML = `<div class="detail-head"><h2>${esc(e.name)}</h2><div>${e.source === 'Unknown' ? '' : `<span class="tag">${esc(e.source)}</span>`}
    <button class="star${getFavorites().has(e.id) ? ' on' : ''}" aria-label="Favorite">${getFavorites().has(e.id) ? '★' : '☆'}</button></div></div>
    ${m ? `<div class="metaline">${esc(m)}</div>` : ''}
    <div class="content">${e.html || ''}</div>`;
  const star = main.querySelector('.star');
  star.addEventListener('click', () => {
    const on = toggleFavorite(e.id);
    star.classList.toggle('on', on);
    star.textContent = on ? '★' : '☆';
  });
  wrapTables(main.querySelector('.content'));
  return e.name;
}
