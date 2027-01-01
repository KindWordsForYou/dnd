import { esc, swapTo } from '../util.js';
import { store } from '../store.js';
import { party, isDM, PAGE_GROUPS, writtenHtml } from '../party.js';
import { newId, journal, today } from '../journal.js';
import { maps, pins, saveMap, removeMap, savePin, movePin, removePin, readWorkshop, PIN_KINDS, PIN_COLORS, NOTE_CHARS } from '../atlas.js';
import { placesOf } from '../relations.js';
import { shrink, addImage, removeImage, fillPics } from '../images.js';
import { mapPic } from './worldparts.js';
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
      ${all.length ? `<div class="maplist">${all.map((m) => `<a class="mapcard" href="${hrefOf(esc(m.id))}">${mapPic(m)}<span><b>${esc(m.name)}</b>${m.shown ? '' : ' <span class="tag">Hidden</span>'}</span></a>`).join('')}</div>`
    : `<p class="empty">${isDM() ? 'Upload a picture of a map, hand-drawn or from any map program. Then add pins that open your pages.' : 'No maps yet. They\'ll appear here once the DM shows one.'}</p>`}</div>`;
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

const SIGNS = {
  town: '<path d="M4 11.5L12 5l8 6.5M6.5 10v9h11v-9"/>', castle: '<path d="M5 20V6h3v3h2.5V6h3v3H16V6h3v14z"/>', camp: '<path d="M12 5L3.5 19h17zM12 12l-3 7M12 12l3 7"/>',
  party: '<path d="M7 21V4h11l-3 4 3 4H7"/>', quest: '<path d="M12 4.5v9.5M12 19v.2"/>', danger: '<path d="M8 16.7a7 7 0 1 1 8 0V20H8zM9.5 11v.2M14.5 11v.2"/>',
  treasure: '<path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v9H4zM4 12h16M12 11v4"/>', note: '<path d="M6 4h12v16H6zM9 9h6M9 13h6"/>', unknown: '<path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.1-1.5 2.3M12 19v.2"/>',
};
const signHtml = (kind) => (SIGNS[kind] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${SIGNS[kind]}</svg>` : '');
const markHtml = (p) => `<i class="${p.kind === 'dot' ? '' : 'sign'}" style="--c:${PIN_COLORS[p.color]}">${signHtml(p.kind)}</i>`;
const narrow = matchMedia('(max-width: 699.98px)');
const off = new Set(); // kinds of pins that are not drawn now

