import { esc, swapTo } from '../util.js';
import { store } from '../store.js';
import { isDM, PAGE_GROUPS } from '../party.js';
import { newId } from '../journal.js';
import { maps, pins, saveMap, removeMap, savePin, removePin } from '../atlas.js';
import { placesOf } from '../relations.js';
import { shrink, addImage, removeImage, picHtml, fillPics } from '../images.js';
import { mountStage, zoomButtons } from './stage.js';
import { worldNav, watch, WORLD } from './world.js';
import { errorText } from './party.js';
import { ask, toast, icon, byName, redraw } from './charui.js';

// Maps: a picture to look around in, with pins that open pages or other maps.

const hrefOf = (id) => `${WORLD}/map/${id}`;

export function renderMaps(main) {
  const html = () => {
    const all = maps();
    return `${worldNav('maps')}<div class="world">${isDM() ? `<div class="actions"><a class="btn${all.length ? '' : ' primary'}" href="${WORLD}/map/new">New map</a></div>` : ''}
      ${all.length ? `<div class="maplist">${all.map((m) => `<a class="mapcard" href="${hrefOf(esc(m.id))}">${picHtml(m.pic)}<span><b>${esc(m.name)}</b>${m.shown ? '' : ' <span class="tag">Hidden</span>'}</span></a>`).join('')}</div>`
    : `<p class="empty">${isDM() ? 'Add a picture of a map, drawn or from any map program. Then put pins on it that open your pages.' : 'No maps yet. They appear once the DM shows one.'}</p>`}</div>`;
  };
  const draw = () => { main.innerHTML = html(); fillPics(main); watch(main.querySelector('div.world'), html, draw); };
  draw();
  return 'Maps';
}

/* ---------- one map ---------- */

// Where a pin leads: {name, href, kind, e} or null. A hidden page is not there for players
function targetOf(to) {
  const m = to.startsWith('map/') && maps().find((x) => `map/${x.id}` === to);
  if (m) return { name: m.name, href: hrefOf(m.id), kind: 'map', hidden: !m.shown };
  const e = store.byId.get(to);
  return e ? { name: e.name, href: `#/e/${e.id}`, kind: 'page', hidden: !!e.hidden, e } : null;
}
const nameOf = (p) => p.label || targetOf(p.to)?.name || 'Unknown place';
const excerpt = (e) => { const d = document.createElement('template'); d.innerHTML = e.html || ''; const t = d.content.textContent.replace(/\s+/g, ' ').trim(); return t.length > 160 ? `${t.slice(0, 160).replace(/\s+\S*$/, '')}…` : t; };

