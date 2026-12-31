import { store, getFavorites, getLists, toggleInList, setList, getCompare, toggleCompare } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';
import { addToEncounter } from './combat.js';
import { getChars, saveChar, normalize } from '../character.js';
import { itemBonus } from '../rules.js';
import { journal, heading, byDate, dateText } from '../journal.js';
import { findEntry, isDM, party, savePage } from '../party.js';
import { pageOf, topPic, morePics, factsHtml, secretHtml, familyHtml, sideHtml, bigPics } from './worldparts.js';
import { fillPics } from '../images.js';
import { ownMap } from '../atlas.js';
import { starBtn, flipStar, toast } from './charui.js';

const FOR_CHAR = { spell: 'spells', item: 'items', feat: 'feats', feature: 'extras' }; // entry type -> character field

const listText = (e) => { const n = Object.values(getLists()).filter((ids) => ids.includes(e.id)).length; return n ? `In ${n} list${n === 1 ? '' : 's'}` : 'Add to list'; };
function compareHtml(e) {
  const cmp = getCompare();
  const on = cmp.includes(e.id);
  return `<button type="button" class="btn${on ? ' on' : ''}" id="cmp" aria-pressed="${on}">Compare</button>${on && cmp.length > 1 ? ` <a href="#/compare">Open compare (${cmp.length})</a>` : ''}`;
}

// Lists, compare and encounter controls under an entry's title.
function actions(e) {
  return `<div class="actions">
    ${FOR_CHAR[e.type] ? '<button type="button" class="btn" id="chars" aria-expanded="false" aria-controls="cpanel">Add to character</button>' : ''}
    ${e.type === 'monster' ? '<button type="button" class="btn" id="enc">Add to encounter</button>' : ''}
    <button type="button" class="btn" id="lists" aria-expanded="false" aria-controls="lpanel">${listText(e)}</button>
    ${e.id.startsWith('campaign/') ? '' : `<span id="cmpbox">${compareHtml(e)}</span>`}
  </div><div class="panel" id="lpanel" hidden></div><div class="panel" id="cpanel" hidden></div>`;
}

function listPanel(e) {
  const lists = getLists();
  return Object.keys(lists).sort((a, b) => a.localeCompare(b)).map((n) =>
    `<label class="chk"><input type="checkbox" data-l="${esc(n)}"${lists[n].includes(e.id) ? ' checked' : ''}> ${esc(n)}</label>`).join('')
    + '<form id="lnew" class="tools"><input id="lname" placeholder="New list" aria-label="New list" autocomplete="off" maxlength="100" required><button type="submit">Add</button></form>';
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
  else if (f === 'items') ch.items.push({ id: e.id, qty: 1, eq: false, att: false, bonus: itemBonus(e), ...(e.brew ? { name: e.name } : {}) });
  else if (on) ch[f].push(f === 'spells' ? { id: e.id, prep: false } : { id: e.id, lvl: 0, src: 'Other', asi: {} });
  else ch[f] = ch[f].filter((x) => x.id !== e.id || (f === 'feats' && x.src !== 'Other'));
  saveChar(ch);
}

