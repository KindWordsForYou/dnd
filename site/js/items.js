import { ABILITIES, DAMAGE_TYPES, armorOf, plain, rowsOf, sentences, signed, weaponOf, wordNum } from './rules.js';
import { once } from './feats.js';
import { rollDice } from './dice.js';

// What magic items change on the sheet while they are worn or held, and their charges, read from their text.
// Homebrew items work the same way. Plain string work, no DOM, so node tests can run it.

/* ---------- which one ---------- */

const RARITY = 'Common|Uncommon|Rare|Very Rare|Legendary';
const LEAD = new RegExp(`^<(?:p|li)>\\s*<strong>(.+?)\\s*\\((${RARITY})\\b[^)]*\\)\\.?\\s*</strong>`);
const OWN = /^(?:(Air|Earth|Fire|Water)|Properties of the (Eye|Hand|Eye and Hand))\.$/; // Ring of Elemental Command, Eye and Hand of Vecna
const blocksOf = (html) => [...String(html ?? '').matchAll(/<(p|li)>[\s\S]*?<\/\1>/g)].map((m) => m[0]);

// The kind a paragraph starts: [the text up to there, name, rarity], or null
function leadOf(b) {
  const m = LEAD.exec(b);
  if (m) return [m[0], plain(m[1]), m[2]];
  const strong = /^<p>\s*<strong>([\s\S]*?)<\/strong>/.exec(b);
  const own = strong && OWN.exec(plain(strong[1]));
  return own ? [strong[0], own[1] || own[2], ''] : null;
}

// Kinds of one item: [{name, note, blocks, set}]. An Ioun Stone has a paragraph per kind, a Belt of Giant Strength a table row.
export const itemKinds = once((e) => {
  const out = [];
  for (const b of blocksOf(e.html)) {
    const m = leadOf(b);
    if (m) out.push({ name: m[1], note: m[2], blocks: [b.replace(m[0], '<p>')] });
    else out.at(-1)?.blocks.push(b);
  }
  if (out.length > 1) return out;
  if (!/While wearing/.test(plain(e.html))) return []; // a potion's score lasts an hour
  for (const [t] of String(e.html ?? '').matchAll(/<table[\s\S]*?<\/table>/g)) {
    const { head, rows } = rowsOf(t);
    const at = head.map((h) => plain(h)).findIndex((h) => ABILITIES.includes(h));
    if (at < 1) continue;
    const ability = plain(head[at]);
    return rows.map((r) => r.map(plain)).filter((r) => Number(r[at]) > 0).map((r) => ({
      name: [...r[0].matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).join(' or ') || r[0], note: `${ability} ${r[at]}`, blocks: [], set: { [ability]: Number(r[at]) } }));
  }
  return [];
});

// The paragraphs that count: the ones for every kind, the chosen kind's, and the lesser kinds it includes
function textOf(e, kind) {
  const kinds = itemKinds(e);
  const all = blocksOf(e.html);
  const first = kinds.length && kinds[0].blocks.length ? all.findIndex(leadOf) : all.length;
  const got = new Set();
  const add = (k) => {
    if (!k || got.has(k)) return;
    got.add(k);
    const more = /In addition to the ([\w, ]+?) propert(?:y|ies)/.exec(plain(k.blocks.join(' ')))?.[1] || '';
    for (const r of more.split(/,\s*(?:and )?| and /)) if (r) add(kinds.find((x) => x.note === r.trim()));
    if (!k.note) for (const r of k.name.split(' and ')) add(kinds.find((x) => x.name === r)); // both the Eye and the Hand
  };
  add(kinds.find((k) => k.name === kind));
  return { blocks: all.slice(0, first).concat([...got].flatMap((k) => k.blocks)), set: kinds.find((k) => k.name === kind)?.set || {} };
}

/* ---------- numbers ---------- */