export function renderMap(main, id, pinId) {
  const map = () => maps().find((m) => m.id === id);
  const m = map();
  if (!m) { main.innerHTML = `${worldNav('maps')}<p class="empty">This map isn't here. <a href="${WORLD}/maps">All maps</a></p>`; return 'Not found'; }
  const dm = isDM();
  let open = pins(id).some((p) => p.id === pinId) ? pinId : null; // the pin whose card is there
  let form = null; // the pin being made or changed
  let placing = false; // the next tap says where it goes

  main.innerHTML = `${worldNav('maps')}<div class="world mapview"><div class="maphead"></div><div class="mapbox"><div class="stage" tabindex="0" role="group" aria-label="Map of ${esc(m.name)}. Arrow keys move it, plus and minus zoom."><div class="layer" style="width:${m.w}px;height:${m.h}px">${picHtml(m.pic)}</div><div class="pins"></div>${zoomButtons}</div><div class="card" hidden></div></div></div>`;
  const root = main.querySelector('.mapview');
  const box = root.querySelector('.pins');
  const card = root.querySelector('.card');
  const el = root.querySelector('.stage');
  const stage = mountStage(el, { w: m.w, h: m.h });
  fillPics(main);

  const headHtml = () => {
    const now = map();
    const up = placesOf(`map/${id}`);
    return `<div class="detail-head"><h2>${esc(now.name)}</h2></div>${up.length ? `<p class="links">On ${up.map((x) => `<a href="${hrefOf(esc(x.map.id))}/${esc(x.pin.id)}">${esc(x.map.name)}</a>`).join(', ')}</p>` : ''}
      ${dm ? `<div class="actions"><button type="button" class="btn primary" data-a="add">Add a pin</button><a class="btn" href="${hrefOf(esc(id))}/edit">Edit map</a><label class="chk"><input type="checkbox" data-a="shown"${now.shown ? ' checked' : ''}> Players can see this map</label></div>` : ''}`;
  };
  const pinsHtml = () => [...pins(id).filter((p) => p.id !== form?.id), ...(form?.x != null ? [form] : [])].sort((a, b) => a.y - b.y).map((p) => `<button type="button" class="pin${p.open ? '' : ' dm'}${p.to.startsWith('map/') ? ' tomap' : ''}" data-pin="${esc(p.id || '')}" style="--px:${p.x * m.w};--py:${p.y * m.h}" aria-pressed="${p === form || p.id === open}"><i></i><span>${esc(p === form && !p.label && !p.to ? 'New pin' : nameOf(p))}</span></button>`).join('');
  const pick = (to) => {
    const rules = (store.byType.get('rule') || []).filter((e) => e.id.startsWith('campaign/')).sort(byName);
    const opt = (v, n) => `<option value="${esc(v)}"${v === to ? ' selected' : ''}>${esc(n)}</option>`;
    const other = maps().filter((x) => x.id !== id);
    return `<option value="">Nothing</option>${PAGE_GROUPS.map((g) => [g, rules.filter((e) => e.group === g)]).filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${g}">${l.map((e) => opt(e.id, e.name)).join('')}</optgroup>`).join('')}${other.length ? `<optgroup label="Maps">${other.map((x) => opt(`map/${x.id}`, x.name)).join('')}</optgroup>` : ''}`;
  };
  const cardHtml = () => {
    if (placing) return '<p role="status">Tap the map where the pin belongs.</p><button type="button" class="btn" data-a="stop">Cancel</button>';
    if (form) {
      return `<form><label class="field">Leads to<select name="to">${pick(form.to)}</select></label><label class="field">Label<input name="label" maxlength="60" value="${esc(form.label)}" placeholder="${esc(targetOf(form.to)?.name || 'A name on the map')}" autocomplete="off"></label>
        <label class="chk"><input type="checkbox" name="open"${form.open ? ' checked' : ''}> Players can see it</label><div class="actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-a="move">Move</button><button type="button" class="btn" data-a="cancel">Cancel</button></div></form>`;
    }
    const p = pins(id).find((x) => x.id === open);
    if (!p) return '';
    const t = targetOf(p.to);
    const text = t?.e ? excerpt(t.e) : '';
    return `<button type="button" class="rm" data-a="close" aria-label="Close">${icon('x')}</button><h3>${esc(nameOf(p))}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${dm && p.open && !map().shown ? '<p class="hint">Players see it once they can see this map.</p>' : ''}${dm && p.open && t?.hidden ? `<p class="hint">Players see the pin, but not the ${t.kind}${p.label ? '' : ' or its name'}.</p>` : ''}
      <div class="actions">${t ? `<a class="btn primary" href="${esc(t.href)}">Open the ${t.kind}</a>` : ''}${dm ? `<button type="button" class="btn" data-a="reveal">${p.open ? 'Hide' : 'Reveal'}</button><button type="button" class="btn" data-a="change">Change</button><button type="button" class="btn" data-a="del">Remove</button>` : ''}</div>`;
  };
  let was = {};
  const set = (key, target, html) => { if (was[key] !== html) { was[key] = html; redraw(target, html); } };
  const draw = () => {
    if (!map()) { window.dispatchEvent(new CustomEvent('dnd-refresh')); return; }
    set('head', root.querySelector('.maphead'), headHtml());
    set('pins', box, pinsHtml());
    if (!(form && !placing && card.querySelector('form'))) set('card', card, cardHtml());
    card.hidden = !card.innerHTML;
    card.classList.toggle('slim', placing);
    el.classList.toggle('placing', placing);
  };
  const redo = () => { was.card = undefined; draw(); };
  draw();
  if (open) { const p = pins(id).find((x) => x.id === open); stage.show(p.x * m.w, p.y * m.h, 0.8); }
  watch(root, () => (map() ? JSON.stringify([map(), pins(id), cardHtml(), headHtml(), pinsHtml()]) : ''), () => (map()?.pic === m.pic ? draw() : window.dispatchEvent(new CustomEvent('dnd-refresh'))));

  el.addEventListener('click', (ev) => {
    if (ev.target.closest('.zoom')) return;
    if (placing) {
      const at = stage.place(ev);
      if (!at) return;
      [form.x, form.y] = at;
      placing = false;
      redo();
      card.querySelector('select')?.focus({ preventScroll: true });
      return;
    }
    const p = ev.target.closest('[data-pin]')?.dataset.pin;
    if (form) return; // its form stays until it is saved or left
    open = p && p !== open ? p : null;
    redo();
  });
  card.addEventListener('input', (ev) => {
    const f = ev.target.form?.elements;
    if (!f || !form) return;
    Object.assign(form, { to: f.to.value, label: f.label.value, open: f.open.checked });
    f.label.placeholder = targetOf(form.to)?.name || 'A name on the map';
    set('pins', box, pinsHtml());
  });
  card.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!form.to && !form.label.trim()) { toast('Give the pin a label or a page to open.'); return; }
    open = savePin({ ...form, label: form.label.trim(), map: id });
    form = null;
    redo();
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.dataset.a !== 'shown') return;
    const on = ev.target.checked;
    saveMap({ ...map(), shown: on });
    const n = pins(id).filter((p) => !p.open).length;
    toast(on ? `Players can now see this map${n ? `, without ${n === 1 ? 'the hidden pin' : `the ${n} hidden pins`}` : ''}.` : 'The map is hidden again.');
    redo();
  });
  root.addEventListener('click', async (ev) => {
    const a = ev.target.closest('button[data-a]')?.dataset.a;
    if (!a) return;
    const p = pins(id).find((x) => x.id === open);
    if (a === 'add') { form = { x: null, y: null, to: '', label: '', open: false }; placing = true; open = null; el.scrollIntoView({ block: 'nearest' }); }
    if (a === 'stop' || a === 'cancel') { form = null; placing = false; }
    if (a === 'move') placing = true;
    if (a === 'close') open = null;
    if (a === 'change') form = { ...p };
    if (a === 'reveal') { savePin({ ...p, open: !p.open }); toast(p.open ? 'Hidden from players.' : map().shown ? 'Players can see it now.' : 'Players see it once they can see this map.'); }
    if (a === 'del') { removePin(p.id); open = null; toast(`Removed <b>${esc(nameOf(p))}</b>.`, () => { savePin(p); if (root.isConnected) redo(); }); }
    redo();
  });
  return m.name;
}

