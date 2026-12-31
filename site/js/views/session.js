import { esc } from '../util.js';
import { sessions, saveSession, removeSession, pages, savePage, writtenHtml, front } from '../party.js';
import { encounters, today, dateText } from '../journal.js';
import { tick } from '../text.js';
import { startFight } from './combat.js';
import { linkHelper, linkBox } from './journal.js';
import { redraw, toast, section, rememberSection, byName } from './charui.js';

// The DM's notes for a session, as a panel of the planner. Only the DM ever gets them.

const ui = { id: null, edit: null }; // the open session (null: the next one), the one being written
const nameOf = (x) => x.title || (x.day ? `Session on ${dateText(x.day)}` : 'Untitled session');
// The next session, or the latest when none is planned
const nextUp = (list) => list.filter((x) => x.day >= today()).at(-1) || list[0];

// [[Fight: The knock]] becomes a button that starts the saved encounter
const plain = (s) => s.replace(/[[\]|]/g, '').trim();
const FIGHT = /^Fight:\s*(.+)$/i;
function fightButton(name) {
  const want = FIGHT.exec(name)?.[1].toLowerCase();
  if (!want) return undefined;
  const x = Object.values(encounters.all()).find((e) => plain(e.name).toLowerCase() === want);
  return x ? `<button type="button" class="chip go" data-fight="${esc(x.id)}">Start ${esc(x.name)}</button>` : `${esc(name)} <span class="dim">(no saved fight with this name)</span>`;
}

function readHtml(list) {
  const x = list.find((y) => y.id === ui.id) || nextUp(list);
  const hidden = pages().filter((p) => !p.shown);
  const more = hidden.length ? section('planner/hidden', 'Pages to show', String(hidden.length), hidden.map((p) => `<div class="line"><span><a href="#/e/campaign/page-${esc(p.id)}">${esc(p.name)}</a></span><button type="button" class="chip" data-show="${esc(p.id)}" aria-label="Show ${esc(p.name)} to the players">Show</button></div>`).join('')) : '';
  if (!x) return `<div class="char"><p class="empty">Write down what you want at hand during the session, like text to read aloud, what might happen and which fights are ready. Only you can see your notes.</p><div class="actions"><button type="button" class="btn primary" data-a="new">Write session notes</button></div>${more}</div>`;
  return `<div class="char">${list.length > 1 ? `<label class="subpick"><span class="sr">Session</span><select data-session>${list.map((y) => `<option value="${esc(y.id)}"${y === x ? ' selected' : ''}>${esc(nameOf(y))}</option>`).join('')}</select></label>` : ''}
    <h3 class="sname">${esc(nameOf(x))}</h3>${x.day && x.title ? `<p class="metaline">${esc(dateText(x.day))}</p>` : ''}
    <div class="content told" data-of="${esc(x.id)}">${writtenHtml(x.text, { special: fightButton, checks: true }) || '<p class="hint">Nothing written yet.</p>'}</div>
    <div class="actions more"><button type="button" class="btn" data-a="edit" data-v="${esc(x.id)}">Edit</button><button type="button" class="btn" data-a="new">New session</button></div>${more}</div>`;
}

function writeHtml(x) {
  const fights = Object.values(encounters.all()).sort(byName);
  return `<form class="write"><label class="field">Title<input name="title" value="${esc(x.title)}" maxlength="120" placeholder="Session 12: The knock" autocomplete="off"></label>
    <label class="field">Day<input type="date" name="day" value="${esc(x.day)}"></label>
    <label class="field">Notes<textarea name="text" rows="16" maxlength="50000">${esc(x.text)}</textarea></label>
    <div class="checks"><button type="button" class="chip" data-put="&gt; ">Read aloud</button><button type="button" class="chip" data-put="- [ ] ">Checklist</button>
      ${fights.length ? `<select data-putfight aria-label="Add a saved fight"><option value="">Add a fight</option>${fights.map((e) => `<option>${esc(plain(e.name))}</option>`).join('')}</select>` : ''}</div>
    ${fights.length ? '' : '<p class="hint">Fights you save in the Fight panel can be started from your notes.</p>'}
    ${linkBox}
    <div class="actions"><button type="submit" class="btn primary">Done</button><button type="button" class="btn" data-a="del">Delete</button></div></form>`;
}

