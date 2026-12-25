import { plain, rowsOf, straight, unarmoredDefense, wordNum } from './rules.js';
import { once, featEffects, featSpells, CLASS_LEVEL } from './feats.js';

// What class and subclass features do to the sheet, read from their text: the spells they give, limited uses and
// bonuses that always apply. Plain string work, no DOM, so node tests can run it.

const COUNTED = ['spellcasting', 'pact-magic', 'fighting-style', 'divine-order', 'primal-order']; // part of the class's own numbers, see derive().casting
const classTables = (html) => [...String(html ?? '').matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => m[0]).filter((t) => CLASS_LEVEL.test(rowsOf(t).head[0] || '') && t.includes('#/e/spell/'));

const made = new Map(); // html -> entry, so its parsed text is kept
export function entryFor(name, html) {
  const k = `${name}|${html}`;
  if (!made.has(k)) made.set(k, { name, html });
  return made.get(k);
}

// The text that says which spells a feature gives, or '' when none. page: its whole class or subclass page, which can hold the
// table; choices: the feature's (rules.featureChoices); picked: names taken; domain: name -> html of that Cleric domain
export function spellText(f, page, choices = [], picked = [], domain = () => '') {
  if (COUNTED.includes(f.key) || !/spell|cantrip/i.test(f.html)) return '';
  let html = f.html;
  const options = choices.filter((c) => c.options.some((o) => o.html));
  if (options.some((c) => c.id !== 'column')) { // only the option taken counts
    const names = options.flatMap((c) => c.options.map((o) => o.name));
    html = html.split(/<h[1-6][ >]|<table/)[0].replace(/<(p|li)>\s*<strong>([\s\S]*?)<\/strong>[\s\S]*?<\/\1>/g, (m, tag, name) => (names.includes(straight(plain(name)).replace(/\.$/, '')) ? '' : m));
  }
  const text = plain(f.html);
  const own = options.length || classTables(html).length;
  if (!own && /\bspells table\b/i.test(text)) html += classTables(page).join('');
  for (const c of choices) for (const o of c.options) if (picked.includes(o.name)) html += c.id === 'domain' ? classTables(domain(o.name)).join('') : o.html || '';
  return html;
}

