import { deriveKey, decryptBlob, exportKey, importKey } from './crypto.js';
import { loadData, store, lsGet, lsSet, lsDel, pushRecent } from './store.js';
import { renderHome, SECTIONS, CAMPAIGN, groups } from './views/home.js';
import { esc, swapTo } from './util.js';
import { renderList, renderFavorites, renderSearch, renderRecent, renderLists, renderNamedList, renderShared } from './views/list.js';
import { renderCompare } from './views/compare.js';
import { renderCombat } from './views/combat.js';
import { parseShare } from './share.js';
import { renderDetail } from './views/detail.js';
import { renderClass } from './views/klass.js';
import { renderSettings } from './views/settings.js';
import { renderChars, renderChar } from './views/chars.js';
import { getChar } from './character.js';
import { renderAccount } from './views/account.js';
import { startSync } from './sync.js';
import { startParty, refreshEntries, party, isDM, front } from './party.js';
import { startImages } from './images.js';
import { startPortraits } from './portraits.js';
import { startPortraitDialog } from './views/portrait.js';
import { renderCampaign, refreshCampaign } from './views/campaign.js';
import { refreshBook } from './views/book.js';
import { findWorldMap } from './atlas.js';
import { renderWorldPage, refreshWorld } from './views/world.js';
import { renderJoin, isInvite } from './views/join.js';
import { isNight, refreshPlanner, focusFind } from './views/planner.js';
import { renderDice } from './views/dice.js';
import { renderJournal } from './views/journal.js';
import { renderBrew } from './views/brew.js';
import { renderParty } from './views/party.js';
import { startInbox } from './views/inbox.js';
import { journal, heading } from './journal.js';
import { LETTER } from './art.js';
import { toast, icon } from './views/charui.js';

const main = document.getElementById('app');
const bar = document.getElementById('bar');
const titleEl = document.getElementById('title');
const crumbsEl = document.getElementById('crumbs');
const menu = document.getElementById('menu');
const tabbar = document.getElementById('tabbar');
const wide = window.matchMedia('(min-width: 1060px)');

// Phones: the places used most sit in a bar at the bottom, everything else in a sheet behind "More"
const TABS = [['Home', '#/'], ['Search', '#/search'], ['Characters', '#/chars'], ['Combat', '#/combat']];
tabbar.innerHTML = TABS.map(([n, h]) => `<a href="${h}">${n}</a>`).join('')
  + '<button id="menubtn" type="button" aria-expanded="false" aria-controls="menu">More</button>';
const menuBtn = document.getElementById('menubtn');
tabbar.addEventListener('click', (ev) => { // the tab of the page already shown goes back to its top
  if (ev.target.closest('a')?.getAttribute('href') === (location.hash || '#/')) window.scrollTo({ top: 0, behavior: 'smooth' });
});

// The section menu: that sheet on phones, a column beside the page on wide screens (style.css)
const item = ([n, h]) => `<li><a href="${h}">${esc(n)}</a></li>`;
const fillMenu = () => {
  menu.innerHTML = `<div class="grab"><b>All sections</b><button type="button" class="rm" aria-label="Close">${icon('x')}</button></div><ul>${[['Home', '#/'], ['Search', '#/search'], ['Settings', '#/settings']].map(item).join('')}</ul>`
    + groups().map(([title, list]) => `<h2>${title}</h2><ul>${list.map(item).join('')}</ul>`).join('');
};
const menuOpen = () => document.body.classList.contains('menu-open');
// instant: opened or closed from the keyboard, which should not wait for a movement
function setMenu(open, instant = false) {
  if (open === menuOpen()) return;
  document.body.classList.toggle('instant', instant);
  document.body.classList.toggle('menu-open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
  main.inert = bar.inert = tabbar.inert = open;
  menu.style.transform = '';
  if (open) { menu.scrollTop = 0; menu.querySelector('.rm').focus({ preventScroll: true }); } else if (menu.contains(document.activeElement)) menuBtn.focus({ preventScroll: true });
}
menuBtn.addEventListener('click', (ev) => setMenu(true, ev.detail === 0));
menu.addEventListener('click', (ev) => { if (ev.target.closest('a, .rm')) setMenu(false, ev.detail === 0); }); // also when it is the page already shown
document.getElementById('scrim').addEventListener('click', () => setMenu(false));
wide.addEventListener('change', () => setMenu(false, true));

// The sheet follows the finger on its header; a flick or a long pull closes it, anything less springs back.
let drag = null;
menu.addEventListener('pointerdown', (ev) => {
  if (drag || !ev.isPrimary || !ev.target.closest('.grab') || ev.target.closest('.rm') || !menuOpen()) return;
  const now = new DOMMatrixReadOnly(getComputedStyle(menu).transform).m42; // caught while still moving: go on from there
  drag = { id: ev.pointerId, from: ev.clientY - now, y: now, last: ev.clientY, t: ev.timeStamp, v: 0 };
  menu.classList.add('drag');
  menu.style.transform = `translateY(${now}px)`;
  menu.setPointerCapture(ev.pointerId);
});
menu.addEventListener('pointermove', (ev) => {
  if (ev.pointerId !== drag?.id) return;
  const y = ev.clientY - drag.from;
  drag.y = y > 0 ? y : -Math.sqrt(-y); // above its place it gives way less and less
  if (ev.timeStamp > drag.t) drag.v = (ev.clientY - drag.last) / (ev.timeStamp - drag.t);
  Object.assign(drag, { last: ev.clientY, t: ev.timeStamp });
  menu.style.transform = `translateY(${drag.y}px)`;
});
const dropMenu = (ev) => {
  if (ev.pointerId !== drag?.id) return;
  const { y, v, t } = drag;
  const flick = ev.timeStamp - t < 80 ? v : 0; // held still before letting go: no flick
  drag = null;
  menu.classList.remove('drag');
  if (ev.type === 'pointerup' && flick > -0.11 && (y > menu.offsetHeight * 0.35 || (y > 12 && flick > 0.11))) setMenu(false);
  else menu.style.transform = '';
};
menu.addEventListener('pointerup', dropMenu);
menu.addEventListener('pointercancel', dropMenu);
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && menuOpen()) setMenu(false, true);
  // "/" goes to the page's search box, or to the search page
  if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || bar.hidden || menuOpen() || document.querySelector('dialog[open]') || ev.target.closest?.('input, select, textarea')) return;
  ev.preventDefault();
  if (focusFind()) return;
  const box = main.querySelector('input[type=search]');
  if (box) box.focus(); else location.hash = '#/search';
});
document.getElementById('skip').addEventListener('click', () => main.focus());