// Puts "> " or "- [ ] " in front of the line with the cursor, or of every line that is marked
function startLines(area, mark) {
  const from = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
  const lines = area.value.slice(from, area.selectionEnd).split('\n').map((l) => (l.startsWith(mark) ? l : mark + l)).join('\n');
  area.setRangeText(lines, from, area.selectionEnd, 'end');
}

// Returns a function that redraws it. started: called when a fight begins
export function mountSession(el, started) {
  let last = null;
  const show = () => {
    const x = ui.edit;
    el.closest('.desk').classList.toggle('writing', !!x);
    last = x ? null : readHtml(sessions());
    redraw(el, x ? writeHtml(x) : last);
    if (x) linkHelper(el, el.querySelector('textarea'));
  };
  const update = () => { if (!ui.edit && !(el.contains(document.activeElement) && document.activeElement.matches('select')) && readHtml(sessions()) !== last) show(); };
  // saved while typing, so leaving the page never loses a text
  const store = () => {
    const f = el.querySelector('form').elements;
    Object.assign(ui.edit, { title: f.title.value.trim(), day: f.day.value, text: f.text.value });
    ui.id = ui.edit.id = saveSession(ui.edit);
  };
  const put = (fn) => { const area = el.querySelector('textarea'); fn(area); area.focus(); store(); };
  el.oninput = (ev) => { if (ui.edit && ev.target.name) store(); };
  el.onsubmit = (ev) => { ev.preventDefault(); ui.edit = null; show(); el.scrollTop = 0; };
  el.onchange = (ev) => {
    const t = ev.target;
    if ('session' in t.dataset) { ui.id = t.value; show(); el.scrollTop = 0; }
    else if ('putfight' in t.dataset) { if (t.value) put((area) => area.setRangeText(`[[Fight: ${t.value}]]`, area.selectionStart, area.selectionEnd, 'end')); t.value = ''; }
    else if (t.dataset.check) {
      const x = sessions().find((y) => y.id === t.closest('[data-of]').dataset.of);
      if (x) saveSession({ ...x, text: tick(x.text, Number(t.dataset.check), t.checked) });
      show();
    }
  };
  el.onclick = async (ev) => {
    rememberSection(ev);
    const t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.put) { put((area) => startLines(area, t.dataset.put)); return; }
    if (t.dataset.fight) { if (await startFight(t.dataset.fight)) started(); return; }
    if (t.dataset.show) {
      const p = pages().find((x) => x.id === t.dataset.show);
      if (!p) return;
      savePage({ ...p, shown: true });
      update();
      toast(`Players can now read <b>${esc(p.name)}</b>.`, () => { savePage({ ...p, shown: false }); update(); });
      return;
    }
    const a = t.dataset.a;
    if (a === 'new') {
      const day = front().next?.day || today();
      ui.edit = { title: '', day: day < today() || sessions().some((x) => x.day === day) ? '' : day, text: '' };
    } else if (a === 'edit') ui.edit = sessions().find((x) => x.id === t.dataset.v) || null;
    else if (a === 'del') {
      const x = { ...ui.edit };
      ui.edit = ui.id = null;
      if (x.id) { removeSession(x.id); toast(`Deleted <b>${esc(nameOf(x))}</b>.`, () => { saveSession(x); ui.id = x.id; update(); }); }
    } else return;
    show();
    el.scrollTop = 0;
    if (ui.edit) el.querySelector(a === 'new' ? '[name=title]' : 'textarea').focus({ preventScroll: true });
  };
  ui.edit = null;
  show();
  return update;
}
