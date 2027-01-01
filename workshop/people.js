import { clamp, smooth } from './noise.js';

// Peoples, their languages, what they value, what they believe and how they want to be ruled. history.js lets them live.

// What people value, each from -1 to 1. Everything a people or a realm does follows from these six numbers
export const VALUES = [['equality', 'rank'], ['easy ways', 'strict rules'], ['keeping to themselves', 'dealing with strangers'], ['peace', 'war'], ['each their own', 'the common good'], ['worldly things', 'the divine']];
export const RANK = 0, TIGHT = 1, OPEN = 2, WAR = 3, SHARED = 4, PIOUS = 5, SPIRITS = 0, GODS = 1, ONE = 2, PATH = 3, POWERS = 4, MYSTERY = 5;
export const apart = (a, b) => { let t = 0; for (let i = 0; i < 6; i++) t += Math.abs(a[i] - b[i]); return t / 12; }; // 0 to 1

/* What a land teaches. Grain can be stored, counted and taxed, so it feeds lords, while roots rot and leave people equal (Mayshar, Moav & Pascali 2022). Watered deserts belong to whoever holds
   the canals (Bentzen et al. 2017). Where people can walk away, rulers have to ask them (Stasavage 2020). Danger and want make rules strict (Gelfand et al. 2011) and gods stern (Botero et al. 2014).
   Herds are easily stolen, so herders live by honor and revenge (Cao et al. 2021). Paddies need the whole village. Sickness makes strangers suspect, harbors make them welcome */
export function lessons(L, p, out, o) {
  const soil = smooth(0.12, 0.6, L.soil[p]), grain = soil * (1 - L.tuber[p]), herd = L.graze[p] * (1 - soil), port = L.coast[p] ? 1 : 0;
  out[o] = clamp(-0.4 + 1.05 * grain + 0.8 * L.wet[p] + 0.25 * L.rice[p] - 0.55 * L.rough[p] - 0.35 * herd - 0.45 * L.tuber[p], -1, 1);
  out[o + 1] = clamp(-0.35 + 0.65 * L.harsh[p] + 0.5 * L.rice[p] + 0.3 * L.germs[p] + 0.45 * L.wet[p], -1, 1);
  out[o + 2] = clamp(-0.2 + 0.5 * port + 0.45 * smooth(200, 3000, L.river[p]) - 0.5 * L.rough[p] - 0.4 * L.germs[p] - 0.2 * L.forest[p] + 0.2 * herd, -1, 1);
  out[o + 3] = clamp(-0.3 + 1.1 * herd + 0.35 * L.harsh[p] - 0.2 * grain + 0.3 * L.rough[p], -1, 1);
  out[o + 4] = clamp(-0.15 + 0.7 * L.rice[p] + 0.6 * L.wet[p] + 0.35 * L.germs[p] + 0.25 * L.rough[p] - 0.3 * herd - 0.2 * grain + 0.2 * L.cold[p], -1, 1);
  out[o + 5] = clamp(-0.2 + 0.7 * L.harsh[p] + 0.3 * L.germs[p] + 0.2 * L.wet[p] - 0.2 * port, -1, 1);
}

