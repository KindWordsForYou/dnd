import { esc, swapTo } from '../util.js';
import * as C from '../character.js';
import { accountsOn, account } from '../sync.js';
import { party, parties, partyOn, isDM, roster, isShared, shareChar, pages, savePage, removePage, writtenHtml, liveCombat, PAGE_GROUPS,
  outbox, takeBack, createParty, joinParty, leaveParty, select, pull, net } from '../party.js';
import { redraw, ask, toast, byName, icon } from './charui.js';
import { conditionLinks } from './playui.js';
import { linkHelper, linkBox } from './journal.js';
import { sendDialog } from './inbox.js';
import { sendText } from '../send.js';

const ERRORS = { offline: 'Can\'t reach the server. Check your connection and try again.', code: 'No party has that code.', name: 'Names need 2 to 30 characters.',
  full: 'That party is full, or you\'re in too many parties.', session: 'You\'ve been signed out. Sign in again.', big: 'That was too long to share.' };
const errorText = (e) => esc(ERRORS[e] || 'Something went wrong on the server. Try again in a few minutes.');

function member(x) {
  const share = Math.max(0, Math.min(1, x.max ? x.hp / x.max : 0));
  const waiting = outbox().filter((o) => o.to === x.id);
  const state = [x.form && `In the form of ${esc(x.form)}`, x.conds.length && conditionLinks(x.conds), x.exh && `Exhaustion ${x.exh}`, x.conc && `Concentrating on ${esc(x.conc)}`,
    x.hp <= 0 && (x.death.f >= 3 ? 'Dead' : x.death.s >= 3 ? 'Stable' : `Death Saves ${x.death.s} / ${x.death.f}`)].filter(Boolean);
  return `<div class="pc pmember"><div class="who"><div class="name">${x.mine ? `<a href="#/char/${esc(x.id)}">${esc(x.name)}</a>` : esc(x.name)}</div><div class="sub">${esc([x.line, x.user].filter(Boolean).join(', '))}</div>
      ${state.length ? `<div class="warn">${state.join(', ')}</div>` : ''}${x.pets.length ? `<div class="sub">With ${x.pets.map((p) => `${esc(p.name)} (${p.hp}/${p.max})`).join(', ')}</div>` : ''}
      ${waiting.map((o) => `<div class="sub">Waiting for an answer: ${esc(sendText(o))} <button type="button" class="chip" data-takeback="${esc(o.key)}">Take back</button></div>`).join('')}
      ${isDM() && !x.mine ? `<button type="button" class="chip" data-sendto="${esc(x.id)}" aria-label="Send something to ${esc(x.name)}">Send</button>` : ''}</div>
    <div class="nums"><span><span class="lbl">AC</span><b>${x.ac}</b></span><span><span class="lbl">Pass. Perc.</span><b>${x.passive}</b></span></div>
    <div class="hp"><span class="sr">Hit Points</span><b>${x.hp}</b> / ${x.max}${x.temp ? ` <span class="temp">+${x.temp}</span>` : ''}<span class="meter"><i style="transform:scaleX(${share})"></i></span></div></div>`;
}

