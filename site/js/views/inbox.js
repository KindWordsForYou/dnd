import { esc } from '../util.js';
import * as R from '../rules.js';
import * as C from '../character.js';
import { CONDITIONS, endsConcentration } from '../play.js';
import { rollSave } from '../fight.js';
import { damageOf } from '../statblock.js';
import { COINS, sendText, applySend, partsOf } from '../send.js';
import { inbox, answer, sendTo, takeBack, outbox } from '../party.js';
import { all, get, ask, toast } from './charui.js';
import { concentrationLost, show as showRoll } from './playui.js';

// The DM's send dialog, and the box where players accept or decline.

/* ---------- for the DM ---------- */

const KINDS = [['damage', 'Damage'], ['heal', 'Healing'], ['temp', 'Temporary Hit Points'], ['cond', 'A condition'], ['item', 'An item'], ['coins', 'Coins'], ['insp', 'Heroic Inspiration']];
export async function sendDialog(x) { // x: a character of the roster
  const first = await ask({ title: `Send to ${x.name}`, text: `${x.user || 'The player'} can accept or decline.`, ok: 'Next', fields: [{ name: 'kind', label: 'What', options: KINDS }] });
  if (!first) return;
  const { kind } = first;
  const number = (label) => ({ name: 'n', label, type: 'number', min: 1, max: 9999 });
  const fields = { damage: [number('Damage'), { name: 'type', label: 'Damage type', options: [['', 'Any type'], ...R.DAMAGE_TYPES.map((t) => [t, t])] }], heal: [number('Hit Points')], temp: [number('Temporary Hit Points')],
    cond: [{ name: 'name', label: 'Condition', options: CONDITIONS.map((c) => [c, c]) }, { name: 'on', label: 'Change', options: [['1', 'Add it'], ['', 'Remove it']] }],
    item: [{ name: 'name', label: 'Item', suggest: all('item').map((e) => e.name) }, { name: 'qty', label: 'How many', type: 'number', min: 1, max: 999, value: 1 }],
    coins: COINS.slice().reverse().map((k) => ({ name: k, label: k.toUpperCase(), type: 'number', min: 0, max: 1_000_000, value: 0 })) }[kind];
  const got = fields ? await ask({ title: `${KINDS.find(([k]) => k === kind)[1]} for ${x.name}`, ok: 'Send', fields }) : {};
  if (!got) return;
  const item = kind === 'item' && all('item').find((e) => e.name.toLowerCase() === got.name.trim().toLowerCase());
  const what = { kind, ...got, ...(kind === 'cond' ? { on: !!got.on } : {}), ...(item ? { id: item.id, name: item.name } : {}), ...(kind === 'coins' ? { coins: got } : {}) };
  const key = sendTo(x.id, what);
  const sent = key && outbox().find((o) => o.key === key);
  toast(sent ? `Sent to <b>${esc(x.name)}</b>: ${esc(sendText(sent))}.` : 'Nothing to send.', sent ? () => { takeBack(key); refresh(); } : null);
  refresh();
}
const refresh = () => window.dispatchEvent(new CustomEvent('dnd-refresh'));

/* ---------- for the player ---------- */