// Each history entry gets a number, so going back finds the page where it was left. The browser can't do this itself:
// pages are drawn after the address changes.
history.scrollRestoration = 'manual';
const scrolled = new Map(); // entry number -> scroll position
let entry = 0;
window.addEventListener('scroll', () => scrolled.set(entry, window.scrollY), { passive: true });
function enter() {
  if (history.state?.i == null) { // a new entry
    entry = history.length > 1 && started ? entry + 1 : 0;
    scrolled.delete(entry);
    history.replaceState({ ...history.state, i: entry }, '');
  } else entry = history.state.i;
}
let started = false;

const LIST_OF = { spell: 'spell', item: 'item', feat: 'feat', background: 'background', species: 'species', monster: 'monster' };
const CHARS = ['Characters', '#/chars'];
const GROUP_LIST = { Equipment: '#/list/item' }; // rule groups whose pages live under another section
const section = (href) => [...CAMPAIGN, ...SECTIONS].find(([, h]) => h === href);

// Trail of [label, href] above the current page; the current page itself is the title.
function trail(a, b, rest) {
  const home = [['Home', '#/']];
  const classCrumb = (slug) => {
    const c = store.byId.get(`${slug}/main`);
    return c ? [['Classes', '#/list/class'], [c.name, `#/class/${slug}/info`]] : [['Classes', '#/list/class']];
  };
  if (a === 'class') return home.concat(classCrumb(b).slice(0, rest[0] && rest[0] !== 'info' ? 2 : 1));
  if (['lists', 'brew', 'party'].includes(a) && b) return home.concat([section(`#/${a}`)]);
  if (a === 'journal' && b) return home.concat([section('#/journal')], rest[0] === 'edit' && journal.get(b) ? [[heading(journal.get(b)), `#/journal/${b}`]] : []);
  if (a === 'campaign' && b === 'journal' && rest[0]) return home.concat([['Journal', '#/campaign/journal']]);
  if (party() && ((a === 'campaign' && b === 'world' && rest[0]) || (a === 'e' && b === 'campaign'))) return home.concat([['World', '#/campaign/world']], rest[0] === 'map' ? [['Maps', '#/campaign/world/maps']] : []);
  if (a === 'char') {
    const ch = getChar(b);
    return home.concat([CHARS], ch && rest[0] === 'levelup' ? [[ch.name, `#/char/${b}`]] : []);
  }
  if (a !== 'e') return home;
  const e = store.byId.get([b, ...rest].join('/'));
  if (!e) return home;
  if (e.type === 'feature') {
    const slug = e.cls.split('/')[0];
    const sub = e.sub || e.extra;
    return home.concat(classCrumb(slug), sub ? [[store.byId.get(sub)?.name || 'Subclass', `#/class/${slug}/${sub.split('/')[1]}`]] : []);
  }
  if (LIST_OF[e.type]) return home.concat([section(`#/list/${e.type}`)]);
  if (e.type === 'rule') {
    const s = section(GROUP_LIST[e.group] || `#/list/rule/${e.group}`);
    if (s) return home.concat([s]);
    const c = store.byType.get('class')?.find((x) => x.name === e.group);
    return c ? home.concat(classCrumb(c.id.split('/')[0])) : home;
  }
  return home;
}

