import { deriveKey, decryptBlob, exportKey, importKey } from './crypto.js';
import { loadData, store, lsGet, lsSet, lsDel, pushRecent } from './store.js';
import { renderHome, SECTIONS, CAMPAIGN } from './views/home.js';
import { esc } from './util.js';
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
import { toast } from './views/charui.js';

const main = document.getElementById('app');
const bar = document.getElementById('bar');
const titleEl = document.getElementById('title');
const crumbsEl = document.getElementById('crumbs');
const menu = document.getElementById('menu');
const menuBtn = document.getElementById('menubtn');

menu.innerHTML = [['Home', '#/']].concat(CAMPAIGN, SECTIONS).map(([n, h]) => `<a href="${h}">${n}</a>`).join('');
const setMenu = (open) => { menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); };
menuBtn.addEventListener('click', () => setMenu(menu.hidden));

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
  if (a === 'lists' && b) return home.concat([section('#/lists')]);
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
  if (history.length > 1) history.back(); else location.hash = '#/';
});

function unlockScreen(blob) {
  return new Promise((resolve) => {
    bar.hidden = true;
    main.innerHTML = `<form class="gate">
      <h1>D&amp;D 2024</h1>
      <p><input type="password" id="pw" placeholder="Password" autocomplete="current-password" autofocus></p>
      <button type="submit">Unlock</button>
      <div class="err" id="err" role="alert"></div></form>`;
    const err = main.querySelector('#err');
    main.querySelector('form').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      err.textContent = '';
      try {
        const key = await deriveKey(main.querySelector('#pw').value, blob);
        const data = await decryptBlob(blob, key);
        lsSet('dnd.key', await exportKey(key));
        resolve(data);
      } catch {
        err.textContent = 'Wrong password';
        main.querySelector('#pw').select();
      }
    });
  });
}

function route() {
  main.onclick = main.onchange = main.onsubmit = main.oninput = null; // views that bind on #app itself (combat, compare, characters)
  window.scrollTo(0, 0);
  if (location.hash.startsWith('#/share/')) { // its payload may contain "/", so it skips the split below
    show(renderShared(main, parseShare(location.hash)), [['Home', '#/'], section('#/lists')]);
    return;
  }
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  let title = 'D&D 2024';
  const [a, b, ...rest] = parts;
  main.innerHTML = '';
  window.scrollTo(0, 0);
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
    else if (e && e.type === 'subclass') { location.replace(`#/class/${b}/${rest[0]}`); return; }
    else title = renderDetail(main, e);
  } else main.innerHTML = '<p class="empty">Page not found.</p>';
  show(title, a ? trail(a, b, rest) : null);
}

function show(title, crumbs) {
  titleEl.textContent = title || 'D&D 2024';
  bar.hidden = !crumbs;
  setMenu(false);
  crumbsEl.innerHTML = crumbs ? crumbs.map(([n, h]) => `<a href="${h}">${esc(n)}</a>`).join('<span>›</span>') : '';
}

async function boot() {
  let blob;
  try {
    blob = await (await fetch('data.enc', { cache: 'no-cache' })).json();
  } catch {
    main.innerHTML = '<p class="err">Could not load data.</p>';
    return;
  }
  let data = null;
  const stored = lsGet('dnd.key');
  if (stored) {
    try { data = await decryptBlob(blob, await importKey(stored)); } catch { lsDel('dnd.key'); }
  }
  if (!data) data = await unlockScreen(blob);
  loadData(data);
  window.addEventListener('hashchange', route);
  // characters or lists arrived from another device: show them, at the same place on the page
  window.addEventListener('dnd-synced', (ev) => {
    if (/^#\/(chars?|lists|favorites)(\/|$)/.test(location.hash)) {
      const y = window.scrollY;
      route();
      window.scrollTo(0, y);
    }
    if (ev.detail.copies.length) toast(`Changed on two devices, so both versions were kept: <b>${ev.detail.copies.map(esc).join(', ')}</b>.`);
  });
  route();
  startSync();
}

// Offline: the service worker keeps the last app files and data.enc (still encrypted) for when there is no signal.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
