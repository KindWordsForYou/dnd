import { esc, swapTo } from '../util.js';
import { draftsOf } from '../drafts.js';
import { BOOK, LOG_CHARS, party, isDM, partyOn, pull, logs, saveLog, removeLog, remarks, saveRemark, removeRemark, voices, writtenHtml, findEntry } from '../party.js';
import { newId, today, dateText, heading } from '../journal.js';
import { campaignTabs } from './campaign.js';
import { linkHelper, linkBox } from './journal.js';
import { calendar, hasCalendar, events } from '../atlas.js';
import { worldDate, cleanDate } from '../calendar.js';
import { dateFields, readDate } from './timeline.js';
import { redraw, toast, ask, icon, byName } from './charui.js';

// The party's journal, as a book: one page per section, and one per entry with everyone's remarks beside it.
// #/campaign/journal, .../people, .../<id>, .../<id>/edit, .../new/<section>

const HOME = '#/campaign/journal';
const slug = (g) => g.toLowerCase();
export const hrefOf = (g) => (g === BOOK[0] ? HOME : `${HOME}/${slug(g)}`);
export const nameOf = (x) => heading({ title: x.title, date: x.day });
const ABOUT = { Sessions: 'What happened, told by whoever was there.', People: 'Who you met, and what you think of them.', Places: 'Where you have been, and where you want to go.', Quests: 'What you promised, and to whom.' };
const inOrder = (g) => logs().filter((x) => x.group === g).sort(g === BOOK[0] ? undefined : (a, b) => byName({ name: nameOf(a) }, { name: nameOf(b) }));

const store = draftsOf('log'); // entries being written: {title, group, day, text, as, when}
const drafts = () => store.all();
const setDraft = (id, x) => (x ? store.set(id, x) : store.drop(id));