function partyHtml(p) {
  const all = roster();
  const own = Object.values(C.getChars()).map(C.normalize).filter((c) => c.levels.length).sort(byName);
  const list = pages();
  const row = (x) => `<div class="line"><span><a href="#/e/campaign/page-${esc(x.id)}">${esc(x.name)}</a> <span class="dim">${esc(x.group)}</span></span>${p.dm ? `<label class="chk"><input type="checkbox" data-show="${esc(x.id)}"${x.shown ? ' checked' : ''}> Shown</label>` : ''}</div>`;
  return `<div class="char">${liveCombat() && !p.dm ? '<p class="box open pad"><a href="#/combat"><b>A fight is on. Open the turn order</b></a></p>' : ''}
    ${net.error === 'offline' ? '<p class="hint">Offline. This is how things were the last time.</p>' : net.error ? `<p class="warn">${errorText(net.error)}</p>` : ''}
    ${all.length ? `<div class="chars">${all.map(member).join('')}</div>` : '<p class="empty">Nobody has shared a character yet.</p>'}
    <h3>Share your characters</h3>${own.map((c) => `<label class="chk share"><input type="checkbox" data-sharechar="${esc(c.id)}"${isShared(c.id) ? ' checked' : ''}> ${esc(c.name)}</label>`).join('') || '<p class="hint">You have no characters with a level yet.</p>'}
    ${own.length ? '<p class="hint">Everyone in the party sees its Hit Points, Armor Class, Passive Perception and conditions. The DM can send it damage, healing, items and more. Nothing changes until you accept.</p>' : ''}
    ${p.dm || list.length ? `<h3>${p.dm ? 'Your pages' : 'From the DM'}</h3>` : ''}
    ${p.dm ? '<p class="hint">Players only get the pages you show. Those appear under Campaign for them.</p>' : ''}
    ${list.map(row).join('')}
    ${p.dm ? '<div class="actions more"><a class="btn" href="#/party/page/new">New page</a></div>' : ''}
    <h3>${esc(p.name)}</h3>
    <p>${p.members.map((m) => `${esc(m.name)}${m.dm ? ' (DM)' : ''}`).join(', ')}</p>
    <p>Code to join: <b class="code">${esc(p.code.replace(/(.{4})/, '$1 '))}</b></p>
    <div class="actions">${p.dm ? `${p.members.length > 1 ? '<button type="button" class="btn" data-a="kick">Remove a player</button>' : ''}<button type="button" class="btn" data-a="end">End party</button>` : '<button type="button" class="btn" data-a="leave">Leave party</button>'}</div>
    ${otherHtml(p.id)}</div>`;
}

