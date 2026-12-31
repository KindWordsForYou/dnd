import { rollD } from './rules.js';

// Fight rules: turn order, limited abilities and conditions that end. No page code.
// Rows as in views/combat.js. follows: uid of the summoner's row; used: {ability: times}; lair: fights in its lair
// ends: {condition: {who: row uid, at: 'start' | 'end' of its turn, left: turns until it ends}}

export const byInit = (a, b) => b.init - a.init || a.name.localeCompare(b.name);
export function ordered(rows) {
  const lead = (r) => r.follows != null && rows.find((x) => x.uid === r.follows && x.follows == null);
  return rows.filter((r) => !lead(r)).sort(byInit).flatMap((r) => [r, ...rows.filter((x) => lead(x) === r)]);
}

/* ---------- limited abilities ---------- */

export const maxUses = (u, lair) => (lair && u.lair) || u.max;
export const usesLeft = (r, u) => Math.max(0, maxUses(u, r.lair) - (r.used?.[u.name] || 0));
export function setUses(r, u, left) {
  r.used = { ...r.used, [u.name]: maxUses(u, r.lair) - Math.max(0, Math.min(maxUses(u, r.lair), left)) };
}
// Start of a turn: resets Legendary Actions and rolls for spent Recharge abilities. Returns [{name, die, back}]
export function refreshUses(r, uses, rnd = Math.random) {
  const out = [];
  for (const u of uses) {
    if (!r.used?.[u.name]) continue;
    if (u.back === 'turn') setUses(r, u, Infinity);
    else if (u.back === 'recharge') {
      const die = rollD(6, rnd);
      if (die >= u.on) setUses(r, u, 1);
      out.push({ name: u.name, die, back: die >= u.on });
    }
  }
  return out;
}

/* ---------- saving throws ---------- */

const HELPLESS = ['Paralyzed', 'Petrified', 'Stunned', 'Unconscious'];
// {total, how, auto: fails without a roll}. conds: its conditions
export function rollSave(bonus, ability, conds = [], rnd = Math.random) {
  const why = ['Strength', 'Dexterity'].includes(ability) && conds.find((c) => HELPLESS.includes(c));
  if (why) return { total: 0, auto: true, how: `${why}, fails` };
  const dice = [rollD(20, rnd), ...(ability === 'Dexterity' && conds.includes('Restrained') ? [rollD(20, rnd)] : [])];
  return { total: Math.min(...dice) + bonus, auto: false, how: `${Math.min(...dice) + bonus}${dice.length > 1 ? ', Restrained' : ''}` };
}

/* ---------- conditions with an end ---------- */

const MINUTE = 10; // rounds
// at: 'start' | 'end' | 'minute'. "The end of its next turn" skips the current turn
export function ending(at, who, turn) {
  const now = who === turn && at !== 'start' ? 1 : 0;
  return at === 'minute' ? { who, at: 'end', left: MINUTE + now } : { who, at, left: 1 + now };
}
// Conditions that end as this row's turn starts or ends: [[row, condition]]
export function tick(rows, who, at) {
  const out = [];
  for (const r of rows) {
    for (const [c, t] of Object.entries(r.ends || {})) {
      if (t.who !== who || t.at !== at) continue;
      const { [c]: gone, ...rest } = r.ends;
      r.ends = t.left > 1 ? { ...rest, [c]: { ...t, left: t.left - 1 } } : rest;
      if (t.left <= 1) out.push([r, c]);
    }
  }
  return out;
}
// Drops entries whose condition or creature is gone
export function keepEnds(r, conds, rows) {
  if (r.ends) r.ends = Object.fromEntries(Object.entries(r.ends).filter(([c, t]) => conds.includes(c) && rows.some((x) => x.uid === t.who)));
}