export function renderMap(main, id, pinId) {
  const map = () => maps().find((m) => m.id === id);
  const m = map();
  if (!m) { main.innerHTML = `${worldNav('maps')}<p class="empty">This map isn't here. <a href="${WORLD}/maps">All maps</a></p>`; return 'Not found'; }
  const dm = isDM();
  const member = !!party(); // without one it is there to look at
  const find = (x) => pins(id).find((p) => p.id === x);
  let open = find(pinId) ? pinId : null; // the pin whose card is there
  let form = null; // the pin being made or changed
  let placing = null; // the next tap says where it goes: 'new', or the id of a pin
  let drag = null; // the pin being dragged: {el, pin, from, x, y, moved}
  let listed = false; // whether the list of pins is open
  let skip = false; // the click that ends a drag or a long press is none

  main.innerHTML = `${worldNav('maps')}<div class="world fullmap"><div class="stage" tabindex="0" role="group" aria-label="Map of ${esc(m.name)}. Arrow keys move it, plus and minus zoom. While you place a pin, Enter puts it in the middle."><div class="layer" style="width:${m.w}px;height:${m.h}px">${mapPic(m)}</div><div class="pins"></div>${zoomButtons}</div><div class="hud"><div class="maphead"></div><div class="pinlist" id="pinlist" hidden></div></div><p class="maphint"></p><div class="card" hidden></div></div>`;
  const root = main.querySelector('.fullmap');
  const box = root.querySelector('.pins');
  const card = root.querySelector('.card');
  const el = root.querySelector('.stage');
  const hint = root.querySelector('.maphint');
  const list = root.querySelector('.pinlist');
  const stage = mountStage(el, { w: m.w, h: m.h, cover: true, loose: 0.6 });
  fillPics(main);

  const headHtml = () => {
    const now = map();
    const up = placesOf(`map/${id}`);
    const n = pins(id).length;
    return `<h2>${esc(now.name)}</h2>${up.length ? `<p class="links">On ${up.map((x) => `<a href="${hrefOf(esc(x.map.id))}/${esc(x.pin.id)}">${esc(x.map.name)}</a>`).join(', ')}</p>` : ''}
      <div class="actions">${member ? '<button type="button" class="btn primary" data-a="add">Add a pin</button>' : ''}${n ? `<button type="button" class="btn" data-a="list" aria-expanded="${listed}" aria-controls="pinlist">Pins (${n})</button>` : ''}${dm ? '<label class="btn file" tabindex="0" title="Seats, towns and holy places of a world from the map workshop. Its file is made with Pins for the app">Workshop pins<input type="file" accept=".json,application/json" data-a="workshop" hidden></label>' : ''}${dm && !now.src ? `<a class="btn" href="${hrefOf(esc(id))}/edit">Edit map</a><label class="chk"><input type="checkbox" data-a="shown"${now.shown ? ' checked' : ''}> Players can see this map</label>` : ''}</div>`;
  };
  const canMove = (p) => p.mine || p.free;
  const pinsHtml = () => [...pins(id).filter((p) => p.id !== form?.id && (!off.has(p.kind) || p.id === open)), ...(form ? [form] : [])].sort((a, b) => a.y - b.y).map((p) => `<button type="button" class="pin${p.open ? '' : ' dm'}${p.to.startsWith('map/') ? ' tomap' : ''}${p === form || canMove(p) ? ' own' : ''}" data-pin="${esc(p.id || '')}" style="--px:${p.x * m.w};--py:${p.y * m.h}" aria-pressed="${p === form || p.id === open}">${markHtml(p)}<span>${esc(p === form && !p.label && !p.to ? 'New pin' : nameOf(p))}</span></button>`).join('');
  const hintHtml = () => (!member ? '<a href="#/party">Join a party</a> to place pins.' : open || form || placing || pins(id).some((p) => p.mine) ? '' : `<span class="mouse">Right-click the map</span><span class="finger">Hold a finger on the map</span> to place a pin. ${dm ? 'Players see it once you reveal it.' : 'Everyone in the party will see it.'}`);
  const listHtml = () => {
    const all = pins(id);
    if (!all.length || !listed) return '';
    return `<div class="pinkinds">${Object.entries(PIN_KINDS).map(([k, name]) => [k, name, all.filter((p) => p.kind === k)]).filter(([, , l]) => l.length).map(([k, name, l]) => `<section><label class="chk"><input type="checkbox" data-kind="${k}"${off.has(k) ? '' : ' checked'}> ${name}</label><ul>${l.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((p) => `<li><button type="button" class="linkbtn" data-go="${esc(p.id)}">${markHtml(p)}${esc(nameOf(p))}</button>${p.open ? '' : ' <span class="tag">Hidden</span>'}</li>`).join('')}</ul></section>`).join('')}</div>`;
  };
  const pick = (to) => {
    const rules = (store.byType.get('rule') || []).filter((e) => e.id.startsWith('campaign/')).sort(byName);
    const opt = (v, n) => `<option value="${esc(v)}"${v === to ? ' selected' : ''}>${esc(n)}</option>`;
    const other = maps().filter((x) => x.id !== id);
    return `<option value="">Nothing</option>${PAGE_GROUPS.map((g) => [g, rules.filter((e) => e.group === g)]).filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${g}">${l.map((e) => opt(e.id, e.name)).join('')}</optgroup>`).join('')}${other.length ? `<optgroup label="Maps">${other.map((x) => opt(`map/${x.id}`, x.name)).join('')}</optgroup>` : ''}`;
  };
  const choices = (name, all, now, html) => `<div class="signs" role="radiogroup" aria-label="${name === 'kind' ? 'Icon' : 'Color'}">${Object.keys(all).map((k) => `<label title="${name === 'kind' ? all[k] : k}"><input type="radio" name="${name}" value="${k}" aria-label="${name === 'kind' ? all[k] : k}"${k === now ? ' checked' : ''}>${html(k)}</label>`).join('')}</div>`;
  const cardHtml = () => {
    if (placing) return `<p role="status">Tap the map to ${placing === 'new' ? 'place' : 'move'} the pin.</p><button type="button" class="btn" data-a="stop">Cancel</button>`;
    if (form) {
      return `<form><label class="field">Name<input name="label" maxlength="60" value="${esc(form.label)}" placeholder="${esc(targetOf(form.to)?.name || 'A name on the map')}" autocomplete="off"></label>
        ${choices('kind', PIN_KINDS, form.kind, (k) => markHtml({ kind: k, color: form.color }))}${choices('color', PIN_COLORS, form.color, (k) => markHtml({ kind: 'dot', color: k }))}
        <label class="field">Note<textarea name="text" rows="3" maxlength="${NOTE_CHARS}">${esc(form.text)}</textarea></label><label class="field">Leads to<select name="to">${pick(form.to)}</select></label>
        ${dm ? `<label class="chk"><input type="checkbox" name="open"${form.open ? ' checked' : ''}> Players can see it</label>` : ''}<label class="chk"><input type="checkbox" name="free"${form.free ? ' checked' : ''}> ${dm ? 'Players' : 'Others'} can move it</label>
        <p class="hint">Drag the pin to move it.${dm ? '' : ' Everyone in the party can see it and its note.'}</p><div class="actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-a="cancel">Cancel</button></div></form>`;
    }
    const p = find(open);
    if (!p) return '';
    const t = targetOf(p.to);
    const text = t?.e && !p.text ? excerpt(t.e) : '';
    return `<button type="button" class="rm" data-a="close" aria-label="Close">${icon('x')}</button><h3>${esc(nameOf(p))}</h3>${p.mine ? '' : `<p class="by">Placed by ${esc(p.user)}</p>`}${p.text ? `<div class="pintext">${writtenHtml(p.text)}</div>` : ''}${text ? `<p>${esc(text)}</p>` : ''}
      ${dm && p.open && !map().shown ? '<p class="hint">Players see it once they can see this map.</p>' : ''}${dm && p.open && t?.hidden ? `<p class="hint">Players see the pin, but not the ${t.kind}${p.label ? '' : ' or its name'}.</p>` : ''}
      <div class="actions">${t ? `<a class="btn primary" href="${esc(t.href)}">Open the ${t.kind}</a>` : ''}${dm && p.mine ? `<button type="button" class="btn" data-a="reveal">${p.open ? 'Hide' : 'Reveal'}</button>` : ''}${p.mine ? '<button type="button" class="btn" data-a="change">Change</button>' : ''}${canMove(p) ? '<button type="button" class="btn" data-a="move">Move</button>' : ''}${p.mine || dm ? '<button type="button" class="btn" data-a="del">Remove</button>' : ''}</div>`;
  };
  let was = {};
  const set = (key, target, html) => { if (was[key] !== html) { was[key] = html; redraw(target, html); } };
  const draw = () => {
    if (!map()) { window.dispatchEvent(new CustomEvent('dnd-refresh')); return; }
    if (drag) return; // drawn when it is let go
    set('head', root.querySelector('.maphead'), headHtml());
    set('pins', box, pinsHtml());
    set('hint', hint, hintHtml());
    hint.hidden = !hint.innerHTML;
    set('list', list, listHtml());
    list.hidden = !list.innerHTML;
    if (!(form && card.querySelector('form'))) set('card', card, cardHtml());
    card.hidden = !card.innerHTML;
    card.classList.toggle('slim', !!placing);
    el.classList.toggle('placing', !!placing);
  };
  let had = false; // a card was there
  const redo = () => {
    was.card = undefined;
    if (form) card.innerHTML = '';
    draw();
    const p = form || find(open);
    if (!p && had) stage.settle();
    had = !!p;
    if (!p) return;
    // the pin stays in view: beside the card, or above it on a phone
    const [s, c, h] = [el, card, root.querySelector('.maphead')].map((x) => x.getBoundingClientRect());
    const sheet = narrow.matches;
    const under = sheet || stage.screen(p.x * m.w, p.y * m.h)[0] < h.right - s.left + 30;
    stage.clear(p.x * m.w, p.y * m.h, { l: 60, r: (sheet ? s.right : c.left) - s.left - 60, t: (under ? h.bottom - s.top : 0) + 34, b: (sheet ? c.top - s.top : s.height) - 60 });
  };
  const go = (x) => { const p = find(x); open = x; stage.show(p.x * m.w, p.y * m.h, 0.8); redo(); };
  draw();
  if (open) go(open);
  watch(root, () => (map() ? JSON.stringify([map(), pins(id), cardHtml(), headHtml(), pinsHtml()]) : ''), () => (map()?.pic === m.pic ? draw() : window.dispatchEvent(new CustomEvent('dnd-refresh'))));

  const move = (p, [x, y]) => {
    movePin(p.id, x, y);
    toast(`Moved <b>${esc(nameOf(p))}</b>.`, () => { movePin(p.id, p.x, p.y); if (root.isConnected) redo(); });
  };
  // at: where, 0 to 1 each way. Typing starts at once, but not where that opens a keyboard over the map
  const putDown = (at, typing) => {
    if (!at) return;
    if (placing && placing !== 'new') { if (find(placing)) move(find(placing), at); open = placing; } else {
      form = { x: at[0], y: at[1], to: '', label: '', text: '', kind: 'dot', color: 'red', free: false, open: !dm };
      open = null;
    }
    placing = null;
    redo();
    if (form && typing) card.querySelector('[name=label]').focus({ preventScroll: true });
  };

  el.addEventListener('click', (ev) => {
    if (skip) { skip = false; return; }
    if (ev.target.closest('.zoom')) return;
    if (placing) { putDown(stage.place(ev), ev.pointerType === 'mouse'); return; }
    if (form) return; // its form stays until it is saved or left
    const p = ev.target.closest('[data-pin]')?.dataset.pin;
    open = p && p !== open ? p : null;
    redo();
  });
  // Right-click, or a finger held still, puts a pin there
  let hold = 0;
  let start = null;
  const free = () => member && !form && !placing && !drag;
  el.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    if (ev.pointerType !== 'touch' && free() && !ev.target.closest('.zoom, .pin')) putDown(stage.place(ev), true);
  });
  el.addEventListener('pointerdown', () => { skip = false; }, true);
  el.addEventListener('pointerup', () => { if (skip) setTimeout(() => { skip = false; }, 60); }, true); // not every drag ends in a click
  el.addEventListener('touchend', (ev) => { if (skip) ev.preventDefault(); }); // or letting go would tap what is there by now
  el.addEventListener('pointerdown', (ev) => {
    clearTimeout(hold);
    if (ev.pointerType !== 'touch' || !ev.isPrimary || !free() || ev.target.closest('.zoom, .pin')) return;
    start = [ev.clientX, ev.clientY];
    hold = setTimeout(() => { if (root.isConnected && free()) { skip = true; putDown(stage.place(ev)); } }, 550);
  });
  el.addEventListener('pointermove', (ev) => { if (start && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 8) clearTimeout(hold); });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => clearTimeout(hold));

  // Dragging a pin. With a finger only the pin whose card is open: otherwise the map is what moves
  box.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('.pin.own');
    if (!b || ev.button || placing || drag) return;
    const pin = form ? form : find(b.dataset.pin);
    if (!pin || (form ? b.dataset.pin !== (form.id || '') : ev.pointerType !== 'mouse' && pin.id !== open)) return;
    ev.held = true;
    drag = { el: b, pin, from: stage.raw(ev), x: pin.x, y: pin.y, at: [ev.clientX, ev.clientY], moved: false };
    b.setPointerCapture(ev.pointerId);
  });
  box.addEventListener('pointermove', (ev) => {
    if (!drag || (!drag.moved && Math.hypot(ev.clientX - drag.at[0], ev.clientY - drag.at[1]) < 5)) return;
    drag.moved = true;
    skip = true;
    const [x, y] = stage.raw(ev);
    drag.x = Math.min(1, Math.max(0, drag.pin.x + x - drag.from[0]));
    drag.y = Math.min(1, Math.max(0, drag.pin.y + y - drag.from[1]));
    drag.el.classList.add('held');
    drag.el.style.setProperty('--px', drag.x * m.w);
    drag.el.style.setProperty('--py', drag.y * m.h);
  });
  for (const type of ['pointerup', 'pointercancel']) {
    box.addEventListener(type, () => {
      if (!drag) return;
      const { pin, x, y, moved } = drag;
      drag = null;
      if (moved && type === 'pointerup') {
        if (pin === form) Object.assign(form, { x, y });
        else if (find(pin.id)) move(pin, [x, y]);
      }
      if (moved) { was.pins = undefined; draw(); }
    });
  }

  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && placing && ev.target === el) { ev.preventDefault(); putDown(stage.middle().map((n) => Math.min(1, Math.max(0, n))), true); }
    if (ev.key === 'Escape' && (placing || (open && !form))) { placing = null; open = null; redo(); el.focus({ preventScroll: true }); }
  });
  card.addEventListener('input', (ev) => {
    const f = ev.target.form?.elements;
    if (!f || !form) return;
    const { color } = form;
    Object.assign(form, { to: f.to.value, label: f.label.value, text: f.text.value, kind: f.kind.value, color: f.color.value, free: f.free.checked, open: dm ? f.open.checked : true });
    f.label.placeholder = targetOf(form.to)?.name || 'A name on the map';
    if (color !== form.color) card.querySelectorAll('[name=kind] + i').forEach((i) => i.style.setProperty('--c', PIN_COLORS[form.color]));
    set('pins', box, pinsHtml());
  });
  card.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!form.to && !form.label.trim() && !form.text.trim()) { toast('Give the pin a name, a note or a page to open.'); return; }
    const made = !form.id;
    open = savePin({ ...form, label: form.label.trim() || (form.to ? '' : PIN_KINDS[form.kind === 'dot' ? 'note' : form.kind]), text: form.text.trim(), map: id });
    form = null;
    if (made && !dm) toast('Everyone in the party can see it now.');
    redo();
  });
  const fromWorkshop = async (input) => {
    const [file] = input.files;
    if (!file) return;
    const d = readWorkshop(await file.text());
    input.value = '';
    if (!d) { toast('That isn\'t a pin file from the map workshop.'); return; }
    const made = d.pins.map((p) => savePin({ ...p, map: id, to: '', open: false }));
    const told = d.text ? journal.save({ id: newId(), date: today(), title: d.title || 'Chronicle', text: d.text, char: '' }).id : '';
    toast(`Added ${made.length} pins. Players can't see them yet.${told ? ' The chronicle is in your journal.' : ''}`, () => { made.forEach(removePin); if (told) journal.remove(told); if (root.isConnected) redo(); });
    if (root.isConnected) redo();
  };
  root.addEventListener('keydown', (ev) => { if (ev.target.matches('label.file') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.querySelector('input').click(); } });
  root.addEventListener('change', (ev) => {
    const { a, kind } = ev.target.dataset;
    if (kind) { if (ev.target.checked) off.delete(kind); else off.add(kind); draw(); }
    if (a === 'workshop') { fromWorkshop(ev.target); return; }
    if (a !== 'shown') return;
    const on = ev.target.checked;
    saveMap({ ...map(), shown: on });
    const n = pins(id).filter((p) => !p.open).length;
    toast(on ? `Players can now see this map${n ? `, but not ${n === 1 ? 'the hidden pin' : `the ${n} hidden pins`}` : ''}.` : 'The map is hidden again.');
    redo();
  });
  root.addEventListener('click', async (ev) => {
    const to = ev.target.closest('[data-go]')?.dataset.go;
    if (to && !form && find(to)) { placing = null; if (narrow.matches) listed = false; go(to); return; }
    const a = ev.target.closest('button[data-a]')?.dataset.a;
    if (!a) return;
    const p = find(open);
    if (!p && ['move', 'change', 'reveal', 'del'].includes(a)) return; // gone meanwhile
    if (a === 'add') { form = null; placing = 'new'; open = null; }
    if (a === 'list') { listed = !listed; if (listed && narrow.matches && !form) open = null; }
    if (narrow.matches && a !== 'list') listed = false; // no room for both
    if (a === 'stop') placing = null;
    if (a === 'cancel') form = null;
    if (a === 'move') placing = p.id;
    if (a === 'close') open = null;
    if (a === 'change') form = { ...p };
    if (a === 'reveal') { savePin({ ...p, open: !p.open }); toast(p.open ? 'Hidden from players.' : map().shown ? 'Players can see it now.' : 'Players see it once they can see this map.'); }
    if (a === 'del') {
      if (!p.mine && !await ask({ title: `Remove ${nameOf(p)}?`, text: `${p.user} placed this pin. You can't undo this.`, ok: 'Remove', danger: true })) return;
      removePin(p.id);
      open = null;
      toast(`Removed <b>${esc(nameOf(p))}</b>.`, p.mine ? () => { savePin(p); if (root.isConnected) redo(); } : null);
    }
    redo();
  });
  return m.name;
}

