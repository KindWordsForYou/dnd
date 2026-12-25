import { ABILITIES, plain, DAMAGE_TYPES, wordNum } from './rules.js';
import { sumDice, timesDice } from './dice.js';

// Rules used during play: conditions, concentration, casting spells, what a stat block can roll. No page code here.

/* ---------- conditions ---------- */

// Exhaustion has levels and is kept on its own (character.exhaustion).
export const CONDITIONS = ['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed',
  'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious'];
export const conditionId = (name) => `condition/${name.toLowerCase()}`;
const HELPLESS = ['Incapacitated', 'Paralyzed', 'Petrified', 'Stunned', 'Unconscious'];
export const endsConcentration = (conds) => conds.some((c) => HELPLESS.includes(c));

const NOTES = {
  attack: { Blinded: 'Disadvantage', Frightened: 'Disadvantage while you see the source', Invisible: 'Advantage', Poisoned: 'Disadvantage', Prone: 'Disadvantage', Restrained: 'Disadvantage', Grappled: 'Disadvantage except against the grappler' },
  check: { Frightened: 'Disadvantage while you see the source', Poisoned: 'Disadvantage' },
  save: { Restrained: ['Dexterity', 'Disadvantage'], ...Object.fromEntries(['Paralyzed', 'Petrified', 'Stunned', 'Unconscious'].map((c) => [c, ['Strength Dexterity', 'fails automatically']])) },
  initiative: { Incapacitated: 'Disadvantage', Invisible: 'Advantage', Poisoned: 'Disadvantage', Frightened: 'Disadvantage while you see the source' },
};
// What the conditions do to a roll: "Poisoned: Disadvantage". kind: attack | check | save | initiative
export function rollNotes(conds, kind, ability = '') {
  return conds.map((c) => {
    const n = NOTES[kind]?.[c];
    if (Array.isArray(n)) return n[0].includes(ability) && ability ? `${c}: ${n[1]}` : '';
    return n ? `${c}: ${n}` : '';
  }).filter(Boolean);
}

export const concentrationDC = (damage) => Math.min(30, Math.max(10, Math.floor(damage / 2)));

/* ---------- spells ---------- */

const TYPE = DAMAGE_TYPES.join('|');
const DICE = '(\\d+d\\d+(?:\\s*[+−-]\\s*\\d+(?!d))?)';
const MOD = '(\\s*(?:\\+|plus) your spellcasting ability modifier)?';
const TYPES = `((?:${TYPE})(?:(?:, or |, | or )(?:${TYPE}))*)`;
const PARTS = [
  ['damage', new RegExp(`${DICE}${MOD}\\s+(?:extra )?(?:${TYPES} )?damage`, 'g'), (m) => [m[1], m[2], m[3]]],
  ['damage', new RegExp(`${TYPES} damage equal to ${DICE}${MOD}`, 'g'), (m) => [m[2], m[3], m[1]]],
  ['temp', new RegExp(`${DICE}${MOD} Temporary Hit Points?`, 'g'), (m) => [m[1], m[2]]],
  ['heal', new RegExp(`Hit Points equal to ${DICE}${MOD}`, 'g'), (m) => [m[1], m[2]]],
  ['heal', new RegExp(`regains? ${DICE}${MOD} Hit Points?`, 'g'), (m) => [m[1], m[2]]],
];
const UPGRADE = /Using a Higher-Level Spell Slot\.|Cantrip Upgrade\./;

