import { store, visible, getFavorites, getRecent, getLists, setList } from '../store.js';
import { applyFilters, itemMeta, ITEM_KINDS, RARITIES, ARMOR_CATS, WEAPON_RANGES, WEAPON_CATS, CAST_TIMES, SIZES } from '../filters.js';
import { esc, featureLine, swapTo } from '../util.js';
import { shareHash } from '../share.js';
import { ask, toast, icon, starBtn, flipStar } from './charui.js';

const TITLES = { spell: 'Spells', item: 'Items', feat: 'Feats', background: 'Backgrounds', species: 'Species', class: 'Classes', rule: 'Rules', monster: 'Monsters', feature: 'Class Features' };
const GROUP_TITLES = { Glossary: 'Rules Glossary' };
// singular labels for rows in lists that mix types
export const TYPE_LABEL = { spell: 'Spell', item: 'Item', feat: 'Feat', background: 'Background', species: 'Species', class: 'Class',
  subclass: 'Subclass', rule: 'Rule', monster: 'Monster', feature: 'Feature' };
const typeOf = (e) => (e.id.startsWith('campaign/') ? 'Campaign' : e.type === 'rule' && e.group === 'Glossary' ? 'Glossary' : e.type === 'rule' && e.group === 'Conditions' ? 'Condition' : TYPE_LABEL[e.type]);
const state = {}; // filter state per list key, kept while the app stays open

const uniq = (list, f) => [...new Set(list.flatMap((e) => [].concat(f(e) ?? [])))].filter((x) => x !== '' && x != null);
const sorted = (a) => a.sort((x, y) => String(x).localeCompare(String(y), undefined, { numeric: true }));
const TRI = [['any', 'Any'], ['yes', 'Yes'], ['no', 'No']];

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

// What a row says: the one fact people scan for (level, CR, rarity; the type in mixed lists), then the rest
function rowText(e, mixed) {
  const more = {
    spell: () => [e.classes.join(', '), [e.casting_time.split(',')[0], e.concentration && 'Concentration'].filter(Boolean).join(', ')],
    item: () => [e.source === 'Unknown' ? '' : e.source, e.attunement && 'Attunement'],
    monster: () => [`AC ${e.ac}`, `HP ${e.hp}`, `${e.xp.toLocaleString()} XP`],
  }[e.type]?.() || [];
  if (mixed) return { fact: typeOf(e), rest: [subline(e), ...more] };
  if (e.type === 'spell') return { fact: e.level ? `Level ${e.level}` : 'Cantrip', rest: [e.school, more[1], more[0]] };
  if (e.type === 'item') return { fact: e.mundane ? '' : e.rarity, rest: [e.item_type, ...more] };
  if (e.type === 'monster') return { fact: `CR ${e.cr}`, rest: [`${e.size} ${e.creature_type}`, ...more] };
  return { fact: '', rest: [subline(e)] };
}

function row(e, favs, opts = {}) {
  const { fact, rest } = rowText(e, opts.mixed);
  const sub = rest.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
  const rm = opts.remove ? `<button class="rm" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)} from the list">${icon('x')}</button>` : '';
  return `<div class="row"><a href="#/e/${esc(e.id)}"><div class="top"><span class="name">${esc(e.name)}</span>${fact ? `<span class="fact">${esc(fact)}</span>` : ''}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</a>
    ${starBtn(e, favs.has(e.id))}${rm}</div>`;
}

