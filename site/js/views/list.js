import { store, visible, getFavorites, toggleFavorite, getRecent, getLists, setList } from '../store.js';
import { applyFilters, itemMeta, ITEM_KINDS, RARITIES, ARMOR_CATS, WEAPON_RANGES, WEAPON_CATS, CAST_TIMES, SIZES } from '../filters.js';
import { esc, featureLine } from '../util.js';
import { shareHash } from '../share.js';

const TITLES = { spell: 'Spells', item: 'Items', feat: 'Feats', background: 'Backgrounds', species: 'Species', class: 'Classes', rule: 'Rules', monster: 'Monsters', feature: 'Class Features' };
const GROUP_TITLES = { Glossary: 'Rules Glossary' };
// singular labels for rows in lists that mix types
export const TYPE_LABEL = { spell: 'Spell', item: 'Item', feat: 'Feat', background: 'Background', species: 'Species', class: 'Class',
  subclass: 'Subclass', rule: 'Rule', monster: 'Monster', feature: 'Feature' };
const typeOf = (e) => (e.id.startsWith('campaign/') ? 'Campaign' : e.type === 'rule' && e.group === 'Glossary' ? 'Glossary' : e.type === 'rule' && e.group === 'Conditions' ? 'Condition' : TYPE_LABEL[e.type]);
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
      ['castTime', 'Casting Time', CAST_TIMES],
      ['concentration', 'Concentration', 'check'], ['ritual', 'Ritual', 'check'],
      ['verbal', 'Verbal', 'tri'], ['somatic', 'Somatic', 'tri'], ['material', 'Material', 'tri'],
      ['costly', 'Material with a GP cost', 'check'],
    ];
  }
  if (type === 'item') {
    const present = (all, get) => all.filter((v) => entries.some((e) => [].concat(get(itemMeta(e))).includes(v)));
    return [
      ['magic', 'Magic Item', 'tri'],
      ['itemType', 'Item Type', present(ITEM_KINDS, (m) => m.kind)],
      ...(f.itemType === 'Armor' ? [['armorCat', 'Armor Category', ARMOR_CATS]] : []),
      ...(f.itemType === 'Weapon' ? [['weaponRange', 'Weapon Range', WEAPON_RANGES], ['weaponCat', 'Weapon Category', WEAPON_CATS]] : []),
      ['rarity', 'Item Rarity', present(RARITIES, (m) => m.rarities)],
      ['attunement', 'Requires Attunement', 'tri'], ['cursed', 'Cursed Item', 'tri'],
    ];
  }
  if (type === 'monster') {
    const crs = [...new Map(entries.map((e) => [e.cr, e.cr_num])).entries()].sort((a, b) => a[1] - b[1]).map(([c]) => c);
    return [['cr', 'Challenge Rating', crs], ['ctype', 'Creature Type', sorted(uniq(entries, (e) => e.creature_type))],
      ['size', 'Size', SIZES.filter((z) => entries.some((e) => (e.size || '').includes(z)))]];
  }
  if (type === 'search') return [['type', 'Type', sorted(uniq(entries, typeOf))]];
  if (type === 'feature') {
    const inCls = f.cls ? entries.filter((e) => e.classes.includes(f.cls)) : entries;
    return [['cls', 'Class', sorted(uniq(entries, (e) => e.classes))], ['category', 'Class, subclass or option list', sorted(uniq(inCls, (e) => e.category))],
      ['level', 'Level', sorted(uniq(entries, (e) => e.level || null))]];
  }
  const cats = sorted(uniq(entries, (e) => e.category));
  return (type === 'feat' || type === 'rule') && cats.length ? [['category', 'Category', cats]] : [];
}

export function subline(e) {
  if (e.type === 'spell') return e.level === 0 ? `${e.school} cantrip` : `Level ${e.level} ${e.school}`;
  if (e.type === 'item') return e.mundane ? e.item_type : `${e.item_type}, ${e.rarity}`;
  if (e.type === 'feat') return e.category;
  if (e.type === 'monster') return `${e.size} ${e.creature_type}, CR ${e.cr}`;
  if (e.type === 'feature') return featureLine(e);
  if (e.type === 'rule' && e.category) return e.category;
  return e.source === 'Unknown' ? '' : e.source;
}

