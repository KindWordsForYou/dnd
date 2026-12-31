import * as R from './rules.js';
import { monsterActions } from './play.js';
import { statsOf, spiritsOf, spiritEntry, limitedUses } from './statblock.js';

// Wild Shape, Polymorph-type spells and companions.
// ch.forms: ids of the Beasts a Druid knows. ch.form: null or {id, by, conc, vanish}. by: key in SHIFTS, none for Wild Shape;
//   conc: ends with the character's own concentration; vanish: its Temporary Hit Points end with it
// ch.pets: [{id, src: entry id, i: index of the stat block in src, kind, lvl: spell level, hp: null = full, name, conds, used: {ability: times}, conc: ends with concentration on src}]

/* ---------- Wild Shape ---------- */

// Boon of Fluid Forms: extra Temporary Hit Points in any form
const hardy = (d) => (d.feats?.some((f) => /increase that number of Temporary Hit Points by 20/.test(R.plain(f.e?.html).replace(/\s+/g, ' ').replace(/Point s/g, 'Points'))) ? 20 : 0);
const crOf = (s) => { const [a, b] = String(s).split('/').map(Number); return b ? a / b : a; };
// Wild Shape limits, or null. ac: minimum Armor Class; temp: Temporary Hit Points; d: the sheet so far
export function shapeRules(d) {
  const f = d.gained.find((x) => x.name === 'Wild Shape');
  if (!f) return null;
  const { level } = f.cls;
  const rows = [...R.plain(f.html.replace(/<\/t[dh]>/g, ' | ')).matchAll(/(\d+)\s*\|\s*(\d+)\s*\|\s*(\d+(?:\/\d+)?)\s*\|\s*(Yes|No)/g)].filter((m) => Number(m[1]) <= level);
  const row = rows.at(-1);
  const out = { level, known: Number(row?.[2]) || 4, cr: row ? crOf(row[3]) : 0.25, fly: row?.[4] === 'Yes', temp: level, ac: 0 };
  const moon = d.gained.find((x) => x.name === 'Circle Forms');
  if (moon) {
    const t = R.plain(moon.html);
    if (/Druid level divided by 3/.test(t)) out.cr = Math.max(1, Math.floor(level / 3));
    if (/three times your Druid level/.test(t)) out.temp = 3 * level;
    if (/13 plus your Wisdom modifier/.test(t)) out.ac = 13 + d.mods.Wisdom;
  }
  const better = d.gained.find((x) => x.name === 'Improved Circle Forms');
  out.tough = !!better; // adds the Wisdom modifier to Constitution saves
  out.radiant = /or Radiant damage/.test(R.plain(better?.html));
  out.extra = /extra (\d+d\d+) Radiant damage/.exec(R.plain(d.gained.find((x) => x.name === 'Lunar Form')?.html))?.[1] || ''; // once per turn
  out.temp += hardy(d);
  return out;
}
export const fitsShape = (rules, e) => e?.type === 'monster' && /Beast/.test(e.creature_type) && !/Swarm/i.test(e.name) && e.cr_num <= rules.cr && (rules.fly || !statsOf(e).speeds.Fly);

/* ---------- Polymorph and similar ---------- */

// cr: highest Challenge Rating, by default the target's own CR or level. mind: keeps Intelligence, Wisdom and Charisma. prof: keeps proficiencies.
// casts: can cast spells. zero: ends at 0 Temporary Hit Points. long: outlasts a Long Rest. again: can switch to another form. self: only on yourself
const BEAST = (e) => /Beast/.test(e.creature_type);
export const SHIFTS = {
  'spell/polymorph': { name: 'Polymorph', fits: BEAST, zero: true },
  'spell/mass-polymorph': { name: 'Mass Polymorph', fits: BEAST, cr: 0, zero: true },
  'spell/animal-shapes': { name: 'Animal Shapes', fits: (e) => BEAST(e) && !/Huge|Gargantuan/.test(e.size), cr: 4, mind: true, long: true, again: true },
  'spell/shapechange': { name: 'Shapechange', self: true, fits: (e) => !/Construct|Undead/.test(e.creature_type), mind: true, prof: true, casts: true, again: true },
  'spell/true-polymorph': { name: 'True Polymorph', fits: () => true, long: true },
  'feat/boon-of-fluid-forms': { name: 'Boon of Fluid Forms', self: true, fits: (e) => /Beast|Humanoid|Monstrosity/.test(e.creature_type), cr: 10, mind: true, prof: true, casts: true, zero: true },
};
export const fitsShift = (by, e, cr) => e?.type === 'monster' && !/Swarm/i.test(e.name) && e.cr_num <= (SHIFTS[by].cr ?? cr) && SHIFTS[by].fits(e);
// Puts ch into form e, without saving. by: key in SHIFTS, none for Wild Shape
export function shiftInto(ch, d, e, by = '') {
  const s = SHIFTS[by];
  const own = d.own || d;
  const old = ch.form;
  if (old && old.by === by && s?.again) { ch.form = { ...old, id: e.id }; return; } // only the first form gives Temporary Hit Points
  if (old) endForm(ch);
  const temp = s ? e.hp + hardy(own) : own.shape?.temp || 0;
  const more = temp > (ch.hp.temp || 0);
  if (more) ch.hp.temp = temp;
  ch.form = { id: e.id, ...(s ? { by, conc: ch.conc?.id === by, vanish: more } : {}) };
}
export function endForm(ch) {
  if (ch.form?.vanish) ch.hp.temp = 0;
  ch.form = null;
}

