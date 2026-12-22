import { store, getFavorites, toggleFavorite, getLists, toggleInList, setList, getCompare, toggleCompare } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';
import { addToEncounter } from './combat.js';
import { getChars, saveChar, normalize } from '../character.js';
import { nameBonus } from '../rules.js';

const FOR_CHAR = { spell: 'spells', item: 'items', feat: 'feats', feature: 'extras' }; // entry type -> character field

// Lists, compare and encounter controls under an entry's title.
function actions(e) {
  const inCmp = getCompare().includes(e.id);
  return `<div class="actions">
    <button type="button" class="btn" id="lists" aria-expanded="false">Lists…</button>
    <button type="button" class="btn${inCmp ? ' on' : ''}" id="cmp">${inCmp ? 'Comparing' : 'Compare'}</button>
    ${e.type === 'monster' ? '<button type="button" class="btn" id="enc">+ Encounter</button>' : ''}
    ${FOR_CHAR[e.type] ? '<button type="button" class="btn" id="chars" aria-expanded="false">Character…</button>' : ''}
  </div><div class="panel" id="lpanel" hidden></div><div class="panel" id="cpanel" hidden></div>`;
}

function listPanel(e) {
  const lists = getLists();
  return Object.keys(lists).sort((a, b) => a.localeCompare(b)).map((n) =>
    `<label class="chk"><input type="checkbox" data-l="${esc(n)}"${lists[n].includes(e.id) ? ' checked' : ''}> ${esc(n)}</label>`).join('')
    + '<form id="lnew" class="tools"><input id="lname" placeholder="New list" maxlength="100" required><button type="submit">Add</button></form>';
}

const has = (ch, e) => {
  const f = FOR_CHAR[e.type];
  if (f === 'extras') return ch.extras.includes(e.id);
  return ch[f].filter((x) => x.id === e.id).length;
};

// One row per character: a checkbox (spells, feats, features) or "Add one" (items, which can repeat).
function charPanel(e) {
  const chars = Object.values(getChars()).map(normalize).sort((a, b) => a.name.localeCompare(b.name));
  if (!chars.length) return '<p class="empty">No characters yet. <a href="#/chars">Make one</a>.</p>';
  return chars.map((ch) => {
    const n = has(ch, e);
    const fixed = e.type === 'feat' && ch.feats.some((f) => f.id === e.id && f.src !== 'Other');
    if (e.type === 'item') {
      return `<div class="line"><a href="#/char/${esc(ch.id)}/gear">${esc(ch.name)}</a>${n ? ` <span class="dim">has ${n}</span>` : ''}
        <button type="button" class="chip" data-c="${esc(ch.id)}">Add one</button></div>`;
    }
    return `<label class="chk"><input type="checkbox" data-c="${esc(ch.id)}"${n ? ' checked' : ''}${fixed ? ' disabled' : ''}> ${esc(ch.name)}${fixed ? ' <span class="dim">(from background or level)</span>' : ''}</label>`;
  }).join('');
}

function toggleChar(e, id, on) {
  const ch = normalize(getChars()[id]);
  const f = FOR_CHAR[e.type];
  if (f === 'extras') ch.extras = on ? [...new Set(ch.extras.concat(e.id))] : ch.extras.filter((x) => x !== e.id);
  else if (f === 'items') ch.items.push({ id: e.id, qty: 1, eq: false, att: false, bonus: nameBonus(e.name) });
  else if (on) ch[f].push(f === 'spells' ? { id: e.id, prep: false } : { id: e.id, lvl: 0, src: 'Other', asi: {} });
  else ch[f] = ch[f].filter((x) => x.id !== e.id || (f === 'feats' && x.src !== 'Other'));
  saveChar(ch);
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
    ${e.href ? `<p class="links"><a href="${esc(e.href)}">Open in the ${esc(e.classes[0])} page</a></p>` : ''}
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
  const cpanel = main.querySelector('#cpanel');
  const cbtn = main.querySelector('#chars');
  cbtn?.addEventListener('click', () => {
    cpanel.hidden = !cpanel.hidden;
    cbtn.setAttribute('aria-expanded', String(!cpanel.hidden));
    if (!cpanel.hidden) cpanel.innerHTML = charPanel(e);
  });
  cpanel.addEventListener('change', (ev) => { if (ev.target.dataset.c) toggleChar(e, ev.target.dataset.c, ev.target.checked); });
  cpanel.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-c]');
    if (!b) return;
    toggleChar(e, b.dataset.c, true);
    cpanel.innerHTML = charPanel(e);
  });
  main.querySelector('#enc')?.addEventListener('click', (ev) => {
    ev.target.textContent = `In encounter (${addToEncounter(e.id)})`;
  });
  wrapTables(main.querySelector('.content'));
  return e.name;
}