function row(e, favs, opts = {}) {
  let third = '';
  if (e.type === 'spell') {
    third = `<span>${esc(e.classes.join(', '))}</span><span>${esc(e.casting_time)}${e.concentration ? ' <b>C</b>' : ''}</span>`;
  } else if (e.type === 'item') {
    third = `<span>${e.source === 'Unknown' ? '' : esc(e.source)}</span><span>${e.attunement ? 'Attunement' : ''}</span>`;
  } else if (e.type === 'monster') {
    third = `<span>AC ${esc(e.ac)} · HP ${esc(e.hp)}</span><span>${esc(e.xp.toLocaleString())} XP</span>`;
  }
  const kind = opts.mixed ? ` <span class="kind">${esc(typeOf(e))}</span>` : '';
  const rm = opts.remove ? `<button class="rm" data-id="${esc(e.id)}" aria-label="Remove from list">✕</button>` : '';
  return `<div class="row"><a href="#/e/${esc(e.id)}"><div class="name">${esc(e.name)}${kind}</div>${subline(e) ? `<div class="sub">${esc(subline(e))}</div>` : ''}${third ? `<div class="third">${third}</div>` : ''}</a>
    <button class="star${favs.has(e.id) ? ' on' : ''}" data-id="${esc(e.id)}" aria-label="Favorite">${favs.has(e.id) ? '★' : '☆'}</button>${rm}</div>`;
}