// What a spell's text says to roll: {attack, save, half, parts: [{kind, dice, mod, type}], more, up, steps}
// more: its text for higher slots; up: extra dice per slot level; steps: a cantrip's dice at levels 5, 11 and 17
export function spellInfo(e) {
  const text = plain(String(e.html || '').replace(/^\s*<p>\s*<strong>Casting Time[\s\S]*?<\/p>/, '')).replace(/\s+/g, ' ').replace(/Hit Point s\b/g, 'Hit Points');
  const [main, more = ''] = text.split(UPGRADE);
  const parts = [];
  const seen = new Set();
  for (const [kind, re, pick] of PARTS) {
    for (const m of main.matchAll(re)) {
      if (seen.has(m.index)) continue;
      seen.add(m.index);
      const [dice, mod, type = ''] = pick(m);
      parts.push({ kind, dice: sumDice(dice.replace(/−/g, '-')), mod: !!mod, type, at: m.index });
    }
  }
  parts.sort((a, b) => a.at - b.at);
  const steps = [...more.matchAll(/\b(?:5|11|17) \((\d+d\d+)\)/g)].map((m) => m[1]);
  return {
    attack: /\bspell attack/.test(main), save: new RegExp(`(${ABILITIES.join('|')}) saving throw`).exec(main)?.[1] || null,
    half: /half as much damage/.test(main), parts: parts.map(({ at, ...p }) => p), more: more.trim(),
    up: /increases? by (\d+d\d+) for (?:each|every) spell slot level above \d/.exec(more)?.[1] || null,
    upType: new RegExp(`The (${TYPE}) damage increases`).exec(more)?.[1] || null,
    steps: steps.length === 3 ? steps : null,
    beams: /creates two beams at level 5/.test(more) ? 'beams' : null,
  };
}