// Journal entries that mention this one, by [[link]] or, for the campaign, by name
function mentions(e) {
  const name = e.name.replace(/^The /, '');
  const hits = Object.values(journal.all()).filter((j) => [...String(j.text).matchAll(/\[\[([^\]|]+)/g)].some((m) => findEntry(m[1].trim())?.id === e.id) || (e.id.startsWith('campaign/') && name.length > 2 && String(j.text).includes(name))).sort(byDate);
  return hits.length ? `<h3>In your journal</h3>${hits.map((j) => `<div class="line"><span><a href="#/journal/${esc(j.id)}">${esc(heading(j))}</a> <span class="dim">${esc(dateText(j.date))}</span></span></div>`).join('')}` : '';
}

// framed: the campaign's own page around it (world.js) shows what belongs to it
export function renderDetail(main, e, { framed = false } = {}) {
  if (!e) {
    main.innerHTML = '<p class="empty">Entry not found. Its source may be turned off in <a href="#/settings">Settings</a>.</p>';
    return 'Not found';
  }
  const cls = e.type === 'subclass' ? store.byId.get(e.class) : null;
  const world = e.id.startsWith('campaign/') && !!party();
  const p = pageOf(e);
  const m = meta(e) || (cls ? `${cls.name} subclass` : world ? e.group : '');
  main.innerHTML = `<div class="detail-head"><h2>${esc(e.name)}</h2>${starBtn(e, getFavorites().has(e.id))}</div>
    <div class="metaline">${esc(m)}${e.source === 'Unknown' ? '' : ` <span class="tag">${esc(e.source)}</span>`}</div>
    ${e.href ? `<p class="links"><a href="${esc(e.href)}">Open in the ${esc(e.classes[0])} page</a></p>` : ''}
    ${world && ownMap()?.from === e.id ? `<p class="links"><a href="#/campaign/world/map/${ownMap().id}">Open it as a map with pins</a></p>` : ''}
    ${e.brew && !e.by ? `<p class="links"><a href="#/brew/${esc(e.brew)}">Edit this homebrew</a></p>` : ''}
    ${world ? `<div class="worldbit">${p && isDM() ? `<div class="actions"><a class="btn" href="#/campaign/world/edit/${esc(p.id)}">Edit</a><label class="chk"><input type="checkbox" id="open"${p.shown ? ' checked' : ''}> Players can read this</label></div>` : ''}${p ? topPic(p) + factsHtml(p) : ''}</div>` : actions(e)}
    <div class="content t-${e.type}">${e.html || ''}</div>
    ${world ? `${p ? `${secretHtml(p)}<div class="worldbit">${morePics(p)}</div>` : ''}${familyHtml(e.id)}${framed ? '' : `<div class="side">${sideHtml(e)}</div>`}` : ''}${mentions(e)}${world ? actions(e) : ''}`;
  main.querySelectorAll('.worldbit').forEach(bigPics);
  main.querySelector('#open')?.addEventListener('change', (ev) => {
    savePage({ ...pageOf(e), shown: ev.target.checked });
    toast(ev.target.checked ? `Players can now read <b>${esc(e.name)}</b>.` : `<b>${esc(e.name)}</b> is hidden again.`);
    if (!framed) { renderDetail(main, store.byId.get(e.id)); fillPics(main); }
    window.dispatchEvent(new CustomEvent('dnd-party'));
  });
  const star = main.querySelector('.star');
  star.addEventListener('click', () => flipStar(star));
  const panel = main.querySelector('#lpanel');
  const lbtn = main.querySelector('#lists');
  lbtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    lbtn.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.innerHTML = listPanel(e);
  });
  panel.addEventListener('change', (ev) => { if (ev.target.dataset.l) { toggleInList(ev.target.dataset.l, e.id); lbtn.textContent = listText(e); } });
  panel.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const n = panel.querySelector('#lname').value.trim();
    if (n) setList(n, (getLists()[n] || []).concat(e.id));
    panel.innerHTML = listPanel(e);
    lbtn.textContent = listText(e);
  });
  const cmpBox = main.querySelector('#cmpbox');
  cmpBox?.addEventListener('click', (ev) => {
    if (!ev.target.closest('#cmp')) return;
    const before = getCompare();
    const on = toggleCompare(e.id);
    cmpBox.innerHTML = compareHtml(e);
    cmpBox.querySelector('#cmp').focus();
    const out = before.find((x) => !getCompare().includes(x) && x !== e.id);
    if (out) toast(`Compare only fits three, so <b>${esc(store.byId.get(out)?.name || 'the oldest')}</b> was removed.`);
    else if (on && before.length === 0) toast('Added to Compare. Add one or two more.');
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
  main.querySelector('#enc')?.addEventListener('click', () => {
    const n = addToEncounter(e.id);
    toast(`${n} × <b>${esc(e.name)}</b> in the encounter.${main.closest('.desk') ? '' : ' <a href="#/combat">Open Combat</a>'}`);
  });
  wrapTables(main.querySelector('.content'));
  return e.name;
}
