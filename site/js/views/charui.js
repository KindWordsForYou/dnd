import { store, visible, readJSON, writeJSON, toggleFavorite } from '../store.js';
import { esc, wrapTables } from '../util.js';
import * as R from '../rules.js';

// Shared pieces of the character views (chars.js, build.js) and other pages with folding sections or dialogs.
export const get = (id) => store.byId.get(id);
export const byName = (a, b) => a.name.localeCompare(b.name);
export const all = (type) => (store.byType.get(type) || []).filter(visible).sort(byName);
export const link = (e, text) => (e ? `<a href="#/e/${esc(e.id)}">${esc(text ?? e.name)}</a>` : esc(text ?? ''));
export const ab = (a) => R.ABBR[a];
export const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];
// search hits: names starting with the query first
export const ranked = (list, q) => list.filter((e) => e.name.toLowerCase().includes(q))
  .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || byName(a, b));
export const details = (summaryHtml, body) => `<details><summary>${summaryHtml}</summary><div class="content">${body || ''}</div></details>`;

const ICONS = {
  check: '<path d="M4 12.5l5 5L20 6.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', down: '<path d="M5 9l7 7 7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', open: '<circle cx="12" cy="12" r="7.5"/>',
  star: '<path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 17l-5.3 2.8 1.1-5.9L3.5 9.8l5.9-.8z"/>', home: '<path d="M4 11.5L12 4.5l8 7M6.5 10v9.5h11V10"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>', search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  person: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20c.6-4 3.6-6 7.500-6s6.900 2 7.500 6"/>',
  swords: '<path d="M5 4l12 12M19 4L7 16M4.500 14.500l5 5M19.500 14.500l-5 5M6.500 17.500L4 20M17.500 17.500L20 20"/>',
  spark: '<path d="M11 3.500l1.900 5.600 5.600 1.900-5.600 1.900L11 18.500l-1.900-5.600L3.500 11l5.600-1.900zM18.500 16v5M16 18.500h5"/>',
  bag: '<path d="M9 7.500C6 9.500 4.500 12.500 4.500 15.500c0 3 2 5 7.500 5s7.500-2 7.500-5c0-3-1.500-6-4.500-8M8.500 3.500h7L14.500 7.500h-5z"/>',
  skull: '<path d="M8 17.500c-2.500-1.200-4-3.500-4-6.500a8 8 0 0 1 16 0c0 3-1.500 5.300-4 6.500V20.500H8zM12 17v3.500M12 13.500v1"/><circle cx="8.700" cy="11.500" r="1.300"/><circle cx="15.300" cy="11.500" r="1.300"/>',
  pulse: '<path d="M3 12.500h4l2.500-6.500 4.500 12 2.500-5.500H21"/>', book: '<path d="M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20"/>',
  flask: '<path d="M9 3.500h6M10 3.500v6L4.800 18.200c-.7 1.200 0 2.300 1.400 2.300h11.600c1.400 0 2.100-1.100 1.400-2.300L14 9.500v-6M7.500 14.500h9"/>',
  list: '<path d="M9 6.500h11M9 12h11M9 17.500h11M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01"/>', clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
  columns: '<path d="M4 5h6.500v14H4zM13.500 5H20v14h-6.500z"/>', shield: '<path d="M12 3.500l7.500 2.500v5.500c0 4.500-3 7.500-7.500 9-4.500-1.500-7.500-4.500-7.500-9V6z"/>',
  layers: '<path d="M12 4l8.500 4.500L12 13 3.500 8.500zM3.500 12.500L12 17l8.500-4.500M3.500 16.500L12 21l8.500-4.500"/>', leaf: '<path d="M5 19C4 10 9 4.500 20 4.500c0 11-5.500 15.500-13 13.500M5 20c1.500-5 5-8.500 9.500-10"/>',
  scroll: '<path d="M7 4.500h11.500v12M7 4.500a2 2 0 0 0-2 2V9h3.500M8.500 9V17.500a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2.500h-8M12 9h3.500M12 12.500h3.500"/>', medal: '<circle cx="12" cy="14.500" r="5.500"/><path d="M9 9.700L5.500 3.500h4L12 8l2.500-4.500h4L15 9.700"/>',
  sun: '<circle cx="12" cy="12" r="3.800"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>',
  flag: '<path d="M5.500 21V4M5.500 4.500h13l-3 4.250 3 4.250h-13"/>', tower: '<path d="M6 20.500V9L4.500 7V3.500h3V5.500h3v-2h3v2h3v-2h3V7L18 9v11.500zM10 20.500V16a2 2 0 0 1 4 0v4.500"/>',
  map: '<path d="M3.500 6.500L9 4.500l6 2.500 5.500-2v12.500L15 19.500 9 17l-5.500 2zM9 4.500V17M15 7v12.500"/>', sliders: '<path d="M4 7.500h8M17 7.500h3M4 16.500h3M12 16.500h8"/><circle cx="14.500" cy="7.500" r="2.300"/><circle cx="9.500" cy="16.500" r="2.300"/>',
};
export const icon = (n) => `<svg class="ic ic-${n}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
export const removeBtn = (act, v, label) => `<button type="button" class="rm" data-act="${act}" data-v="${esc(v)}" aria-label="Remove ${esc(label)}">${icon('x')}</button>`;

export const starBtn = (e, on) => `<button type="button" class="star${on ? ' on' : ''}" data-id="${esc(e.id)}" aria-pressed="${on}" aria-label="Favorite: ${esc(e.name)}">${icon('star')}</button>`;
export function flipStar(b) {
  const on = toggleFavorite(b.dataset.id);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  return on;
}

let toastTimer;
let undoFn = null;
// undo: function that takes the change back; shows an Undo button
export function toast(html, undo = null) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    t.addEventListener('click', (ev) => {
      t.classList.remove('show');
      if (ev.target.closest('.undo')) undoFn?.();
      undoFn = null;
    });
    document.body.append(t);
  }
  undoFn = undo;
  t.innerHTML = undo ? `<span>${html}</span><button type="button" class="undo">Undo</button>` : html;
  t.classList.toggle('hasundo', !!undo);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 9000 : 6000);
}
// A dice result: the total first, then how it came about. d20 draws the die around the total.
export function rollToast({ label, total, how, alts, d20 = false, tone = '' }) {
  toast(`<div class="roll"><span class="die${tone}">${d20 ? '<svg viewBox="0 0 48 50" aria-hidden="true"><path d="M24 1.500L45 13v24L24 48.500 3 37V13z"/><path class="facet" d="M24 1.500L9.500 35h29zM3 13l6.500 22L24 48.500 38.500 35 45 13M3 37l6.500-2M45 37l-6.500-2"/></svg>' : ''}<b>${total}</b></span>
    <div><div class="what">${esc(label)}</div><div class="dim">${how}</div><div class="alts">${alts.map(([k, v]) => `<span><span class="dim">${k}</span> <b>${v}</b></span>`).join('')}</div></div></div>`);
  // the same total twice in a row still has to look like a new roll
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelector('#toast .die').animate([{ opacity: 0.2, transform: calm ? 'none' : `rotate(${d20 ? -50 : 0}deg) scale(.88)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.23, 1, .32, 1)' });
}
// Something else changed since: an older Undo would take that back too.
export function dropUndo() {
  if (!undoFn) return;
  undoFn = null;
  document.getElementById('toast').classList.remove('show');
}