// Names of other entries work as links too, after those of campaign pages and the rules
const linked = (name, words) => {
  const x = !findEntry(name) && logs().find((l) => nameOf(l).toLowerCase() === name.toLowerCase());
  return x ? `<a href="${HOME}/${esc(x.id)}">${esc(words)}</a>` : undefined;
};
const html = (text) => writtenHtml(text, { special: linked });
const plain = (text) => text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, n, w) => w || n).replace(/[#*>]|\[[ xX]\]/g, '').replace(/\s+/g, ' ').trim();

const ribbons = (g) => `<nav class="ribbons" aria-label="Sections of the journal">${BOOK.map((b) => `<a href="${hrefOf(b)}"${b === g ? ' class="on" aria-current="true"' : ''}>${b}</a>`).join('')}</nav>`;

function sectionHtml(g) {
  const list = inOrder(g);
  const open = drafts();
  return `${campaignTabs('journal')}<div class="book">${ribbons(g)}<section class="leaf chapter"><h2>${g}</h2><p>${ABOUT[g]}</p>
      <a class="btn primary" href="${HOME}/new/${slug(g)}">New entry</a>
      ${open.length ? `<div class="open">${open.map((x) => `<p>Not saved yet: <a href="${HOME}/${esc(x.id)}/edit">${esc(nameOf(x))}</a></p>`).join('')}</div>` : ''}
      <p class="own"><a href="#/journal">Your own journal</a>, which only you can read</p></section>
    <section class="leaf">${list.length ? `<ol class="entries">${list.map((x) => {
    const n = remarks(x.id).length;
    const start = plain(x.text);
    return `<li><a href="${HOME}/${esc(x.id)}">${esc(nameOf(x))}</a><span class="by">${esc([g === BOOK[0] && x.title && dateText(x.day), x.by].filter(Boolean).join(', '))}${n ? `, ${n} remark${n > 1 ? 's' : ''}` : ''}</span>
        ${start ? `<p>${esc(start.length > 130 ? `${start.slice(0, 130).replace(/\s+\S*$/, '')}…` : start)}</p>` : ''}</li>`;
  }).join('')}</ol>` : '<p class="hint">Nothing here yet. Everyone in the party can write, and everyone can read it.</p>'}</section></div>`;
}

const said = new Map(); // remarks being typed: entry -> text
const asOptions = (cur) => { const v = voices(); return v.length > 1 ? v.map(([id, n]) => `<option value="${esc(id)}"${id === cur ? ' selected' : ''}>${esc(n)}</option>`).join('') : ''; };

function entryHtml(x, turn) {
  const list = inOrder(x.group);
  const i = list.findIndex((y) => y.id === x.id);
  const [left, right] = x.group === BOOK[0] ? [list[i + 1], list[i - 1]] : [list[i - 1], list[i + 1]]; // sessions: the newest is first in the list
  const text = said.get(x.id) || '';
  const then = x.group === BOOK[0] && x.when && cleanDate(x.when, calendar());
  const day = [x.group === BOOK[0] && x.title && dateText(x.day), then && worldDate(then, calendar())].filter(Boolean).join(', ');
  return `${campaignTabs('journal')}<div class="book${turn ? ` ${turn}` : ''}">${ribbons(x.group)}<article class="leaf"><h2>${esc(nameOf(x))}</h2>
      <p class="by">${day ? `${esc(day)}, written` : 'Written'} by ${esc(x.by)}${x.by === x.user ? '' : ` (${esc(x.user)})`}</p>
      <div class="content">${html(x.text) || '<p class="hint">Nothing written yet.</p>'}</div>
      ${x.mine ? `<div class="actions more"><a class="btn" href="${HOME}/${esc(x.id)}/edit">Edit</a></div>` : isDM() ? '<div class="actions more"><button type="button" class="btn" data-a="del">Delete</button></div>' : ''}</article>
    <section class="leaf margins"><h3>In the margins</h3>${remarks(x.id).map((r) => `<div class="remark"><p><b title="${esc(r.user)}">${esc(r.by)}:</b> ${esc(r.text)}</p>${r.mine || isDM() ? `<button type="button" class="rm" data-rm="${esc(r.id)}" aria-label="Delete the remark by ${esc(r.by)}">${icon('x')}</button>` : ''}</div>`).join('')}
      <form${text ? ' data-draft' : ''}><label class="field">Your remark<textarea name="text" rows="2" maxlength="2000">${esc(text)}</textarea></label><div class="tools">${asOptions() ? `<select name="as" aria-label="Written by">${asOptions()}</select>` : ''}<button type="submit">Add</button></div></form></section>
    ${left || right ? `<nav class="turn" aria-label="Other entries">${left ? `<a href="${HOME}/${esc(left.id)}" data-turn="back" rel="prev">‹ ${esc(nameOf(left))}</a>` : '<span></span>'}${right ? `<a href="${HOME}/${esc(right.id)}" data-turn="on" rel="next">${esc(nameOf(right))} ›</a>` : ''}</nav>` : ''}</div>`;
}

let last = '';
let now = null; // what is open: () => HTML
let turned = ''; // the page was turned to get here
function draw(main, onlyNew = false) {
  const next = now();
  if (onlyNew && next === last && main.querySelector('.book')) return;
  last = next;
  redraw(main, next);
}
// Something arrived from the party
export function refreshBook(main) {
  if (!party()) window.dispatchEvent(new CustomEvent('dnd-refresh'));
  else if (now) draw(main, true);
}

export function renderBook(main, a, b) {
  now = null;
  const turn = turned;
  turned = '';
  const g = a ? BOOK.find((x) => slug(x) === a) : BOOK[0];
  if (a === 'new') { // kept on this device from the start, so Back never loses text
    const id = newId();
    setDraft(id, { title: '', group: BOOK.find((x) => slug(x) === b) || BOOK[0], day: today(), text: '', as: voices()[0][0] });
    swapTo(`${HOME}/${id}/edit`);
    return null;
  }
  for (const x of drafts()) if (x.id !== a && !x.title.trim() && !x.text.trim()) setDraft(x.id, null); // started and left empty
  if (partyOn()) pull();
  if (g) {
    now = () => sectionHtml(g);
    draw(main);
    return 'Journal';
  }
  const x = logs().find((y) => y.id === a);
  if (b === 'edit' && (x ? x.mine : drafts().some((d) => d.id === a))) return renderWrite(main, a, x);
  if (!x) { main.innerHTML = `${campaignTabs('journal')}<p class="empty">This entry isn't in the journal. <a href="${HOME}">Open the journal</a></p>`; return 'Not found'; }

  const entry = () => logs().find((y) => y.id === a);
  let first = turn;
  now = () => { const e = entry(); const out = e ? entryHtml(e, first) : `${campaignTabs('journal')}<div class="book"><p class="leaf">This entry was deleted. <a href="${HOME}">Open the journal</a></p></div>`; first = ''; return out; };
  main.oninput = (ev) => {
    if (ev.target.name !== 'text') return;
    said.set(a, ev.target.value);
    ev.target.form.toggleAttribute('data-draft', !!ev.target.value.trim()); // nothing redraws under it
  };
  main.onsubmit = (ev) => {
    if (!ev.target.matches('.margins form')) return; // saving an entry draws this page while its own submit is still on the way up
    ev.preventDefault();
    const f = ev.target.elements;
    if (!f.text.value.trim()) { f.text.focus(); return; }
    saveRemark({ log: a, text: f.text.value.trim(), as: f.as ? f.as.value : voices()[0][0] });
    said.delete(a);
    draw(main);
    main.querySelector('.margins [type=submit]')?.focus({ preventScroll: true }); // not the text: while it is in use, others' remarks wait
  };
  main.onclick = async (ev) => {
    const t = ev.target.closest('[data-turn], [data-rm], [data-a=del]');
    if (!t) return;
    if (t.dataset.turn) { if (ev.detail) turned = `turn-${t.dataset.turn}`; return; } // from the keyboard: no movement to wait for
    if (t.dataset.rm) {
      const r = remarks(a).find((y) => y.id === t.dataset.rm);
      if (!r) return;
      if (!r.mine && !await ask({ title: `Delete the remark by ${r.by}?`, text: 'You can\'t undo this.', ok: 'Delete', danger: true })) return;
      removeRemark(r.id);
      draw(main);
      toast('Remark deleted.', r.mine ? () => { saveRemark(r); if (now) draw(main); } : null);
      return;
    }
    await confirmDelete(entry());
  };
  draw(main);
  return nameOf(x);
}

async function confirmDelete(x) {
  if (!x) return;
  const n = remarks(x.id).length;
  if (!await ask({ title: `Delete ${nameOf(x)}?`, text: `This deletes it for everyone${n ? `, with ${n === 1 ? 'the remark' : `the ${n} remarks`} on it` : ''}. You can't undo this.`, ok: 'Delete', danger: true })) return;
  removeLog(x.id);
  setDraft(x.id, null);
  document.querySelector('.book form')?.removeAttribute('data-draft');
  if (location.hash.startsWith(`${HOME}/${x.id}`)) swapTo(hrefOf(x.group));
}

function renderWrite(main, id, x) {
  const d = drafts().find((y) => y.id === id) || { title: x.title, group: x.group, day: x.day || today(), text: x.text, as: x.as, when: x.when };
  const dated = hasCalendar() || events().length > 0 || d.when;
  main.innerHTML = `${campaignTabs('journal')}<form class="write"><label class="field">Title<input name="title" value="${esc(d.title)}" maxlength="120" autocomplete="off"></label>
    <div class="numbers"><label>Section<select name="group">${BOOK.map((g) => `<option${g === d.group ? ' selected' : ''}>${g}</option>`).join('')}</select></label><label data-day>Date<input type="date" name="day" value="${esc(d.day)}"></label></div>
    ${dated ? `<fieldset data-day><legend>When it was in the world</legend>${dateFields(calendar(), d.when)}</fieldset>` : ''}
    ${asOptions(d.as) ? `<label class="field">Written by<select name="as">${asOptions(d.as)}</select></label>` : ''}
    <label class="field">Text<textarea name="text" rows="14" maxlength="${LOG_CHARS}">${esc(d.text)}</textarea></label>${linkBox}
    <p class="hint">Everyone in the party can read it once you save. Until then it stays on this device.</p>
    <div class="actions"><button type="submit" class="btn primary">Save</button>${x ? `<button type="button" class="btn" data-a="drop">Cancel</button><button type="button" class="btn" data-a="del">${icon('x')}Delete</button>` : '<button type="button" class="btn" data-a="drop">Discard</button>'}</div></form>`;
  const form = main.querySelector('form');
  const f = form.elements;
  const read = () => ({ title: f.title.value, group: f.group.value, day: f.day.value, text: f.text.value, as: f.as ? f.as.value : voices()[0][0], when: dated ? readDate(form, calendar()) : null });
  const days = () => { form.querySelectorAll('[data-day]').forEach((el) => { el.hidden = f.group.value !== BOOK[0]; }); };
  days();
  form.addEventListener('input', (ev) => { if (ev.target.name) { setDraft(id, read()); days(); } });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const n = read();
    if (!n.title.trim() && (!n.text.trim() || n.group !== BOOK[0])) { toast('Give it a title first.'); f.title.focus(); return; }
    saveLog({ ...n, id, title: n.title.trim() });
    setDraft(id, null);
    swapTo(`${HOME}/${id}`);
    toast('Saved. Everyone in the party can read it.');
  });
  form.querySelector('[data-a=drop]').addEventListener('click', () => {
    const was = drafts().find((y) => y.id === id);
    setDraft(id, null);
    swapTo(x ? `${HOME}/${id}` : hrefOf(f.group.value));
    if (was?.title.trim() || was?.text.trim()) toast(x ? 'Changes dropped.' : 'Draft discarded.', () => { setDraft(id, was); swapTo(`${HOME}/${id}/edit`); });
  });
  form.querySelector('[data-a=del]')?.addEventListener('click', () => confirmDelete(x));
  linkHelper(main, f.text, logs().filter((y) => y.id !== id && !findEntry(nameOf(y))).map((y) => ({ name: nameOf(y), id: '', label: 'Journal' })));
  return x ? 'Edit entry' : 'New entry';
}