document.getElementById('back').addEventListener('click', () => {
  if (entry > 0) history.back();
  else location.hash = [...crumbsEl.querySelectorAll('a')].at(-1)?.getAttribute('href') || '#/'; // opened from a link: go up
});

function unlockScreen(blob) {
  return new Promise((resolve) => {
    bar.hidden = true;
    main.innerHTML = `<form class="gate">
      ${isInvite() ? `<div class="letter">${LETTER}</div><h1>A letter for you</h1><p>It invites you to a campaign. Enter the group password your DM gave you to read it.</p>` : '<h1>D&amp;D 2024</h1>'}
      <p><label for="pw">Group password</label><input type="password" id="pw" autocomplete="current-password" required autofocus></p>
      <button type="submit" class="btn primary">Unlock</button>
      <div class="err" id="err" role="alert"></div></form>`;
    const err = main.querySelector('#err');
    main.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      const go = main.querySelector('[type=submit]');
      go.disabled = true;
      go.textContent = 'Unlocking…';
      try {
        const key = await deriveKey(main.querySelector('#pw').value, blob);
        const data = await decryptBlob(blob, key);
        lsSet('dnd.key', await exportKey(key));
        resolve(data);
      } catch (e) {
        err.textContent = e.name === 'OperationError' ? 'Wrong password. Try again.' : 'Couldn\'t open the data. Try reloading the page or updating your browser.';
        go.disabled = false;
        go.textContent = 'Unlock';
        main.querySelector('#pw').select();
      }
    });
  });
}

// The campaign's own pages wear its colour (style.css). tint: one being tried out
const themeColor = document.querySelector('meta[name="theme-color"]');
function setTint(tint) {
  const on = party() && /^#\/(campaign|party)(\/|$)|^#\/e\/campaign\/|^#\/list\/rule\/(Lore|Gods|Nations|Cities|Regions|People)$/.test(location.hash);
  const root = document.documentElement;
  if (on) root.dataset.tint = tint || front().tint; else delete root.dataset.tint;
  root.toggleAttribute('data-night', isNight());
  themeColor.content = getComputedStyle(root).getPropertyValue('--deep').trim();
}

function route() {
  setTint();
  main.onclick = main.onchange = main.onsubmit = main.oninput = main.onkeydown = null; // views that bind on #app itself (combat, compare, characters)
  const y = scrolled.get(entry) || 0;
  if (location.hash.startsWith('#/share/')) { // its payload may contain "/", so it skips the split below
    show(renderShared(main, parseShare(location.hash)), [['Home', '#/'], section('#/lists')]);
    return;
  }
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  let title = 'D&D 2024';
  const [a, b, ...rest] = parts;
  main.innerHTML = '';
  if (!a) title = renderHome(main);
  else if (a === 'list') title = renderList(main, b, rest[0]);
  else if (a === 'favorites') title = renderFavorites(main);
  else if (a === 'settings') title = renderSettings(main);
  else if (a === 'account') title = renderAccount(main);
  else if (a === 'search') title = renderSearch(main);
  else if (a === 'recent') title = renderRecent(main);
  else if (a === 'lists') title = b ? renderNamedList(main, [b, ...rest].join('/')) : renderLists(main);
  else if (a === 'compare') title = renderCompare(main);
  else if (a === 'combat') title = renderCombat(main);
  else if (a === 'dice') title = renderDice(main);
  else if (a === 'journal') title = renderJournal(main, b, rest[0]);
  else if (a === 'brew') title = renderBrew(main, b, rest[0]);
  else if (a === 'party') title = renderParty(main, b, rest[0]);
  else if (a === 'campaign') title = renderCampaign(main, b, ...rest);
  else if (a === 'join') title = renderJoin(main, b);
  else if (a === 'chars') title = renderChars(main);
  else if (a === 'char') title = renderChar(main, b, rest[0], rest[1]);
  else if (a === 'class') {
    title = renderClass(main, b, rest[0] || 'info', rest[1]);
    if (store.byId.has(`${b}/main`)) pushRecent(`${b}/main`);
  } else if (a === 'e') {
    const id = [b, ...rest].join('/');
    const e = store.byId.get(id);
    if (e && e.type !== 'subclass') pushRecent(id);
    if (e && e.type === 'class') title = renderClass(main, b, 'info');
    else if (e && e.type === 'subclass') { swapTo(`#/class/${b}/${rest[0]}`); return; }
    else title = e?.id.startsWith('campaign/') && party() ? renderWorldPage(main, e) : renderDetail(main, e);
  } else main.innerHTML = '<p class="empty">Page not found.</p>';
  if (title === null) return; // the view moved on to another page
  show(title, a ? trail(a, b, rest) : []);
  window.scrollTo(0, y);
}

