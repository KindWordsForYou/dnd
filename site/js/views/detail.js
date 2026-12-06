import { store, getFavorites, toggleFavorite, getLists, toggleInList, setList, getCompare, toggleCompare } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';
import { addToEncounter } from './combat.js';

// Lists, compare and encounter controls under an entry's title.
function actions(e) {
  const inCmp = getCompare().includes(e.id);
  return `<div class="actions">
    <button type="button" class="btn" id="lists" aria-expanded="false">Lists…</button>
    <button type="button" class="btn${inCmp ? ' on' : ''}" id="cmp">${inCmp ? 'Comparing' : 'Compare'}</button>
    ${e.type === 'monster' ? '<button type="button" class="btn" id="enc">+ Encounter</button>' : ''}
  </div><div class="panel" id="lpanel" hidden></div>`;
}

function listPanel(e) {
  const lists = getLists();
  return Object.keys(lists).sort((a, b) => a.localeCompare(b)).map((n) =>
    `<label class="chk"><input type="checkbox" data-l="${esc(n)}"${lists[n].includes(e.id) ? ' checked' : ''}> ${esc(n)}</label>`).join('')
    + '<form id="lnew" class="tools"><input id="lname" placeholder="New list" maxlength="100" required><button type="submit">Add</button></form>';
}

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
    ${actions(e)}
    <div class="content">${e.html || ''}</div>`;
  const star = main.querySelector('.star');
  star.addEventListener('click', () => {
    const on = toggleFavorite(e.id);
    star.classList.toggle('on', on);
    star.textContent = on ? '★' : '☆';
  });
  const panel = main.querySelector('#lpanel');
  const lbtn = main.querySelector('#lists');
  lbtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    lbtn.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.innerHTML = listPanel(e);
  });
  panel.addEventListener('change', (ev) => { if (ev.target.dataset.l) toggleInList(ev.target.dataset.l, e.id); });
  panel.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const n = panel.querySelector('#lname').value.trim();
    if (n) setList(n, (getLists()[n] || []).concat(e.id));
    panel.innerHTML = listPanel(e);
  });
  const cmp = main.querySelector('#cmp');
  cmp.addEventListener('click', () => {
    const on = toggleCompare(e.id);
    cmp.classList.toggle('on', on);
    cmp.textContent = on ? 'Comparing' : 'Compare';
    if (on && getCompare().length > 1 && !main.querySelector('#cmplink')) cmp.insertAdjacentHTML('afterend', ' <a id="cmplink" href="#/compare">Open compare</a>');
  });
  main.querySelector('#enc')?.addEventListener('click', (ev) => {
    ev.target.textContent = `In encounter (${addToEncounter(e.id)})`;
  });
  wrapTables(main.querySelector('.content'));
  return e.name;
}