// The rolls for casting it: slot level, character level, spellcasting modifier
export function spellRolls(e, { slot = e.level, level = 1, mod = 0 } = {}) {
  const info = spellInfo(e);
  const step = level >= 17 ? 2 : level >= 11 ? 1 : level >= 5 ? 0 : -1;
  const above = Math.max(0, slot - e.level);
  const grows = info.upType ? info.parts.findIndex((p) => p.type === info.upType) : 0;
  const all = /^\s*(?:All the damage|Both the|The damage \(both)/.test(info.more);
  return { ...info, count: info.beams ? step + 2 : 1, parts: info.parts.map((p, i) => ({ ...p,
    dice: sumDice(info.steps && i === 0 && step >= 0 ? info.steps[step] : p.dice, info.up && above && (all || i === Math.max(0, grows)) ? timesDice(info.up, above) : '', p.mod && mod ? String(mod) : '') })) };
}

// The class whose spellcasting this spell uses, or null (a spell from a feat or an item)
export const castingFor = (d, e) => d.casting.find((c) => c.ability && c.lists.some((l) => e.classes?.includes(l))) || d.casting.find((c) => c.ability) || null;

// Ways to pay for a spell: [[value, label]]. value: 'f' the feat's own casting, 's<level>' slot, 'p' Pact slot, 'r' ritual, 'n' nothing
// 'm' the extra slot of Potent Dragonmark, 'c' limited uses (own.cost).
// own: the feat's or trait's spell (derive().ownSpells, anySpells) when it is cast as that
export const MARK_SLOT = 'Dragonmark slot';
export function castOptions(ch, d, e, own = null) {
  if (!e.level) return [];
  const out = [];
  const free = own?.use ? own.max - (ch.used[own.use] || 0) : 0;
  if (own?.use ? free > 0 : own?.free) out.push(['f', `No slot, from ${own.by || own.feat}${!own.use ? '' : own.max > 1 ? ` (${free} left)` : ` (once per ${own.free === 'short' ? 'Short or Long' : 'Long'} Rest)`}`]);
  const paid = own?.cost && d.resources?.find((r) => r.name === own.cost.res);
  if (paid && paid.max - (ch.used[paid.name] || 0) >= own.cost.n) out.push(['c', `${own.cost.n} ${own.cost.n === 1 ? paid.name.replace(/s$/, '') : paid.name} (${paid.max - (ch.used[paid.name] || 0)} left)`]);
  if (own?.ritualOnly) out.push(['r', 'Ritual, no slot (10 minutes longer)']);
  if (own?.any || own?.slots === false) return out;
  if (own?.mark && d.markSlot >= e.level && !ch.used[MARK_SLOT]) out.push(['m', `Dragonmark slot, level ${d.markSlot}`]);
  d.slots.forEach((n, i) => {
    const left = n - Math.min(n, ch.slotsUsed[i] || 0);
    if (i + 1 >= e.level && left > 0) out.push([`s${i + 1}`, `Level ${i + 1} slot (${left} left)`]);
  });
  if (d.pact && d.pact.lvl >= e.level && d.pact.n - ch.pactUsed > 0) out.push(['p', `Pact slot, level ${d.pact.lvl} (${d.pact.n - ch.pactUsed} left)`]);
  if (e.ritual) out.push(['r', 'Ritual, no slot (10 minutes longer)']);
  out.push(['n', 'No slot (item, feat or free casting)']);
  return out;
}

// Casts it: uses the slot, starts concentration. Returns the slot level.
export function castSpell(ch, d, e, how, own = null) {
  let slot = e.level;
  const s = /^s(\d)$/.exec(how || '');
  if (s) { slot = Number(s[1]); ch.slotsUsed[slot - 1] = Math.min(d.slots[slot - 1], (ch.slotsUsed[slot - 1] || 0) + 1); }
  else if (how === 'p') { slot = d.pact.lvl; ch.pactUsed = Math.min(d.pact.n, ch.pactUsed + 1); }
  else if (how === 'c') ch.used[own.cost.res] = (ch.used[own.cost.res] || 0) + own.cost.n;
  else if (how === 'm') { slot = d.markSlot; ch.used[MARK_SLOT] = 1; }
  else if (how === 'f') { slot = own?.up || slot; if (own?.use) ch.used[own.use] = Math.min(own.max, (ch.used[own.use] || 0) + 1); }
  if (e.concentration) ch.conc = { id: e.id, name: e.name };
  return slot;
}

/* ---------- stat blocks ---------- */

// Every attack and saving throw in a stat block:
// [{name, group, hit, save: {ability, dc}, half, parts: [{dice, type, only}]}]; only: when an extra part applies
export function monsterActions(html) {
  const out = [];
  let group = '';
  for (const [, h, p] of String(html || '').matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>|<p>([\s\S]*?)<\/p>/g)) {
    if (h != null) { group = plain(h).trim(); continue; }
    const name = /^\s*<strong><em>([\s\S]*?)<\/em><\/strong>/.exec(p);
    if (!name) continue;
    const text = plain(p).replace(/\s+/g, ' ');
    const hit = /Attack Roll: ([+−-]\d+)/.exec(text);
    const save = new RegExp(`(${ABILITIES.join('|')}) Saving Throw: DC (\\d+)`).exec(text);
    if (!hit && !save) continue;
    const effect = text.slice(Math.max(0, text.search(/\b(?:Hit|Hit or Miss|Failure|First Failure|Failure or Success):/)));
    const parts = [...effect.matchAll(new RegExp(`(\\d+)(?: \\((\\d+d\\d+(?:\\s*[+−-]\\s*\\d+)?)\\))? (${TYPE}) damage( (?:if|when) [^.,;]*)?`, 'g'))]
      .map((m) => ({ dice: m[2] ? sumDice(m[2].replace(/−/g, '-')) : m[1], type: m[3], only: (m[4] || '').trim() }));
    out.push({ name: plain(name[1]).trim().replace(/\.$/, ''), group, hit: hit ? Number(hit[1].replace('−', '-')) : null,
      save: save ? { ability: save[1], dc: Number(save[2]) } : null, half: /Half damage/i.test(text), parts });
  }
  return out;
}

// Saving throw bonuses from a stat block's table: {Strength: 8, ...}
export function monsterSaves(html) {
  const cells = [...String(html || '').matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => plain(m[1]).trim().replace('−', '-'));
  const out = {};
  for (const a of ABILITIES) {
    const i = cells.indexOf(a.slice(0, 3).toUpperCase());
    if (i >= 0) out[a] = Number(cells[i + 3]) || 0;
  }
  return out;
}

/* ---------- attunement ---------- */

// Three items, unless a feature says otherwise
export const attunementMax = (texts) => Math.max(3, ...texts.flatMap((t) => [...plain(t).matchAll(/attune(?:d)? to (?:up to )?(four|five|six)\b/gi)].map((m) => wordNum(m[1]))));