// A small form in a dialog. fields: [{name, label, type, min, max, value, options: [[value, label]], roll: die size}]
// Resolves to {name: value}, or null when cancelled or left with the back button.
export function ask({ title, text = '', fields = [], ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ask';
    dlg.setAttribute('aria-labelledby', 'ask-title');
    dlg.innerHTML = `<form method="dialog"><h3 id="ask-title">${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${fields.map((f) => `<label class="field">${esc(f.label)}<span class="tools">${f.options
    ? `<select name="${f.name}">${f.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`
    : `<input name="${f.name}" type="${f.type || 'text'}"${f.type === 'number' ? ' inputmode="numeric"' : ' maxlength="80"'} required autocomplete="off"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''} value="${esc(f.value ?? '')}">`}
        ${f.roll ? `<button type="button" data-roll="${f.roll}" data-for="${f.name}">Roll d${f.roll}</button>` : ''}</span></label>`).join('')}
      <div class="actions"><button type="submit" class="btn primary${danger ? ' danger' : ''}" value="ok">${esc(ok)}</button>
        <button type="submit" class="btn" value="" formnovalidate>Cancel</button></div></form>`;
    const close = () => dlg.close('');
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) close();
      const b = ev.target.closest('[data-roll]');
      if (b) dlg.querySelector(`[name="${b.dataset.for}"]`).value = R.rollD(Number(b.dataset.roll));
    });
    dlg.addEventListener('close', () => {
      window.removeEventListener('hashchange', close);
      const out = dlg.returnValue === 'ok' ? Object.fromEntries(new FormData(dlg.querySelector('form'))) : null;
      setTimeout(() => dlg.remove(), 200); // it fades out first (style.css)
      resolve(out);
    });
    window.addEventListener('hashchange', close);
    document.body.append(dlg);
    dlg.showModal();
  });
}