// Limited uses in a feature's text: [{name, max: ability | 'pb' | 1, times: factor, reset}]. Free castings are not among them (see feats.js).
export const featureUses = once((f) => {
  const { usedUp } = featSpells(f);
  const out = [];
  for (const [, , p] of f.html.matchAll(/<(p|li)>([\s\S]*?)<\/\1>/g)) {
    const t = straight(plain(p));
    if (/without (?:expending )?a spell slot|cast (?:the|either) spell (?:with|in|using) this/.test(t)) continue;
    const many = /a number of times equal to (twice )?your (Proficiency Bonus|(\w+) modifier)/.exec(t);
    const once1 = !many && !(usedUp && /Once you use this feature/.test(t)) && /\b(?:Once|After) (?:you|this|a|the)\b[^.]*?(?:can't|must)[^.]*?finish a (Short or )?Long Rest/.exec(t);
    if (!many && !once1) continue;
    const short = many ? /regain (?:all|the)[^.]*?finish a Short or Long Rest/.test(t) : !!once1[1];
    const one = many && /regain one[^.]*?finish a Short Rest/.test(t);
    const lead = /^\s*<strong>([\s\S]*?)<\/strong>/.exec(p);
    out.push({ again: /regain one expended [\w ]*Die\b/.test(t), lead: lead ? straight(plain(lead[1])).replace(/\.$/, '') : '', max: !many ? 1 : many[3] || 'pb', times: many?.[1] ? 2 : 1, reset: short ? 'short' : one ? 'long+1' : 'long' });
  }
  return out.map(({ lead, again, ...u }, i) => ({ name: again ? `${f.name}: regain a die` : lead && lead !== f.name ? `${f.name}: ${lead}` : out.length > 1 && i ? `${f.name} (${i + 1})` : f.name, ...u }));
});

// A pool of dice: {name, max, die, reset} or null. level: the class level; martial: the Martial Arts die
export function dicePool(f, level, mods, martial) {
  if (!/\bdice\b|d20s and record/i.test(f.html)) return null;
  const t = straight(plain(f.html));
  const reset = /when you finish a Short or Long Rest/.test(t) ? 'short' : /regain one of your expended[^.]*Short Rest/.test(t) ? 'long+1' : 'long';
  const seen = /\broll (\w+) d20s and record the numbers/.exec(t); // Portent
  if (seen) return { name: f.name, max: wordNum(seen[1]), die: 'd20', reset: 'long' };
  const energy = /represented by your ([A-Z]\w+ Energy Dice)/.exec(t);
  if (energy) {
    const { head, rows } = rowsOf(/<table[\s\S]*?<\/table>/.exec(f.html)?.[0] || '');
    const row = rows.map((r) => r.map(plain)).filter((r) => Number(r[0]) <= level).at(-1);
    return row && head[2] === 'Number' ? { name: energy[1], max: Number(row[2]), die: row[1].toLowerCase(), reset } : null;
  }
  const own = /\bYou have (?:a pool of (\w+) (d\d+)s|(\w+) (Superiority Dice), which are (d\d+)s)/.exec(t);
  if (own) { // "levels 6 (5 dice), 12 (6 dice)", "levels 7 (five dice total) and 15 (six dice total)"
    const grown = [...t.matchAll(/\b(\d+) \((\w+) dice(?: total)?\)/g)].filter((m) => Number(m[1]) <= level).at(-1);
    const n = (x) => Number(x) || wordNum(x);
    return { name: own[4] || f.name, max: n(grown ? grown[2] : own[1] || own[3]), die: own[2] || own[5], reset };
  }
  const sum = /number of dice (?:in the pool )?equals (.+?)(?: \(|\.)/.exec(t);
  if (!sum || !/\bYou have a pool of (?:d\d+s|dice)/.test(t)) return null;
  const ab = /your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) modifier/.exec(sum[1])?.[1];
  const max = (/^(?:1|one) plus/.test(sum[1]) ? 1 : 0) + (ab ? mods[ab] : 0) + (/half your \w+ level/.test(sum[1]) ? Math.floor(level / 2) : /your \w+ level/.test(sum[1]) ? level : 0);
  const lead = [...f.html.matchAll(/<(?:p|li)>\s*<strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/(?:p|li)>/g)].find((m) => /You have a pool of/.test(plain(m[2]))); // Refreshing Dip
  return { name: lead ? plain(lead[1]).replace(/\.$/, '') : f.name, max: Math.max(1, max), die: /pool of (d\d+)s/.exec(t)?.[1] || martial || '', reset };
}

// "This feature replaces the Lay On Hands feature": that feature's name, or null
export const replacedFeature = (f) => /^This feature replaces the (.+?) feature/.exec(straight(plain(f.html)).trim())?.[1] || null;

// The feature without the paragraphs about options not taken ("Dreadnaught. ..."), up to the next bold lead
export function withoutOptions(f, names) {
  if (!names.length || !names.some((n) => f.html.includes(`<strong>${n}.</strong>`))) return f;
  let skip = false;
  const html = f.html.replace(/<(p|ul|table)>[\s\S]*?<\/\1>/g, (m) => {
    const lead = /^<p>\s*<strong>([\s\S]*?)<\/strong>/.exec(m);
    if (lead) skip = names.includes(plain(lead[1]).trim().replace(/\.$/, ''));
    return skip ? '' : m;
  });
  return entryFor(f.name, html);
}

// Cantrips a subclass's Spellcasting text gives when its table has no column for them:
// "You know two cantrips", "When you reach Fighter level 10, you learn another Wizard cantrip"
export function cantripsKnown(html, level) {
  const t = straight(plain(html));
  const known = /\bYou know (\w+) cantrips\b/.exec(t);
  const n = known ? wordNum(known[1]) : 0;
  return n + [...t.matchAll(/When you reach \w+ level (\d+), you learn another \w+ cantrip/g)].filter((m) => Number(m[1]) <= level).length;
}

// Bonuses that always apply: {initiative: ability, initAdvantage, crit: lowest d20 roll, saves: ability}
export const featureBonuses = once((f) => {
  const t = straight(plain(f.html));
  const init = /When you roll Initiative, you can (?:add your (\w+) modifier to the roll|give yourself a bonus to the roll equal to your (\w+) modifier)/.exec(t);
  return {
    initiative: init ? init[1] || init[2] : null,
    initAdvantage: /\byou have Advantage on Initiative rolls/i.test(t),
    crit: Number(/attack rolls with weapons and Unarmed Strikes? ?s? can (?:now )?score a Critical Hit on a roll of (\d+)/.exec(t)?.[1]) || 0,
    saves: /gain a bonus to saving throws equal to your (\w+) modifier \(minimum bonus of \+1\)/.exec(t)?.[1] || null,
    noShield: !!unarmoredDefense(f.html) && /or wielding a Shield/.test(t),
  };
});

// Armorer: the weapon of the chosen armor model, or null: {name, dice, type, ranged, props, bonus}. later: text of the features gained since
export function modelWeapon(html, later) {
  const m = /<strong>([^<]+?)\.?<\/strong>[^<]*?counts as a Simple (Melee|Ranged) weapon([^<]*?)\bdeals (\d+d\d+) (\w+) damage/.exec(String(html ?? '').replace(/<a [^>]*>|<\/a>/g, ''));
  if (!m) return null;
  const t = straight(plain(later));
  const grown = new RegExp(`damage die of your ${m[1]} increases to (\\d+d\\d+)`).exec(t)?.[1];
  return { name: m[1], ranged: m[2] === 'Ranged', props: /Reach property/.test(m[3]) ? 'Reach' : '', type: m[5], dice: grown || m[4],
    bonus: Number(/\+(\d) bonus to attack and damage rolls made with the special weapon/.exec(t)?.[1]) || 0 };
}

// Speed an option adds for good ("Powered Steps. Your Speed increases by 5 feet.")
export const optionSpeed = (o) => (o.html ? featEffects(entryFor(o.name, o.html)).speed || 0 : 0);
