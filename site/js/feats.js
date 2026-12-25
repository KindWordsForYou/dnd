import { ABILITIES, abilitiesIn, plain, rowsOf, sentences, signed, straight, wordNum } from './rules.js';

// What feats change in play, read from their text: numbers on attacks, Armor Class and Speed, and the spells they give.
// Species traits give spells and Speed in the same words.
// Plain string work, no DOM, so node tests can run it.

export const once = (fn) => { const cache = new WeakMap(); return (e) => { if (!cache.has(e)) cache.set(e, fn(e)); return cache.get(e); }; };

/* ---------- numbers ---------- */

// {archery, armored, dueling, thrown, low, heavy, light, crossbow, pole, unarmed, barehanded, speed, bareArmor}, only what the feat has.
// low: damage dice under this number count as it; heavy: Proficiency Bonus to damage on the Attack action
export const featEffects = once((e) => {
  const t = straight(plain(e.html));
  const num = (re) => Number(re.exec(t)?.[1]) || 0;
  const all = {
    archery: num(/\+(\d) bonus to attack rolls you make with Ranged weapons/),
    armored: num(/wearing Light, Medium, or Heavy armor, you gain a \+(\d) bonus to Armor Class/),
    dueling: num(/holding a Melee weapon in one hand and no other weapons, you gain a \+(\d) bonus to damage rolls/),
    thrown: num(/weapon that has the Thrown property, you gain a \+(\d) bonus to the damage roll/),
    low: num(/Melee weapon that you are holding with two hands, you can treat any 1 or 2 on a damage die as a (\d)/),
    heavy: /with a weapon that has the Heavy property as part of the Attack action[^.]*extra damage to the target\. The extra damage equals your Proficiency Bonus/.test(t),
    light: /extra attack as a result of using a weapon that has the Light property, you can add your ability modifier/.test(t),
    crossbow: /extra attack of the Light property, you can add your ability modifier[^.]*with a crossbow/.test(t),
    pole: /attack with a Quarterstaff, a Spear, or a weapon that has the Heavy and Reach properties, you can use a Bonus Action/.test(t),
    unarmed: num(/Unarmed Strike and deal damage, you can deal Bludgeoning damage equal to 1d(\d+) plus your Strength modifier/),
    barehanded: num(/aren't holding any weapons or a Shield when you make the attack roll, the d\d+ becomes a d(\d+)/),
    speed: num(/(?:^|[.!?] )Your Speed increases by (\d+) feet\./),
    bareArmor: /aren't wearing armor or wielding a Shield, your base Armor Class equals 10 plus your Dexterity modifier plus the modifier of the ability increased by this feat/.test(t),
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
});

// All feats together: effect -> {v, name: the feat's}; of several with the same effect the highest counts
export function allEffects(feats) {
  const out = {};
  for (const f of feats) for (const [k, v] of Object.entries(f.e ? featEffects(f.e) : {})) if (!out[k] || v > out[k].v) out[k] = { v, name: f.e.name };
  return out;
}

// One way to deal damage: dmg is what the button says, roll the dice expression ("2d6m3+4": dice under 3 count as 3)
const way = (label, dice, flat, type, low = 0) => ({ label, dmg: `${dice}${flat ? signed(flat) : ''} ${type}`.trim(), roll: `${dice}${low && /d/.test(dice) ? `m${low}` : ''}${flat ? signed(flat) : ''}` });

// An attack with weapon w (rules.weaponOf). m: ability modifier + magic bonus. Returns {hit, ways: [way], notes: [text]}; the first way is the usual one.
export function weaponAttack(w, name, { m, pb, fx }) {
  const has = (p) => w.props.includes(p);
  const two = has('Two-Handed');
  const vers = /Versatile \((\d+d\d+)\)/.exec(w.props)?.[1];
  const v = (k) => fx[k]?.v || 0;
  const notes = [];
  const note = (k, text) => notes.push(`${fx[k].name}: ${text}`);
  const archery = w.ranged ? v('archery') : 0;
  const duel = !w.ranged && !two ? v('dueling') : 0;
  const thrown = has('Thrown') ? v('thrown') : 0;
  const heavy = has('Heavy') && fx.heavy ? pb : 0;
  const low = !w.ranged && (two || vers) ? v('low') : 0;
  if (archery) note('archery', `${signed(archery)} to hit`);
  if (duel) note('dueling', `${signed(duel)} damage${vers ? ' in one hand' : ''}, if you hold no other weapon`);
  if (thrown) note('thrown', `${signed(thrown)} damage when thrown`);
  if (low) note('low', `1s and 2s on the damage dice count as ${low}${two ? '' : ' in two hands'}`);
  if (heavy) note('heavy', `${signed(heavy)} damage with the Attack action on your turn`);
  const ways = [way(heavy ? 'Attack action' : vers ? 'One hand' : 'Hit', w.dice, m + duel + heavy + (w.ranged ? thrown : 0), w.type, two ? low : 0)];
  if (vers) ways.push(way('Two hands', vers, m, w.type, low));
  if (heavy) ways.push(way('Other attacks', w.dice, m, w.type, low));
  if (thrown && !w.ranged) ways.push(way('Thrown', w.dice, m + duel + thrown, w.type));
  if (has('Light') && (fx.light || (fx.crossbow && /Crossbow/i.test(name)))) {
    ways.push(way('Extra attack', w.dice, m, w.type));
    note(fx.light ? 'light' : 'crossbow', 'ability modifier on the extra attack');
  }
  if (fx.pole && (/Quarterstaff|Spear/.test(name) || (has('Heavy') && has('Reach')))) ways.push(way('Pole Strike', '1d4', m, 'Bludgeoning', two ? low : 0));
  return { hit: m + pb + archery, ways, notes };
}

// The Unarmed Strike of a feat, or null. martial: the Monk's Martial Arts die ("1d8")
export function unarmedAttack({ mods, pb, fx, martial = '' }) {
  if (!fx.unarmed) return null;
  const monk = Number(/^1d(\d+)$/.exec(martial)?.[1]) || 0;
  const m = monk ? Math.max(mods.Strength, mods.Dexterity) : mods.Strength;
  // a feat's die goes with Strength, the Monk's with the better of both: take what deals more on average
  const best = (die) => (monk && monk / 2 + m >= die / 2 + mods.Strength ? [monk, m] : [die, mods.Strength]);
  const strike = (label, die) => { const [d, x] = best(die); return way(label, `1d${d}`, x, 'Bludgeoning'); };
  const bare = fx.barehanded?.v;
  return { hit: m + pb, ability: monk && mods.Dexterity > mods.Strength ? 'Dexterity' : 'Strength', notes: [],
    ways: [strike('Hit', fx.unarmed.v), ...(bare ? [strike('No weapon or Shield held', bare)] : [])] };
}

// Speed from a class feature or trait that is about nothing else, 0 when what is worn rules it out.
// Only its first sentence: further down it is an option or something that lasts for a turn.
export function speedBonus(html, { armor = false, heavy = false, shield = false } = {}) {
  const m = /^Your Speed increases by (\d+) feet(?: while you aren't wearing (Heavy armor|armor or wielding a Shield))?[.,]/i.exec(straight(plain(html)));
  if (!m || (m[2] && (/^Heavy/i.test(m[2]) ? heavy : armor || shield))) return 0;
  return Number(m[1]);
}

/* ---------- spells ---------- */

export const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
const LISTS = ['Artificer', 'Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard'];
export const CLASS_LEVEL = new RegExp(`^(?:${LISTS.join('|')})(?: Level)?$`); // the first column of a subclass's spell table
const named = (names, text) => names.filter((n) => new RegExp(`\\b${n}\\b`).test(text));
const spellLinks = (html) => [...html.matchAll(/<a href="#\/e\/(spell\/[^"]+)">([\s\S]*?)<\/a>/g)].map((m) => ({ id: m[1], name: straight(plain(m[2])) }));

// The spells a feat, trait or class feature gives: {choices, picks, fixed, ability, other, marks, usesMarks, markSlot, any}
// choices: [{id: 'list' | 'school', what, n, options}] to settle before picking
// picks: [{n: number or 'pb', min, max: spell levels, lists, schools, ritual, ids, from: 'list' | 'school' | 'other' | null, own, free}]
//   from 'other': the list chosen for the feat named in other; own: only spells of the character's classes; ids: these fit as well
//   def: what it is until another one is picked
// fixed: [{id, free, level | slot | pb: needs this character level, spell slot level or Proficiency Bonus,
//   times: 'pb' free castings instead of one, up: the slot level a free casting counts as, instead: {lists} for a cantrip you may already know,
//   clsLevel: needs this level in the feature's class, slots: false when it can only be cast this way, ritual: true only as a Ritual, cost: {res, n} spends that limited use}]
//   times can also be an ability: as many as its modifier, at least 1
// shared: one use for all of its spells; usedUp: its uses are the free castings; shares: {school, cost} lets the subclass's table spells be cast for free
// free: how it's cast without a slot: 'long' | 'short' (once per rest), 'any' or null
// ability: the fixed spellcasting ability, if the text names one; marks: spells a Dragonmark adds to the list; usesMarks: has those of the other feat prepared
// markSlot: an extra slot for Dragonmark spells; any: {lo, hi: spell levels, lists, casting, free, ups: [[character level, slot level]]} one spell of your choice each time
export const featSpells = once((e) => {
  const html = String(e.html ?? '');
  const out = { choices: [], picks: [], fixed: [], ability: null, other: null, marks: [], usesMarks: false, markSlot: false, any: null, shared: false, shares: null, usedUp: false };
  const whole = straight(plain(html));
  // "Once you use this feature, you can't use it again until you finish a Long Rest" in another paragraph
  const after = (text) => { const m = /(?:Once you (?:use this feature|cast (?:the|either) spell (?:with|in|using) this)|After you cast either spell in this way)[^.]*?can't[^.]*?finish a (Short or )?Long Rest/.exec(whole); return m && !text.includes(m[0]) ? (m[1] ? 'short' : 'long') : null; };
  const fix = (id, o) => { if (!out.fixed.some((x) => x.id === id)) out.fixed.push({ id, ...o }); };
  let free = null;
  let tableFree = null; // how the spells of a "Level 3" table column are cast
  for (const [p] of html.matchAll(/<p>[\s\S]*?<\/p>/g)) {
    const text = straight(plain(p));
    if (/without (?:expending )?a spell slot/.test(text)) free = /finish a Short or Long Rest/.test(text) ? 'short' : /finish a Long Rest/.test(text) ? 'long' : 'any';
    else if (/can't cast that spell with it again until you finish a long rest/i.test(text)) free = 'long';
    else if (!/the same way/.test(text)) free = null;
    if (free === 'any' && after(text)) { free = after(text); out.usedUp = true; } // that sentence is about these spells
    tableFree = free || tableFree;
    const many = /without (?:expending )?a spell slot/.test(text) && /a number of times equal to your (Proficiency Bonus|(\w+) modifier)/.exec(text);
    const times = many ? { times: many[2] || 'pb' } : {};
    const links = spellLinks(p);
    out.usesMarks ||= /always have the spells on your Spells of the Mark list/.test(text);
    out.markSlot ||= /one extra spell slot to cast the spells granted by your Dragonmark feat/.test(text);
    out.ability ||= new RegExp(`(?:^|[.;] )(${ABILITIES.join('|')}) is your spellcasting ability`).exec(text)?.[1]
      || /(?:spellcasting ability for it is|using) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?: as the spellcasting modifier)?[,. ]/.exec(/spellcasting (?:ability for it|modifier)/.test(text) ? text : '')?.[1] || null;
    for (const s of sentences(text)) {
      const linked = links.filter((l) => s.includes(l.name));
      // class features: "You can cast Misty Step without expending a spell slot", with or without having it prepared
      const spend = /\byou can (?:expend|spend) (?:a use of your (Rage)|(\d+) (Focus|Sorcery) Points?) to cast\b/i.exec(s);
      if (spend) { linked.forEach((l) => fix(l.id, { free: null, slots: false, cost: spend[1] ? { res: 'Rages', n: 1 } : { res: `${spend[3]} Points`, n: Number(spend[2]) } })); continue; }
      if (/^When you do so, you cast the .* without expending a spell slot/.test(s)) { linked.forEach((l) => fix(l.id, { free, slots: false })); out.shared = true; continue; }
      if (/^You can cast one of the level 1\+ spells that you have prepared from your Circle Spells/.test(s)) { out.shares = { school: null, cost: null }; continue; }
      const table = /^Choose one spell from the (\w+) school on the .* Spells table that you have prepared/.exec(s);
      if (table) { out.shares = { school: table[1], cost: { res: 'Channel Divinity', n: 1 } }; continue; }
      const pray = /^As a Magic action, choose any (\w+) spell of level (\d) or lower that doesn't require a Reaction/.exec(s);
      if (pray) { out.any = { lo: 1, hi: Number(pray[2]), lists: [pray[1]], casting: 'no Reaction', free: 'long', ups: [] }; continue; }
      const castFree = /\bcast\b.*\bwithout (?:expending )?a spell slot/.test(s);
      if (castFree) for (const x of out.fixed) if (!x.free && !x.cost && (linked.length ? linked.some((l) => l.id === x.id) : /\bthe spell\b/.test(s) && x === out.fixed.at(-1))) Object.assign(x, { free, ...times });
      if (castFree && /\byour arcanum spell\b/.test(s)) out.picks.forEach((x) => { x.free = free; });
      if (/^(?:You can(?: also)?|(?:While|If)\b[^,]*, you can) cast\b.*\bwithout\b/.test(s) && linked.length && /without (?:expending )?a spell slot/.test(text)) { linked.forEach((l) => fix(l.id, { free, ...times, slots: false })); continue; }
      if (/^While holding the map, you have/.test(s)) { linked.forEach((l) => fix(l.id, { free: null })); Object.assign(out.fixed.find((x) => x.id === linked.at(-1)?.id) || {}, { free, ...times }); continue; }
      const ritual = /^You can cast the .* spells? but only as (?:a Ritual|Rituals)\b/.test(s);
      if (ritual) { linked.forEach((l) => fix(l.id, { free: null, slots: false, ritual: true })); continue; }
      const plainPick = { schools: null, ritual: false, ids: [], from: null, own: false, free: null };
      const more = /^As shown in the \w+ Features table, you gain another (\w+) spell of your choice .*? levels? (.*)/.exec(s); // Mystic Arcanum
      if (more) { for (const m of more[2].matchAll(/(\d+) \(level (\d) spell\)/g)) out.picks.push({ ...plainPick, n: 1, min: Number(m[2]), max: Number(m[2]), lists: [more[1]], free: 'long', clsLevel: Number(m[1]) }); continue; }
      const last = out.fixed.at(-1);
      const byClass = new RegExp(`^(?:${LISTS.join('|')})(?: Level)? (\\d+): `).exec(s);
      if (byClass) { linked.forEach((l) => fix(l.id, { free: null, clsLevel: Number(byClass[1]) })); continue; }
      if (/^Cantrip: /.test(s)) { linked.forEach((l) => fix(l.id, { free: null })); continue; }
      const either = /^You know either the .* cantrip/.test(s) && linked.length > 1;
      if (either) { out.picks.push({ n: 1, min: 0, max: 0, lists: [], schools: null, ritual: false, ids: linked.map((l) => l.id), from: null, own: false, free: null }); continue; }
      const column = /^Level (\d+): (.+)$/.exec(s);
      if (column && linked.some((l) => l.name === column[2])) { fix(linked.find((l) => l.name === column[2]).id, { free: tableFree, level: Number(column[1]) }); continue; }
      const both = /^When you reach character levels (\d+) and (\d+), you learn\b.*\brespectively/.exec(s);
      if (both) { linked.slice(0, 2).forEach((l, i) => fix(l.id, { free, level: Number(both[i + 1]) })); continue; }
      const swap = /^Whenever you finish a Long Rest, you can replace that cantrip with a different cantrip from the (.+?) spell list/.exec(s);
      if (swap && last) {
        out.fixed.pop();
        out.picks.push({ n: 1, min: 0, max: 0, lists: named(LISTS, swap[1]), schools: null, ritual: false, ids: [last.id], from: null, own: false, free: null, def: last.id });
        continue;
      }
      const instead = /^If you already know (?:it|that cantrip), you learn a different (\w+) cantrip of your choice/.exec(s);
      if (instead && last) { last.instead = { lists: [instead[1]] }; continue; }
      const up = /you cast this spell as its level (\d) version/.exec(s);
      if (up && last) { last.up = Number(up[1]); continue; }
      const any = /^As a Magic action, you can cast a level (\d) spell of your choice from the (.+?) spell list/.exec(s);
      if (any) { out.any = { lo: Number(any[1]), hi: Number(any[1]), lists: named(LISTS, any[2]), casting: 'Action', free: /finish a Short or Long Rest/.test(text) ? 'short' : 'long', ups: [] }; continue; }
      const grown = /^When you reach level (\d+), the spell .*\bis cast as though using a level (\d) spell slot/.exec(s);
      if (grown && out.any) { out.any.ups.push([Number(grown[1]), Number(grown[2])]); continue; }
      if (/^When the book appears, choose three cantrips, and choose two level 1 spells that have the Ritual tag/.test(s)) { // Pact of the Tome
        const p1 = { lists: null, schools: null, ids: [], from: null, own: false, free: null };
        out.picks.push({ ...p1, n: 3, min: 0, max: 0, ritual: false }, { ...p1, n: 2, min: 1, max: 1, ritual: true });
        continue;
      }
      const level = Number(/^(?:When you reach character level (\d+),|Starting at (\d+)(?:st|nd|rd|th) level, you can (?:also )?cast the\b)/.exec(s)?.slice(1).find(Boolean)) || 0;
      if (!level && /^(?:When|Whenever|If|While|As|Once|At|Until)\b/.test(s) && !/; you always have\b/.test(s)) continue;
      if (/^Choose one of the (?:\w+ )?schools of magic/.test(s)) out.choices.push({ id: 'school', what: 'school of magic', n: 1, options: SCHOOLS.map((name) => ({ name })) });
      const only = /^The (?:cantrip|spell) must be from the (\w+) school/.exec(s);
      if (only && out.picks.length) out.picks.at(-1).schools = [only[1]];
      const start = out.picks.length;
      const can = /\b(one|two|three)(?: other)? (?:([A-Z]\w+(?: or [A-Z]\w+)*) )?cantrips? of your choice/.exec(s);
      if (can) out.picks.push({ n: wordNum(can[1]), min: 0, max: 0 });
      const lev = /\bchoose (an?|one|two|three|a number of) (level \d.*)/i.exec(s);
      if (lev && /\bspells?\b/.test(lev[2])) {
        for (const m of lev[2].matchAll(/level (\d)( or lower)?/g)) out.picks.push({ n: /number/.test(lev[1]) ? 'pb' : /^an?$/i.test(lev[1]) ? 1 : wordNum(lev[1]), min: m[2] ? 1 : Number(m[1]), max: Number(m[1]) });
      }
      const before = out.picks[start - 1];
      for (const x of out.picks.slice(start)) {
        const lists = named(LISTS, can?.[2] || /from the (.+?) spell list/.exec(s)?.[1] || '');
        const other = /same list you selected for the ([A-Z][\w ]+?) feat/.exec(s);
        Object.assign(x, { lists: lists.length ? lists : null, schools: null, ritual: /Ritual tag/.test(s), action: /casting time of an action/.test(s), ids: [], from: null, own: /your class's spell list/.test(s), free: x.max ? free : null });
        const schools = named(SCHOOLS, /from the (.+?) school/.exec(s)?.[1] || '');
        if (schools.length) x.schools = schools;
        const own = /\blevel \d ([A-Z]\w+) spells?\b/.exec(s)?.[1]; // "one level 6 Warlock spell"
        if (!x.lists && LISTS.includes(own)) x.lists = [own];
        if (!x.lists && /in your spellbook/.test(s)) x.lists = ['Wizard'];
        if (other) { x.from = 'other'; out.other = other[1]; }
        else if (/from the chosen school/.test(s)) x.from = 'school';
        else if (/same list you selected/.test(s)) x.from = 'list';
        else if (/from that spell list/.test(s) && before) Object.assign(x, { lists: before.lists, from: before.from });
        else if (lists.length > 1 && /spell list/.test(s)) { // one of these lists, for everything the feat gives
          x.from = 'list';
          x.lists = null;
          out.choices.push({ id: 'list', what: 'spell list', n: 1, options: lists.map((name) => ({ name })) });
        }
        if (/ Spells table/.test(s)) x.ids = spellLinks(/<table[\s\S]*?<\/table>/.exec(html)?.[0] || '').map((l) => l.id);
      }
      const each = /^You learn \w+ (\w+) spells, one from each of levels ([\d, and]+)/.exec(s); // Magical Mastery
      if (each) { for (const lv of each[2].match(/\d/g)) out.picks.push({ ...plainPick, n: 1, min: Number(lv), max: Number(lv), lists: [each[1]] }); continue; }
      const lore = /^You learn (\w+) spells of your choice\.?$/.exec(s); // Magical Discoveries: the lists follow in the next sentence
      if (lore) { out.picks.push({ ...plainPick, n: wordNum(lore[1]), min: 0, max: 'top', lists: named(LISTS, /come from the (.+?) spell list/.exec(text)?.[1] || '') }); continue; }
      const moon = /^You learn .*\bone cantrip from the (\w+) spell list/.exec(s); // Primal Lore
      if (moon) { out.picks.push({ ...plainPick, n: 1, min: 0, max: 0, lists: [moon[1]] }); continue; }
      if (/\byou (?:also )?(?:\w+ )?(?:always have|learn|know)\b/i.test(s) || /^Starting at/.test(s)) { // "You always have that spell and the Misty Step spell prepared and can cast it ..."
        const given = s.split(/ and can cast\b/)[0];
        for (const l of links) if (given.includes(l.name)) fix(l.id, { free, ...times, ...(level ? { level } : {}) });
        const bare = !links.length && /^You always have the ([A-Z].*?) spells? prepared/.exec(given); // names without links
        if (bare) for (const x of bare[1].split(/, and |, | and /)) fix(`spell/${x.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, { free, ...times });
      }
    }
  }
  for (const [t] of html.matchAll(/<table[\s\S]*?<\/table>/g)) {
    const { head, rows } = rowsOf(t);
    const each = (fn) => rows.forEach((r) => spellLinks(r[1] || '').forEach((l) => fn(l.id, plain(r[0]))));
    if (head[0] === 'Spell Slot Level') each((id, lv) => fix(id, { free: null, slot: Number(lv) }));
    else if (head[0] === 'Proficiency') each((id, lv) => fix(id, { free: out.fixed[0]?.free || null, pb: Number(/\+(\d)/.exec(lv)?.[1]) || 0 }));
    else if (head[0] === 'Spell Level') each((id) => out.marks.push(id));
    else if (CLASS_LEVEL.test(head[0])) each((id, lv) => fix(id, { free: null, clsLevel: Number(lv) }));
  }
  return out;
});

export const spellFits = (g, e) => e?.type === 'spell' && !g.wait && e.id !== g.not && e.level >= g.min && e.level <= g.max && (g.ids.includes(e.id)
  || ((!g.lists || g.lists.some((l) => e.classes?.includes(l))) && (!g.schools || g.schools.includes(e.school)) && (!g.ritual || !!e.ritual) && (!g.action || /^Action\b/.test(e.casting_time))));

// The ability used for a feat's spells. opts: the character's choices; feats: [{i, e, asi}], species traits: {species: true, e}
export function spellAbility(f, feats, opts) {
  const asked = opts.find((g) => (f.species ? g.group === 'Species' : g.feat === f.i) && g.what === 'spellcasting ability');
  if (asked) return asked.sel[0] || null;
  const sp = featSpells(f.e);
  if (sp.ability) return sp.ability;
  const other = sp.other && feats.find((x) => x.e?.name === sp.other);
  if (other) return spellAbility(other, feats.filter((x) => x !== f), opts);
  return abilitiesIn(Object.entries(f.asi || {}).filter(([, v]) => v).map(([a]) => a).join(' '))[0] || null; // the ability the feat raised
}