// Sentences about something that always counts while the item is worn, held or carried. Anything else at the start
// ("While in that Bright Light", "For example", "If you spend 48 hours") is not such a sentence.
const WORN = "(?:While (?:wearing|holding|attuned to|you(?:'re| are)? (?:wear|hold|wearing|holding|attuned)|(?:this|the) [^,]*? is on your person)[^,]*, |In addition(?: to[^,]*)?, )?";
const TARGET = `(?:your )?Armor Class|saving throws|ability checks|spell attack rolls|(?:${ABILITIES.join('|')}) \\([A-Z][\\w ]+\\) checks`;
const BONUS = new RegExp(`^${WORN}you (?:also )?(?:gain|have) a \\+(\\d+) bonus to ((?:${TARGET})(?:(?:, and |, | and )(?:to )?(?:${TARGET}))*)(.*)$`, 'i');
const TAIL = /^(?:\.|,| while\b| if you are wearing no armor and using no Shield)/; // not "against ranged attack rolls", "made to climb"
const SCORE = new RegExp(`^${WORN}your (${ABILITIES.join('|')}) (?:is|becomes) (\\d+) (?:while|unless)`, 'i');
const RAISE = new RegExp(`^${WORN}your (${ABILITIES.join('|')}) increases by (\\d+), to a maximum of (\\d+)`, 'i');