// Folding sections: which are open is remembered on this device ('dnd.charui': {section: open})
const isOpen = (k, byDefault) => readJSON('dnd.charui', {})[k] ?? byDefault;
const setSection = (k, open) => writeJSON('dnd.charui', { ...readJSON('dnd.charui', {}), [k]: open });
export const setSections = (open, keys) => writeJSON('dnd.charui', { ...readJSON('dnd.charui', {}), ...Object.fromEntries(keys.map((k) => [k, open])) });
export function section(k, title, note, body, byDefault = true) {
  return `<details class="sec" data-sec="${esc(k)}"${isOpen(k, byDefault) ? ' open' : ''}><summary><h3>${title}</h3>${note ? `<span class="dim">${esc(note)}</span>` : ''}${icon('down')}</summary><div class="secbody">${body}</div></details>`;
}
// For a page's click handler, which runs before the section toggles
export function rememberSection(ev) {
  const sec = ev.target.closest('summary')?.parentElement;
  if (sec?.dataset.sec) setSection(sec.dataset.sec, !sec.open);
}

// Redraw a view; keyboard focus, list scroll positions and the current tab stay where they were.
export function redraw(main, html) {
  const a = document.activeElement;
  let sel = null;
  if (a && a !== main && main.contains(a)) {
    const attrs = [...a.attributes].filter((x) => /^(data-|href$|name$)/.test(x.name) || (x.name === 'value' && /radio|checkbox/.test(a.type)));
    if (attrs.length) sel = a.tagName.toLowerCase() + attrs.map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  }
  const lists = [...main.querySelectorAll('[data-list]')].map((l) => [l.dataset.list, l.scrollTop]);
  const bars = [...main.querySelectorAll('[data-bar]')].map((x) => [x.dataset.bar, getComputedStyle(x).transform]);
  main.innerHTML = html;
  for (const [k, from] of bars) { // a bar moves from where it was to its new length
    const x = main.querySelector(`[data-bar="${CSS.escape(k)}"]`);
    if (!x) continue;
    const to = x.style.transform;
    x.style.transform = from;
    x.getBoundingClientRect();
    x.style.transform = to;
  }
  for (const [k, top] of lists) { const l = main.querySelector(`[data-list="${CSS.escape(k)}"]`); if (l) l.scrollTop = top; }
  main.querySelectorAll('.tabs .on, .steps [aria-current]').forEach((el) => { el.parentElement.scrollLeft = el.offsetLeft - (el.parentElement.clientWidth - el.offsetWidth) / 2; });
  main.querySelectorAll('.content').forEach(wrapTables);
  if (sel) main.querySelector(sel)?.focus({ preventScroll: true });
}

// Swap in the fresh copy of every [data-live] element (computed text, never inputs).
export function patch(main, html) {
  const tmp = document.createElement('template');
  tmp.innerHTML = html;
  main.querySelectorAll('[data-live]').forEach((el) => {
    const n = tmp.content.querySelector(`[data-live="${el.dataset.live}"]`);
    if (n) el.replaceWith(n);
  });
}