// home: how well a land suits them (1: as well as it suits farmers of the plains). under: people per km2 it feeds inside the mountains. lean: what they tend to value; a leaning, not a fate
export const FOLK = [
  { name: 'Human', many: 'Humans', share: 9, grow: 1, wit: 1, fight: 1, guard: 1, reign: 20, lean: [0, 0, 0.05, 0, 0, 0], home: () => 1, hue: 40 },
  { name: 'Elf', many: 'Elves', share: 2, grow: 0.5, wit: 1.15, fight: 1, guard: 1.35, reign: 95, lean: [0, 0, -0.2, -0.2, 0.15, 0.1], home: (L, p) => 0.2 + 0.95 * L.forest[p] + 0.6 * L.jungle[p], hue: 130 },
  { name: 'Dwarf', many: 'Dwarves', share: 1.6, grow: 0.6, wit: 1.15, fight: 1.1, guard: 1.8, reign: 60, under: 7, lean: [0.2, 0.35, -0.2, 0.1, 0.3, 0.1], home: (L, p) => 0.25 + 1.2 * smooth(0.1, 0.5, L.rough[p]), hue: 18 },
  { name: 'Gnome', many: 'Gnomes', share: 0.8, grow: 0.8, wit: 1.6, fight: 0.7, guard: 1.3, reign: 60, under: 2, lean: [-0.3, -0.2, 0.2, -0.4, 0, -0.2], home: (L, p) => 0.3 + 0.5 * L.forest[p] + 0.9 * smooth(0.05, 0.25, L.rough[p]), hue: 285 },
  { name: 'Halfling', many: 'Halflings', share: 1.1, grow: 1.1, wit: 1, fight: 0.6, guard: 1, reign: 30, lean: [-0.4, -0.15, 0.2, -0.6, 0.25, 0], home: (L, p) => 0.3 + 0.9 * smooth(0.2, 0.7, L.soil[p]), hue: 75 },
  { name: 'Orc', many: 'Orcs', share: 1.6, grow: 1.2, wit: 0.85, fight: 1.35, guard: 1, reign: 14, lean: [0, -0.15, -0.1, 0.5, 0.1, 0.1], home: (L, p) => 0.45 + 0.6 * L.graze[p] + 0.3 * L.rough[p] + 0.2 * L.marsh[p], hue: 100 },
  { name: 'Goliath', many: 'Goliaths', share: 0.7, grow: 0.7, wit: 0.9, fight: 1.35, guard: 1.5, reign: 22, under: 1.5, lean: [-0.4, 0, -0.2, 0.25, 0.15, 0.1], home: (L, p) => 0.15 + 1.1 * smooth(800, 2200, L.high[p]) + 0.4 * L.cold[p], hue: 205 },
  { name: 'Dragonborn', many: 'Dragonborn', share: 1, grow: 0.85, wit: 1, fight: 1.3, guard: 1.1, reign: 22, lean: [0.35, 0.25, -0.1, 0.3, 0.2, 0.1], home: (L, p) => 0.45 + 0.7 * L.desert[p] + 0.5 * L.harsh[p], hue: 0 },
  { name: 'Tiefling', many: 'Tieflings', share: 0.5, grow: 0.9, wit: 1.1, fight: 1, guard: 1, reign: 24, lean: [-0.1, -0.3, 0.35, 0, -0.35, -0.2], home: () => 0.7, hue: 325 },
];

/* ---------- languages ---------- */

const pick = (r, l) => l[Math.floor(r() * l.length)], some = (r, l, n) => { const a = [...l], out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(r() * a.length), 1)[0]); return out; };
const SOUNDS = {
  Human: [['b', 'd', 'g', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'h', 'f', 'j', 'st', 'br', 'tr', 'sh', 'kr', 'dr', 'y', 'w', 'z'], ['a', 'e', 'i', 'o', 'u', 'ai', 'ei', 'ia', 'au'], ['n', 'r', 's', 'l', 'm', 't', 'k', 'nd', 'rn', 'st', 'sh']],
  Elf: [['l', 'n', 'r', 's', 'th', 'v', 'el', 'il', 'f', 'm', 'c', 'gal', 'y'], ['a', 'e', 'i', 'ae', 'ia', 'ie', 'o', 'ea'], ['l', 'n', 'r', 's', 'th', 'nd', 'ril', 'las']], Dwarf: [['k', 'g', 'd', 'b', 'th', 'br', 'gr', 'kh', 'dw', 'm', 'n', 'r', 't', 'z'], ['a', 'o', 'u', 'i', 'u'], ['r', 'n', 'm', 'k', 'rn', 'zd', 'l', 'rk', 'd']],
  Gnome: [['f', 'n', 't', 'z', 'b', 'p', 'w', 'gl', 'fl', 'd', 'j', 'sn', 'tw'], ['i', 'o', 'e', 'u', 'ee', 'a'], ['n', 'k', 'p', 'bb', 'm', 'ck', 'l']], Halfling: [['b', 'p', 't', 'w', 'l', 'm', 'd', 'br', 'h', 'f', 'g'], ['a', 'e', 'o', 'i', 'u', 'oo'], ['l', 'm', 'n', 'r', 'b', 'ck', 'll', 'dd']],
  Orc: [['g', 'k', 'z', 'r', 'sh', 'gh', 'gr', 'm', 'b', 'd', 'ur', 'kr'], ['a', 'o', 'u', 'u', 'a'], ['g', 'k', 'sh', 'r', 'gh', 'z', 'rk', 'm']], Goliath: [['k', 't', 'l', 'n', 'm', 'v', 'g', 'th', 'h'], ['a', 'o', 'e', 'i', 'au'], ['k', 'l', 'n', 'th', 'm', 'g']],
  Dragonborn: [['r', 'v', 's', 'th', 'kr', 'dr', 'sh', 'b', 'm', 'x', 'j', 'n'], ['a', 'i', 'o', 'e', 'aa'], ['x', 'r', 's', 'th', 'sh', 'n', 'rr', 'k']], Tiefling: [['m', 'z', 'l', 'v', 'th', 'k', 'd', 'n', 's', 'r', 'ph'], ['a', 'e', 'i', 'o', 'ia'], ['s', 'x', 'th', 'r', 'n', 'l', 'm']],
};
export function tongue(r, folk, from = null) { // a language of its own, or one that has grown out of another
  const [a, b, c] = SOUNDS[folk], blend = (old, all, n) => (from ? [...some(r, old, Math.ceil(old.length * 0.75)), ...some(r, all, Math.ceil(n * 0.25))] : some(r, all, n)), t = { on: blend(from?.on, a, 8), mid: blend(from?.mid, b, 4), end: blend(from?.end, c, 5), shut: from ? from.shut : 0.25 + 0.5 * r(), begin: from ? from.begin : 0.1 + 0.3 * r() };
  t.town = Array.from({ length: 4 }, (_, i) => (from && i < 2 ? from.town[i] : pick(r, t.on) + pick(r, t.mid) + (r() < 0.6 ? pick(r, t.end) : ''))); t.folk = from ? from.folk : pick(r, ['i', 'an', 'ar', 'en', 'ish', 'eth', 'or', 'ai']); return t;
}
const tidy = (w) => { w = w.replace(/(.)\1\1+/g, '$1$1').replace(/([aeiou]{2})[aeiou]+/g, '$1').replace(/([^aeiou]{3})[^aeiou]+/g, '$1'); return w[0].toUpperCase() + w.slice(1); };
export function word(r, t, parts = 2) { let w = r() < t.begin ? pick(r, t.mid) : ''; for (let i = 0; i < parts; i++) w += pick(r, t.on) + pick(r, t.mid) + (i === parts - 1 ? (r() < 0.7 ? pick(r, t.end) : '') : r() < t.shut ? pick(r, t.end) : ''); return tidy(w); }
export const townName = (r, t) => { const w = word(r, t, 1); return r() < 0.55 && w.length < 7 ? tidy((w + pick(r, t.town)).toLowerCase()) : word(r, t, 2); };
export const folkName = (r, t) => tidy(word(r, t, r() < 0.6 ? 1 : 2).toLowerCase().replace(/[aeiou]+$/, '') + t.folk);

