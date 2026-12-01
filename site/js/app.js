import { deriveKey, decryptBlob, exportKey, importKey } from './crypto.js';
import { loadData, store, lsGet, lsSet, lsDel } from './store.js';
import { renderHome, SECTIONS } from './views/home.js';
import { esc } from './util.js';
import { renderList, renderFavorites } from './views/list.js';
import { renderDetail } from './views/detail.js';
import { renderClass } from './views/klass.js';
import { renderSettings } from './views/settings.js';

const main = document.getElementById('app');
const bar = document.getElementById('bar');
const titleEl = document.getElementById('title');
const crumbsEl = document.getElementById('crumbs');
const menu = document.getElementById('menu');
const menuBtn = document.getElementById('menubtn');

menu.innerHTML = [['Home', '#/']].concat(SECTIONS).map(([n, h]) => `<a href="${h}">${n}</a>`).join('');
const setMenu = (open) => { menu.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); };
menuBtn.addEventListener('click', () => setMenu(menu.hidden));

const LIST_OF = { spell: 'spell', item: 'item', feat: 'feat', background: 'background', species: 'species' };
const section = (href) => SECTIONS.find(([, h]) => h === href);

// Trail of [label, href] above the current page; the current page itself is the title.
function trail(a, b, rest) {
  const home = [['Home', '#/']];
  const classCrumb = (slug) => {
    const c = store.byId.get(`${slug}/main`);
    return c ? [['Classes', '#/list/class'], [c.name, `#/class/${slug}/info`]] : [['Classes', '#/list/class']];
  };
  if (a === 'class') return home.concat(classCrumb(b).slice(0, rest[0] && rest[0] !== 'info' ? 2 : 1));
  if (a !== 'e') return home;
  const e = store.byId.get([b, ...rest].join('/'));
  if (!e) return home;
  if (LIST_OF[e.type]) return home.concat([section(`#/list/${e.type}`)]);
  if (e.type === 'rule') {
    const s = section(`#/list/rule/${e.group}`);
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
  const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  let title = 'D&D 2024';
  const [a, b, ...rest] = parts;
  main.innerHTML = '';
  window.scrollTo(0, 0);
  if (!a) title = renderHome(main);
  else if (a === 'list') title = renderList(main, b, rest[0]);
  else if (a === 'favorites') title = renderFavorites(main);
  else if (a === 'settings') title = renderSettings(main);
  else if (a === 'class') title = renderClass(main, b, rest[0] || 'info', rest[1]);
  else if (a === 'e') {
    const id = [b, ...rest].join('/');
    const e = store.byId.get(id);
    if (e && e.type === 'class') title = renderClass(main, b, 'info');
    else if (e && e.type === 'subclass') { location.replace(`#/class/${b}/${rest[0]}`); return; }
    else title = renderDetail(main, e);
  } else main.innerHTML = '<p class="empty">Page not found.</p>';
  titleEl.textContent = title || 'D&D 2024';
  bar.hidden = !a;
  setMenu(false);
  crumbsEl.innerHTML = a ? trail(a, b, rest).map(([n, h]) => `<a href="${h}">${esc(n)}</a>`).join('<span>›</span>') : '';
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
  route();
}

boot();