// A sentence that holds the whole time, for what is said further on in it: "While wearing this cloak, you can breathe underwater, and you have a Swim Speed ..."
const STEADY = /^(?:You|Your|In addition|Additionally|While (?:wearing|holding|attuned|you(?:'re| are)? (?:wear|hold|wearing|holding|attuned)|this [\w -]+ orbits your head))\b/i;
const TYPE = DAMAGE_TYPES.join('|');
const HIT = /\b(?:gain|have|grants) a \+(\d) bonus to attack (?:rolls )?and damage rolls made with (?:this|the|these|it)\b|^Your bonus to attack rolls and damage rolls made with this magic weapon increases to \+(\d)/;
const EXTRA = new RegExp(`^(While (?:the weapon is ablaze|transformed in this way), )?(?:In addition, )?(?:it|the weapon|this magic weapon|Shadowfang|a creature hit by this weapon|[\\w ]+ wielded as a magic \\w+ that|When you hit (?:a creature )?with (?!a ranged)[^,]*, (?:the|that) (?:target|creature)) (?:deals|takes) an extra (\\d+d\\d+)(?: (${TYPE}))? damage(?:\\.|,| on a hit| to any creature it hits| and (?!an?\\b))(?! if)`, 'i');

// "Initiative rolls and Wisdom (Perception) checks" -> [{on: 'initiative'}, {on: 'Perception'}]. on: initiative | save | attack | a skill; when: "against spells"
function advantages(text) {
  return text.split(/, (?:and|you)\b| and they\b|\.$/)[0].split(/ and (?:on )?(?=Initiative rolls|saving throws|attack rolls|[A-Z]\w+ \()/).map((t) => {
    const m = /^(?:any )?(Initiative rolls|saving throws|attack rolls|\w+ \(([^)]+)\) checks?)\b(.*)$/.exec(t.trim());
    if (!m) return null;
    const when = m[3].trim().replace(/^(?:made|you make)\b ?/, '').replace(/(?:^| )while (?:you|holding|wearing).*$/, '').replace(/^that .*/, '(checks $&)');
    return { on: m[2] || { I: 'initiative', s: 'save', a: 'attack' }[m[1][0]], when };
  }).filter(Boolean);
}

// {ac, bare: the AC only without armor and Shield, saves, checks, skills: {name: n}, attack, dc, dcOf: class, set: {ability: score},
// add: {ability: {n, max}}, base: Armor Class without armor, speeds: {Fly | Swim | Climb: {ft: 0 as much as the Speed, hover}}, speedMin,
// adv: [{on, when, bad: Disadvantage}], hit, extra: {dice, type}, turns: damage type, finesse, thrown: range, crit,
// live: {speeds, double, extra} only while the item's magic is switched on, hand}, only what the item has. hand: the spell bonus is typed in, the text leaves it to the rarity
const read = new Map(); // `${id}|${kind}` -> [entry, effects]
export function itemEffects(e, kind = '') {
  if (!e || /^(?:Potion|Scroll)/.test(e.item_type || '')) return {};
  const k = `${e.id}|${kind}`;
  if (read.get(k)?.[0] !== e) read.set(k, [e, readEffects(e, kind)]);
  return read.get(k)[1];
}
function readEffects(e, kind) {
  const { blocks, set } = textOf(e, kind);
  const out = { set: { ...set }, add: {}, skills: {}, speeds: {}, adv: [], live: {} };
  const most = (o, k, n) => { o[k] = Math.max(o[k] || 0, n); };
  for (const s of blocks.flatMap((b) => sentences(plain(b.replace(/^(<(?:p|li)>\s*)<strong>[\s\S]*?<\/strong>/, '$1'))))) {
    const b = BONUS.exec(s);
    if (b && TAIL.test(b[3])) {
      const n = Number(b[1]);
      if (/Armor Class/i.test(b[2])) { most(out, 'ac', n); if (/^ if you are wearing no armor/.test(b[3])) out.bare = true; }
      if (/saving throws/.test(b[2])) most(out, 'saves', n);
      if (/ability checks/.test(b[2])) most(out, 'checks', n);
      if (/spell attack rolls/.test(b[2])) most(out, 'attack', n);
      for (const [, skill] of b[2].matchAll(/\(([^)]+)\) checks/g)) most(out.skills, skill, n);
    }
    const dc = /\byour spell saving throw DC increases by (\d)/.exec(s);
    if (dc) most(out, 'dc', Number(dc[1]));
    const both = /^The bonus to attack rolls and increase to saving throw DC increase to \+(\d)/.exec(s);
    if (both) { most(out, 'attack', Number(both[1])); most(out, 'dc', Number(both[1])); }
    if (new RegExp(`^${WORN}you gain a bonus to spell attack rolls`, 'i').test(s)) {
      out.hand = true;
      out.dcOf = /saving throw DCs of your (\w+) spells/.exec(s)?.[1] || '';
    }
    const is = SCORE.exec(s);
    if (is) most(out.set, is[1], Number(is[2]));
    const each = /^Your spell save DC and spell attack bonus each increase by (\d)/.exec(s);
    if (each) { most(out, 'attack', Number(each[1])); most(out, 'dc', Number(each[1])); }
    const own = /^If you aren't wearing armor, your base Armor Class is (\d+) plus your Dexterity modifier/.exec(s);
    if (own) out.base = Number(own[1]);
    if (STEADY.test(s)) {
      const sp = /\byou (?:also )?(?:gain|have) a (Fly|Swim|Climb) Speed(?: and a (Fly|Swim|Climb) Speed)? (?:of (\d+) feet|equal to your Speed)( and can hover)?/i.exec(s);
      if (sp) for (const k of [sp[1], sp[2]].filter(Boolean)) out.speeds[k] = { ft: Number(sp[3]) || 0, hover: !!sp[4] };
      const min = /\byour Speed becomes (\d+) feet unless your Speed is higher/.exec(s);
      if (min) out.speedMin = Number(min[1]);
      const adv = /\byou (?:also )?have (Disa|A)dvantage on (.+)$/i.exec(s);
      if (adv) for (const a of advantages(adv[2])) out.adv.push({ ...a, bad: adv[1] === 'Disa' });
    } else {
      const fly = /(?:\b(?:give you|gaining|gain)|^It has) a (Fly|Swim|Climb) Speed of (\d+) feet( and can hover)?/.exec(s);
      if (fly) out.live.speeds = { [fly[1]]: { ft: Number(fly[2]), hover: !!fly[3] } };
      if (/\bdouble your Speed\b|\byour Speed is doubled\b/.test(s)) out.live.double = true;
    }
    const hit = HIT.exec(s);
    if (hit) most(out, 'hit', Number(hit[1] || hit[2]));
    const extra = EXTRA.exec(s);
    if (extra && isWeapon(e)) (extra[1] ? out.live : out).extra = { dice: extra[2], type: extra[3] || '' };
    const turns = new RegExp(`\\bdeals (${TYPE}) damage instead of (?:${TYPE}) damage`).exec(s);
    if (turns) out.turns = turns[1];
    if (/\bfunctions as a \w+ with the Finesse property/.test(s)) out.finesse = true;
    const thrown = /^(?!If|Until|You can).*\bhas the Thrown property with a normal range of (\d+) feet and a long range of (\d+) feet/.exec(s);
    if (thrown) out.thrown = `${thrown[1]}/${thrown[2]}`;
    const crit = /\bscores a Critical Hit on a roll of (\d+) or 20/.exec(s);
    if (crit) out.crit = Number(crit[1]);
    const up = RAISE.exec(s);
    if (up) out.add[up[1]] = { n: Number(up[2]), max: Number(up[3]) };
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => (typeof v === 'object' ? Object.keys(v).length : v)));
}

// "+1 Armor Class and saving throws, Strength 19"
const speedText = (o) => Object.entries(o || {}).map(([k, x]) => `${k} Speed ${x.ft ? `${x.ft} ft` : 'equal to your Speed'}${x.hover ? ' (hover)' : ''}`);
const extraText = (x) => (x ? [`+${x.dice} ${x.type ? `${x.type} ` : ''}damage`] : []);
export const advText = (a) => `${a.on === 'save' ? 'saving throws' : a.on === 'attack' ? 'attack rolls' : a.on === 'initiative' ? 'Initiative' : a.on}${a.when ? ` ${a.when}` : ''}`;
export const liveText = (fx) => [...speedText(fx.live?.speeds), fx.live?.double && 'Speed doubled', ...extraText(fx.live?.extra)].filter(Boolean).join(', ');
export function effectText(fx, bonus = 0) {
  const by = new Map(); // number -> what it goes to
  const put = (n, what) => { if (n) by.set(n, (by.get(n) || []).concat(what)); };
  put(fx.hit, 'attack and damage rolls');
  put(fx.ac, `Armor Class${fx.bare ? ' without armor or Shield' : ''}`);
  put(fx.saves, 'saving throws');
  put(fx.checks, 'ability checks');
  for (const [s, n] of Object.entries(fx.skills || {})) put(n, s);
  put(fx.hand ? bonus : fx.attack, 'spell attacks');
  put(fx.hand && fx.dcOf ? bonus : fx.dc, fx.dcOf ? `${fx.dcOf} spell save DC` : 'spell save DC');
  const list = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);
  return [...[...by].map(([n, l]) => `${signed(n)} ${list(l)}`), ...Object.entries(fx.set || {}).map(([a, n]) => `${a} ${n}`),
    ...Object.entries(fx.add || {}).map(([a, x]) => `${signed(x.n)} ${a} (maximum ${x.max})`), fx.base && `Armor Class ${fx.base} + Dexterity without armor`,
    ...extraText(fx.extra), ...speedText(fx.speeds), fx.speedMin && `Speed at least ${fx.speedMin} ft`,
    ...(fx.adv || []).map((a) => `${a.bad ? 'Disadvantage' : 'Advantage'} on ${advText(a)}`)].filter(Boolean).join(', ');
}

