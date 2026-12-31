// Game mechanics for the character builder (SRD 5.2.1 / 2024 rules), and parsers that read class, background,
// species and feat details from the sanitized wiki HTML. Plain string work, no DOM, so node tests can run it.

export const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
export const ABBR = { Strength: 'STR', Dexterity: 'DEX', Constitution: 'CON', Intelligence: 'INT', Wisdom: 'WIS', Charisma: 'CHA' };
export const SKILLS = {
  Acrobatics: 'Dexterity', 'Animal Handling': 'Wisdom', Arcana: 'Intelligence', Athletics: 'Strength', Deception: 'Charisma',
  History: 'Intelligence', Insight: 'Wisdom', Intimidation: 'Charisma', Investigation: 'Intelligence', Medicine: 'Wisdom',
  Nature: 'Intelligence', Perception: 'Wisdom', Performance: 'Charisma', Persuasion: 'Charisma', Religion: 'Intelligence',
  'Sleight of Hand': 'Dexterity', Stealth: 'Dexterity', Survival: 'Wisdom',
};
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
export const POINT_BUDGET = 27;

// The rules' suggested standard array per class, in ABILITIES order.
export const SUGGESTED_ARRAY = {
  Barbarian: [15, 13, 14, 10, 12, 8], Bard: [8, 14, 12, 13, 10, 15], Cleric: [14, 8, 13, 10, 15, 12], Druid: [8, 12, 14, 13, 15, 10],
  Fighter: [15, 14, 13, 8, 10, 12], Monk: [12, 15, 13, 10, 14, 8], Paladin: [15, 10, 13, 8, 12, 14], Ranger: [12, 15, 13, 8, 14, 10],
  Rogue: [12, 15, 13, 14, 10, 8], Sorcerer: [10, 13, 14, 8, 12, 15], Warlock: [8, 14, 13, 12, 10, 15], Wizard: [8, 12, 13, 15, 14, 10],
};

export const mod = (score) => Math.floor((score - 10) / 2);
export const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);
export const profBonus = (level) => 2 + Math.floor((Math.max(1, level) - 1) / 4);
export const average = (die) => die / 2 + 1; // fixed Hit Points per level instead of rolling
// points spent on base scores, or null when a score is outside point buy's 8-15
export function pointBuy(scores) {
  const costs = ABILITIES.map((a) => POINT_COST[scores[a]]);
  return costs.some((c) => c === undefined) ? null : costs.reduce((t, c) => t + c, 0);
}

// Spell slots per slot level (1-9) for a full caster of each level; multiclass casters use it by combined caster level.
const FULL = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1]];
const pad9 = (a) => Array.from({ length: 9 }, (_, i) => a[i] || 0);
export const slotsFor = (casterLevel) => pad9(casterLevel >= 1 ? FULL[Math.min(20, casterLevel) - 1] : []);
// Warlock Pact Magic: [slots, slot level] per Warlock level
const PACT = [[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5],
  [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];
export const pactFor = (level) => (level >= 1 ? { n: PACT[Math.min(20, level) - 1][0], lvl: PACT[Math.min(20, level) - 1][1] } : null);

// Tool proficiencies: name -> kind, as the item list names them.
export const TOOLS = Object.fromEntries([
  ["Artisan's Tools", ["Alchemist's Supplies", "Brewer's Supplies", "Calligrapher's Supplies", "Carpenter's Tools", "Cartographer's Tools", "Cobbler's Tools",
    "Cook's Utensils", "Glassblower's Tools", "Jeweler's Tools", "Leatherworker's Tools", "Mason's Tools", "Painter's Supplies", "Potter's Tools", "Smith's Tools",
    "Tinker's Tools", "Weaver's Tools", "Woodcarver's Tools"]],
  ['Other tools', ['Disguise Kit', 'Forgery Kit', 'Herbalism Kit', "Navigator's Tools", "Poisoner's Kit", "Thieves' Tools"]],
  ['Gaming Sets', ['Dice', 'Dragonchess', 'Playing Cards', 'Three-dragon Ante']],
  ['Musical Instruments', ['Bagpipes', 'Drum', 'Dulcimer', 'Flute', 'Horn', 'Lute', 'Lyre', 'Pan Flute', 'Shawm', 'Viol']],
].flatMap(([kind, names]) => names.map((n) => [n, kind])));

// Every character knows Common and two standard languages; features can teach any language of both tables.
export const LANGUAGES = {
  standard: ['Common Sign Language', 'Draconic', 'Dwarvish', 'Elvish', 'Giant', 'Gnomish', 'Goblin', 'Halfling', 'Orc'],
  rare: ['Abyssal', 'Celestial', 'Deep Speech', 'Druidic', 'Infernal', 'Primordial', 'Sylvan', "Thieves' Cant", 'Undercommon'],
};
const ALL_LANGUAGES = [...LANGUAGES.standard, ...LANGUAGES.rare];
export const DAMAGE_TYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'];

/* ---------- HTML helpers ---------- */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function plain(html) {
  return String(html ?? '').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => (k[0] === '#'
      ? String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : ENT[k] ?? m))
    .replace(/[\s\u00a0]+/g, ' ').replace(/ ([,.;:)])/g, '$1').replace(/\( /g, '(').trim();
}

