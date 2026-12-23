import { store, visible } from '../store.js';
import { esc, swapTo } from '../util.js';
import { getChars } from '../character.js';
import { journal, newId, today, dateText, byDate, heading } from '../journal.js';
import { writtenHtml } from '../party.js';
import { ranked, toast, byName } from './charui.js';
import { TYPE_LABEL } from './list.js';

let q = ''; // search, kept while the app stays open

// "Link to something" under a text box: puts [[Name]] where the cursor was
export function linkHelper(main, area) {
  const box = main.querySelector('[data-link]');
  const hits = main.querySelector('#linkhits');
  const draw = () => {
    const s = box.value.trim().toLowerCase();
    hits.innerHTML = s ? ranked([...store.byId.values()].filter((e) => visible(e) && e.type !== 'feature'), s).slice(0, 8)
      .map((e) => `<button type="button" class="chip" data-ins="${esc(e.name)}">${esc(e.name)} <span class="dim">${esc(e.id.startsWith('campaign/') ? 'Campaign' : TYPE_LABEL[e.type] || '')}</span></button>`).join('') || '<span class="dim">No matches.</span>' : '';
  };
  box.addEventListener('input', draw);
  box.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); hits.querySelector('button')?.click(); } });
  hits.addEventListener('click', (ev) => {
    const name = ev.target.closest('[data-ins]')?.dataset.ins;
    if (!name) return;
    area.setRangeText(`[[${name}]]`, area.selectionStart, area.selectionEnd, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
    box.value = '';
    draw();
    area.focus();
  });
}
export const linkBox = '<label class="field">Link to something<input type="search" data-link placeholder="A place, person, item or spell" autocomplete="off"></label><div class="checks" id="linkhits"></div><p class="hint">Use **bold**, *italic*, # for a heading and - for a list. Campaign names become links by themselves.</p>';

export function renderJournal(main, id, rest) {
  if (id === 'new') { // [character]: made on the spot, so Back never loses text
    const j = journal.save({ id: newId(), date: today(), title: '', text: '', char: getChars()[rest] ? rest : '' });
    swapTo(`#/journal/${j.id}/edit`);
    return null; // that drew the page already
  }
  if (!id) return renderAll(main);
  const j = journal.get(id);
  if (!j) { main.innerHTML = '<p class="empty">This entry isn\'t on this device.</p>'; return 'Not found'; }
  const ch = getChars()[j.char];
  if (rest === 'edit') return renderEdit(main, j);
  main.innerHTML = `<div class="detail-head"><h2>${esc(heading(j))}</h2></div><div class="metaline">${esc(dateText(j.date))}${ch ? `, <a href="#/char/${esc(ch.id)}/notes">${esc(ch.name)}</a>` : ''}</div>
    <div class="actions"><a class="btn" href="#/journal/${esc(j.id)}/edit">Edit</a><button type="button" class="btn" id="del">Delete</button></div>
    <div class="content">${writtenHtml(j.text) || '<p class="empty">Nothing written yet.</p>'}</div>`;
  main.querySelector('#del').addEventListener('click', () => {
    journal.remove(j.id);
    swapTo('#/journal');
    toast(`Deleted <b>${esc(heading(j))}</b>.`, () => { journal.save(j); if (location.hash === '#/journal') swapTo('#/journal'); });
  });
  return heading(j);
}

function renderAll(main) {
  for (const j of Object.values(journal.all())) if (!j.title && !String(j.text).trim()) journal.remove(j.id); // started and left empty
  const list = () => {
    const s = q.trim().toLowerCase();
    const chars = getChars();
    const hits = Object.values(journal.all()).filter((j) => !s || `${j.title} ${j.text} ${chars[j.char]?.name || ''}`.toLowerCase().includes(s)).sort(byDate);
    return hits.map((j) => `<div class="row"><a href="#/journal/${esc(j.id)}"><div class="name">${esc(heading(j))}</div>
      <div class="sub"><span>${esc(dateText(j.date))}</span>${chars[j.char] ? `<span>${esc(chars[j.char].name)}</span>` : ''}</div>
      ${j.text ? `<div class="sub">${esc(j.text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, '$1').replace(/[#*]/g, '').slice(0, 120))}</div>` : ''}</a></div>`).join('')
      || `<p class="empty">${s ? 'No matches.' : 'No entries yet. Write down what happened after a session.'}</p>`;
  };
  main.innerHTML = `<div class="actions"><a class="btn primary" href="#/journal/new">New entry</a></div>
    <input type="search" class="psearch" placeholder="Search the journal" aria-label="Search the journal" autocomplete="off" value="${esc(q)}"><div id="rows">${list()}</div>`;
  main.querySelector('.psearch').addEventListener('input', (ev) => { q = ev.target.value; main.querySelector('#rows').innerHTML = list(); });
  return 'Journal';
}

function renderEdit(main, j) {
  const chars = Object.values(getChars()).sort(byName);
  main.innerHTML = `<form class="write"><label class="field">Title<input name="title" value="${esc(j.title)}" maxlength="120" placeholder="Session 12: The Sunken Gate" autocomplete="off"></label>
    <div class="numbers"><label>Date<input type="date" name="date" value="${esc(j.date)}"></label>
    ${chars.length ? `<label>Character<select name="char"><option value="">None</option>${chars.map((c) => `<option value="${esc(c.id)}"${c.id === j.char ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}</div>
    <label class="field">What happened<textarea name="text" rows="14">${esc(j.text)}</textarea></label>${linkBox}
    <div class="actions"><a class="btn primary" href="#/journal/${esc(j.id)}" id="done">Done</a></div></form>`;
  const form = main.querySelector('form');
  // saved while typing: there is no way to lose a text by leaving
  form.addEventListener('input', (ev) => {
    if (!ev.target.name) return;
    Object.assign(j, { [ev.target.name]: ev.target.value });
    journal.save(j);
  });
  form.addEventListener('submit', (ev) => ev.preventDefault());
  main.querySelector('#done').addEventListener('click', (ev) => { ev.preventDefault(); swapTo(`#/journal/${j.id}`); });
  linkHelper(main, form.elements.text);
  return 'Edit entry';
}