/* ---------- magic armor ---------- */

const ARMOR = { Light: ['Padded Armor', 'Leather Armor', 'Studded Leather Armor'], Medium: ['Hide Armor', 'Chain Shirt', 'Scale Mail', 'Breastplate', 'Half Plate Armor'],
  Heavy: ['Ring Mail', 'Chain Mail', 'Splint Armor', 'Plate Armor'] };
const short = (s) => s.toLowerCase().replace(/-/g, ' ').replace(/ armor$/, '').trim();
const armorId = (name) => `equipment/armor/${name.toLowerCase().replace(/ /g, '-')}`;

// "Armor (Half-Plate Armor or Plate Armor)": the ordinary armors a magic armor can be, as entry ids; [] when it has its own Armor Class
export const armorBases = once((e) => {
  const type = /^Armor \(([^)]*)\)/i.exec(e?.item_type || '')?.[1];
  if (!type || /^shield$/i.test(type) || armorOf(e)) return [];
  const [what, except = ''] = type.split(/,? Except /i);
  const not = short(except);
  const names = /^Any /i.test(what) ? Object.entries(ARMOR).flatMap(([w, l]) => (new RegExp(`\\b${w}\\b`, 'i').test(what) ? l : []))
    : Object.values(ARMOR).flat().filter((n) => what.split(/,? or |, /).some((x) => short(x) === short(n)));
  return names.filter((n) => short(n) !== not).map(armorId);
});

/* ---------- magic weapons ---------- */

const WEAPONS = { 'Simple Melee': ['Club', 'Dagger', 'Greatclub', 'Handaxe', 'Javelin', 'Light Hammer', 'Mace', 'Pitchfork', 'Quarterstaff', 'Sickle', 'Spear'],
  'Simple Ranged': ['Dart', 'Light Crossbow', 'Shortbow', 'Sling'],
  'Martial Melee': ['Battleaxe', 'Flail', 'Glaive', 'Greataxe', 'Greatsword', 'Halberd', 'Lance', 'Longsword', 'Maul', 'Morningstar', 'Pike', 'Rapier', 'Scimitar', 'Shortsword', 'Trident', 'Warhammer', 'War Pick', 'Weighted Chain', 'Whip'],
  'Martial Ranged': ['Blowgun', 'Bola', 'Hand Crossbow', 'Heavy Crossbow', 'Longbow', 'Musket', 'Pistol'] };
const ALL = Object.values(WEAPONS).flat();
const weaponId = (name) => `equipment/weapon/${name.toLowerCase().replace(/ /g, '-')}`;
const AS = new RegExp(`(?:wield(?:ed)?(?: the \\w+)? as|functions as|into) a magic (${ALL.join('|')})(?= that grants|\\.)`, 'g'); // staffs, the Rod of Lordly Might

