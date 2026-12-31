import { esc, swapTo } from '../util.js';
import { accountsOn, account } from '../sync.js';
import { party, partyOn, isDM, roster, isShared, pages, writtenHtml, front, saveFront, pull, logs, TINTS } from '../party.js';
import { shrink, addImage, removeImage, picHtml, picReady, fillPics } from '../images.js';
import { faceHtml } from '../portraits.js';
import { LANDSCAPE } from '../art.js';
import { today, inDays, nextText } from '../journal.js';
import { getChars } from '../character.js';
import { errorText } from './party.js';
import { renderPlanner } from './planner.js';
import { renderBook, nameOf } from './book.js';
import { renderWorld } from './world.js';
import { maps, ownMap } from '../atlas.js';
import { shareInvite } from './join.js';
import { redraw, toast } from './charui.js';

// The campaign's area: one row of tabs over pages that belong together
const TABS = [['', 'Campaign'], ['planner', 'Planner'], ['journal', 'Journal'], ['world', 'World']];
const hrefOf = (k) => `#/campaign${k && `/${k}`}`;
export const campaignTabs = (cur) => (party() ? `<nav class="tabs few" aria-label="Campaign">${TABS.filter(([k]) => k !== 'planner' || isDM())
  .map(([k, n]) => `<a href="${hrefOf(k)}"${k === cur ? ' class="on" aria-current="page"' : ''}>${n}</a>`).join('')}</nav>` : '');

/* ---------- the front page ---------- */

const SHOWN = 5; // latest changes
const lately = () => [...pages().filter((p) => p.shown && p.at).map((p) => ({ ...p, href: `#/e/campaign/page-${p.id}`, note: '' })),
  ...maps().filter((m) => m.shown && m.at).map((m) => ({ ...m, href: `#/campaign/world/map/${m.id}`, note: ', map' })),
  ...logs().map((x) => ({ ...x, name: nameOf(x), href: `#/campaign/journal/${x.id}`, note: `, journal by ${x.by}` }))].sort((a, b) => b.at - a.at).slice(0, SHOWN);

const card = (x) => {
  const inner = `<span class="face">${faceHtml(x.id, x.pic)}</span><span class="who"><b>${esc(x.name)}</b><span class="dim">${esc(x.line)}</span></span>`;
  return x.mine ? `<a class="hero-card" href="#/char/${esc(x.id)}">${inner}</a>` : `<div class="hero-card">${inner}</div>`;
};

let edit = null; // while the DM edits: {tint, pic: undefined | null (none) | {blob, url}}

const hero = (f) => {
  const pic = edit && edit.pic !== undefined ? edit.pic && `<img src="${edit.pic.url}" alt="">` : f.pic && picHtml(f.pic);
  return `<div class="hero${pic && !edit?.pic && !picReady(f.pic) ? ' wait' : ''}">${LANDSCAPE}${pic || ''}</div>`;
};

function frontHtml(p) {
  const f = front();
  const all = roster();
  const when = nextText(f.next);
  const news = lately();
  const own = Object.values(getChars()).some((c) => c.levels?.length && !isShared(c.id));
  return `${campaignTabs('')}<div class="campaign">${hero(f)}
    <div class="lead"><div class="telling"><h2>${esc(p.name)}</h2>
      ${f.text ? `<div class="content syn">${writtenHtml(f.text)}</div>` : p.dm ? '<p class="syn dim">Tell your players where the story stands. You can also add a picture and the date of your next session.</p>' : ''}
      ${p.dm ? `<div class="actions more"><button type="button" class="btn${f.text ? '' : ' primary'}" data-a="edit">Edit this page</button></div>` : ''}</div>
      <section class="next"><span class="lbl">Next session</span>${when ? `<b>${esc(when)}</b><span class="dim">${esc([inDays(f.next.day), f.next.note].filter(Boolean).join('. '))}</span>` : '<b>No date yet</b>'}</section>
      <section class="heroes"><h3>The party</h3>${all.length ? `<div class="party">${all.map(card).join('')}</div>` : '<p class="hint">Nobody has shared a character yet.</p>'}
        <p class="links"><a href="#/party">${own ? 'Share a character' : p.dm ? 'See Hit Points and send things' : 'See Hit Points and conditions'}</a></p><button type="button" class="btn" data-a="invite">Invite a player</button></section>
      <section class="feed"><h3>Lately</h3>${news.map((x) => `<div class="line"><span><a href="${esc(x.href)}">${esc(x.name)}</a><br><span class="dim">${x.made === x.at ? 'New' : 'Changed'}, ${esc(inDays(today(new Date(x.at))).toLowerCase() + x.note)}</span></span></div>`).join('')
        || `<p class="hint">${p.dm ? 'Pages you show to your players and new journal entries appear here.' : 'Pages from the DM and new journal entries appear here.'}</p>`}</section></div></div>`;
}

