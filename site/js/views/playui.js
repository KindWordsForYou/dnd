import { readJSON, writeJSON } from '../store.js';
import { esc } from '../util.js';
import { signed, rollD } from '../rules.js';
import { rollDice } from '../dice.js';
import { CONDITIONS, conditionId, concentrationDC } from '../play.js';
import { tellRoll } from '../party.js';
import { rollToast, ask } from './charui.js';

// Rolls and conditions, shared by the character sheet, combat and the dice page.

/* ---------- rolls ---------- */

const ROLLS = 'dnd.rolls'; // the last rolls on this device: [{at, label, total, how}]
const KEEP = 40;
export const rolls = () => readJSON(ROLLS, []);
export const clearRolls = () => writeJSON(ROLLS, []);
// char: whose roll it is; the DM sees it if that character is shared
export function show(r, char = /^#\/char\/([\w-]+)/.exec(location.hash)?.[1]) {
  const now = { at: Date.now(), label: r.label, total: r.total, how: [r.how, ...r.alts.map(([k, v]) => `${k} ${v}`)].join(' · ') };
  writeJSON(ROLLS, [now, ...rolls()].slice(0, KEEP));
  tellRoll(char, now);
  window.dispatchEvent(new CustomEvent('dnd-roll'));
  rollToast({ ...r, how: esc(r.how) });
}

const tone = (die, crit = 20) => (die >= crit ? ' crit' : die === 1 ? ' fumble' : '');
// d20 + bonus, with the second die shown for Advantage / Disadvantage. notes: what conditions do to it; crit: the lowest roll that is a Critical Hit
export function rollCheck(label, bonus, notes = [], crit = 20) {
  const a = rollD(20);
  const b = rollD(20);
  show({ label, total: a + bonus, how: [`Rolled ${a}, ${signed(bonus)}. Second die ${b}.`, ...notes].join(' '), d20: true, tone: tone(a, crit),
    alts: [['Advantage', Math.max(a, b) + bonus], ['Disadvantage', Math.min(a, b) + bonus]] });
  return a + bonus;
}
// alt: 'crit' also shows the Critical Hit total, 'half' the damage on a successful save
export function rollDamage(label, expr, alt = 'crit') {
  const r = rollDice(expr);
  if (!r) return null;
  show({ label, total: r.total, how: `Rolled ${r.how}`, alts: alt === 'crit' && /d/.test(expr) ? [['Critical Hit', r.crit]] : alt === 'half' ? [['Half', Math.floor(r.total / 2)]] : [] });
  return r.total;
}

// Rolls each damage type separately, since Resistance may apply to only one: [{dice, type}] -> [{n, type}]
export function rollParts(label, parts, alt = 'crit') {
  const got = parts.map((p) => ({ ...p, r: rollDice(p.dice) })).filter((p) => p.r);
  if (!got.length) return null;
  const total = got.reduce((t, p) => t + p.r.total, 0);
  show({ label, total, how: got.length > 1 ? got.map((p) => `${p.r.total} ${p.type}: ${p.r.how}`).join(', ') : `Rolled ${got[0].r.how}`,
    alts: alt === 'crit' && got.some((p) => /d/.test(p.dice)) ? [['Critical Hit', got.reduce((t, p) => t + p.r.crit, 0)]] : alt === 'half' ? [['Half', Math.floor(total / 2)]] : [] });
  return got.map((p) => ({ n: p.r.total, type: p.type }));
}

/* ---------- conditions ---------- */

export const conditionLinks = (conds) => conds.map((c) => (CONDITIONS.includes(c) ? `<a href="#/e/${conditionId(c)}">${esc(c)}</a>` : esc(c))).join(', ');
// One switch per condition. attrs: what the page's click handler looks for; data-v is the condition
export const conditionChips = (conds, attrs) => `<div class="checks conds">${CONDITIONS.map((c) => `<button type="button" class="chip${conds.includes(c) ? ' p2' : ''}" ${attrs} data-v="${c}" aria-pressed="${conds.includes(c)}">${c}</button>`).join('')}</div>`;
export const toggled = (conds, c) => (conds.includes(c) ? conds.filter((x) => x !== c) : conds.concat(c));

// After damage: the Constitution save to keep a spell going. True when concentration is lost.
export async function concentrationLost({ who, spell, damage, bonus, advantage = false, char }) {
  const dc = concentrationDC(damage);
  const ways = [['roll', `Roll it (${signed(bonus)})`], ['adv', `Roll with Advantage (${signed(bonus)})`]];
  const got = await ask({ title: `Still concentrating on ${spell}?`, text: `${who} took ${damage} damage and makes a DC ${dc} Constitution save.`, ok: 'Continue',
    fields: [{ name: 'how', label: 'Saving throw', options: [...(advantage ? ways.reverse() : ways), ['kept', 'Rolled at the table: kept it'], ['lost', 'Rolled at the table: lost it']] }] });
  if (!got || got.how === 'kept') return false;
  if (got.how === 'lost') return true;
  const dice = [rollD(20), ...(got.how === 'adv' ? [rollD(20)] : [])];
  const die = Math.max(...dice);
  const lost = die + bonus < dc;
  show({ label: `Concentration on ${spell}: ${lost ? 'lost' : 'kept'}`, total: die + bonus, how: `Rolled ${dice.join(' and ')}, ${signed(bonus)}, against DC ${dc}.`, d20: true, alts: [] }, char);
  return lost;
}