// A weapon, or a staff or wand that can be wielded as one
export const isWeapon = (e) => /^Weapon/.test(e?.item_type || '') || plain(e?.html).search(AS) >= 0;
// "Weapon (Any Melee Weapon with the Finesse Property)": the ordinary weapons a magic weapon can be, as entry ids; [] when it has its own damage
export function weaponBases(e, get) {
  const t = plain(e?.html);
  if (!/^Weapon/.test(e?.item_type || '')) return [...new Set([...t.matchAll(AS)].map((m) => weaponId(m[1])))];
  if (weaponOf(e)) return [];
  const type = /^Weapon \(([^)]*)\)/.exec(e.item_type)?.[1];
  if (!type) return ALL.filter((n) => new RegExp(`\\bthis ${n}\\b`).test(t)).map(weaponId); // Poison Soaked Kukri
  if (/^Any Ammunition$/i.test(type)) return [];
  if (!/^Any /i.test(type)) return ALL.filter((n) => type.split(/,? or |, /).includes(n)).map(weaponId);
  const prop = /with the (\w+) Property/i.exec(type)?.[1];
  return Object.entries(WEAPONS).filter(([k]) => !/Melee/.test(type) || /Melee/.test(k)).flatMap(([, l]) => l.map(weaponId))
    .filter((id) => get(id) && (!prop || weaponOf(get(id))?.props.includes(prop)));
}

// The weapon in hand: its own numbers or its ordinary weapon's, changed by its magic when that counts
function wielded(e, base, fx, on, live) {
  const own = weaponOf(base || e);
  if (!own) return null;
  const w = { ...own, name: (base || e).name, extra: [] };
  if (!on) return w;
  if (fx.turns) w.type = fx.turns;
  if (fx.finesse && !w.finesse) Object.assign(w, { finesse: true, props: [w.props, 'Finesse'].filter(Boolean).join(', ') });
  if (fx.thrown && !w.props.includes('Thrown')) w.props = [w.props, `Thrown (Range ${fx.thrown})`].filter(Boolean).join(', ');
  return { ...w, crit: fx.crit, extra: [fx.extra, live && fx.live?.extra].filter(Boolean) };
}

/* ---------- on a character ---------- */

// An item of a character with what it does: on: it counts now; ready: a spare Attunement isn't what is missing
export function wornItem(it, get) {
  const e = it.id ? get(it.id) : null;
  const magic = e && !e.mundane;
  const fx = magic ? itemEffects(e, it.kind) : {};
  const suits = magic ? armorBases(e) : [];
  const bases = suits.length || !magic ? suits : weaponBases(e, get);
  const id = bases.length === 1 ? bases[0] : bases.includes(it.base) ? it.base : null;
  const base = id && get(id);
  const attuned = !e?.attunement || !!it.att;
  const on = !!it.eq && attuned;
  const suit = suits.length ? base : e;
  const kinds = magic && itemKinds(e).some((k) => Object.keys(itemEffects(e, k.name)).length) ? itemKinds(e) : [];
  return { ...it, e, fx, bases, baseOf: suits.length ? 'Armor' : 'Weapon', armor: suit && armorOf(suit) ? { ...armorOf(suit), type: suit.item_type } : null,
    weapon: e && !suits.length ? wielded(e, base, fx, on, it.live) : null, kinds, attuned, on, charges: magic ? chargesOf(it, e) : [] };
}