/* ---------- how to be ruled ---------- */

// Ideas of what a realm is for. want: the values they stand for. A realm takes up the idea that suits its people, that strong neighbors live by, and that the hour asks for.
// hour: when somebody first thinks of it. h: the place and its realm, see think() in causes.js. call: what its followers name it, after t (the thinker) or a (the town).
// needs: what has to be there first. hold: how well the idea keeps a realm together over distance. calm: how slowly trouble grows. fight, trade, wit: what it makes of people. preach: how much it wants others to follow
export const IDEAS = [
  { name: 'Ways of the elders', hour: (h) => 0, call: (t, a) => `Ways of the Elders`, plea: 'the old customs back', want: [-0.1, 0.1, -0.5, 0.05, 0.5, 0.4], hold: 0.7, calm: 1, fight: 1, trade: 0.8, wit: 0.8, preach: 0, color: '#a89878', about: 'custom rules, and the old keep it' },
  { name: 'Divine kingship', hour: (h) => 0.45 * h.grain + 0.3 * h.rank + 0.004 * h.n, call: (t, a) => `Throne of ${a}`, plea: 'a king whom the gods have sent', want: [0.9, 0.4, -0.1, 0.2, 0.1, 0.8], hold: 1.1, calm: 1, fight: 1.05, trade: 0.9, wit: 0.85, preach: 0.1, needs: (c) => c.n > 3, color: '#c9971c', about: 'the ruler stands between the people and the gods' },
  { name: 'Warrior honor', hour: (h) => 1.2 * h.herd + 0.6 * h.war, call: (t, a) => `Honor of ${t}`, plea: 'leaders who ride in front', want: [0.2, -0.1, 0.05, 0.95, -0.2, 0.1], hold: 0.8, calm: 0.75, fight: 1.3, trade: 0.8, wit: 0.75, preach: 0, color: '#a33327', about: 'the brave lead, and an insult is paid back' },
  { name: 'Free assembly', hour: (h) => 0.8 * h.free + 0.6 * h.even + 0.4 * h.town - 0.02 * h.n, call: (t, a) => `Moot of ${a}`, plea: 'a say for everybody', want: [-0.9, -0.2, 0.2, -0.15, 0.4, -0.1], hold: 0.65, calm: 1.5, fight: 1, trade: 1.1, wit: 1.1, preach: 0.2, needs: (c) => c.n < 60 || c.print, color: '#4d8f5b', about: 'those who are ruled have a say' },
  { name: 'Merchant liberty', hour: (h) => 1.3 * h.port + 1.1 * h.trade + 0.5 * h.rivals - 0.02 * h.n, call: (t, a) => `Charter of ${a}`, plea: 'open markets and an end to the tolls', want: [-0.2, -0.6, 0.95, -0.35, -0.6, -0.4], hold: 0.8, calm: 1.25, fight: 0.9, trade: 1.4, wit: 1.15, preach: 0.1, needs: (c) => c.trade > 1 && c.coin, color: '#1f8a9a', about: 'trade is free, and the rich sit in the council' },
  { name: 'Rule of law', hour: (h) => h.rivals * (0.5 + h.war) + 0.7 * h.strain + 0.4 * h.tight, call: (t, a) => `Code of ${t}`, plea: 'one law for lord and beggar', want: [0.6, 0.85, 0.05, 0.2, 0.2, -0.6], hold: 1.45, calm: 1.1, fight: 1.1, trade: 1.05, wit: 1, preach: 0.1, needs: (c) => c.write && c.n > 10, color: '#4b5f9e', about: 'one written law holds for all, and officials carry it out' },
  { name: 'Holy law', hour: (h) => 1.3 * h.strict * (0.3 + h.pious) + 0.5 * h.war, call: (t, a) => `Holy Law of ${t}`, plea: 'the law of heaven instead of that of men', want: [0.35, 0.8, -0.5, 0.3, 0.4, 1], hold: 1.15, calm: 1.05, fight: 1.15, trade: 0.85, wit: 0.75, preach: 0.8, needs: (c) => c.strict, color: '#7b3f98', about: 'the faith is the law, and unbelief is a crime' },
  { name: 'Harmony', hour: (h) => 1.2 * h.broken + 0.7 * h.shared + 0.3 * h.strain, call: (t, a) => `Teaching of ${t}`, plea: 'rulers who know their duties', want: [0.55, 0.45, -0.1, -0.6, 0.8, 0], hold: 1.3, calm: 1.4, fight: 0.85, trade: 1, wit: 1.05, preach: 0.15, needs: (c) => c.write && c.n > 6, color: '#7fae9e', about: 'everyone has duties, the ruler most of all' },
  { name: 'Conquest', hour: (h) => 0.9 * h.power + 0.7 * h.war + 0.3 * h.herd, call: (t, a) => `Banner of ${t}`, plea: 'glory and new land', want: [0.75, 0.3, 0.45, 0.85, -0.1, -0.1], hold: 1.1, calm: 0.8, fight: 1.2, trade: 1, wit: 0.95, preach: 0.2, needs: (c) => c.n > 12, color: '#d2622a', about: 'the world is there to be won' },
  { name: 'Seclusion', hour: (h) => 1.3 * h.hurt + 0.8 * h.closed, call: (t, a) => `Closed Gates of ${a}`, plea: 'foreigners gone and the gates shut', want: [0.25, 0.7, -1, -0.45, 0.35, 0.2], hold: 1.1, calm: 1.2, fight: 0.95, trade: 0.5, wit: 0.8, preach: 0, color: '#6f7480', about: 'nothing good comes from outside' },
  { name: 'Common wealth', hour: (h) => 1.3 * h.hunger * (0.5 + h.rank) + 0.8 * h.strain, call: (t, a) => `Commons of ${t}`, plea: 'the land for those who work it', want: [-0.75, 0.5, 0.1, 0.05, 1, -0.4], hold: 0.95, calm: 1.1, fight: 1.1, trade: 0.8, wit: 1, preach: 0.9, needs: (c) => c.print || c.strain > 0.8, color: '#c23f63', about: 'land and bread belong to all' },
  { name: 'Reason', hour: (h) => 1.4 * h.print * (0.4 + h.town) + 0.7 * h.feud, call: (t, a) => `Academy of ${a}`, plea: 'an end to superstition and privilege', want: [-0.35, -0.5, 0.7, -0.25, -0.2, -0.9], hold: 1.1, calm: 1.15, fight: 1, trade: 1.2, wit: 1.5, preach: 0.5, needs: (c) => c.print, color: '#3aa0d8', about: 'nothing is holy that can\'t stand a question' },
];
export const ELDERS = 0, KINGS = 1, WARRIORS = 2, ASSEMBLY = 3, MERCHANTS = 4, LAW = 5, HOLY = 6, HARMONY = 7, GLORY = 8, HERMIT = 9, COMMON = 10, REASON = 11;