function editHtml(p) {
  const f = front();
  const has = edit.pic !== undefined ? !!edit.pic : !!f.pic;
  const n = f.next || { day: '', time: '', note: '' };
  return `${campaignTabs('')}<form class="campaign write" data-draft>${hero(f)}
    <div class="heroedit"><label class="btn file" tabindex="0">${has ? 'Choose another picture' : 'Choose a picture'}<input type="file" accept="image/*" hidden></label>${has ? '<button type="button" class="btn" data-a="nopic">Remove picture</button>' : ''}</div>
    <div class="lead"><div class="telling"><h2>${esc(p.name)}</h2>
      <label class="field">Where the story stands<textarea name="text" rows="7" maxlength="3500">${esc(f.text)}</textarea></label>
      <p class="hint">Use **bold**, *italic* and - for a list. Names from your campaign turn into links automatically.</p>
      <fieldset><legend class="lbl">Color</legend><div class="swatches">${TINTS.map((t) => `<label class="swatch" data-tint="${t}"><input type="radio" name="tint" value="${t}"${t === edit.tint ? ' checked' : ''}>${t[0].toUpperCase()}${t.slice(1)}</label>`).join('')}</div></fieldset></div>
      <section class="next"><span class="lbl">Next session</span><label class="field">Day<input type="date" name="day" value="${esc(n.day)}"></label><label class="field">Time<input type="time" name="time" value="${esc(n.time)}"></label>
        <label class="field">Note<input name="note" maxlength="120" value="${esc(n.note)}" placeholder="Where, or what to bring" autocomplete="off"></label></section>
      <div class="actions"><button type="submit" class="btn primary">Save</button><button type="button" class="btn" data-a="cancel">Cancel</button></div></div></form>`;
}

let last = '';
function drawFront(main, onlyNew = false) {
  const html = edit ? editHtml(party()) : frontHtml(party());
  if (onlyNew && html === last && main.querySelector('.campaign')) return;
  last = html;
  redraw(main, html);
  fillPics(main);
}
const tintNow = () => window.dispatchEvent(new CustomEvent('dnd-tint', { detail: edit?.tint }));
const drop = () => { if (edit?.pic) URL.revokeObjectURL(edit.pic.url); edit = null; tintNow(); };
// Something arrived from the party. A fight changes Hit Points every few seconds; nothing here shows them, so nothing moves
export const refreshCampaign = (main) => { if (party() && !edit) drawFront(main, true); else if (!party()) window.dispatchEvent(new CustomEvent('dnd-refresh')); };

function renderFront(main) {
  drop();
  // what was typed stays when the picture changes
  const again = () => {
    const old = main.querySelector('form')?.elements;
    const kept = old && Object.fromEntries(['text', 'day', 'time', 'note'].map((k) => [k, old[k].value]));
    drawFront(main);
    const form = main.querySelector('form');
    if (kept && form) for (const [k, v] of Object.entries(kept)) form.elements[k].value = v;
  };
  main.onclick = (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (a === 'edit') { edit = { tint: front().tint, pic: undefined }; drawFront(main); main.querySelector('textarea').focus({ preventScroll: true }); }
    if (a === 'invite') shareInvite();
    if (a === 'cancel') { drop(); drawFront(main); }
    if (a === 'nopic') { if (edit.pic) URL.revokeObjectURL(edit.pic.url); edit.pic = null; again(); }
  };
  main.onkeydown = (ev) => { if (ev.target.matches?.('.file') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.querySelector('input').click(); } };
  main.onchange = async (ev) => {
    if (ev.target.name === 'tint') { edit.tint = ev.target.value; tintNow(); }
    const file = ev.target.type === 'file' && ev.target.files[0];
    if (!file) return;
    const e = edit;
    try {
      const blob = await shrink(file);
      if (edit !== e) return; // left meanwhile
      if (edit.pic) URL.revokeObjectURL(edit.pic.url);
      edit.pic = { blob, url: URL.createObjectURL(blob) };
      again();
    } catch (err) { toast(errorText(err.message)); }
  };
  main.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target.elements;
    const e = edit;
    const old = front().pic;
    const body = { text: f.text.value.trim(), tint: e.tint, next: f.day.value ? { day: f.day.value, time: f.time.value, note: f.note.value.trim() } : null };
    const go = ev.target.querySelector('[type=submit]');
    go.disabled = true;
    go.textContent = 'Saving…';
    try {
      if (e.pic !== undefined) body.pic = e.pic ? await addImage('front', e.pic.blob) : '';
    } catch (err) {
      toast(`${errorText(err.message)} Nothing is saved yet.`);
      go.disabled = false;
      go.textContent = 'Save';
      return;
    }
    if (body.pic !== undefined && old) removeImage(old).catch(() => {}); // offline: it stays until the party ends
    if (edit === e) drop();
    saveFront(body);
    if (location.hash === '#/campaign') drawFront(main);
    toast('Saved.');
  };
  drawFront(main);
  if (partyOn()) pull();
}

export function renderCampaign(main, tab, a, b, c) {
  if (!party() && tab === 'world' && a === 'map' && b === ownMap()?.id && !c) return renderWorld(main, a, b);
  if (!party()) {
    main.innerHTML = `<p class="empty">${!accountsOn() ? 'Campaigns need accounts, and those aren\'t set up on this site yet.' : !account() ? 'See your party, the next session and what the DM hands out. <a href="#/account">Sign in</a> to start.' : 'You aren\'t in a party yet. <a href="#/party">Start or join one</a>.'}</p>`;
    return 'Campaign';
  }
  if (tab === 'planner') {
    if (!isDM()) { swapTo('#/campaign'); return null; }
    renderPlanner(main);
    return 'Planner';
  }
  if (tab === 'journal') return renderBook(main, a, b);
  if (tab === 'world') return renderWorld(main, a, b, c);
  renderFront(main);
  return 'Campaign';
}