function build(main, key, type, all, opts = {}) {
  const f = (state[key] ||= { sort: opts.sorts ? opts.sorts[0][0] : type === 'monster' ? 'cr' : 'az' });
  if (type === 'search') f.typeOf = typeOf;
  const hasFilters = fields(type, all, f).length > 0;
  const sorts = opts.sorts || [['az', 'A-Z'], ['za', 'Z-A']].concat(type === 'spell' || type === 'feature' ? [['level', 'Level']] : [], type === 'monster' ? [['cr', 'CR']] : []);
  const optHtml = (cur, vals) => `<option value="">Any</option>` + vals.map((v) => `<option${String(cur) === String(v) ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const panelHtml = () => fields(type, all, f).map(([k, label, o]) => {
    if (o === 'check') return `<label class="chk"><input type="checkbox" data-k="${k}"${f[k] ? ' checked' : ''}> ${label}</label>`;
    if (o === 'tri') return `<label>${label}<select data-k="${k}">${TRI.map((v) => `<option${(f[k] || 'any') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
    return `<label>${label}<select data-k="${k}">${optHtml(f[k] ?? '', o)}</select></label>`;
  }).join('');
  main.innerHTML = `${opts.header || ''}<div class="tools"><input type="search" id="q" placeholder="${opts.needQuery ? 'Search everything' : 'Search'}" value="${esc(f.q || '')}">
    <select id="sort" aria-label="Sort">${sorts.map(([v, l]) => `<option value="${v}"${f.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    ${hasFilters ? '<button type="button" id="ftoggle">Filter</button>' : ''}</div>
    <div class="panel" id="panel" hidden>${panelHtml()}</div><div class="count" id="count"></div><div id="rows"></div>`;
  const rows = main.querySelector('#rows');
  const draw = () => {
    if (opts.needQuery && !(f.q || '').trim()) {
      main.querySelector('#count').textContent = '';
      rows.innerHTML = '<p class="empty">Type a name to search all sections.</p>';
      return;
    }
    const list = applyFilters(all, f);
    main.querySelector('#count').textContent = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;
    const favs = getFavorites();
    rows.innerHTML = list.length ? list.map((e) => row(e, favs, opts)).join('') : '<p class="empty">Nothing here.</p>';
  };
  main.querySelector('#q').addEventListener('input', (ev) => { f.q = ev.target.value; draw(); });
  main.querySelector('#sort').addEventListener('change', (ev) => { f.sort = ev.target.value; draw(); });
  main.querySelector('#ftoggle')?.addEventListener('click', () => { const p = main.querySelector('#panel'); p.hidden = !p.hidden; });
  main.querySelector('#panel').addEventListener('change', (ev) => {
    const k = ev.target.dataset.k;
    f[k] = ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value;
    if (k === 'itemType' || (type === 'feature' && k === 'cls')) { // sub-filters depend on this one: drop stale ones, redraw the panel
      delete f.armorCat; delete f.weaponRange; delete f.weaponCat;
      if (k === 'cls') delete f.category;
      ev.currentTarget.innerHTML = panelHtml();
    }
    draw();
  });
  rows.addEventListener('click', (ev) => {
    const r = ev.target.closest('.rm');
    if (r) {
      opts.remove(r.dataset.id);
      all = all.filter((e) => e.id !== r.dataset.id);
      draw();
      return;
    }
    const b = ev.target.closest('.star');
    if (!b) return;
    const on = toggleFavorite(b.dataset.id);
    b.classList.toggle('on', on);
    b.textContent = on ? '★' : '☆';
    if (opts.favorites && !on) draw();
  });
  draw();
  if (opts.focus) {
    const q = main.querySelector('#q');
    q.focus();
    q.setSelectionRange(q.value.length, q.value.length);
  }
}

export function renderList(main, type, group) {
  let all = (store.byType.get(type) || []).filter(visible);
  if (type === 'rule') all = all.filter((e) => e.group === (group || 'Equipment'));
  let header = '';
  if (type === 'item') { // the wiki's equipment rule pages (weapon properties, armor training, ...) sit above the items
    const rules = (store.byType.get('rule') || []).filter((e) => e.group === 'Equipment' && visible(e));
    if (rules.length) header = `<p class="links">Rules: ${rules.map((e) => `<a href="#/e/${esc(e.id)}">${esc(e.name)}</a>`).join(' · ')}</p>`;
  }
  if (group === 'Unearthed Arcana' && !all.length) header = '<p class="empty">Playtest material is off. Turn on "Unearthed Arcana" in <a href="#/settings">Settings</a>.</p>';
  build(main, `${type}/${group || ''}`, type, all, { header });
  return GROUP_TITLES[group] || group || TITLES[type] || 'List';
}

export function setSearch(q) {
  (state.search ||= { sort: 'az' }).q = q;
}

export function renderSearch(main) {
  const all = [...store.byId.values()].filter(visible);
  build(main, 'search', 'search', all, { mixed: true, needQuery: true, focus: true });
  return 'Search';
}

export function renderRecent(main) {
  const all = getRecent().map((id) => store.byId.get(id)).filter(Boolean);
  delete state.recent; // order changes on every visit
  build(main, 'recent', 'favorites', all, { mixed: true, sorts: [['none', 'Recent'], ['az', 'A-Z']] });
  return 'Recent';
}

export function renderNamedList(main, name) {
  const ids = getLists()[name];
  if (!ids) {
    main.innerHTML = '<p class="empty">List not found.</p>';
    return 'Not found';
  }
  const all = ids.map((id) => store.byId.get(id)).filter(Boolean);
  const header = `<div class="actions"><button type="button" class="btn" id="share">Share link</button>
    <button type="button" class="btn" id="del">Delete list</button></div>`;
  build(main, `list:${name}`, 'favorites', all, {
    mixed: true, header, remove: (id) => setList(name, (getLists()[name] || []).filter((x) => x !== id)),
  });
  main.querySelector('#share').addEventListener('click', () => copyLink(shareHash(name, getLists()[name] || [])));
  main.querySelector('#del').addEventListener('click', () => {
    if (confirm(`Delete the list "${name}"?`)) { setList(name, null); location.hash = '#/lists'; }
  });
  return name;
}

async function copyLink(hash) {
  const url = location.href.split('#')[0] + hash;
  if (navigator.share) {
    try { await navigator.share({ url }); return; } catch { /* cancelled or unsupported: fall through */ }
  }
  try { await navigator.clipboard.writeText(url); alert('Link copied.'); } catch { prompt('Copy this link:', url); }
}

export function renderShared(main, shared) {
  if (!shared) {
    main.innerHTML = '<p class="empty">This share link is broken.</p>';
    return 'Shared list';
  }
  const all = shared.ids.map((id) => store.byId.get(id)).filter(Boolean);
  const missing = shared.ids.length - all.length;
  const header = `<div class="actions"><button type="button" class="btn" id="save">Save as my list</button></div>
    ${missing ? `<p class="empty">${missing} entr${missing === 1 ? 'y is' : 'ies are'} not in this data.</p>` : ''}`;
  delete state.shared;
  build(main, 'shared', 'favorites', all, { mixed: true, header });
  main.querySelector('#save').addEventListener('click', () => {
    const name = prompt('List name', shared.name)?.trim();
    if (!name) return;
    if (getLists()[name] && !confirm(`Replace your list "${name}"?`)) return;
    setList(name, all.map((e) => e.id));
    location.hash = `#/lists/${encodeURIComponent(name)}`;
  });
  return shared.name;
}

export function renderFavorites(main) {
  const favs = getFavorites();
  const all = [...favs].map((id) => store.byId.get(id)).filter(Boolean);
  build(main, 'favorites', 'favorites', all, { favorites: true, mixed: true });
  return 'Favorites';
}

// A class's spell list as a normal searchable spell list, sorted by level.
export function renderClassSpells(container, className) {
  const key = `class-spells/${className}`;
  state[key] ||= { sort: 'level' };
  const all = (store.byType.get('spell') || []).filter((e) => visible(e) && e.classes.includes(className));
  build(container, key, 'spell', all);
}

export function renderLists(main) {
  const draw = () => {
    const lists = getLists();
    const names = Object.keys(lists).sort((a, b) => a.localeCompare(b));
    main.innerHTML = `<form class="tools" id="new"><input id="name" placeholder="New list name" maxlength="100" required>
      <button type="submit">Add</button></form>
      ${names.length ? names.map((n) => `<div class="row"><a href="#/lists/${esc(encodeURIComponent(n))}"><div class="name">${esc(n)}</div>
        <div class="sub">${lists[n].length} ${lists[n].length === 1 ? 'entry' : 'entries'}</div></a></div>`).join('')
        : '<p class="empty">No lists yet. Make one here, or add an entry to a list from its page.</p>'}`;
    main.querySelector('#new').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const n = main.querySelector('#name').value.trim();
      if (n && !getLists()[n]) setList(n, []);
      draw();
    });
  };
  draw();
  return 'Lists';
}
