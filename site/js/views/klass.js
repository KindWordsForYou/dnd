import { store, visible } from '../store.js';
import { esc, wrapTables } from '../util.js';
import { renderClassSpells } from './list.js';

const slugOf = (id) => id.split('/')[1];

// "Level 3: Improved Critical" -> "improved-critical"; "Extra Attack (2)" -> "extra-attack"
export const featureKey = (s) => s.replace(/^Level \d+:\s*/i, '').replace(/\s*\(.*?\)\s*$/, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const featureHeadings = (root) => [...root.querySelectorAll('h1, h2, h3, h4, h5')];

// Give Base-tab feature headings ids so table cells and URLs can point at them.
function anchorHeadings(root) {
  featureHeadings(root).forEach((h) => { const k = featureKey(h.textContent); if (k && !h.id) h.id = `f-${k}`; });
}

// Turn each comma-separated feature name in the class table into a link to its Base section.
function linkTableFeatures(root, slug, keys) {
  root.querySelectorAll('td').forEach((td) => {
    if (td.querySelector('a[href]') || !/[a-z]/i.test(td.textContent)) return;
    const parts = td.textContent.split(/,\s*/);
    if (!parts.some((p) => keys.has(featureKey(p)))) return;
    td.innerHTML = parts.map((p) => {
      const k = featureKey(p);
      return keys.has(k) ? `<a href="#/class/${esc(slug)}/base/${k}">${esc(p)}</a>` : esc(p);
    }).join(', ');
  });
}

export function renderClass(main, slug, tab, anchor) {
  const c = store.byId.get(`${slug}/main`);
  if (!c) {
    main.innerHTML = '<p class="empty">Class not found.</p>';
    return 'Not found';
  }
  const subs = (c.subclasses || []).map((id) => store.byId.get(id)).filter((e) => e && visible(e));
  const extras = (c.extras || []).map((id) => store.byId.get(id)).filter(Boolean);
  const tabs = [['info', 'Info'], ['base', 'Base'], ['table', 'Table']]
    .concat(subs.map((s) => [slugOf(s.id), s.name]), extras.map((x) => [slugOf(x.id), x.name]));
  const cur = tabs.some(([k]) => k === tab) ? tab : 'info';
  const other = subs.concat(extras).find((e) => slugOf(e.id) === cur);
  const html = other ? other.html : { info: c.info_html, base: c.base_html, table: c.table_html }[cur];
  main.innerHTML = `<div class="detail-head"><h2>${esc(c.name)}</h2>${(other || c).source === 'Unknown' ? '' : `<span class="tag">${esc((other || c).source)}</span>`}</div>
    <div class="tabs">${tabs.map(([k, n]) => `<a href="#/class/${esc(slug)}/${esc(k)}"${k === cur ? ' class="on"' : ''}>${esc(n)}</a>`).join('')}</div>
    <div class="content">${html || '<p class="empty">Nothing here.</p>'}</div>`;
  const content = main.querySelector('.content');
  if (cur === 'spell-list') {
    renderClassSpells(content, c.name);
  } else if (cur === 'table') {
    const base = document.createElement('div');
    base.innerHTML = c.base_html || '';
    linkTableFeatures(content, slug, new Set(featureHeadings(base).map((h) => featureKey(h.textContent))));
  } else {
    anchorHeadings(content);
  }
  wrapTables(content);
  main.querySelector('.tabs a.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (anchor) document.getElementById(`f-${anchor}`)?.scrollIntoView();
  return c.name;
}