// Every table as rows of plain cell text.
export function tables(html) {
  return [...String(html ?? '').matchAll(/<table[^>]*>([\s\S]*?)<\/table>/g)].map(([, t]) =>
    [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, r]) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => plain(c))));
}

// Split at headings: [{depth, title, html}], each running to the next heading of the same or a higher rank.
export function sections(html) {
  const s = String(html ?? '');
  const heads = [...s.matchAll(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g)]
    .map((m) => ({ depth: Number(m[1]), title: plain(m[2]), start: m.index, body: m.index + m[0].length }));
  return heads.map((h, i) => {
    const next = heads.slice(i + 1).find((n) => n.depth <= h.depth);
    return { depth: h.depth, title: h.title, html: s.slice(h.body, next ? next.start : s.length).trim() };
  });
}

// "Level 3: Improved Critical" -> "improved-critical"; "Extra Attack (2)" -> "extra-attack"
export const featureKey = (s) => s.replace(/^Level \d+:\s*/i, '').replace(/\s*\(.*?\)\s*$/, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// "Level 1: Second Wind" sections of a class or subclass page: [{level, name, key, html}]
export function levelFeatures(html) {
  return sections(html).map((s) => ({ ...s, m: /^Level (\d+):\s*(.+)$/.exec(s.title) })).filter((s) => s.m)
    .map((s) => ({ level: Number(s.m[1]), name: s.m[2].trim(), key: featureKey(s.m[2]), html: s.html }));
}

const ABIL_RE = new RegExp(ABILITIES.join('|'), 'g');
export const abilitiesIn = (text) => [...new Set(String(text ?? '').match(ABIL_RE) || [])];
export function skillsIn(text) {
  const t = String(text ?? '');
  return Object.keys(SKILLS).filter((k) => new RegExp(`\\b${k}\\b`).test(t));
}

// "Label: value" lines of background and species pages: label -> value html. The wiki writes them as
// <strong>Label:</strong>, <strong>Label</strong>: or plain Label:, one per <br> or <p>.
export function fields(html) {
  const out = {};
  for (const part of String(html ?? '').split(/<br\s*\/?>|<\/p>/)) {
    const line = part.replace(/^[\s\S]*<p>/, ''); // drop a heading in front of the paragraph
    const m = /^\s*(?:<p>)?\s*(?:<strong>)?\s*([A-Z][A-Za-z' ]{1,40}?)\s*(?::\s*<\/strong>|<\/strong>\s*:|:)\s*([\s\S]*)$/.exec(line);
    if (m && !(m[1] in out)) out[m[1]] = m[2].trim();
  }
  return out;
}

/* ---------- proficiencies granted by feature text ---------- */

const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
export const wordNum = (w) => NUM[String(w).toLowerCase()] || Number(w) || 1;

export const straight = (s) => s.replace(/[‘’]/g, "'"); // the wiki writes both Thieves' Tools and Thieves’ Tools
export const sentences = (text) => straight(text).split(/(?<=\.:?)\s+/);
// names found in text, longest first so "Pan Flute" is not also a "Flute"; in the order of the list
function namesIn(text, names) {
  let t = straight(text);
  const hit = new Set();
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`\\b${n}(?![a-z])`, 'gi');
    if (re.test(t)) { hit.add(n); t = t.replace(re, ' '); }
  }
  return names.filter((n) => hit.has(n));
}
export const toolsIn = (text) => namesIn(text, Object.keys(TOOLS));
const toolsOf = (kinds) => Object.keys(TOOLS).filter((t) => kinds.test(TOOLS[t]));

// Tools named by a clause ("Thieves' Tools, Tinker's Tools, and one type of Artisan's Tools of your choice") as grants.
export function toolGrants(text, html = '') {
  const t = straight(text);
  const out = [];
  const fixed = toolsIn(t);
  if (fixed.length) out.push({ kind: 'tool', n: fixed.length, from: fixed, fixed: true });
  if (!/\bchoose\b|\bchoice\b/i.test(t)) return out;
  const re = /\b(\d+|one|two|three|an?)(?: (?:different|other|additional))?(?: (?:type|kind)s? of)? (Artisan's Tools(?: or (?:one )?(?:Musical )?Instruments?)?|Musical Instruments?|Gaming Sets?|tools?\b)/gi;
  for (const m of t.matchAll(re)) {
    const kinds = [/Artisan/i, /Instrument/i, /Gaming/i].filter((k) => k.test(m[2]));
    const table = /from the ([\w ]+?) table/i.test(t) ? toolsIn(tables(html).flat().map((r) => r[0]).join('; ')) : [];
    out.push({ kind: 'tool', n: wordNum(m[1]), from: table.length ? table : kinds.length ? toolsOf(new RegExp(kinds.map((k) => k.source).join('|'))) : null });
  }
  return out;
}

const FALLBACK = /^If you already (?:have (?:one of )?th(?:is|ese)(?: \w+)? proficienc|know )/i;
// Armor training and weapon proficiency a feature gives for good: {armor, weapons} as text
export function trainingIn(html) {
  const out = { armor: '', weapons: '' };
  for (const s of sentences(plain(html))) {
    if (!/\bgain\b/i.test(s) || /^(?:While|When|Whenever|If|As a)\b/.test(s)) continue;
    out.weapons ||= /proficiency with ((?:all )?(?:(?:Simple|Martial|Melee|Ranged)(?: and | )?)+weapons(?: that [\w' -]+? propert(?:y|ies))?)/.exec(s)?.[1] || '';
    out.armor ||= /training with ((?:(?:Light|Medium|Heavy)(?:, and |, | and | )?)+armor(?: and Shields)?|Shields)/i.exec(s)?.[1] || '';
  }
  return out;
}

// What a feature, trait or feat makes you proficient in: {skills: [grant], more: [grant], saves: [ability]}
// grant: {kind, n, from: [names] or null for any, cls: also the class's own skill list, tools: a tool may be picked instead, fixed: no choice,
//   alt: {from, cls} what you pick from instead of anything in a fixed grant that you already have}
// kind in skills: 'prof' | 'exp' (Expertise in a skill you have) | 'both' (proficiency and Expertise) | 'up' (Expertise if you already have it) | 'tool'
// more: 'tool' and 'lang' (language) grants, and 'save' for a saving throw with an alternative
export function proficiencyGrants(html) {
  const skills = [];
  const more = [];
  const saves = new Set();
  let chosen = null; // "Choose one of the following skills: ..." waits for the sentence that says what you get
  let before = ''; // the sentence before, for "a Gaming Set (playing cards). You have proficiency with this Gaming Set"
  let last = null; // the latest fixed grant, for "If you already have this proficiency, ..."
  for (const s of sentences(plain(html))) {
    const prev = before;
    before = s;
    if (FALLBACK.test(s)) {
      const alt = /Artisan's Tools/.test(s) ? ['tool', { from: toolsOf(/Artisan/) }] : /\blanguage\b/i.test(s) ? ['lang', { from: null }]
        : /saving throw/i.test(s) ? ['save', { from: abilitiesIn(s).length ? abilitiesIn(s) : null }] : /\bskill\b/i.test(s) ? ['prof', { from: null, cls: /skills available to/i.test(s) }] : [];
      if (last && last.kind === alt[0]) {
        last.alt = alt[1];
        if (last.kind === 'save') { more.push(last); last.from.forEach((a) => saves.delete(a)); }
      }
      continue;
    }
    if (!/^(?:When|Whenever|If|As|While|At)\b/.test(s)) {
      const lang = /\byou (?:also )?(?:know|learn) (.*)/i.exec(s);
      if (lang) {
        const known = ALL_LANGUAGES.find((l) => lang[1].startsWith(l));
        const n = /\b(one|two|three)(?: (?:additional|other|more))? languages?\b/i.exec(lang[1]);
        if (known) more.push(last = { kind: 'lang', n: 1, from: [known], fixed: true });
        if (n) more.push({ kind: 'lang', n: wordNum(n[1]), from: null });
      }
      const both = /skills? or (?:with )?(?:one )?tools?|one skill proficiency and one tool/i.test(s);
      if (!both && /\b(?:gain|have)\b.*\bproficiency with\b/i.test(s)) {
        const clause = /with (?:them|this [\w ]+)\b/i.test(s) ? `${prev} ${s}` : s;
        const got = toolGrants(clause, html);
        more.push(...got);
        last = got.find((g) => g.fixed) || last;
      }
    }
    if (chosen && /^If you lack proficiency.*Expertise in it/i.test(s)) { skills.push({ kind: 'up', ...chosen }); chosen = null; continue; }
    // later levels ("At Rogue Level 6, ..." repeats in the class table), fallbacks, and benefits that change every rest
    if (/^At [\w ]*level \d+|^If |^Whenever |until you finish|recommended/i.test(s)) continue;
    const named = skillsIn(s);
    const list = named.length ? named : null;
    const exp = /Expertise(?: \([^)]*\))? (?:in|with) (.+)/.exec(s);
    if (exp) {
      const n = /^(\w+) (?:more )?of your skill proficiencies/i.exec(exp[1]);
      const last = skills.at(-1);
      if (n) skills.push({ kind: 'exp', n: wordNum(n[1]), from: null });
      else if (chosen) { skills.push({ kind: 'exp', ...chosen }); chosen = null; }
      else if (/^(?:that|those|the chosen)/i.test(exp[1])) {
        if (last?.fixed) skills.push({ kind: 'exp', n: last.n, from: last.from, fixed: true });
        else if (last) last.kind = 'both';
      } else if (skillsIn(exp[1]).length) skills.push({ kind: 'exp', n: skillsIn(exp[1]).length, from: skillsIn(exp[1]), fixed: true });
      continue;
    }
    const ch = /\bchoose (one|two|three)(?: of (?:the following|your))? (?:skills?\b|skill proficiencies)/i.exec(s);
    if (ch) { chosen = { n: wordNum(ch[1]), from: list }; continue; }
    if (!/\byou\b.*\b(?:gain|have)\b|^gain\b|\bgrant you\b/i.test(s)) continue;
    const save = /proficiency in ([\w, ]+?) saving throws/i.exec(s);
    if (save) {
      const got = /^all\b/i.test(save[1]) ? ABILITIES : abilitiesIn(save[1]);
      got.forEach((a) => saves.add(a));
      last = { kind: 'save', n: got.length, from: got, fixed: true };
      continue;
    }
    if (/one skill proficiency and one tool proficiency/i.test(s)) { skills.push({ kind: 'prof', n: 1, from: null }, { kind: 'tool', n: 1, from: null }); continue; }
    if (!/proficiency in\b.*\bskills?\b|proficiency with \w+ skills?\b|\bin (?:one|two|three) of the following skills\b/i.test(s)) continue;
    if (/proficiency in all skills/i.test(s)) { skills.push({ kind: 'prof', n: Object.keys(SKILLS).length, from: Object.keys(SKILLS), fixed: true }); continue; }
    if (chosen) { skills.push({ kind: 'prof', ...chosen }); chosen = null; continue; }
    if (/skill,? or if you already have it/i.test(s) && list) { skills.push(last = { kind: 'prof', n: list.length, from: list, fixed: true, alt: { from: null, cls: /skills available to/i.test(s) } }); continue; }
    const pick = /\b(one|two|three|another)(?: of (?:the following|these))? skills?\b/i.exec(s);
    if (pick) {
      skills.push({ kind: 'prof', n: wordNum(pick[1]), from: list, cls: /skill list|skills available to/i.test(s), tools: /skills? or (?:with )?(?:one )?tools?/i.test(s) });
    } else if (list && /\bor\b.*\bskills?\b/.test(s)) skills.push({ kind: 'prof', n: 1, from: list });
    else if (list) skills.push(last = { kind: 'prof', n: list.length, from: list, fixed: true });
  }
  return { skills, more, saves: [...saves] };
}

/* ---------- "choose one of these" in feature text ---------- */

const LEAD = /<(p|li)>\s*<strong>([\s\S]*?)<\/strong>\s*(?:<br\s*\/?>)?([\s\S]*?)<\/\1>/g; // "<p><strong>Protector.</strong> text</p>"
export const leads = (html) => [...String(html ?? '').matchAll(LEAD)].map((m) => ({ name: straight(plain(m[2])).replace(/\.$/, ''), html: `<p>${m[3].replace(/^\s*\./, '').trim()}</p>` }));

// table rows with their cell html: {head: [text], rows: [[html]]}
export function rowsOf(t) {
  const rows = [...t.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map(([, r]) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, c]) => c.trim()));
  return { head: (rows[0] || []).map(plain), rows: rows.slice(1).filter((r) => r.length === rows[0].length) };
}
// The first table after its title, wherever that stands on the page
function tableNamed(html, title) {
  const s = String(html ?? '');
  for (let i = s.indexOf(title); i >= 0; i = s.indexOf(title, i + 1)) {
    const t = /^[^<]*(?:<\/[^>]+>|<br\s*\/?>|\s)+(<table[\s\S]*?<\/table>)/.exec(s.slice(i + title.length));
    if (t) return rowsOf(t[1]);
  }
  return null;
}

// Choices a feature, trait or feat asks for once: [{id, what, n, options: [{name, html?, ability?}]}]
// what: the word for a short pick (null when the options are the feature itself). page: the whole entry, for its tables.
// Choices made each time the feature is used ("When you do so, choose ...") are not among them.
export function featureChoices(html, page = html) {
  const out = [];
  const add = (id, what, options, n = 1) => { if (options.length > 1 && !out.some((x) => x.id === id)) out.push({ id, what, n, options: options.map((o) => (typeof o === 'string' ? { name: o } : o)) }); };
  const text = plain(html);
  const passing = /^(?:When|Whenever|While)\b|each of your turns, you can change/.test(text); // a type picked in play, not once
  for (const s of sentences(text)) {
    const ab = /((?:(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?:, or | or |, )?){2,}) (?:is your spellcasting ability\b[^(]*|modifier )\(cho(?:ose|sen)/.exec(s);
    if (ab) add('ability', /modifier/.test(ab[0]) ? 'ability' : 'spellcasting ability', abilitiesIn(ab[1]));
    const types = namesIn(s, DAMAGE_TYPES);
    const dmg = /^choose (one) of (?:the following damage |those |these )types|^When you gain this feat, choose|Resistance to (one|two) of the following damage types|\(choose when you (?:select|gain) this feat\)/i.exec(s);
    if (dmg && types.length > 1 && !passing) add('damage', 'damage type', types, wordNum(dmg[1] || dmg[2] || 'one'));
    const named = /^Choose one of the [A-Z][\w ]*: ([A-Z][^.]*)\.$/.exec(s);
    if (named) { // with the rest of its row, when a table explains them
      const t = rowsOf(/<table[\s\S]*?<\/table>/.exec(html)?.[0] || '');
      add('named', null, named[1].split(/, or |, | or /).map((name) => { const r = t.rows.find((x) => plain(x[0]) === name); return r ? { name, html: r.slice(1).map((c, i) => `<p><strong>${t.head[i + 1]}:</strong> ${c}</p>`).join('') } : { name }; }));
    }
    const domain = /^Select one of the following Cleric domains: ([^.]+)\./.exec(s);
    if (domain) add('domain', 'Cleric domain', domain[1].split(/, or |, | or /));
    // parts of the feature under headings of their own: "Arid Land", "Dreadnaught."
    if (/choose one type of land:|choose one of the following armor models:/.test(s)) add('pick', null, sections(html).map((x) => ({ name: x.title.replace(/\.$/, ''), html: x.html })));
    const table = /^Choose (?:a|the) (?:lineage|legacy|ancestry|kind of dragon) from the ([\w' ]+?) table/i.exec(s);
    if (table) {
      const t = tableNamed(page, table[1]) || tableNamed(String(page).replace(/’/g, "'"), table[1]);
      add('pick', null, (t?.rows || []).map(([name, ...rest]) => ({ name: straight(plain(name)), html: rest.map((c, i) => `<p><strong>${t.head[i + 1]}:</strong> ${c}</p>`).join('') })));
    }
    if (/other column of your choice|column matching the rune/i.test(s)) {
      const t = rowsOf(/<table[\s\S]*?<\/table>/.exec(html)?.[0] || '');
      add('column', null, t.head.map((h, i) => ({ name: /^Spells \((?!All)(.+)\)$/.exec(h)?.[1], html: t.rows.map((r) => `<p><strong>${t.head[0]} ${plain(r[0])}:</strong> ${r[i]}</p>`).join('') })).filter((o) => o.name));
    }
    if (/\b(?:gain|to|choose) one of the following (?:[\w-]+ )*?(?:options|benefits|roles)\b/i.test(s) && !/^(?:When|Whenever|Immediately|While|If|As a|Each|For)\b/.test(s)) add('pick', null, leads(html));
  }
  return out;
}

// "Instead of choosing one of those feats, you can choose the option below": the options (Blessed Warrior, Druidic Warrior)
export const styleOptions = (html) => (/Fighting Style feat/i.test(plain(html)) && /options? below/i.test(plain(html)) ? leads(html) : []);

// Numbers an option changes: a new Speed, extra cantrips ({n, list}), a bonus to Intelligence checks with two skills
export function optionEffects(html) {
  const t = plain(html);
  const can = /You know (one) extra cantrip from the (\w+) spell list|You learn (two) (\w+) cantrips of your choice/.exec(t);
  const chk = /bonus to your Intelligence \((\w+) or (\w+)\) checks/.exec(t);
  return { speed: Number(/Your Speed increases to (\d+) feet/.exec(t)?.[1]) || 0,
    cantrips: can ? { n: wordNum(can[1] || can[3]), list: can[2] || can[4] } : null, checks: chk ? [chk[1], chk[2]] : [] };
}

// Lists a class or subclass feature draws from, growing with the class level: maneuvers, Arcane Shot options, magic item plans.
// [{id, label, fkey, level, options: [{name, html, level}], known: (class level) => number}]
export function optionLists(features, page, rows) {
  const out = [];
  for (const f of features) {
    const t = straight(plain(f.html));
    const m = /You learn (\w+) ([\w ]+?) of your choice from the .([A-Z][\w ]+?). section/.exec(t);
    if (m) {
      const more = /You learn (?:(an|\w+) )?additional [\w ]+? of your choice when you reach \w+ levels ([\d, and]+)/.exec(t);
      const at = (more?.[2].match(/\d+/g) || []).map(Number);
      const each = more ? wordNum(more[1]) : 0;
      const sec = sections(page).find((s) => s.title === m[3]);
      if (sec) out.push({ id: featureKey(m[3]), label: m[3], fkey: f.key, level: f.level, options: leads(sec.html), known: (lv) => (lv < f.level ? 0 : wordNum(m[1]) + each * at.filter((x) => x <= lv).length) });
    }
    if (/Plans Known column/.test(t)) {
      const options = sections(page).flatMap((s) => { const lv = /^Magic Item Plans .*Level (\d+)/.exec(s.title); return lv ? tables(s.html).flatMap((r) => r.slice(1)).map((r) => ({ name: r[0].replace(/ \(you can learn.*$/, ''), html: `<p>${r[0]}</p>${r[1] ? `<p>Attunement: ${r[1]}</p>` : ''}`, level: Number(lv[1]) })) : []; });
      out.push({ id: 'plans', label: 'Magic item plans', fkey: f.key, level: f.level, options: options.filter((o, i) => options.findIndex((x) => x.name === o.name) === i), known: (lv) => parseInt(rows[lv]?.['Plans Known'], 10) || 0 });
    }
  }
  return out;
}

/* ---------- starting equipment ---------- */

const ANY_TOOL = /^(?:Artisan's Tools|Musical Instrument|Gaming Set)\b/i;
// "Choose A or B: (A) Spear, 20 Bolts, Gaming Set (same as above), Oil (3 flasks), 12 GP; or (B) 50 GP" ->
// [{id, text, gp, items: [{name, qty, note, tools: names to choose from or null, same: must be the tool of the proficiency}]}]
export function startingEquipment(text) {
  return [...straight(plain(text)).matchAll(/\(([A-Z])\)\s*([\s\S]*?)(?=[;,]?\s*(?:or\s+)?\([A-Z]\)|$)/g)].map(([, id, body]) => {
    const o = { id, text: body.replace(/[;.\s]+$/, ''), gp: 0, items: [] };
    for (const part of o.text.split(/,(?![^(]*\))\s*(?:and\s+)?|\s+and\s+(?=\d+ GP)/)) { // commas outside parentheses
      const gp = /^(\d+) GP\b/.exec(part);
      if (gp) { o.gp += Number(gp[1]); continue; }
      const [, n, name, inner = ''] = /^(?:(\d+)\s+)?(.+?)\s*(?:\((.+)\))?$/.exec(part) || [];
      if (!name) continue;
      if (ANY_TOOL.test(name)) {
        const kinds = [/Artisan/i, /Instrument/i, /Gaming/i].filter((k) => k.test(name));
        o.items.push({ name: name.replace(/ (?:of your choice|chosen for)\b.*$/i, ''), qty: Number(n) || 1, note: '', tools: toolsOf(new RegExp(kinds.map((k) => k.source).join('|'))), same: /\babove\b/i.test(part) });
        continue;
      }
      const amount = /^(\d+) (?:sheets?|flasks?|days)\b[^;]*;?\s*/i.exec(inner); // Parchment (10 sheets), Rations (3 days' worth)
      o.items.push({ name, qty: Number(n || amount?.[1]) || 1, note: amount ? inner.slice(amount[0].length) : inner, tools: null, same: false });
    }
    return o;
  });
}

// Equipment text and item list write names differently: "2 Pouches" ~ Pouch, "Fine Clothes" ~ "Clothes, Fine"
const itemKey = (s) => straight(s).toLowerCase().replace(/^(.+), (.+)$/, '$2 $1').replace(/(ch|sh)es\b/g, '$1').replace(/s\b/g, '');
export const findItem = (name, items) => { const k = itemKey(name); return items.find((e) => e.mundane && itemKey(e.name) === k) || null; };

/* ---------- classes ---------- */

const LEVEL_COL = /^(?:[\w ]+ )?Level$/; // "Level", "Fighter Level"
const SLOT_COL = /^([1-9])(?:st|nd|rd|th)?$/;

// Every table with a Level column merged into level -> {column: value}
export function levelTable(html) {
  const rows = {};
  for (const t of tables(html)) {
    const hi = t.findIndex((r) => r.some((c) => LEVEL_COL.test(c)));
    if (hi < 0) continue;
    const head = t[hi];
    const li = head.findIndex((c) => LEVEL_COL.test(c));
    for (const r of t.slice(hi + 1)) {
      const lv = parseInt(r[li], 10);
      if (!(lv >= 1 && lv <= 20) || r.length !== head.length) continue;
      const o = (rows[lv] ||= {});
      head.forEach((h, i) => { if (i !== li && !(h in o)) o[h] = r[i]; });
    }
  }
  return rows;
}

export const slotRow = (row) => {
  const out = Array(9).fill(0);
  for (const [k, v] of Object.entries(row || {})) {
    const m = SLOT_COL.exec(k);
    if (m) out[m[1] - 1] = parseInt(v, 10) || 0;
  }
  return out;
};

// 'full' | 'half' | 'third' | 'pact' | null, from the highest slot level in the table
export function casterType(rows) {
  const lvls = Object.keys(rows).map(Number);
  if (!lvls.length) return null;
  const last = rows[Math.max(...lvls)];
  if ('Slot Level' in last) return 'pact';
  const max = slotRow(last).reduce((m, n, i) => (n ? i + 1 : m), 0);
  return max >= 6 ? 'full' : max === 5 ? 'half' : max >= 1 ? 'third' : null;
}

const featureCol = (row) => Object.keys(row || {}).find((k) => /Features$/.test(k));
export const featuresAt = (rows, lv) => {
  const v = rows[lv]?.[featureCol(rows[lv])];
  return v && v !== '-' && v !== '—' ? v.split(/\s*,\s*/).filter(Boolean) : [];
};

const cache = new WeakMap();
// Everything the builder needs from a class entry (cached per entry).
export function classInfo(c) {
  if (cache.has(c)) return cache.get(c);
  const core = {};
  const t = tables(c.base_html).find((x) => /^Core .*Traits$/i.test(x[0]?.[0] || ''));
  for (const r of (t || []).slice(1)) if (r.length >= 2) core[r[0]] = r[1];
  const prim = core['Primary Ability'] || '';
  const skillText = core['Skill Proficiencies'] || '';
  const rows = levelTable(c.table_html);
  const multi = sections(c.base_html).find((s) => /^As a Multiclass/i.test(s.title));
  const subLevel = Object.keys(rows).map(Number).sort((a, b) => a - b)
    .find((lv) => featuresAt(rows, lv).some((f) => /Subclass$/.test(f) && !/Subclass Feature/.test(f)));
  const info = {
    primary: { list: abilitiesIn(prim), mode: / and /.test(prim) && !/ or /.test(prim) ? 'and' : 'or', text: prim },
    hitDie: parseInt(/d(\d+)/i.exec(core['Hit Point Die'] || '')?.[1], 10) || 8,
    saves: abilitiesIn(core['Saving Throw Proficiencies']),
    skills: { n: parseInt(/Choose (?:any )?(\d+)/i.exec(skillText)?.[1], 10) || 0,
      from: /\bany\b/i.test(skillText) ? Object.keys(SKILLS) : skillsIn(skillText) },
    weapons: core['Weapon Proficiencies'] || '', armor: core['Armor Training'] || '', tools: core['Tool Proficiencies'] || '',
    toolGrants: toolGrants(core['Tool Proficiencies'] || ''), kits: startingEquipment(core['Starting Equipment']),
    multiclass: multi ? plain(multi.html.split('</li>')[0]) : '',
    description: c.info_html || '',
    rows, caster: casterType(rows), subclassLevel: subLevel || 3,
    features: levelFeatures(c.base_html),
  };
  cache.set(c, info);
  return info;
}

// Subclass: its level features and, for Eldritch Knight style subclasses, its own spell slot table.
export function subclassInfo(s) {
  if (cache.has(s)) return cache.get(s);
  const rows = levelTable(s.html);
  const info = { rows, caster: casterType(rows), features: levelFeatures(s.html) };
  cache.set(s, info);
  return info;
}

// Feats a class feature lets you take: [feat categories] or null
export function featGrant(feature) {
  if (/^Ability Score Improvement/.test(feature)) return ['General'];
  if (/^Epic Boon/.test(feature)) return ['Epic Boon', 'General'];
  if (/^(?:Additional )?Fighting Style/.test(feature)) return ['Fighting Style'];
  return null;
}

// Multiclassing: 13+ in the primary ability of every current class and of the new one.
export function meetsPrimary(primary, scores) {
  if (!primary.list.length) return true;
  const ok = primary.list.map((a) => (scores[a] || 0) >= 13);
  return primary.mode === 'and' ? ok.every(Boolean) : ok.some(Boolean);
}

// classes: [{name, primary, level}] currently held; target: {name, primary}
export function multiclassProblems(classes, target, scores) {
  const bad = [];
  for (const c of [...classes, target]) {
    if (!meetsPrimary(c.primary, scores)) bad.push(`${c.name} needs ${c.primary.text || c.primary.list.join(` ${c.primary.mode} `)} 13+`);
  }
  return [...new Set(bad)];
}

// classes: [{caster: type|null, level, row: that class's table row (own slots), subCaster, subRow}]
// One spellcasting class uses its own table; several combine caster levels (half round up, third round down).
export function spellSlots(classes) {
  const casters = classes.map((c) => ({ type: c.caster || c.subCaster, level: c.level, own: slotRow(c.caster ? c.row : c.subRow) }))
    .filter((c) => c.type && c.type !== 'pact');
  if (!casters.length) return Array(9).fill(0);
  if (casters.length === 1) {
    const c = casters[0];
    if (c.own.some(Boolean)) return c.own;
    return slotsFor(c.type === 'full' ? c.level : Math.ceil(c.level / (c.type === 'half' ? 2 : 3)));
  }
  const lvl = casters.reduce((t, c) => t + (c.type === 'full' ? c.level : c.type === 'half' ? Math.ceil(c.level / 2) : Math.floor(c.level / 3)), 0);
  return slotsFor(lvl);
}

/* ---------- backgrounds, species, feats ---------- */

export function backgroundInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const f = fields(e.html);
  const link = /href="#\/e\/(feat\/[^"]+)"/.exec(f.Feat || '');
  const info = {
    abilities: abilitiesIn(plain(f['Ability Scores'] || f['Ability Score'])), feat: link ? link[1] : null, featName: plain(f.Feat),
    skills: skillsIn(plain(f['Skill Proficiencies'])), tool: plain(f['Tool Proficiency'] || f['Tool Proficiencies']),
    equipment: plain(f.Equipment),
  };
  info.toolGrants = toolGrants(info.tool);
  info.kits = startingEquipment(info.equipment);
  cache.set(e, info);
  return info;
}

export function speciesInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const f = fields(e.html);
  // "<p><strong>Darkvision.</strong> text</p>"; the name can hold a glossary link, and the period can sit outside the tag
  const traits = [];
  const s = String(e.html);
  for (const m of s.matchAll(/<p><strong>([\s\S]*?)<\/strong>([\s\S]*?)<\/p>/g)) {
    const name = plain(m[1]);
    const dotAfter = /^\s*\./.test(m[2]);
    if (name.endsWith('.') || dotAfter) traits.push({ name: name.replace(/\.$/, ''), html: m[2].replace(/^\s*\./, '').trim(), start: m.index, end: m.index + m[0].length });
  }
  // a trait's options follow it: as a list before the next trait, or written like traits of their own (Forest Gnome)
  for (let i = 0; i < traits.length; i++) {
    const t = traits[i];
    const upTo = (from, to) => s.slice(from, to).split(/<h[1-4][ >]/)[0];
    t.choices = featureChoices(`<p>${t.html}</p>${upTo(t.end, traits[i + 1]?.start ?? s.length)}`, s);
    t.full = `<p>${t.html}</p>${upTo(t.end, traits[i + 1]?.start ?? s.length)}`; // with the paragraphs that follow it
    if (!t.choices.some((c) => c.id === 'pick') && /\bchoose one of the following options/i.test(plain(t.html))) {
      const rest = upTo(t.end, s.length);
      t.choices = featureChoices(`<p>${t.html}</p>${rest}`, s);
      traits.splice(i + 1, traits.slice(i + 1).filter((x) => x.start < t.end + rest.length).length);
    }
  }
  const size = plain(f.Size);
  const info = { type: plain(f['Creature Type']), size, sizes: /\bor\b.*chosen when/i.test(size) ? ['Medium', 'Small'].filter((x) => size.includes(x)) : [], speed: parseInt(plain(f.Speed), 10) || 30, traits };
  cache.set(e, info);
  return info;
}

export function featInfo(e) {
  if (cache.has(e)) return cache.get(e);
  const html = String(e.html ?? '');
  const pre = plain(/<em>\s*Prerequisite:?([\s\S]*?)<\/em>/i.exec(html)?.[1] || '');
  const t = plain(html);
  let asi = null;
  if (/increase one ability score of your choice by 2, or increase two ability scores of your choice by 1/i.test(t)) {
    asi = { mode: 'asi', from: ABILITIES, max: Number(/maximum of (\d+)|above (\d+)/i.exec(t)?.slice(1).find(Boolean)) || 20 };
  } else {
    const m = /\bIncrease (?:your|one|the|one of your) ([\w ,]*?)(?:scores? )?(?:of your choice )?by (\d+)(?:,? to a maximum of (\d+))?/i.exec(t);
    if (m) asi = { mode: 'pick', from: abilitiesIn(m[1]).length ? abilitiesIn(m[1]) : ABILITIES, amount: Number(m[2]), max: Number(m[3]) || 20 };
  }
  const ab = /((?:(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)(?:,? or |,? and |, )?)+) (\d+)\+/.exec(pre);
  const info = {
    prereq: pre, level: Number(/Level (\d+)\+/i.exec(pre)?.[1]) || 0,
    abilities: ab ? { list: abilitiesIn(ab[1]), mode: / and /.test(ab[1]) ? 'and' : 'or', min: Number(ab[2]) } : null,
    repeatable: /<strong>Repeatable\.?<\/strong>/i.test(html), asi,
    saveProf: /saving throw proficiency (?:with|in) the chosen ability/i.test(t),
  };
  cache.set(e, info);
  return info;
}

// Prerequisites a character fails for a feat: [] when it qualifies. Other conditions (spellcasting, armor) only show as text.
export function featProblems(info, level, scores) {
  const bad = [];
  if (info.level && level < info.level) bad.push(`needs level ${info.level}`);
  const a = info.abilities;
  if (a) {
    const ok = a.list.map((x) => (scores[x] || 0) >= a.min);
    if (!(a.mode === 'and' ? ok.every(Boolean) : ok.some(Boolean))) bad.push(`needs ${a.list.join(` ${a.mode} `)} ${a.min}+`);
  }
  return bad;
}

/* ---------- derived numbers from feature text ---------- */

// Hit Point maximum bonus described in a feat, trait or feature.
// ctx: total character level, classLevel (of the feature's class), gained (level at which it was gained)
export function hpBonus(text, ctx) {
  const t = plain(text);
  if (/Hit Point maximum increases by an amount equal to twice your character level/i.test(t)) return 2 * ctx.total;
  let m = /Hit Point maximum increases by (\d+),? and it increases by (\d+) (?:again )?whenever you gain (?:a|another) (?:(\w+) )?level/i.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) * Math.max(0, (m[3] ? ctx.classLevel : ctx.total) - (ctx.gained || 1));
  m = /Hit Point maximum increases by (\d+)\./i.exec(t);
  return m ? Number(m[1]) : 0;
}

// "base Armor Class equals 10 plus your Dexterity and Constitution modifiers" -> ['Dexterity', 'Constitution']
export function unarmoredDefense(text) {
  const m = /base Armor Class equals 10 plus your (\w+)(?: and (\w+))? modifiers?/i.exec(plain(text));
  return m ? abilitiesIn(m.slice(1).join(' ')) : null;
}

const cell = (html, k) => new RegExp(`<th>${k.replace(/[()]/g, '\\$&')}</th><td>([\\s\\S]*?)</td>`).exec(html || '')?.[1];
// mundane armor row: {base, dex, maxDex} or {shield}
export function armorOf(e) {
  const v = plain(cell(e?.html, 'Armor Class (AC)'));
  if (!v) return /^Armor \(Shield\)/i.test(e?.item_type || '') ? { shield: 2 } : null; // magic shields: +2, their +N is the item bonus
  if (/^\+\d/.test(v)) return { shield: parseInt(v, 10) };
  const base = parseInt(v, 10);
  return base ? { base, dex: /Dex/i.test(v), maxDex: Number(/max (\d+)/i.exec(v)?.[1]) || null } : null;
}

// mundane weapon row: {dice, type, props, finesse, ranged}
export function weaponOf(e) {
  if (!/^Weapon/.test(e?.item_type || '')) return null;
  const dmg = plain(cell(e.html, 'Damage'));
  if (!dmg) return null;
  const props = plain(cell(e.html, 'Properties'));
  const m = /^(\d+d\d+|\d+)\s*(.*)$/.exec(dmg);
  return { dice: m ? m[1] : dmg, type: m ? m[2] : '', mastery: plain(cell(e.html, 'Mastery')), props: props === '-' || props === '—' ? '' : props,
    finesse: /Finesse/.test(props), ranged: /Ranged/.test(e.item_type) };
}

// "+1 Shield" / "+2 Longsword" -> 1 / 2: the default magic bonus of an item
export const nameBonus = (name) => Number(/^\+(\d)\b/.exec(name || '')?.[1]) || 0;

export const itemBonus = (e) => e?.bonus || nameBonus(e?.name); // homebrew says it outright

export const rollD = (sides, rnd = Math.random) => 1 + Math.floor(rnd() * sides);