// Marks the current page in the section menu, or the section it belongs to
function markMenu() {
  const here = decodeURIComponent(location.hash || '#/');
  const under = [...crumbsEl.querySelectorAll('a')].map((x) => x.getAttribute('href')).filter((h) => h !== '#/' && menu.querySelector(`a[href="${CSS.escape(h)}"]`)).at(-1);
  menu.querySelectorAll('a').forEach((x) => {
    const h = x.getAttribute('href');
    if (h === here) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    x.classList.toggle('on', h === here || h === under);
  });
}

function show(title, crumbs) {
  titleEl.textContent = title || 'D&D 2024';
  document.title = title && title !== 'D&D 2024' ? `${title} · D&D 2024` : 'D&D 2024 Reference';
  titleEl.classList.toggle('sr', !!main.querySelector(':scope > .detail-head, article.leaf, article.wpage, .maphead')); // the page shows its own heading
  bar.hidden = false;
  bar.classList.toggle('athome', !crumbs.length);
  setMenu(false);
  crumbsEl.innerHTML = crumbs.map(([n, h]) => `<a href="${h}">${n === 'Home' ? `${icon('home')}<span class="sr">Home</span>` : esc(n)}</a>`).join('<span class="sep" aria-hidden="true">›</span>');
  const here = decodeURIComponent(location.hash || '#/');
  markMenu();
  const tab = /^#\/chars?(\/|$)/.test(here) ? '#/chars' : /^#\/(settings|account)/.test(here) ? '' : ['#/search', '#/combat'].find((h) => h === here) || '#/';
  tabbar.querySelectorAll('a').forEach((x) => {
    const on = x.getAttribute('href') === tab;
    x.classList.toggle('on', on);
    if (on) x.setAttribute('aria-current', here === tab ? 'page' : 'true'); else x.removeAttribute('aria-current');
  });
  menuBtn.classList.toggle('on', !tab);
}

async function boot() {
  let blob;
  try {
    blob = await (await fetch('data.enc', { cache: 'no-cache' })).json();
  } catch {
    main.innerHTML = '<p class="err" role="alert">Couldn\'t load the data. Check your connection and reload.</p>';
    return;
  }
  let data = null;
  const stored = lsGet('dnd.key');
  if (stored) {
    try { data = await decryptBlob(blob, await importKey(stored)); } catch { lsDel('dnd.key'); }
  }
  if (!data) data = await unlockScreen(blob);
  loadData(data);
  await findWorldMap();
  fillMenu();
  enter();
  started = true;
  window.addEventListener('hashchange', () => { enter(); route(); });
  window.addEventListener('dnd-refresh', (ev) => { if (ev.detail?.top) scrolled.delete(entry); else if (refreshPlanner()) return; route(); });
  main.addEventListener('click', (ev) => { // tabs are views of one page
    const tab = ev.target.closest('.tabs a');
    if (!tab || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) return;
    ev.preventDefault();
    swapTo(tab.getAttribute('href'));
  });
  // characters or lists arrived from another device: show them, at the same place on the page
  window.addEventListener('dnd-synced', (ev) => {
    refreshEntries(); // homebrew may have changed
    refreshPlanner();
    if (/^#\/(chars?|lists|favorites|journal|brew|combat|party)(\/|$)/.test(location.hash)) {
      route();
    }
    if (ev.detail.copies.length) toast(`Edited on two devices, kept both versions: <b>${ev.detail.copies.map(esc).join(', ')}</b>.`);
  });
  // the same for what others in the party did
  window.addEventListener('dnd-tint', (ev) => setTint(ev.detail));
  window.addEventListener('dnd-party', () => {
    setTint();
    if (location.hash === '#/campaign') refreshCampaign(main);
    else if (/^#\/campaign\/journal/.test(location.hash)) refreshBook(main);
    else if (/^#\/(campaign\/world|e\/campaign\/)/.test(location.hash) && refreshWorld()) return;
    else if (location.hash === '#/campaign/planner' && isDM() && refreshPlanner()) return;
    else if (/^#\/(party|campaign|combat|list|brew)(\/|$)|^#\/e\/(campaign|brew)\//.test(location.hash)) route();
  });
  window.addEventListener('dnd-entries', () => { fillMenu(); markMenu(); });
  await startParty(); // before the first page: homebrew and the DM's pages are entries too
  route();
  startInbox();
  startImages();
  startPortraits();
  startPortraitDialog();
  startSync();
}

// Offline: the service worker keeps the last app files and data.enc (still encrypted) for when there is no signal.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