// Why the spell can't be cast in this form, or ''. own: its entry in derive().ownSpells
export function castBlock(ch, d, e, own = null) {
  if (!d.form) return '';
  const s = SHIFTS[ch.form.by];
  if (s) return s.casts ? '' : `You can't cast spells under ${s.name}.`;
  const src = own && d.gained.find((f) => f.name === own.feat);
  if (src && /cast the spells from this feature while you[’']re in a Wild Shape form/.test(R.plain(src.html))) return '';
  if (!d.gained.some((f) => f.name === 'Beast Spells')) return 'You can\'t cast this in Wild Shape.';
  return /\d ?\+? ?[CSGP]P\b|consume/.test(e.components) ? 'You can\'t cast this in Wild Shape: its material has a cost or is used up.' : '';
}

// The sheet in a form. Hit Points, mental scores and proficiencies stay; saves and skills use the higher bonus.
// by: key in SHIFTS. Forms that replace proficiencies are handled by replaced()
export function inForm(d, e, rules, by = '') {
  if (SHIFTS[by] && !SHIFTS[by].prof) return replaced(d, e, SHIFTS[by].mind);
  if (by) rules = null; // Circle of the Moon only improves Wild Shape
  const st = statsOf(e);
  const BODY = ['Strength', 'Dexterity', 'Constitution'];
  const scores = { ...d.scores, ...Object.fromEntries(BODY.map((a) => [a, st.scores[a]])) };
  const mods = Object.fromEntries(R.ABILITIES.map((a) => [a, R.mod(scores[a])]));
  const up = (a) => mods[a] - d.mods[a];
  const tough = rules?.tough ? Math.max(0, d.mods.Wisdom) : 0;
  const saves = Object.fromEntries(R.ABILITIES.map((a) => [a, { ...d.saves[a], bonus: Math.max(d.saves[a].bonus + up(a), (st.saves[a] ?? -99) - d.exh) + (a === 'Constitution' ? tough : 0) }]));
  const skills = Object.fromEntries(Object.entries(d.skills).map(([s, k]) => [s, { ...k, bonus: Math.max(k.bonus + up(k.ability), (st.skills[s] ?? -99) - d.exh) }]));
  const slower = d.exh * 2.5; // 5 ft per Exhaustion level
  return { ...d, scores, mods, saves, skills, form: e, own: d, checks: Object.fromEntries(R.ABILITIES.map((a) => [a, d.checks[a] + up(a)])),
    ac: Math.max(e.ac, rules?.ac || 0), acNote: e.name, init: d.init + up('Dexterity'), speed: Math.max(0, st.speed - slower),
    speeds: Object.fromEntries(Object.entries(st.speeds).map(([k, x]) => [k, { ...x, ft: Math.max(0, x.ft - slower) }])), passive: d.passive + skills.Perception.bonus - d.skills.Perception.bonus, attacks: [] };
}

function replaced(d, e, mind) {
  const st = statsOf(e);
  const MIND = ['Intelligence', 'Wisdom', 'Charisma'];
  const scores = { ...st.scores, ...(mind ? Object.fromEntries(MIND.map((a) => [a, d.scores[a]])) : {}) };
  const mods = Object.fromEntries(R.ABILITIES.map((a) => [a, R.mod(scores[a])]));
  const by = (a) => mods[a] - R.mod(st.scores[a]); // change from the stat block when the mind is kept
  const slower = d.exh * 2.5;
  const skills = Object.fromEntries(Object.entries(d.skills).map(([s, k]) => [s, { ...k, prof: st.skills[s] == null ? 0 : 1, src: st.skills[s] == null ? '' : e.name, bonus: (st.skills[s] ?? R.mod(st.scores[k.ability])) + by(k.ability) - d.exh }]));
  return { ...d, scores, mods, skills, form: e, own: d, pb: st.pb, checks: Object.fromEntries(R.ABILITIES.map((a) => [a, mods[a] - d.exh])),
    saves: Object.fromEntries(R.ABILITIES.map((a) => [a, { ...d.saves[a], prof: (st.saves[a] ?? 0) > R.mod(st.scores[a]), bonus: (st.saves[a] ?? R.mod(st.scores[a])) + by(a) - d.exh }])),
    ac: e.ac, acNote: e.name, init: (e.init ?? mods.Dexterity) - d.exh, speed: Math.max(0, st.speed - slower),
    speeds: Object.fromEntries(Object.entries(st.speeds).map(([k, x]) => [k, { ...x, ft: Math.max(0, x.ft - slower) }])), passive: st.passive + by('Wisdom') - d.exh, attacks: [] };
}

/* ---------- companions ---------- */

// Numbers the summoner adds to a stat block. src: the spell or subclass
export function summonerFor(d, src, lvl) {
  const cls = src.type === 'subclass' ? d.classes.find((c) => c.sub?.id === src.id) : null;
  const own = d.ownSpells.find((s) => s.id === src.id && s.ability);
  const casts = d.casting.filter((c) => c.ability);
  const c = cls ? casts.find((x) => x.name === cls.name) : casts.find((x) => x.lists.some((l) => src.classes?.includes(l))) || own || casts[0];
  const a = c?.ability || 'Wisdom';
  return { level: Math.max(lvl || 0, src.level || 0), atk: c?.attack ?? d.pb + d.mods[a], dc: c?.dc ?? 8 + d.pb + d.mods[a], spellMod: d.mods[a], mods: d.mods, classLevel: cls?.level || d.total };
}
// [{...pet, e: monster-like entry, hp, max, down}]. Without its source entry, a companion keeps only its name
export function petsOf(ch, d, get) {
  return (ch.pets || []).map((p) => {
    const src = get(p.src);
    const e = !src ? null : src.type === 'monster' ? src : spiritEntry(src, p.i || 0, p.kind, summonerFor(d.own || d, src, p.lvl));
    const max = e?.hp || 1;
    const hp = Math.max(0, Math.min(max, p.hp ?? max));
    const solo = src?.type === 'monster' || /rolls its own Initiative/.test(R.plain(src?.html)); // familiars; others act right after their summoner
    return { ...p, e, solo, name: p.name || e?.name || 'Creature', max, hp, conds: p.conds || [], acts: e ? monsterActions(e.html) : [], uses: e ? limitedUses(e.html) : [] };
  });
}
// Creatures this character can summon: [{src, i, name, kinds}]
export function summonsFor(ch, d, get) {
  const ids = [...d.ownSpells.map((s) => s.id), ...ch.spells.map((s) => s.id), ...d.classes.map((c) => c.sub?.id)].filter(Boolean);
  return [...new Set(ids)].map(get).filter(Boolean).flatMap((src) => spiritsOf(src).map((b, i) => ({ src, i, name: b.name, kinds: b.kinds })));
}
// A new casting replaces its last creatures. New concentration ends the others
export const makeRoom = (ch, src) => { ch.pets = (ch.pets || []).filter((p) => p.src !== src.id && !(src.concentration && p.conc)); };
let made = 0;
export function addPet(ch, src, { i = 0, kind = '', lvl = 0, name = '' } = {}) {
  const pet = { id: `${Date.now().toString(36)}${(made++).toString(36)}`, src: src.id, i, kind, lvl, name, hp: null, conds: [], used: {}, conc: !!src.concentration && ch.conc?.id === src.id };
  ch.pets = [...(ch.pets || []), pet];
  return pet;
}
export function hurtPet(ch, pet, by) { // by: Hit Points gained or lost; pet: from petsOf
  const own = ch.pets.find((p) => p.id === pet.id);
  if (own) own.hp = Math.max(0, Math.min(pet.max, pet.hp + by));
}
// Runs on every save and ends forms and summons that are over
const HELPLESS = ['Incapacitated', 'Paralyzed', 'Petrified', 'Stunned', 'Unconscious'];
export function formOver(ch) {
  const s = ch.form && SHIFTS[ch.form.by];
  if (s) return (s.zero && !(ch.hp?.temp > 0)) || (!!ch.form.conc && ch.conc?.id !== ch.form.by);
  return !!ch.form && (ch.hp?.cur === 0 || !!ch.conds?.some((c) => HELPLESS.includes(c)));
}
export function settleForms(ch) {
  if (formOver(ch)) endForm(ch);
  if (ch.pets?.some((p) => p.conc && ch.conc?.id !== p.src)) ch.pets = ch.pets.filter((p) => !p.conc || ch.conc?.id === p.src);
  return ch;
}