// All worn items together. Two of the same item don't add up.
export function wornEffects(items) {
  const out = { ac: 0, bare: 0, saves: 0, checks: 0, skills: {}, attack: 0, dc: 0, dcOf: {}, set: {}, add: [], base: null, speeds: {}, speedMin: 0, double: false, adv: [] };
  const seen = new Set();
  for (const [i, it] of items.entries()) {
    const k = `${it.id}|${it.kind || ''}`;
    if (!it.on || seen.has(k)) continue;
    seen.add(k);
    const { fx } = it;
    if (!it.armor && it.baseOf !== 'Armor' && fx.ac) out[fx.bare ? 'bare' : 'ac'] += fx.ac; // armor and Shields: with their own Armor Class
    out.saves += fx.saves || 0;
    out.checks += fx.checks || 0;
    out.attack += (fx.hand ? it.bonus : fx.attack) || 0;
    out.dc += fx.dc || 0;
    if (fx.hand && fx.dcOf) out.dcOf[fx.dcOf] = (out.dcOf[fx.dcOf] || 0) + (it.bonus || 0);
    for (const [s, n] of Object.entries(fx.skills || {})) out.skills[s] = (out.skills[s] || 0) + n;
    for (const [a, n] of Object.entries(fx.set || {})) out.set[a] = Math.max(out.set[a] || 0, n);
    for (const [a, x] of Object.entries(fx.add || {})) out.add.push([a, x]);
    if (fx.base && fx.base > (out.base?.ac || 0)) out.base = { ac: fx.base, name: it.e.name };
    const live = it.live ? fx.live || {} : {};
    for (const [k, x] of [...Object.entries(fx.speeds || {}), ...Object.entries(live.speeds || {})]) (out.speeds[k] ||= []).push(x);
    out.speedMin = Math.max(out.speedMin, fx.speedMin || 0);
    out.double ||= !!live.double;
    for (const a of fx.adv || []) out.adv.push({ ...a, name: it.e.name, at: i });
  }
  return out;
}

// What worn items do to a roll: "Cloak of Elvenkind: Advantage". on: as in fx.adv; from: the place of the attack's weapon in the list of items, or null
export const itemNotes = (adv, on, from = null) => adv.filter((a) => a.on === on && (!/^(?:made )?with weapons other than this one/.test(a.when) || (from != null && from !== a.at)))
  .map((a) => `${a.name}: ${a.bad ? 'Disadvantage' : 'Advantage'}${a.when && !/^with weapons other/.test(a.when) ? ` ${a.when}` : ''}`);

/* ---------- charges ---------- */

// [{name, max, regain}]: regain at dawn is dice, a number, 'all' or null; max is dice when it is rolled once ("1d8 + 1 charges").
// name: '' unless there are several (the Eye and the Hand of Vecna)
export function itemCharges(e, kind = '') {
  const kinds = itemKinds(e);
  if (/^Figurine/.test(e.name)) return []; // only one of them has charges
  const parted = kinds.length && kinds.every((k) => !k.note && !k.set) && kinds.some((k) => / and /.test(k.name));
  const blocks = parted ? textOf(e, kind).blocks : blocksOf(e.html);
  const back = (t) => { const r = /\bregains? (all|\d+d\d+(?:\s*\+\s*\d+)?|\d+|its)(?: expended)? charges?\b[^.]*\bdawn\b/i.exec(t)?.[1].toLowerCase() || null; return r === 'its' ? 'all' : r; };
  const pools = blocks.map(plain).flatMap((t) => [...t.matchAll(/(?:\b[Tt]he (\w+) )?\b(?:has|have|starts with|and|1 of its) (\d+d\d+(?:\s*\+\s*\d+)?|\d+|one|two|three) charges?\b/g)]
    .map((m) => ({ name: m[1] ? m[1][0].toUpperCase() + m[1].slice(1) : '', max: /d/.test(m[2]) ? m[2] : wordNum(m[2]), regain: back(t) })));
  if (parted) return pools;
  return pools.length === 1 ? [{ name: '', max: pools[0].max, regain: back(plain(blocks.join(' '))) }] : [];
}
// The same for one item of a character: it.spent (by name when there are several), and it.max once rolled
const chargesOf = (it, e) => itemCharges(e, it.kind).map((c) => {
  const max = typeof c.max === 'number' ? c.max : it.max || null;
  return { name: c.name, max, roll: max ? '' : c.max, regain: c.regain, left: max ? Math.max(0, max - ((c.name ? it.spentOf?.[c.name] : it.spent) || 0)) : 0 };
});
// Sets how many charges are left. it: the character's own item
export function setCharges(it, c, left) {
  const n = c.max - Math.max(0, Math.min(c.max, left));
  if (c.name) it.spentOf = { ...it.spentOf, [c.name]: n }; else it.spent = n;
}

// Dawn: items regain charges. Returns [[name, how many]]. items: the sheet's (wornItem), in the character's order
export function dawn(ch, items, rnd = Math.random) {
  const out = [];
  items.forEach((it, i) => it.charges.forEach((c) => {
    if (!c.max || !c.regain || c.left >= c.max) return;
    const n = Math.min(c.max - c.left, c.regain === 'all' ? c.max : rollDice(c.regain, rnd).total);
    setCharges(ch.items[i], c, c.left + n);
    out.push([c.name ? `${it.e.name}: ${c.name}` : it.e.name, n]);
  }));
  return out;
}
