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

// A small form in a dialog. fields: [{name, label, type, min, max, value, options: [[value, label]], suggest: [text], roll: die size}]
// Resolves to {name: value}, or null when cancelled or left with the back button.
export function ask({ title, text = '', fields = [], ok = 'OK', danger = false }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'ask';
    dlg.setAttribute('aria-labelledby', 'ask-title');
    dlg.innerHTML = `<form method="dialog"><h3 id="ask-title">${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${fields.map((f) => `<label class="field">${esc(f.label)}<span class="tools">${f.options
    ? `<select name="${f.name}">${f.options.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`
    : `<input name="${f.name}" type="${f.type || 'text'}"${f.type === 'number' ? ' inputmode="numeric"' : ' maxlength="80"'} required autocomplete="off"${f.min != null ? ` min="${f.min}"` : ''}${f.max != null ? ` max="${f.max}"` : ''} value="${esc(f.value ?? '')}"${f.suggest ? ` list="ask-${f.name}"` : ''}>${f.suggest ? `<datalist id="ask-${f.name}">${f.suggest.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`}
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