// What a realm is called. c: {idea, n (provinces), write, herders}
export function title(c, name, seat) {
  const { idea: i, n } = c; if (c.herders && n > 3) return `${name} Horde`; if (i === HOLY) return n < 5 ? `Holy City of ${seat}` : `Holy Realm of ${name}`; if (i === MERCHANTS) return n < 5 ? `Free City of ${seat}` : n < 30 ? `${name} League` : `Republic of ${name}`; if (i === ASSEMBLY) return n < 5 ? `Free Folk of ${seat}` : n < 40 ? `${name} Confederation` : `Union of ${name}`; if (i === COMMON) return `Commonwealth of ${name}`; if (i === REASON) return `Republic of ${name}`;
  if (!c.write && (i === ELDERS || n < 5)) return n < 4 ? `Chiefdom of ${name}` : `${name} Tribeland`; if (i === WARRIORS) return n > 60 ? `${name} Dominion` : `${name} Clanhold`; return n > 110 ? `${name} Empire` : n < 4 ? `Principality of ${name}` : `Kingdom of ${name}`;
}

/* ---------- faiths ---------- */

// kind: how it sees the world. strict: whether it bears others beside it. zeal: how hard it seeks believers. order: how firmly priests and books hold it together
export const FAITHS = [
  { kind: 'spirits', strict: 0, zeal: 0.02, order: 0.05, want: [-0.2, 0, -0.3, 0, 0.3, 0.3], about: 'Everything has a spirit' }, { kind: 'many gods', strict: 0.15, zeal: 0.3, order: 0.45, want: [0.3, 0, 0.1, 0.1, 0, 0.5], about: 'Many gods, and each wants a gift' },
  { kind: 'one god', strict: 0.95, zeal: 1, order: 0.8, want: [0.1, 0.6, 0.1, 0.2, 0.3, 1], about: 'One god, who sees and judges' }, { kind: 'a path', strict: 0.3, zeal: 0.75, order: 0.55, want: [-0.2, 0.2, 0.3, -0.7, 0.4, 0.5], about: 'A path to follow; gods matter little' },
  { kind: 'two powers', strict: 0.75, zeal: 0.8, order: 0.6, want: [0, 0.5, 0, 0.35, 0.2, 0.8], about: 'Light and darkness fight, and people must choose' }, { kind: 'a mystery', strict: 0.4, zeal: 0.5, order: 0.25, want: [-0.1, -0.3, 0.3, 0, -0.2, 0.7], about: 'Secret rites, open to those who are called' },
];
const REALMS = [['the Sun', (L, p) => L.desert[p] + 0.4 * L.graze[p]], ['the Storm', (L, p) => 0.4 * L.rough[p] + 0.5 * L.graze[p]], ['the Sea', (L, p) => (L.coast[p] ? 0.9 : 0)], ['the Harvest', (L, p) => 1.1 * L.soil[p]], ['the Forest', (L, p) => L.forest[p] + L.jungle[p]], ['the River', (L, p) => L.wet[p] + 0.5 * smooth(300, 3000, L.river[p])], ['the Mountain', (L, p) => 1.6 * L.rough[p]], ['the Hearth', (L, p) => 0.7 * L.cold[p] + 0.2], ['the Moon', () => 0.3], ['the Dead', (L, p) => 0.5 * L.harsh[p]], ['the Forge', (L, p) => 0.5 * L.rough[p] + 0.1], ['the Stars', (L, p) => 0.35 * L.desert[p] + 0.2]];
export function realmOf(r, L, p) { let best = 0, top = -1; REALMS.forEach(([, f], i) => { const v = f(L, p) * (0.4 + r()); if (v > top) { top = v; best = i; } }); return REALMS[best][0]; } // what the god of a land is the god of
export function faithName(r, kind, god, of, folk) { return kind === 'spirits' ? `${folk} spirits` : kind === 'many gods' ? `Gods of ${god}` : kind === 'one god' ? pick(r, [`Faith of ${god}`, `Church of ${god}`, `Covenant of ${god}`]) : kind === 'a path' ? pick(r, [`Way of ${god}`, `Path of ${god}`, `Teaching of ${god}`]) : kind === 'two powers' ? `Light of ${god}` : `Mysteries of ${god}`; }
export const blendName = (r, a, b) => pick(r, [`${a} and ${b}, the Two in One`, `Harmony of ${a} and ${b}`, `Union of ${a}`]);
export const branchName = (r, old, who) => pick(r, [`Reformed ${old}`, `${old} of ${who}`, `Old ${old}`, `True ${old}`]);
