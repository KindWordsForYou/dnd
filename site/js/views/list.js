import { store, visible, getFavorites, toggleFavorite } from '../store.js';
import { applyFilters, itemMeta, ITEM_KINDS, RARITIES, ARMOR_CATS, WEAPON_RANGES, WEAPON_CATS } from '../filters.js';
import { esc } from '../util.js';

const TITLES = { spell: 'Spells', item: 'Magic Items', feat: 'Feats', background: 'Backgrounds', species: 'Species', class: 'Classes', rule: 'Rules' };
const state = {}; // filter state per list key, kept while the app stays open

const uniq = (list, f) => [...new Set(list.flatMap((e) => [].concat(f(e) ?? [])))].filter((x) => x !== '' && x != null);
const sorted = (a) => a.sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true }));
const TRI = ['any', 'yes', 'no'];

// Filter panel fields per type: [key, label, options | 'check' | 'tri']
function fields(type, entries, f = {}) {
  if (type === 'spell') {
    return [
      ['cls', 'Class', sorted(uniq(entries, (e) => e.classes))],
      ['level', 'Level', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]],
      ['school', 'School', sorted(uniq(entries, (e) => e.school))],
      ['concentration', 'Concentration', 'check'], ['ritual', 'Ritual', 'check'],
    ];
  }
  if (type === 'item') {
    const present = (all, get) => all.filter((v) => entries.some((e) => [].concat(get(itemMeta(e))).includes(v)));
    return [
      ['itemType', 'Item Type', present(ITEM_KINDS, (m) => m.kind)],
      ...(f.itemType === 'Armor' ? [['armorCat', 'Armor Category', ARMOR_CATS]] : []),
      ...(f.itemType === 'Weapon' ? [['weaponRange', 'Weapon Range', WEAPON_RANGES], ['weaponCat', 'Weapon Category', WEAPON_CATS]] : []),
      ['rarity', 'Item Rarity', present(RARITIES, (m) => m.rarities)],
      ['attunement', 'Requires Attunement', 'tri'], ['cursed', 'Cursed Item', 'tri'],
    ];
  }
  if (type === 'feat') return [['category', 'Category', sorted(uniq(entries, (e) => e.category))]];
  return [];
}

export function subline(e) {
  if (e.type === 'spell') return e.level === 0 ? `${e.school} cantrip` : `Level ${e.level} ${e.school}`;
  if (e.type === 'item') return `${e.item_type}, ${e.rarity}`;
  if (e.type === 'feat') return e.category;
  return e.source === 'Unknown' ? '' : e.source;
}

function row(e, favs) {
  let third = '';
  if (e.type === 'spell') {
    third = `<span>${esc(e.classes.join(', '))}</span><span>${esc(e.casting_time)}${e.concentration ? ' <b>C</b>' : ''}</span>`;
  } else if (e.type === 'item') {
    third = `<span>${esc(e.source)}</span><span>${e.attunement ? 'Attunement' : ''}</span>`;
  }
  return `<div class="row"><a href="#/e/${esc(e.id)}"><div class="name">${esc(e.name)}</div>${subline(e) ? `<div class="sub">${esc(subline(e))}</div>` : ''}${third ? `<div class="third">${third}</div>` : ''}</a>
    <button class="star${favs.has(e.id) ? ' on' : ''}" data-id="${esc(e.id)}" aria-label="Favorite">${favs.has(e.id) ? '★' : '☆'}</button></div>`;
}

function build(main, key, type, all, opts = {}) {
  const f = (state[key] ||= { sort: 'az' });
  const hasFilters = fields(type, all, f).length > 0;
  const sorts = [['az', 'A-Z'], ['za', 'Z-A']].concat(type === 'spell' ? [['level', 'Level']] : []);
  const optHtml = (cur, vals) => `<option value="">Any</option>` + vals.map((v) => `<option${String(cur) === String(v) ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const panelHtml = () => fields(type, all, f).map(([k, label, o]) => {
    if (o === 'check') return `<label class="chk"><input type="checkbox" data-k="${k}"${f[k] ? ' checked' : ''}> ${label}</label>`;
    if (o === 'tri') return `<label>${label}<select data-k="${k}">${TRI.map((v) => `<option${(f[k] || 'any') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
    return `<label>${label}<select data-k="${k}">${optHtml(f[k] ?? '', o)}</select></label>`;
  }).join('');
  main.innerHTML = `<div class="tools"><input type="search" id="q" placeholder="Search" value="${esc(f.q || '')}">
    <select id="sort" aria-label="Sort">${sorts.map(([v, l]) => `<option value="${v}"${f.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    ${hasFilters ? '<button type="button" id="ftoggle">Filter</button>' : ''}</div>
    <div class="panel" id="panel" hidden>${panelHtml()}</div><div class="count" id="count"></div><div id="rows"></div>`;
  const rows = main.querySelector('#rows');
  const draw = () => {
    const list = applyFilters(all, f);
    main.querySelector('#count').textContent = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;
    const favs = getFavorites();
    rows.innerHTML = list.length ? list.map((e) => row(e, favs)).join('') : '<p class="empty">Nothing here.</p>';
  };
  main.querySelector('#q').addEventListener('input', (ev) => { f.q = ev.target.value; draw(); });
  main.querySelector('#sort').addEventListener('change', (ev) => { f.sort = ev.target.value; draw(); });
  main.querySelector('#ftoggle')?.addEventListener('click', () => { const p = main.querySelector('#panel'); p.hidden = !p.hidden; });
  main.querySelector('#panel').addEventListener('change', (ev) => {
    const k = ev.target.dataset.k;
    f[k] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    if (k === 'itemType') { // sub-filters depend on the type: drop stale ones and redraw the panel
      delete f.armorCat; delete f.weaponRange; delete f.weaponCat;
      ev.currentTarget.innerHTML = panelHtml();
    }
    draw();
  });
  rows.addEventListener('click', (ev) => {
    const b = ev.target.closest('.star');
    if (!b) return;
    const on = toggleFavorite(b.dataset.id);
    b.classList.toggle('on', on);
    b.textContent = on ? '★' : '☆';
    if (opts.favorites && !on) draw();
  });
  draw();
}

export function renderList(main, type, group) {
  let all = (store.byType.get(type) || []).filter(visible);
  if (type === 'rule') all = all.filter((e) => e.group === (group || 'Equipment'));
  build(main, `${type}/${group || ''}`, type, all);
  return group || TITLES[type] || 'List';
}

export function renderFavorites(main) {
  const favs = getFavorites();
  const all = [...favs].map((id) => store.byId.get(id)).filter(Boolean);
  build(main, 'favorites', 'favorites', all, { favorites: true });
  return 'Favorites';
}

// A class's spell list as a normal searchable spell list, sorted by level.
export function renderClassSpells(container, className) {
  const key = `class-spells/${className}`;
  state[key] ||= { sort: 'level' };
  const all = (store.byType.get('spell') || []).filter((e) => visible(e) && e.classes.includes(className));
  build(container, key, 'spell', all);
}