const otherHtml = (cur) => {
  const rest = parties().filter((x) => x.id !== cur);
  return `${rest.length ? `<h3>Your other parties</h3><div class="actions">${rest.map((x) => `<button type="button" class="btn" data-pick="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
    <h3>${cur ? 'Another party' : 'Start or join a party'}</h3><div class="actions"><button type="button" class="btn${cur ? '' : ' primary'}" data-a="join">Join with a code</button><button type="button" class="btn" data-a="new">Start a party</button></div>
    ${cur ? '' : '<p class="hint">Whoever starts it is the DM and gets a code for the others.</p>'}`;
};

export function renderParty(main, a, id) {
  if (!accountsOn()) { main.innerHTML = '<p class="empty">Parties need accounts, and those aren\'t set up on this site yet.</p>'; return 'Party'; }
  if (!account()) { main.innerHTML = '<p class="empty">See each other\'s characters, follow the turn order and read what the DM hands out. <a href="#/account">Sign in</a> to start.</p>'; return 'Party'; }
  if (a === 'page') return renderPage(main, id);
  const draw = () => { const p = party(); redraw(main, p ? partyHtml(p) : `<div class="char">${otherHtml(null)}</div>`); };
  const run = async (t, fn) => {
    t.disabled = true;
    try { await fn(); } catch (e) { toast(errorText(e.message)); }
    if (/^#\/party$/.test(location.hash)) draw();
  };
  main.onchange = (ev) => {
    const t = ev.target;
    if (t.dataset.sharechar) shareChar(t.dataset.sharechar, t.checked);
    else if (t.dataset.show) {
      const p = pages().find((x) => x.id === t.dataset.show);
      if (p) { savePage({ ...p, shown: t.checked }); toast(t.checked ? `Players can now read <b>${esc(p.name)}</b>.` : `<b>${esc(p.name)}</b> is hidden again.`); }
    } else return;
    draw();
  };
  main.onclick = async (ev) => {
    const t = ev.target.closest('button');
    if (!t) return;
    if (t.dataset.pick) { await run(t, () => select(t.dataset.pick)); return; }
    if (t.dataset.takeback) { takeBack(t.dataset.takeback); draw(); return; }
    if (t.dataset.sendto) { const x = roster().find((y) => y.id === t.dataset.sendto); if (x) await sendDialog(x); return; }
    const what = t.dataset.a;
    if (what === 'new') {
      const got = await ask({ title: 'Start a party', text: 'You\'ll be its DM.', ok: 'Start', fields: [{ name: 'name', label: 'Name of the party or campaign' }] });
      if (got) await run(t, () => createParty(got.name));
    } else if (what === 'join') {
      const got = await ask({ title: 'Join a party', ok: 'Join', fields: [{ name: 'code', label: 'Code from your DM' }] });
      if (got) await run(t, () => joinParty(got.code));
    } else if (what === 'leave') {
      if (await ask({ title: `Leave ${party().name}?`, text: 'Your characters and homebrew are no longer shared. They stay in your account.', ok: 'Leave', danger: true })) await run(t, () => leaveParty());
    } else if (what === 'end') {
      if (await ask({ title: `End ${party().name}?`, text: 'This deletes the party and all your pages in it, for everyone. You can\'t undo this.', ok: 'End party', danger: true })) await run(t, () => leaveParty());
    } else if (what === 'kick') {
      const got = await ask({ title: 'Remove a player', text: 'What they shared disappears from the party, and the code changes so they can\'t come back with it.', ok: 'Remove', danger: true,
        fields: [{ name: 'user', label: 'Player', options: party().members.filter((m) => !m.dm).map((m) => [m.name, m.name]) }] });
      if (got) await run(t, () => leaveParty(got.user));
    }
  };
  draw();
  if (partyOn()) pull();
  return party()?.name || 'Party';
}

function renderPage(main, id) {
  if (!isDM()) { main.innerHTML = '<p class="empty">Only the DM writes pages.</p>'; return 'Not found'; }
  const fresh = id === 'new';
  const p = fresh ? { name: '', group: 'Lore', text: '', shown: false } : pages().find((x) => x.id === id);
  if (!p) { main.innerHTML = '<p class="empty">Page not found.</p>'; return 'Not found'; }
  main.innerHTML = `<form class="write" data-draft><div class="numbers"><label>Name<input name="name" value="${esc(p.name)}" maxlength="80" required autocomplete="off"></label>
    <label>Section<select name="group">${PAGE_GROUPS.map((g) => `<option${g === p.group ? ' selected' : ''}>${g}</option>`).join('')}</select></label></div>
    <label class="field">Text<textarea name="text" rows="14" maxlength="50000">${esc(p.text)}</textarea></label>${linkBox}
    <label class="chk"><input type="checkbox" name="shown"${p.shown ? ' checked' : ''}> Show to players</label>
    <div class="actions more"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="preview">Preview</button>${fresh ? '' : `<button type="button" class="btn" id="del">${icon('x')}Delete</button>`}</div>
    <div class="content" id="look"></div></form>`;
  const form = main.querySelector('form');
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = form.elements;
    const now = savePage({ ...(fresh ? {} : { id }), name: f.name.value.trim() || 'Untitled', group: f.group.value, text: f.text.value, shown: f.shown.checked });
    form.removeAttribute('data-draft');
    toast(f.shown.checked ? 'Saved. Players can read it.' : 'Saved. Only you can see it.');
    swapTo(`#/e/campaign/page-${now}`);
  });
  form.querySelector('#preview').addEventListener('click', () => { form.querySelector('#look').innerHTML = `<h3>Preview</h3>${writtenHtml(form.elements.text.value)}`; });
  form.querySelector('#del')?.addEventListener('click', async () => {
    if (!await ask({ title: `Delete ${p.name}?`, text: 'You can\'t undo this.', ok: 'Delete', danger: true })) return;
    removePage(id);
    form.removeAttribute('data-draft');
    swapTo('#/party');
  });
  linkHelper(main, form.elements.text);
  return fresh ? 'New page' : `Edit ${p.name}`;
}
