import { store, readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { roster, party, isDM, takeBack, pull, partyOn } from '../party.js';
import { fillPics } from '../images.js';
import { campaignTabs } from './campaign.js';
import { renderCombat, mountStats } from './combat.js';
import { mountDice } from './dice.js';
import { mountSession } from './session.js';
import { sendDialog } from './inbox.js';
import { member } from './party.js';
import { mountFind, readable } from './find.js';
import { redraw } from './charui.js';

// The DM's screen for running a session: panels side by side on wide screens, one at a time behind tabs on small ones.
// Each panel is a page of the app drawn into its own element. They tell each other about changes with 'dnd-fight' (combat.js) and 'dnd-roll'.
// 'dnd.desk': {slots: [the panel in each place], tab: the one open on a small screen, day: light instead of dark}

const KINDS = { notes: 'Notes', fight: 'Fight', stats: 'Stat block', party: 'Party', dice: 'Dice', find: 'Look up' };
const PLACES = ['notes', 'fight', 'stats', 'party', 'dice']; // left, middle, right, left below, right below (style.css)
const KEY = 'dnd.desk';
function load() {
  const d = readJSON(KEY, {});
  const ok = Array.isArray(d.slots) && d.slots.length === PLACES.length && new Set(d.slots).size === PLACES.length && d.slots.every((k) => Object.hasOwn(KINDS, k));
  return { slots: ok ? d.slots : PLACES, tab: Object.hasOwn(KINDS, d.tab) ? d.tab : 'notes', day: !!d.day };
}
const keep = (x) => writeJSON(KEY, { ...load(), ...x });
export const isNight = () => location.hash === '#/campaign/planner' && isDM() && !load().day;

const small = window.matchMedia('(max-width: 999px)');
const find = { q: '', trail: [] }; // the search, and the entries opened one from another
let peek = false; // "Look up" stands in for another panel until it is closed
let desk = null; // {root, updates: {kind: redraw}}

const slotsNow = () => {
  const { slots } = load();
  if (!peek || slots.includes('find')) return slots;
  const over = slots.includes('dice') ? 'dice' : slots.includes('party') ? 'party' : slots.at(-1);
  return slots.map((k) => (k === over ? 'find' : k));
};
const pane = (k) => desk.root.querySelector(`[data-pane=${k}]`);

// Puts the panels in their places. They move as they are, so nothing typed or scrolled in them is lost
function arrange() {
  const slots = slotsNow();
  const { tab } = load();
  const order = [...slots, ...Object.keys(KINDS).filter((k) => !slots.includes(k))];
  const have = [...desk.root.children].map((p) => p.dataset.pane);
  if (order.some((k, i) => k !== have[i])) {
    const tops = order.map((k) => pane(k).lastElementChild.scrollTop);
    desk.root.append(...order.map(pane));
    order.forEach((k, i) => { pane(k).lastElementChild.scrollTop = tops[i]; });
  }
  for (const k of order) {
    const p = pane(k);
    const i = slots.indexOf(k);
    p.classList.toggle('on', k === tab);
    if (i < 0) p.removeAttribute('data-place'); else p.dataset.place = i;
    p.querySelector('header select').value = k;
  }
  pane('find').querySelector('[data-unpeek]').hidden = !peek || load().slots.includes('find');
  desk.root.parentElement.querySelectorAll('.deskbar button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
}
function open(k) {
  keep({ tab: k });
  if (k === 'find' && !small.matches) peek = true;
  arrange();
  if (small.matches) window.scrollTo(0, 0);
}

/* ---------- party ---------- */

function mountParty(el) {
  let last = null;
  const html = () => (roster().length ? `<div class="chars">${roster().map(member).join('')}</div>` : `<p class="empty">Nobody has shared a character yet. Your players join with the code <b class="code">${esc(party()?.code.replace(/(.{4})/, '$1 '))}</b>.</p>`);
  const update = () => { const now = html(); if (now !== last) { last = now; redraw(el, now); } fillPics(el); };
  el.onclick = async (ev) => {
    const t = ev.target.closest('button');
    if (t?.dataset.takeback) { takeBack(t.dataset.takeback); refreshPlanner(); }
    const x = t?.dataset.sendto && roster().find((y) => y.id === t.dataset.sendto);
    if (x) { await sendDialog(x); refreshPlanner(); }
  };
  update();
  return update;
}

/* ---------- look up ---------- */

// "/" on the keyboard
export function focusFind() {
  if (!desk?.root.isConnected) return false;
  if (find.trail.length) { find.trail = []; desk.updates.find(); }
  open('find');
  pane('find').querySelector('input').focus();
  return true;
}

/* ---------- the screen ---------- */

// Something changed elsewhere. Panels that show the same as before are left alone, and so is the one being used
export function refreshPlanner() {
  if (!desk?.root.isConnected) return false;
  window.dispatchEvent(new CustomEvent('dnd-fight'));
  now('party', 'dice');
  return true;
}
const now = (...kinds) => { if (desk?.root.isConnected) for (const k of kinds) desk.updates[k]?.(); }; // not there yet while the screen is being built
window.addEventListener('dnd-fight', (ev) => { if (desk?.root.isConnected && ev.detail !== pane('stats').lastElementChild) now('stats'); now('notes', 'party'); });
window.addEventListener('dnd-roll', () => now('dice'));
window.addEventListener('dnd-news', () => refreshPlanner());

export function renderPlanner(main) {
  peek = false;
  const options = Object.entries(KINDS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  const night = () => `<button type="button" class="chip night" data-dark aria-pressed="${!load().day}">Dark</button>`;
  main.innerHTML = `${campaignTabs('planner').replace('</nav>', `${night()}</nav>`)}
    <div class="deskbar" role="group" aria-label="Panels">${Object.entries(KINDS).map(([k, n]) => `<button type="button" data-tab="${k}">${n}</button>`).join('')}</div>
    <div class="desk">${Object.entries(KINDS).map(([k, n]) => `<section class="pane p-${k}" data-pane="${k}" aria-label="${n}"><header><select data-place-of="${k}" aria-label="What this panel shows">${options}</select>${k === 'find' ? '<button type="button" class="chip" data-unpeek hidden>Close</button>' : ''}</header><div class="inner"></div></section>`).join('')}</div>`;
  desk = { root: main.querySelector('.desk'), updates: {} };
  const inner = (k) => pane(k).lastElementChild;
  const rolls = () => roster().filter((x) => !x.mine).flatMap((x) => x.rolls.map((r) => ({ ...r, label: `${x.name}: ${r.label}` })));
  renderCombat(inner('fight'));
  Object.assign(desk.updates, { notes: mountSession(inner('notes'), () => open('fight')), stats: mountStats(inner('stats')), party: mountParty(inner('party')), dice: mountDice(inner('dice'), rolls), find: mountFind(inner('find'), find) });
  arrange();
  main.onclick = (ev) => {
    const a = ev.target.closest('a[href^="#/e/"]');
    if (a && a.closest('.desk') && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { // read it here instead of leaving
      const id = decodeURIComponent(a.getAttribute('href').slice(4));
      if (!readable(store.byId.get(id))) return;
      ev.preventDefault();
      if (!a.closest('.p-find')) find.trail = [];
      find.trail.push(id);
      desk.updates.find();
      open('find');
      return;
    }
    const t = ev.target.closest('button');
    if (t?.dataset.tab) open(t.dataset.tab);
    else if (t && 'unpeek' in t.dataset) { peek = false; arrange(); }
    else if (t && 'dark' in t.dataset) {
      keep({ day: !load().day });
      t.setAttribute('aria-pressed', String(!load().day));
      window.dispatchEvent(new CustomEvent('dnd-tint'));
    }
  };
  main.onchange = (ev) => { // another panel for this place; if it is on the screen already, the two swap
    const from = ev.target.dataset.placeOf;
    if (!from) return;
    const to = ev.target.value;
    keep({ slots: slotsNow().map((k) => (k === from ? to : k === to ? from : k)) });
    peek = false;
    arrange();
    pane(to).querySelector('header select').focus();
  };
  if (partyOn()) pull();
}
