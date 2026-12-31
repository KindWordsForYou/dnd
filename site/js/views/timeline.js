import { esc, swapTo } from '../util.js';
import { store } from '../store.js';
import { isDM, writtenHtml, linksIn, PAGE_GROUPS } from '../party.js';
import { timeline, events, saveEvent, removeEvent, calendar, saveCalendar } from '../atlas.js';
import { worldDate, cleanDate, between, readMonths, monthsText } from '../calendar.js';
import { worldNav, watch, WORLD } from './world.js';
import { toast, icon, byName } from './charui.js';

// What happened when: the DM's events and the party's sessions on one line, in the world's own calendar.

const HERE = `${WORLD}/timeline`;

// A date in the world, as fields of a form. Read back by readDate
export const dateFields = (cal, v) => `<div class="numbers wdate"><label>Year<input type="number" name="wy" inputmode="numeric" min="-99999" max="99999" value="${v ? v.y : ''}"></label>
  <label>Month<select name="wm"><option value="0">Not known</option>${cal.months.map((m, i) => `<option value="${i + 1}"${v?.m === i + 1 ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
  <label>Day<input type="number" name="wd" inputmode="numeric" min="1" max="${Math.max(...cal.months.map((m) => m.days))}" value="${v?.d || ''}"></label></div>`;
export const readDate = (form, cal) => { const f = form.elements; return cleanDate({ y: f.wy.value, m: f.wm.value, d: f.wd.value }, cal); };

function listHtml() {
  const cal = calendar();
  const all = timeline();
  let before = null;
  const items = all.map((x) => {
    const gap = before ? between(before, x.date, cal) : null;
    before = x.date;
    const e = x.to && !linksIn(x.text).has(x.to) && store.byId.get(x.to);
    const far = gap ? Math.min(5, Math.log10(1 + gap.days) * 1.1) : 0; // the longer ago, the longer the line, within reason
    return `${gap?.text ? `<li class="gap" style="--far:${far.toFixed(2)}rem"><span>${esc(gap.text)}</span></li>` : ''}
      <li class="when${x.session ? ' session' : ''}${x.shown ? '' : ' dm'}"><span class="lbl">${esc(worldDate(x.date, cal))}</span><h3>${x.session ? `<a href="#/campaign/journal/${esc(x.id)}">${esc(x.title || 'Session')}</a>` : esc(x.title)}</h3>
        ${x.session ? `<p class="dim">Session, written by ${esc(x.by)}</p>` : `${x.text ? `<div class="content">${writtenHtml(x.text)}</div>` : ''}${e ? `<p><a href="#/e/${esc(e.id)}">${esc(e.name)}</a></p>` : ''}`}
        ${isDM() && !x.session ? `<div class="tools"><button type="button" data-show="${esc(x.id)}">${x.shown ? 'Hide from players' : 'Show to players'}</button><a class="chip" href="${HERE}/${esc(x.id)}" aria-label="Edit ${esc(x.title)}">Edit</a></div>` : ''}</li>`;
  }).join('');
  return `${worldNav('timeline')}<div class="world">${isDM() ? `<div class="actions"><a class="btn${all.length ? '' : ' primary'}" href="${HERE}/new">New event</a><a class="btn" href="${HERE}/calendar">Calendar</a></div>` : ''}
    ${all.length ? `<ol class="age" tabindex="0" aria-label="Timeline">${items}</ol>` : `<p class="empty">${isDM() ? 'Add what happened in your world and when. Sessions from the journal also appear here if their entry has a date in the world.' : 'Nothing here yet. Events appear once the DM shows them.'}</p>`}</div>`;
}

export function renderTimeline(main, id) {
  if (id && isDM()) return id === 'calendar' ? renderCalendar(main) : renderEvent(main, id);
  const draw = () => {
    const at = main.querySelector('.age')?.scrollLeft;
    main.innerHTML = listHtml();
    const line = main.querySelector('.age');
    if (line) line.scrollLeft = at ?? line.scrollWidth; // it opens at the newest end
    watch(main.querySelector('div.world'), listHtml, draw);
  };
  main.onclick = (ev) => {
    const x = events().find((y) => y.id === ev.target.closest('[data-show]')?.dataset.show);
    if (!x) return;
    saveEvent({ ...x, shown: !x.shown });
    draw();
    main.querySelector(`[data-show="${CSS.escape(x.id)}"]`)?.focus({ preventScroll: true });
    toast(x.shown ? `<b>${esc(x.title)}</b> is hidden again.` : `Players can now see <b>${esc(x.title)}</b>.`);
  };
  draw();
  return 'Timeline';
}

function renderEvent(main, id) {
  const fresh = id === 'new';
  const x = fresh ? { title: '', text: '', to: '', date: timeline().filter((y) => !y.session).at(-1)?.date, shown: false } : events().find((y) => y.id === id);
  if (!x) { main.innerHTML = `${worldNav('timeline')}<p class="empty">This event isn't here. <a href="${HERE}">Timeline</a></p>`; return 'Not found'; }
  const cal = calendar();
  const rules = (store.byType.get('rule') || []).filter((e) => e.id.startsWith('campaign/')).sort(byName);
  main.innerHTML = `${worldNav('timeline')}<form class="write" data-draft><label class="field">What happened<input name="title" value="${esc(x.title)}" maxlength="120" required autocomplete="off"></label>
    ${dateFields(cal, x.date)}<p class="hint">Only the year is needed.</p>
    <label class="field">Details<textarea name="text" rows="4" maxlength="3500">${esc(x.text)}</textarea></label>
    <label class="field">Belongs to<select name="to"><option value="">No page</option>${PAGE_GROUPS.map((g) => [g, rules.filter((e) => e.group === g)]).filter(([, l]) => l.length).map(([g, l]) => `<optgroup label="${g}">${l.map((e) => `<option value="${esc(e.id)}"${e.id === x.to ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" name="shown"${x.shown ? ' checked' : ''}> Players can see it</label>
    <div class="actions more"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="cancel">Cancel</button>${fresh ? '' : `<button type="button" class="btn" id="del">${icon('x')}Delete</button>`}</div></form>`;
  const form = main.querySelector('form');
  watch(form, () => '', () => {});
  form.elements.wy.required = true;
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = form.elements;
    saveEvent({ ...(fresh ? {} : { id }), title: f.title.value.trim() || 'Untitled', text: f.text.value.trim(), to: f.to.value, date: readDate(form, cal), shown: f.shown.checked });
    swapTo(HERE);
    toast('Saved.');
  });
  form.querySelector('#cancel').addEventListener('click', () => swapTo(HERE));
  form.querySelector('#del')?.addEventListener('click', () => {
    removeEvent(id);
    swapTo(HERE);
    toast(`Deleted <b>${esc(x.title)}</b>.`, () => { saveEvent(x); if (location.hash === HERE) swapTo(HERE); });
  });
  return fresh ? 'New event' : `Edit ${x.title}`;
}

function renderCalendar(main) {
  const cal = calendar();
  main.innerHTML = `${worldNav('timeline')}<form class="write" data-draft><label class="field">Months, one per line, with the number of days<textarea name="months" rows="12" maxlength="1200">${esc(monthsText(cal))}</textarea></label>
    <label class="field">Name of the era<input name="era" value="${esc(cal.era)}" maxlength="40" placeholder="after the first tide" autocomplete="off"></label><p class="hint">Dates read like this: <b id="sample"></b></p>
    <p class="hint">If you rename or reorder months, dates you've already entered keep their month number.</p>
    <div class="actions more"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="cancel">Cancel</button></div></form>`;
  const form = main.querySelector('form');
  watch(form, () => '', () => {});
  const read = () => ({ months: readMonths(form.elements.months.value), era: form.elements.era.value.trim() });
  const sample = () => { const c = read(); form.querySelector('#sample').textContent = c.months.length ? worldDate({ y: 271, m: 1, d: 9 }, c) : 'add a month first'; };
  form.addEventListener('input', sample);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); saveCalendar(read()); swapTo(HERE); toast('Saved.'); });
  form.querySelector('#cancel').addEventListener('click', () => swapTo(HERE));
  sample();
  return 'Calendar';
}