/* ---------- a new one, or another name or picture ---------- */

export function renderMapForm(main, id) {
  if (!isDM()) { main.innerHTML = `${worldNav('maps')}<p class="empty">Only the DM adds maps.</p>`; return 'Not found'; }
  const m = id && maps().find((x) => x.id === id);
  if (id && !m) { main.innerHTML = `${worldNav('maps')}<p class="empty">This map isn't here.</p>`; return 'Not found'; }
  let pic = null; // {blob, url, w, h}
  main.innerHTML = `${worldNav('maps')}<form class="write"${m ? '' : ' data-draft'}><label class="field">Name<input name="name" value="${esc(m?.name || '')}" maxlength="80" required autocomplete="off"></label>
    <div class="mapnew">${m ? picHtml(m.pic) : ''}</div><label class="btn file" tabindex="0">${m ? 'Choose another picture' : 'Choose a picture'}<input type="file" accept="image/*" hidden></label>
    <p class="hint">It is scaled down to 2,200 pixels or less. Make a map of its own for a city or a house, and put a pin on this one that opens it.</p>
    <label class="chk"><input type="checkbox" name="shown"${m?.shown ? ' checked' : ''}> Players can see this map</label>
    <div class="actions more"><button type="submit" class="btn primary">Save</button><a class="btn" href="${m ? hrefOf(esc(id)) : `${WORLD}/maps`}">Cancel</a>${m ? `<button type="button" class="btn" id="del">${icon('x')}Delete</button>` : ''}</div></form>`;
  fillPics(main);
  const form = main.querySelector('form');
  const f = form.elements;
  watch(form, () => '', () => {});
  const file = form.querySelector('[type=file]');
  form.querySelector('.file').addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); file.click(); } });
  file.addEventListener('change', async () => {
    if (!file.files[0]) return;
    try {
      const [chosen] = file.files;
      const blob = await shrink(chosen, { max: 2200, bytes: 520_000 });
      const img = await createImageBitmap(blob);
      if (pic) URL.revokeObjectURL(pic.url);
      pic = { blob, url: URL.createObjectURL(blob), w: img.width, h: img.height };
      img.close();
      form.querySelector('.mapnew').innerHTML = `<img src="${pic.url}" alt="">`;
      if (!f.name.value) f.name.value = chosen.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80);
    } catch (e) { toast(errorText(e.message)); }
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!m && !pic) { toast('Choose a picture first.'); return; }
    const go = form.querySelector('[type=submit]');
    go.disabled = true;
    go.textContent = 'Saving…';
    const key = id || newId();
    let done;
    try { done = pic && await addImage(`map/${key}`, pic.blob); } catch (e) {
      toast(`${errorText(e.message)} Nothing is saved yet.`);
      go.disabled = false;
      go.textContent = 'Save';
      return;
    }
    saveMap({ id: key, name: f.name.value.trim() || 'Untitled map', shown: f.shown.checked, ...(pic ? { pic: done, w: pic.w, h: pic.h } : { pic: m.pic, w: m.w, h: m.h }) });
    if (pic) { URL.revokeObjectURL(pic.url); if (m) removeImage(m.pic).catch(() => {}); }
    if (form.isConnected) swapTo(hrefOf(key));
    toast(m ? 'Saved.' : 'Saved. Now add pins.');
  });
  form.querySelector('#del')?.addEventListener('click', async () => {
    if (!await ask({ title: `Delete ${m.name}?`, text: 'This also deletes its pins. Pages stay. You can\'t undo this.', ok: 'Delete', danger: true })) return;
    removeMap(id);
    if (form.isConnected) swapTo(`${WORLD}/maps`);
  });
  return m ? `Edit ${m.name}` : 'New map';
}
