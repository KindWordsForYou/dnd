import { esc, swapTo } from '../util.js';
import { store } from '../store.js';
import { party, isDM, pages, savePage, removePage, pageRef, writtenHtml, PAGE_GROUPS, PICS, keepUp } from '../party.js';
import { newId } from '../journal.js';
import { draftsOf } from '../drafts.js';
import { KINDS } from '../relations.js';
import { shrink, addImage, removeImage, picHtml, fillPics } from '../images.js';
import { campaignTabs } from './campaign.js';
import { linkHelper, linkBox } from './journal.js';
import { errorText } from './party.js';
import { renderDetail } from './detail.js';
import { sideHtml, familyHtml, pageOf } from './worldparts.js';
import { mountFind } from './find.js';
import { renderMaps, renderMap, renderMapForm } from './maps.js';
import { renderTimeline } from './timeline.js';
import { renderGraph } from './graph.js';
import { ask, toast, icon, byName } from './charui.js';

// The campaign's world: pages, maps, a timeline and what connects it all.
// #/campaign/world, .../edit/<page>, .../new/<section>, .../maps, .../map/<id>, .../timeline, .../graph. A page itself is an entry: #/e/campaign/…

export const WORLD = '#/campaign/world';
const PARTS = [['', 'Pages'], ['maps', 'Maps'], ['timeline', 'Timeline'], ['graph', 'Connections']];
export const worldNav = (cur) => `${campaignTabs('world')}<nav class="wnav world" aria-label="World">${PARTS.map(([k, n]) => `<a class="chip${k === cur ? ' on' : ''}" href="${WORLD}${k && `/${k}`}"${k === cur ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;

const drafts = draftsOf('page'); // pages being written: {name, group, text, secret, facts, rels: [{name, kind, dm}], shown}
const entries = () => (store.byType.get('rule') || []).filter((e) => e.id.startsWith('campaign/')).sort(byName);

// What is on screen, so that news from the party redraws it only when something on it changed: {root, key: () => text, draw}
let live = null;
let last = '';
export function watch(root, key, draw) { live = { root, key, draw }; last = key(); }
export function refreshWorld() {
  if (!party() || !live?.root.isConnected) return false;
  const now = live.key();
  if (now !== last) { last = now; live.draw(); }
  return true;
}

const grouped = (list) => PAGE_GROUPS.map((g) => [g, list.filter((e) => e.group === g)]).filter(([, l]) => l.length);
const unsaved = () => (isDM() ? drafts.all() : []);

/* ---------- all pages ---------- */

function listHtml() {
  const pics = new Map(pages().map((p) => [p.id, p.pics[0]?.id]));
  const open = unsaved();
  return `${worldNav('')}<div class="world">${isDM() ? `<div class="actions"><a class="btn primary" href="${WORLD}/new">New page</a></div>` : ''}
    ${open.map((x) => `<p>Not saved yet: <a href="${WORLD}/edit/${esc(x.id)}">${esc(x.name || 'Untitled')}</a></p>`).join('')}
    ${grouped(entries()).map(([g, l]) => `<section class="char"><h3>${g}</h3><div class="worldlist">${l.map((e) => `<a class="wrow" href="#/e/${esc(e.id)}"><span class="thumb">${pics.get(e.page) ? picHtml(pics.get(e.page)) : `<b aria-hidden="true">${esc(e.name.replace(/^The /, '')[0])}</b>`}</span><span>${esc(e.name)}</span>${e.hidden ? '<span class="tag">Hidden</span>' : ''}</a>`).join('')}</div></section>`).join('')
      || `<p class="empty">${isDM() ? 'Write about a place, a person or a god. Players can read a page once you show it to them.' : 'Nothing here yet. Pages appear once the DM shows them.'}</p>`}</div>`;
}
function renderList(main) {
  for (const x of drafts.all()) if (![x.name, x.text, x.secret].some((t) => t.trim()) && !x.facts.length && !x.rels.length) drafts.drop(x.id); // started and left empty
  const draw = () => { main.innerHTML = listHtml(); fillPics(main); };
  draw();
  watch(main.querySelector('.world'), listHtml, () => { draw(); live.root = main.querySelector('div.world'); });
  live.root = main.querySelector('div.world');
}

/* ---------- one page ---------- */

const treeHtml = (cur) => `<nav class="tree" aria-label="Pages">${isDM() ? `<a class="btn" href="${WORLD}/new">New page</a>` : ''}${grouped(entries()).map(([g, l]) => `<h3>${g}</h3>${l.map((e) => `<a href="#/e/${esc(e.id)}"${e.id === cur ? ' class="on" aria-current="page"' : ''}><span>${esc(e.name)}</span>${e.hidden ? '<small>hidden</small>' : ''}</a>`).join('')}`).join('')}</nav>`;

export function renderWorldPage(main, e) {
  keepUp();
  const id = e.id;
  main.innerHTML = `${campaignTabs('world')}<div class="world atlas">${treeHtml(id)}<article class="wpage"></article><aside class="side" aria-label="Related pages"></aside></div>`;
  const article = main.querySelector('article');
  const side = main.querySelector('aside');
  const keep = main.querySelector('.tree');
  const on = keep.querySelector('.on');
  if (on) keep.scrollTop = on.offsetTop - keep.clientHeight / 2;
  const draw = () => {
    const now = store.byId.get(id);
    if (!now) { window.dispatchEvent(new CustomEvent('dnd-refresh')); return; } // hidden or deleted
    const top = keep.scrollTop;
    const tree = document.createElement('div');
    tree.innerHTML = treeHtml(id);
    keep.innerHTML = tree.firstElementChild.innerHTML;
    keep.scrollTop = top;
    renderDetail(article, now, { framed: true });
    side.innerHTML = sideHtml(now);
    side.hidden = !side.textContent.trim();
    fillPics(main);
  };
  draw();
  watch(article, () => { const now = store.byId.get(id); return now ? JSON.stringify([treeHtml(id), sideHtml(now), familyHtml(id), pageOf(now), now.html]) : ''; }, draw);
  return e.name;
}

/* ---------- writing one ---------- */

const factRow = ([k, v] = ['', '']) => `<div class="wfact"><input name="k" value="${esc(k)}" maxlength="40" placeholder="Population" aria-label="Fact" list="factnames" autocomplete="off"><input name="v" value="${esc(v)}" maxlength="300" placeholder="4,000" aria-label="What it is" autocomplete="off"><button type="button" class="rm" data-a="row" aria-label="Remove this fact">${icon('x')}</button></div>`;
const relRow = (r = { kind: '', name: '', dm: false }) => `<div class="wrel"><input name="kind" value="${esc(r.kind)}" maxlength="40" placeholder="lives in" aria-label="Relation" list="kinds" autocomplete="off"><input name="to" value="${esc(r.name)}" maxlength="80" placeholder="Page" aria-label="To which page" list="pagenames" autocomplete="off"><label class="chk"><input type="checkbox" name="dm"${r.dm ? ' checked' : ''}> Secret</label><button type="button" class="rm" data-a="row" aria-label="Remove this relation">${icon('x')}</button></div>`;
const options = (list) => [...new Set(list)].map((x) => `<option value="${esc(x)}">`).join('');
const look = { q: '', trail: [] };

function renderWrite(main, id) {
  const p = pages().find((x) => x.id === id);
  const nameOf = (to) => store.byId.get(to)?.name || '';
  const d = drafts.get(id) || (p && { ...p, rels: p.rels.map((r) => ({ kind: r.kind, dm: r.dm, name: nameOf(r.to) })).filter((r) => r.name) });
  if (!d) { main.innerHTML = `${worldNav('')}<p class="empty">This page doesn't exist.</p>`; return 'Not found'; }
  let pics = (p?.pics || []).map((x) => ({ ...x })); // {id, name} or, when new, {blob, url, name}
  main.innerHTML = `${campaignTabs('world')}<div class="world atlas writing">${treeHtml(p && pageRef(id))}<form class="write wpage"><div class="numbers"><label>Name<input name="name" value="${esc(d.name)}" maxlength="80" autocomplete="off"></label>
      <label>Section<select name="group">${PAGE_GROUPS.map((g) => `<option${g === d.group ? ' selected' : ''}>${g}</option>`).join('')}</select></label></div>
    <label class="field">Text<textarea name="text" rows="12" maxlength="50000">${esc(d.text)}</textarea></label>${linkBox}
    <label class="field secret">Only you see this<textarea name="secret" rows="4" maxlength="50000">${esc(d.secret)}</textarea></label>
    <fieldset><legend class="lbl">Facts</legend><div data-rows="facts">${d.facts.map(factRow).join('')}</div><button type="button" class="chip" data-a="fact">Add a fact</button></fieldset>
    <fieldset><legend class="lbl">Relations</legend><div data-rows="rels">${d.rels.map(relRow).join('')}</div><button type="button" class="chip" data-a="rel">Add a relation</button>
      <p class="hint">Choose a relation or type your own. Players see it once they can read both pages. They never see secret ones.</p></fieldset>
    <fieldset><legend class="lbl">Pictures</legend><div class="picrows"></div><label class="btn file" tabindex="0">Add pictures<input type="file" accept="image/*" multiple hidden></label><p class="hint">The first picture goes at the top of the page. New ones are only kept if you save.</p></fieldset>
    <label class="chk"><input type="checkbox" name="shown"${d.shown ? ' checked' : ''}> Players can read this page</label>
    <div class="actions more"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-a="preview">Preview</button><button type="button" class="btn" data-a="drop">${p ? 'Cancel' : 'Discard'}</button>${p ? `<button type="button" class="btn" data-a="del">${icon('x')}Delete</button>` : ''}</div>
    <div class="content" id="look" aria-live="polite"></div>
    <datalist id="kinds">${options([...Object.keys(KINDS), ...pages().flatMap((x) => x.rels.map((r) => r.kind))])}</datalist><datalist id="pagenames">${options(entries().filter((e) => e.page !== id).map((e) => e.name))}</datalist><datalist id="factnames">${options(pages().flatMap((x) => x.facts.map((f) => f[0])))}</datalist></form>
    <aside class="side" aria-label="Look up"><h3>Look up</h3><div class="lookup"></div></aside></div>`;
  const form = main.querySelector('form');
  const f = form.elements;
  live = { root: form, key: () => '', draw() {} }; // nothing redraws a page being written
  last = '';
  mountFind(main.querySelector('.lookup'), look, true);

  const rows = (k) => [...form.querySelectorAll(`[data-rows=${k}] > div`)];
  const val = (el, name) => el.querySelector(`[name=${name}]`).value.trim();
  const read = () => ({ name: f.name.value, group: f.group.value, text: f.text.value, secret: f.secret.value, shown: f.shown.checked,
    facts: rows('facts').map((el) => [val(el, 'k'), val(el, 'v')]).filter(([k, v]) => k || v),
    rels: rows('rels').map((el) => ({ kind: val(el, 'kind'), name: val(el, 'to'), dm: el.querySelector('[name=dm]').checked })).filter((r) => r.kind || r.name) });
  const keep = () => drafts.set(id, read());
  const drawPics = () => {
    form.querySelector('.picrows').innerHTML = pics.map((x, i) => `<div class="picrow"><span class="thumb">${x.url ? `<img src="${x.url}" alt="">` : picHtml(x.id)}</span><input data-pic-name="${i}" value="${esc(x.name)}" maxlength="80" placeholder="Caption" aria-label="Caption of picture ${i + 1}" autocomplete="off">${i ? `<button type="button" class="chip" data-first="${i}">Move to top</button>` : ''}<button type="button" class="rm" data-unpic="${i}" aria-label="Remove picture ${i + 1}">${icon('x')}</button></div>`).join('');
    fillPics(form);
  };
  drawPics();
  const free = () => pics.forEach((x) => { if (x.url) URL.revokeObjectURL(x.url); });

  form.addEventListener('input', (ev) => {
    if (ev.target.dataset.picName) pics[ev.target.dataset.picName].name = ev.target.value;
    else if (ev.target.type !== 'file' && ev.target.name) keep();
  });
  form.addEventListener('keydown', (ev) => {
    if (ev.target.matches('.file') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.querySelector('input').click(); }
    else if (ev.key === 'Enter' && ev.target.matches('input:not([type=checkbox])')) ev.preventDefault(); // Enter in one of many fields must not save
  });
  form.querySelector('[type=file]').addEventListener('change', async (ev) => {
    const files = [...ev.target.files];
    ev.target.value = '';
    for (const file of files) {
      if (pics.length >= PICS) { toast(`A page can have up to ${PICS} pictures.`); break; }
      try { const blob = await shrink(file); if (!form.isConnected) return; pics.push({ blob, url: URL.createObjectURL(blob), name: '' }); drawPics(); } catch (e) { toast(errorText(e.message)); }
    }
  });
  form.addEventListener('click', async (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    const a = t.dataset.a;
    if (t.dataset.unpic) { const [x] = pics.splice(t.dataset.unpic, 1); if (x.url) URL.revokeObjectURL(x.url); drawPics(); }
    if (t.dataset.first) { pics.unshift(...pics.splice(t.dataset.first, 1)); drawPics(); }
    if (a === 'fact' || a === 'rel') {
      const box = form.querySelector(`[data-rows=${a}s]`);
      box.insertAdjacentHTML('beforeend', a === 'fact' ? factRow() : relRow());
      box.lastElementChild.querySelector('input').focus();
    }
    if (a === 'row') { t.parentElement.remove(); keep(); }
    if (a === 'preview') form.querySelector('#look').innerHTML = `<h3>Preview</h3>${writtenHtml(f.text.value)}`;
    if (a === 'drop') {
      const was = drafts.get(id);
      drafts.drop(id);
      free();
      swapTo(p ? `#/e/${pageRef(id)}` : WORLD);
      if (was) toast(p ? 'Changes discarded.' : 'Draft discarded.', () => { drafts.set(id, was); swapTo(`${WORLD}/edit/${id}`); });
    }
    if (a === 'del') {
      if (!await ask({ title: `Delete ${p.name}?`, text: 'This also deletes its pictures and the part only you can see. You can\'t undo this.', ok: 'Delete', danger: true })) return;
      removePage(id);
      drafts.drop(id);
      free();
      if (form.isConnected) swapTo(WORLD);
    }
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const n = read();
    if (!n.name.trim()) { toast('Give the page a name first.'); f.name.focus(); return; }
    const half = n.rels.find((r) => !r.kind || !r.name);
    if (half) { toast(half.kind ? `Which page goes with "${esc(half.kind)}"?` : `How is it related to ${esc(half.name)}?`); return; }
    const byNames = new Map(entries().map((e) => [e.name.toLowerCase(), e.id]).reverse());
    const go = form.querySelector('[type=submit]');
    for (const name of new Set(n.rels.map((r) => r.name))) {
      if (byNames.has(name.toLowerCase())) continue;
      if (!await ask({ title: `There is no page called ${name}`, text: 'Create an empty one? Players won\'t see it until you show it to them.', ok: 'Create page' })) return;
      byNames.set(name.toLowerCase(), pageRef(savePage({ name, group: 'People', text: '', shown: false })));
    }
    go.disabled = true;
    go.textContent = 'Saving…';
    try {
      for (const x of pics) if (x.blob && !x.id) x.id = await addImage(`page/${id}`, x.blob); // one that went through isn't sent again
    } catch (e) {
      toast(`${errorText(e.message)} Nothing is saved yet.`);
      go.disabled = false;
      go.textContent = 'Save';
      return;
    }
    const left = new Set(pics.map((x) => x.id));
    for (const x of p?.pics || []) if (!left.has(x.id)) removeImage(x.id).catch(() => {}); // offline: it goes when the page does
    savePage({ id, ...n, name: n.name.trim(), rels: n.rels.map((r) => ({ kind: r.kind, dm: r.dm, to: byNames.get(r.name.toLowerCase()) })), pics: pics.map((x) => ({ id: x.id, name: x.name })) });
    drafts.drop(id);
    free();
    if (form.isConnected) swapTo(`#/e/${pageRef(id)}`);
    toast(n.shown ? 'Saved. Players can read it.' : 'Saved. Only you can see it.');
  });
  linkHelper(main, f.text);
  return p ? `Edit ${p.name}` : 'New page';
}

export function renderWorld(main, a, b, c) {
  keepUp();
  live = null;
  if (a === 'maps') return renderMaps(main);
  if (a === 'map') return b === 'new' || c === 'edit' ? renderMapForm(main, b === 'new' ? null : b) : renderMap(main, b, c);
  if (a === 'timeline') return renderTimeline(main, b);
  if (a === 'graph') return renderGraph(main);
  if (a === 'new' || a === 'edit') {
    if (!isDM()) { main.innerHTML = `${worldNav('')}<p class="empty">Only the DM can write pages.</p>`; return 'Not found'; }
    if (a === 'edit') return renderWrite(main, b);
    const id = newId();
    drafts.set(id, { name: '', group: PAGE_GROUPS.includes(b) ? b : 'Lore', text: '', secret: '', facts: [], rels: [], shown: false });
    swapTo(`${WORLD}/edit/${id}`);
    return null;
  }
  renderList(main);
  return 'World';
}
