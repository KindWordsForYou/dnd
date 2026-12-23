import { store } from '../store.js';
import { esc, swapTo } from '../util.js';
import { parseDice } from '../dice.js';
import { FIELDS, TYPES, DAMAGE, blank, cleanBrew, attackLine } from '../brew.js';
import { brews, newId } from '../journal.js';
import { party, brewShared, shareBrew, refreshEntries } from '../party.js';
import { subline, TYPE_LABEL } from './list.js';
import { toast, ask, byName } from './charui.js';

// Making items, spells and monsters: #/brew, #/brew/new/<type>, #/brew/<id>
export function renderBrew(main, id, type) {
  if (id === 'new' && Object.hasOwn(FIELDS, type)) return renderForm(main, { id: newId(), ...blank(type) }, true);
  if (id) {
    const b = brews.get(id);
    if (b && cleanBrew(b)) return renderForm(main, { id, ...cleanBrew(b) }, false);
    main.innerHTML = '<p class="empty">This homebrew isn\'t on this device.</p>';
    return 'Not found';
  }
  const all = [...store.byId.values()].filter((e) => e.brew).sort(byName);
  main.innerHTML = `<p class="hint">Your own items, spells and monsters. They work on character sheets, in lists and in combat.</p>
    <div class="actions">${TYPES.map(([k, n]) => `<a class="btn" href="#/brew/new/${k}">New ${n.toLowerCase()}</a>`).join('')}</div>
    ${all.map((e) => `<div class="row"><a href="#/e/${esc(e.id)}"><div class="top"><span class="name">${esc(e.name)}</span><span class="fact">${TYPE_LABEL[e.type]}</span></div>
      <div class="sub"><span>${esc(subline(e))}</span><span>${e.by ? `by ${esc(e.by)}` : brewShared(e.brew) ? 'Shared with the party' : ''}</span></div></a></div>`).join('') || '<p class="empty">Nothing yet.</p>'}`;
  return 'Homebrew';
}

function renderForm(main, b, fresh) {
  const p = party();
  const shared = brewShared(b.id);
  const input = ([k, label, t, x]) => {
    const v = b[k];
    if (t === 'check') return `<label class="chk"><input type="checkbox" name="${k}"${v ? ' checked' : ''}> ${label}</label>`;
    if (t === 'checks') return `<fieldset class="field"><legend>${label}</legend><div class="checks">${x.map((o) => `<label class="chk"><input type="checkbox" name="${k}" value="${o}"${v.includes(o) ? ' checked' : ''}> ${o}</label>`).join('')}</div></fieldset>`;
    if (t === 'select') return `<label>${label}<select name="${k}">${x.map((o) => { const [val, text] = [].concat(o, o); return `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(text || 'None')}</option>`; }).join('')}</select></label>`;
    if (t === 'area') return `<label class="field">${label}<textarea name="${k}" rows="${k === 'text' ? 7 : 3}" maxlength="8000">${esc(v)}</textarea></label>${k === 'actions' ? '<div class="actions"><button type="button" class="chip" id="attack">Add an attack</button></div>' : ''}`;
    return `<label>${label}<input name="${k}" type="${t}"${t === 'number' ? ' inputmode="numeric"' : ' maxlength="200"'} value="${esc(v)}"${k === 'name' ? ' required' : ''} autocomplete="off"></label>`;
  };
  // small fields share rows, texts get the full width
  const rows = [];
  for (const f of FIELDS[b.type]) {
    const small = ['text', 'number', 'select'].includes(f[2]);
    const cell = `<div data-field="${f[0]}"${f[4] && !f[4](b) ? ' hidden' : ''}>${input(f)}</div>`;
    if (small && rows.at(-1)?.small) rows.at(-1).html += cell; else rows.push({ small, html: cell });
  }
  main.innerHTML = `<form class="write brew" data-draft>${rows.map((r) => (r.small ? `<div class="numbers">${r.html}</div>` : r.html)).join('')}
    ${b.type === 'monster' ? '<p class="hint">One trait or action per line, starting with its name: "Pack Tactics. The wolf has Advantage…"</p>' : ''}
    ${p ? `<label class="chk"><input type="checkbox" id="sharebrew"${shared ? ' checked' : ''}> Share with ${esc(p.name)}</label>` : ''}
    <div class="actions more"><button type="submit" class="btn primary">Save</button>${fresh ? '' : '<button type="button" class="btn" id="del">Delete</button>'}</div></form>`;
  const form = main.querySelector('form');
  const readForm = () => {
    const o = { type: b.type };
    for (const [k, , t] of FIELDS[b.type]) {
      const el = form.elements[k];
      o[k] = t === 'check' ? el.checked : t === 'checks' ? [...form.querySelectorAll(`[name="${k}"]:checked`)].map((x) => x.value) : el.value;
    }
    return cleanBrew(o);
  };
  form.addEventListener('change', () => {
    const now = readForm();
    for (const [k, , , , when] of FIELDS[b.type]) if (when) form.querySelector(`[data-field="${k}"]`).hidden = !when(now);
  });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const o = { id: b.id, ...readForm() };
    if (o.type === 'item' && o.kind === 'Weapon' && !parseDice(o.dice)) { toast('The damage dice can\'t be read. Try 1d8.'); form.elements.dice.focus(); return; }
    brews.save(o);
    const share = !!form.querySelector('#sharebrew')?.checked;
    if (share || shared) shareBrew(b.id, share);
    refreshEntries();
    form.removeAttribute('data-draft');
    toast(`Saved <b>${esc(o.name)}</b>.`);
    swapTo(`#/e/brew/${b.id}`);
  });
  form.querySelector('#attack')?.addEventListener('click', async () => {
    const got = await ask({ title: 'Add an attack', ok: 'Add', fields: [{ name: 'name', label: 'Name', value: 'Bite' }, { name: 'bonus', label: 'Attack bonus', type: 'number', min: -5, max: 30, value: 4 },
      { name: 'range', label: 'Reach in feet, or a range like 80/320', value: '5' }, { name: 'dice', label: 'Damage dice', value: '1d6 + 2' }, { name: 'type', label: 'Damage type', options: DAMAGE.map((d) => [d, d]) }] });
    if (!got) return;
    if (!parseDice(got.dice)) { toast('The damage dice can\'t be read. Try 1d6 + 2.'); return; }
    const avg = parseDice(got.dice).reduce((t, d) => t + d.sign * (d.sides ? d.n * (d.sides + 1) / 2 : d.n), 0);
    const a = form.elements.actions;
    a.value = `${a.value.trimEnd()}${a.value.trim() ? '\n' : ''}${attackLine({ ...got, dice: `${Math.max(1, Math.floor(avg))} (${got.dice.trim()})` })}`;
  });
  form.querySelector('#del')?.addEventListener('click', async () => {
    if (!await ask({ title: `Delete ${b.name}?`, text: 'Characters, lists and encounters that use it lose it. You can\'t undo this.', ok: 'Delete', danger: true })) return;
    if (shared) shareBrew(b.id, false);
    brews.remove(b.id);
    refreshEntries();
    form.removeAttribute('data-draft');
    swapTo('#/brew');
    toast(`Deleted <b>${esc(b.name)}</b>.`);
  });
  return fresh ? `New ${b.type}` : `Edit ${b.name}`;
}