function build(main, key, type, all, opts = {}) {
  const f = (state[key] ||= { sort: opts.sorts ? opts.sorts[0][0] : type === 'monster' ? 'cr' : 'az' });
  if (type === 'search') f.typeOf = typeOf;
  const hasFilters = fields(type, all, f).length > 0;
  const sorts = opts.sorts || [['az', 'A-Z'], ['za', 'Z-A']].concat(type === 'spell' || type === 'feature' ? [['level', 'Level']] : [], type === 'monster' ? [['cr', 'CR']] : []);
  const optHtml = (cur, vals) => `<option value="">Any</option>` + vals.map((v) => `<option${String(cur) === String(v) ? ' selected' : ''}>${esc(v)}</option>`).join('');
  const panelHtml = () => fields(type, all, f).map(([k, label, o]) => {
    if (o === 'check') return `<label class="chk"><input type="checkbox" data-k="${k}"${f[k] ? ' checked' : ''}> ${label}</label>`;
    if (o === 'tri') return `<label>${label}<select data-k="${k}">${TRI.map(([v, l]) => `<option value="${v}"${(f[k] || 'any') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
    return `<label>${label}<select data-k="${k}">${optHtml(f[k] ?? '', o)}</select></label>`;
  }).join('');
  const active = () => fields(type, all, f).filter(([k]) => f[k] && f[k] !== 'any');
  const chipText = ([k, label, o]) => (o === 'check' ? label : o === 'tri' ? `${label}: ${f[k]}` : k === 'level' ? (f[k] === '0' ? 'Cantrips' : `Level ${f[k]}`) : k === 'cr' ? `CR ${f[k]}` : f[k]);
  const set = (k, v) => {
    f[k] = v;
    if (k === 'itemType' || (type === 'feature' && k === 'cls')) { // sub-filters depend on this one: drop stale ones
      delete f.armorCat; delete f.weaponRange; delete f.weaponCat;
      if (k === 'cls') delete f.category;
      return true;
    }
    return false;
  };
  main.innerHTML = `${opts.header || ''}<div class="toolbar"><div class="tools"><input type="search" id="q" placeholder="${opts.needQuery ? 'Search everything' : 'Search by name'}" aria-label="${opts.needQuery ? 'Search everything' : 'Search by name'}" autocomplete="off" value="${esc(f.q || '')}">
    <select id="sort" aria-label="Sort">${sorts.map(([v, l]) => `<option value="${v}"${f.sort === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    ${hasFilters ? '<button type="button" id="ftoggle" aria-expanded="false" aria-controls="panel"></button>' : ''}</div></div>
    <div class="panel" id="panel" hidden>${panelHtml()}</div><div class="countline"><span class="count" id="count" role="status"></span><span id="chips"></span></div><div id="rows"></div>`;
  const rows = main.querySelector('#rows');
  const panel = main.querySelector('#panel');
  const draw = () => {
    const on = active();
    const fbtn = main.querySelector('#ftoggle');
    if (fbtn) { fbtn.innerHTML = `${icon('filter')}${on.length ? `Filters (${on.length})` : 'Filters'}`; fbtn.classList.toggle('on', on.length > 0); }
    // what narrows the list stays visible when the panel is closed
    main.querySelector('#chips').innerHTML = on.map((x) => `<button type="button" class="chip" data-off="${x[0]}" aria-label="Remove filter ${esc(chipText(x))}">${esc(chipText(x))}${icon('x')}</button>`).join('')
      + (on.length > 1 ? '<button type="button" class="linkbtn" data-clear>Clear all</button>' : '');
    if (opts.needQuery && !(f.q || '').trim()) {
      main.querySelector('#count').textContent = '';
      rows.innerHTML = '<p class="empty">Type a name to search spells, items, monsters, rules and everything else.</p>';
      return;
    }
    const list = applyFilters(all, f);
    main.querySelector('#count').textContent = `${list.length} ${list.length === 1 ? 'entry' : 'entries'}`;
    const favs = getFavorites();
    rows.innerHTML = list.length ? list.map((e) => row(e, favs, opts)).join('')
      : on.length || f.q ? '<p class="empty">Nothing matches.</p><div class="actions"><button type="button" class="btn" data-clear>Clear search and filters</button></div>'
        : `<p class="empty">${opts.empty || 'Nothing here.'}</p>`;
  };
  const clear = () => { for (const [k] of active()) delete f[k]; f.q = ''; main.querySelector('#q').value = ''; panel.innerHTML = panelHtml(); draw(); };
  main.querySelector('#q').addEventListener('input', (ev) => { f.q = ev.target.value; draw(); });
  main.querySelector('#sort').addEventListener('change', (ev) => { f.sort = ev.target.value; draw(); });
  main.querySelector('#ftoggle')?.addEventListener('click', (ev) => {
    panel.hidden = !panel.hidden;
    ev.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.scrollIntoView({ block: 'nearest' }); // the button sticks to the top of a long list, the panel doesn't
  });
  panel.addEventListener('change', (ev) => {
    const k = ev.target.dataset.k;
    if (set(k, ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value)) {
      panel.innerHTML = panelHtml();
      panel.querySelector(`[data-k="${k}"]`)?.focus();
    }
    draw();
  });
  main.querySelector('.countline').addEventListener('click', (ev) => {
    if (ev.target.closest('[data-clear]')) { for (const [k] of active()) delete f[k]; } else {
      const k = ev.target.closest('[data-off]')?.dataset.off;
      if (!k) return;
      set(k, '');
    }
    panel.innerHTML = panelHtml();
    draw();
  });
  rows.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-clear]')) { clear(); return; }
    const r = ev.target.closest('.rm');
    if (r) {
      const before = all;
      const undo = opts.remove(r.dataset.id);
      all = all.filter((e) => e.id !== r.dataset.id);
      draw();
      toast(`Removed <b>${esc(store.byId.get(r.dataset.id)?.name)}</b>.`, () => { undo(); all = before; if (rows.isConnected) draw(); });
      return;
    }
    const b = ev.target.closest('.star');
    if (b) flipStar(b); // in Favorites the row stays until the page is left, so a slip can be taken back
  });
  draw();
  if (opts.focus && !f.q) main.querySelector('#q').focus({ preventScroll: true });
}

// The first hits for the home page's search box
export function quickResults(q) {
  const list = applyFilters([...store.byId.values()].filter(visible), { q, sort: 'best' });
  if (!list.length) return '<p class="empty">Nothing matches that name.</p>';
  const favs = getFavorites();
  return list.slice(0, 15).map((e) => row(e, favs, { mixed: true })).join('')
    + (list.length > 15 ? `<div class="actions more"><a class="btn allhits" href="#/search">All ${list.length} results</a></div>` : '');
}

export function renderList(main, type, group) {
  let all = (store.byType.get(type) || []).filter(visible);
  if (type === 'rule') all = all.filter((e) => e.group === (group || 'Equipment'));
  let header = '';
  if (type === 'item') { // the wiki's equipment rule pages (weapon properties, armor training, ...) sit above the items
    const rules = (store.byType.get('rule') || []).filter((e) => e.group === 'Equipment' && visible(e));
    if (rules.length) header = `<details class="rulelinks"><summary>Equipment rules${icon('down')}</summary><ul>${rules.map((e) => `<li><a href="#/e/${esc(e.id)}">${esc(e.name)}</a></li>`).join('')}</ul></details>`;
  }
  if (group === 'Unearthed Arcana' && !all.length) header = '<p class="empty">Playtest material is off. Turn on "Unearthed Arcana" in <a href="#/settings">Settings</a>.</p>';
  build(main, `${type}/${group || ''}`, type, all, { header });
  return GROUP_TITLES[group] || group || TITLES[type] || 'List';
}

export function setSearch(q) {
  (state.search ||= { sort: 'best' }).q = q;
}

export function renderSearch(main) {
  const all = [...store.byId.values()].filter(visible);
  build(main, 'search', 'search', all, { mixed: true, needQuery: true, focus: true, sorts: [['best', 'Best'], ['az', 'A-Z'], ['za', 'Z-A']] });
  return 'Search';
}

export function renderRecent(main) {
  const all = getRecent().map((id) => store.byId.get(id)).filter(Boolean);
  delete state.recent; // order changes on every visit
  build(main, 'recent', 'favorites', all, { mixed: true, sorts: [['none', 'Recent'], ['az', 'A-Z']], empty: 'Entries you open are listed here.' });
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
    mixed: true, header, empty: 'This list is empty. Open an entry and use "Add to list".',
    remove: (id) => { const ids = getLists()[name] || []; setList(name, ids.filter((x) => x !== id)); return () => setList(name, ids); },
  });
  main.querySelector('#share').addEventListener('click', () => copyLink(shareHash(name, getLists()[name] || [])));
  main.querySelector('#del').addEventListener('click', () => {
    const ids = getLists()[name] || [];
    setList(name, null);
    swapTo('#/lists');
    toast(`Deleted the list <b>${esc(name)}</b>.`, () => { setList(name, ids); if (location.hash === '#/lists') swapTo('#/lists'); });
  });
  return name;
}

async function copyLink(hash) {
  const url = location.href.split('#')[0] + hash;
  if (navigator.share) {
    try { await navigator.share({ url }); return; } catch (e) { if (e.name === 'AbortError') return; /* unsupported: copy it instead */ }
  }
  try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { prompt('Copy this link:', url); }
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
  main.querySelector('#save').addEventListener('click', async () => {
    const name = (await ask({ title: 'Save this list', ok: 'Save', fields: [{ name: 'name', label: 'List name', value: shared.name }] }))?.name.trim();
    if (!name) return;
    if (getLists()[name] && !await ask({ title: `Replace your list ${name}?`, text: 'You already have a list with this name.', ok: 'Replace', danger: true })) return;
    setList(name, all.map((e) => e.id));
    location.hash = `#/lists/${encodeURIComponent(name)}`;
  });
  return shared.name;
}

export function renderFavorites(main) {
  const favs = getFavorites();
  const all = [...favs].map((id) => store.byId.get(id)).filter(Boolean);
  build(main, 'favorites', 'favorites', all, { mixed: true, empty: 'No favorites yet. Tap the star next to any entry to keep it here.' });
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
    main.innerHTML = `<form class="tools" id="new"><input id="name" placeholder="New list name" aria-label="New list name" maxlength="100" autocomplete="off" required>
      <button type="submit">Add list</button></form>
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