/* ---------- a new one, or another name or picture ---------- */

export function renderMapForm(main, id) {
  if (!isDM()) { main.innerHTML = `${worldNav('maps')}<p class="empty">Only the DM can add maps.</p>`; return 'Not found'; }
  const m = id && maps().find((x) => x.id === id && !x.src); // the campaign's own map stays as it is
  if (id && !m) { main.innerHTML = `${worldNav('maps')}<p class="empty">This map isn't here.</p>`; return 'Not found'; }
  let pic = null; // {blob, url, w, h}
  main.innerHTML = `${worldNav('maps')}<form class="write"${m ? '' : ' data-draft'}><label class="field">Name<input name="name" value="${esc(m?.name || '')}" maxlength="80" required autocomplete="off"></label>
    <div class="mapnew">${m ? mapPic(m) : ''}</div><label class="btn file" tabindex="0">${m ? 'Choose another picture' : 'Choose a picture'}<input type="file" accept="image/*" hidden></label>
    <p class="hint">Large pictures are scaled down to 2,200 pixels. For a city or a house, make a separate map and add a pin here that opens it.</p>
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
    if (!await ask({ title: `Delete ${m.name}?`, text: 'This also deletes its pins. Your pages stay. You can\'t undo this.', ok: 'Delete', danger: true })) return;
    removeMap(id);
    if (form.isConnected) swapTo(`${WORLD}/maps`);
  });
  return m ? `Edit ${m.name}` : 'New map';
}
