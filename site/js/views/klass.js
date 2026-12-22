import { store, visible } from '../store.js';
import { esc, wrapTables, swapTo } from '../util.js';
import { renderClassSpells } from './list.js';
import { featureKey } from '../rules.js';

const slugOf = (id) => id.split('/')[1];

export { featureKey }; // shared with the feature index and the character builder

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

const levelOf = {}; // chosen table level per class, kept while the app stays open
const cellText = (c) => (c?.textContent || '').trim();

// Level picker above the class tables: highlights that level's row in every table and lists its values.
function levelPicker(content, slug) {
  const pick = document.createElement('div');
  const cur = levelOf[slug] || 1;
  pick.innerHTML = `<label class="lvl">Level <select>${Array.from({ length: 20 }, (_, i) =>
    `<option${cur === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label><div class="atlvl"></div>`;
  content.before(pick);
  const show = (lvl) => {
    levelOf[slug] = lvl;
    const out = [];
    content.querySelectorAll('tr.hl').forEach((tr) => tr.classList.remove('hl'));
    content.querySelectorAll('table').forEach((t) => {
      const trs = [...t.rows];
      const hi = trs.findIndex((tr) => [...tr.cells].some((c) => cellText(c) === 'Level'));
      if (hi < 0) return;
      const head = [...trs[hi].cells].map(cellText);
      const li = head.indexOf('Level');
      const tr = trs.slice(hi + 1).find((r) => parseInt(cellText(r.cells[li]), 10) === lvl);
      if (!tr) return;
      tr.classList.add('hl');
      head.forEach((h, i) => {
        const v = cellText(tr.cells[i]);
        if (i !== li && v && v !== '-' && v !== '—') out.push(`<div><b>${esc(h)}:</b> ${tr.cells[i].innerHTML}</div>`);
      });
    });
    pick.querySelector('.atlvl').innerHTML = out.join('') || '<i>No row for this level.</i>';
  };
  pick.querySelector('select').addEventListener('change', (ev) => show(Number(ev.target.value)));
  show(cur);
}

export function renderClass(main, slug, tab, anchor) {
  const c = store.byId.get(`${slug}/main`);
  if (!c) {
    main.innerHTML = '<p class="empty">Class not found.</p>';
    return 'Not found';
  }
  const subs = (c.subclasses || []).map((id) => store.byId.get(id)).filter((e) => e && visible(e));
  const extras = (c.extras || []).map((id) => store.byId.get(id)).filter(Boolean);
  const short = (n) => n.replace(`${c.name} `, '').replace(/^Eldritch Invocation Options$/, 'Invocations').replace(/ Options$/, '');
  const tabs = [['info', 'Overview'], ['base', 'Features'], ['table', 'Table']].concat(extras.map((x) => [slugOf(x.id), short(x.name)]));
  const cur = tabs.some(([k]) => k === tab) || subs.some((s) => slugOf(s.id) === tab) ? tab : 'info';
  const other = subs.concat(extras).find((e) => slugOf(e.id) === cur);
  const html = other ? other.html : { info: c.info_html, base: c.base_html, table: c.table_html }[cur];
  main.innerHTML = `<div class="detail-head"><h2>${esc(c.name)}</h2>${(other || c).source === 'Unknown' ? '' : `<span class="tag">${esc((other || c).source)}</span>`}</div>
    <div class="tabs">${tabs.map(([k, n]) => `<a href="#/class/${esc(slug)}/${esc(k)}"${k === cur ? ' class="on" aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</div>
    ${subs.length ? `<label class="subpick">Subclass <select id="sub"><option value="info">${cur === 'info' || tabs.some(([k]) => k === cur) ? `Choose one of ${subs.length}` : `Back to ${esc(c.name)}`}</option>${subs.map((s) =>
    `<option value="${esc(slugOf(s.id))}"${slugOf(s.id) === cur ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>` : ''}
    <div class="content">${html || '<p class="empty">Nothing here.</p>'}</div>`;
  const content = main.querySelector('.content');
  if (cur === 'spell-list') {
    renderClassSpells(content, c.name);
  } else if (cur === 'table') {
    const base = document.createElement('div');
    base.innerHTML = c.base_html || '';
    linkTableFeatures(content, slug, new Set(featureHeadings(base).map((h) => featureKey(h.textContent))));
    levelPicker(content, slug);
  } else {
    anchorHeadings(content);
  }
  wrapTables(content);
  main.querySelector('#sub')?.addEventListener('change', (ev) => swapTo(`#/class/${slug}/${ev.target.value}`));
  main.querySelector('.tabs a.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  if (anchor) document.getElementById(`f-${anchor}`)?.scrollIntoView();
  return c.name;
}