let seen = new Set();
const affs = {}; // {key of the item: how the character takes each part of the damage}
const AFF = [['', 'Normal'], ['resist', 'Resistant'], ['immune', 'Immune'], ['weak', 'Vulnerable']];
const btn = (key, how, text, main = false) => `<button type="button" class="btn${main ? ' primary' : ''}" data-key="${esc(key)}" data-how="${how}">${esc(text)}</button>`;
function itemHtml(x) {
  const ch = C.getChar(x.to);
  const who = x.pet ? x.petName || 'your companion' : ch.name;
  const save = x.save && !x.pet;
  const d = save && C.derive(ch, get);
  const some = x.pass === 'none' ? 'none' : 'half';
  const mine = { affs: affs[x.key] };
  const taken = (half) => (x.kind === 'damage' ? damageOf(partsOf(x), { half, ...mine }) : 0);
  const ways = x.kind !== 'damage' ? btn(x.key, 'full', 'Accept', true)
    : save ? `${btn(x.key, 'roll', `Roll the save (${R.signed(d.saves[x.save].bonus)})`, true)}${btn(x.key, 'full', 'Failed')}${btn(x.key, some, 'Saved')}`
      : `${btn(x.key, 'full', `Take ${taken(false)}`, true)}${btn(x.key, 'half', `Half, ${taken(true)}`)}`;
  return `<div class="sent"><p>From the DM, for <b>${esc(who)}</b>: <b>${esc(sendText(x))}</b>${save ? `. DC ${x.dc} ${x.save} save${x.pass === 'none' ? ', no damage on a success' : ' for half'}` : ''}</p>
    ${x.kind === 'damage' ? `<div class="ways">${partsOf(x).map((p, i) => `<label>${esc(p.type || 'Damage')} <select data-affkey="${esc(x.key)}" data-i="${i}">${AFF.map(([v, t]) => `<option value="${v}"${v === (affs[x.key]?.[i] || '') ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}</div>` : ''}
    <div class="actions">${ways}${btn(x.key, 'no', 'Decline')}</div></div>`;
}

export function drawInbox() {
  const box = document.getElementById('inbox');
  const list = inbox();
  box.innerHTML = list.map(itemHtml).join('');
  box.hidden = !list.length;
  if (navigator.userActivation?.hasBeenActive && list.some((x) => !seen.has(x.key))) navigator.vibrate?.(120);
  seen = new Set(list.map((x) => x.key));
}

async function take(x, how) {
  const ch = C.getChar(x.to);
  if (!ch) return;
  if (how === 'no') { answer(x, false); toast(`Declined: ${esc(sendText(x))}.`); return; }
  const before = JSON.stringify(ch);
  const d = C.derive(ch, get);
  const conc = ch.conc;
  const notes = [];
  if (how === 'roll') {
    const s = rollSave(d.saves[x.save].bonus, x.save, ch.conds);
    const ok = !s.auto && s.total >= x.dc;
    how = !ok ? 'full' : x.pass === 'none' ? 'none' : 'half';
    if (!s.auto) showRoll({ label: `${x.save} save: ${ok ? 'success' : 'failure'}`, total: s.total, how: `Against DC ${x.dc}. ${s.how.includes('Restrained') ? 'Disadvantage from Restrained.' : ''}`, d20: true, alts: [] }, x.to);
    notes.push(s.auto ? `${s.how} the save` : `Save <b>${s.total}</b>`);
  }
  const { n = 0, fails = 0 } = how === 'none' ? {} : applySend(ch, get, x, { half: how === 'half', affs: affs[x.key] });
  const lost = conc && !x.pet && (ch.hp.cur === 0 || endsConcentration(ch.conds));
  if (lost) { ch.conc = null; notes.push(`you lose concentration on ${esc(conc.name)}`); }
  ch.taken = [...(ch.taken || []), x.key].slice(-20); // so the player's other devices don't apply it again
  C.saveChar(ch);
  answer(x, true);
  if (fails) notes.push(fails === 1 ? 'one failed Death Save' : `${fails} failed Death Saves`);
  refresh();
  toast(`${x.kind === 'damage' ? `<b>${esc(x.pet ? x.petName : ch.name)}</b> takes <b>${n}</b> damage` : `<b>${esc(ch.name)}</b>: ${esc(sendText(x))}`}${notes.length ? `. ${notes.join(', ')}` : ''}.`, () => {
    const old = C.normalize(JSON.parse(before));
    old.taken = ch.taken;
    C.saveChar(old);
    refresh();
  });
  if (x.kind === 'damage' && conc && !lost && !x.pet && n > 0
    && await concentrationLost({ char: x.to, who: ch.name, spell: conc.name, damage: n, bonus: d.saves.Constitution.bonus, advantage: d.feats.some((f) => f.e?.name === 'War Caster') })) {
    const now = C.getChar(x.to);
    now.conc = null;
    C.saveChar(now);
    refresh();
  }
}

export function startInbox() {
  const box = document.getElementById('inbox');
  box.addEventListener('change', ({ target: t }) => {
    if (!t.dataset.affkey) return;
    (affs[t.dataset.affkey] ||= [])[Number(t.dataset.i)] = t.value;
    drawInbox();
  });
  box.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-key]');
    const x = t && inbox().find((y) => y.key === t.dataset.key);
    if (!x) { drawInbox(); return; }
    const done = take(x, t.dataset.how); // answers before its first await, so the redraw drops it
    drawInbox();
    await done;
  });
  for (const ev of ['dnd-party', 'dnd-refresh', 'dnd-synced', 'dnd-account', 'dnd-chars']) window.addEventListener(ev, drawInbox);
  window.addEventListener('dnd-answer', ({ detail }) => toast(detail.map((x) => `<b>${esc(x.who)}</b> ${x.ok ? 'accepted' : 'declined'}: ${esc(x.what)}.`).join('<br>')));
  drawInbox();
}
