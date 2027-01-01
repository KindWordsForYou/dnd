import { rng, clamp } from './noise.js';
import { NOBODY, SEA } from './land.js';
import { word, WARRIORS, HOLY } from './people.js';
import { CRUEL, CONQUER } from './cast.js';
import { band, called, list, losses, odds, praise, survivors } from './parties.js';

// Villains: somebody settles near a town, gathers followers, takes the town and goes on from there. Neighbors stand together against them, and parties of adventurers hunt them.
// might counts like the power of a realm (see weigh in history.js) and comes on top of what the conquered land gives. Some grow on their own where land is wild, others are placed by you (acts.js).
// dead: no old age, and sometimes they come back. host: who follows them. feeds: what makes them stronger. style: what their realm is called. cr: how dangerous they are in person, as a challenge rating, at first and after centuries on a throne
export const VILLAINS = [
  { name: 'Necromancer', cr: [11, 24], magic: true, dead: true, host: 'the dead', style: (n) => `Dominion of ${n}`, comes: (n, a) => `${n}, a necromancer, moves into an old crypt near ${a}. The graves there stand open in the morning.`, feeds: 'every battle and every grave', rot: 0.03 },
  { name: 'Warlord', cr: [8, 16], host: 'sellswords', style: (n) => `Warhost of ${n}`, comes: (n, a) => `${n} pitches a camp near ${a} and pays well. Everybody with a sword and no home goes there.`, feeds: 'plunder', rot: 0.015 },
  { name: 'Cult leader', cr: [6, 15], host: 'believers', style: (n) => `Flock of ${n}`, comes: (n, a) => `${n} preaches in a barn near ${a}. Those who go to listen don't come home.`, feeds: 'the poor and the desperate', rot: 0.01, cult: true },
  { name: 'Vampire lord', cr: [13, 23], magic: true, dead: true, host: 'thralls', style: (n) => `Night Court of ${n}`, comes: (n, a) => `Somebody buys the empty castle near ${a}: ${n}, who never visits by day.`, feeds: 'blood', rot: 0.025 },
  { name: 'Demon lord', cr: [14, 28], magic: true, dead: true, host: 'fiends', style: (n) => `Burning Throne of ${n}`, comes: (n, a) => `A circle burns in the fields near ${a}, and ${n} steps out of it.`, feeds: 'fear', rot: 0.05 },
  { name: 'Mad archmage', cr: [12, 23], magic: true, host: 'golems and apprentices', style: (n) => `Tower of ${n}`, comes: (n, a) => `A tower stands near ${a} that wasn't there yesterday. ${n} lives in it and wants to be left alone, for now.`, feeds: 'old magic', rot: 0.01 },
  { name: 'Bandit king', cr: [6, 13], host: 'outlaws', style: (n) => `Free Blades of ${n}`, comes: (n, a) => `The robbers in the hills around ${a} follow one leader now: ${n}.`, feeds: 'rich roads', rot: 0.015 },
  // What a clever monster becomes when it comes out of its lair (emerge). Nobody can place these
  { name: 'Dragon', beast: true, cr: [10, 28], dead: true, host: 'kobolds and sellswords', style: (n) => `Dragon Throne of ${n}`, feeds: 'gold', rot: 0.02 },
  { name: 'Monster', beast: true, cr: [8, 26], dead: true, host: 'monsters', style: (n) => `Dread Court of ${n}`, feeds: 'fear', rot: 0.02 },
];
export const PHASES = ['gathers followers', 'rules and conquers', 'hides, beaten', 'gone', 'lives in its lair'], LURKS = 4, DARK_ROW = 9, PLACED = VILLAINS.filter((v) => !v.beast).length;
const DRAGON = 7, MONSTER = 8, CLEVER = /medusa|hag|oni|naga|efreeti|rakshasa|vampire|storm giant|mummy|lich/;

export function villainsOf(W) {
  const { o, L, N, S, C, first, to, pop, town, ruin, rich, own, folk, loyal, blight, poor, walls, say, cap, realmName, placeName } = W, R = rng(o.seed * 577 + 13), V = [], lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), YEAR = () => Math.round(W.year);
  const note = (v, text) => { v.log.push([YEAR(), text]); v.fresh = true; }, title = (v) => `${v.name}, the ${v.what || VILLAINS[v.kind].name.toLowerCase()}`, home = (v) => (v.realm ? v.realm.seat : v.p), ids = (v, ...l) => [...(v.realm ? [v.realm.id] : []), ...l.filter((s) => s && s !== v.realm).map((s) => s.id)];

  // Somebody comes to p. hard: how strong, 1 as usual
  function come(p, kind, about = null, hard = 1) {
    const T = VILLAINS[kind], s = lord(p), v = { id: V.length, kind, name: word(R, C[folk[p]].mother, 2), p, born: about?.year ?? YEAR(), end: 0, fate: '', phase: 0, host: 1 + 0.03 * pop[p], might: hard * (35 + 0.55 * Math.min(900, s ? s.power : 40)) * (0.7 + 0.6 * R()), realm: null, aim: null, rest: W.year + 8 + 12 * R(), cr: T.cr[0] + 2 * (hard - 1), lore: 0, hunts: [], party: null, log: [], most: 0, mine: !!about, fresh: true }; V.push(v);
    if (T.cult) { W.prophet(p, 5, about ? { ...about, villain: v.id } : null); v.faith = W.K.length - 1; } const text = T.comes(v.name, placeName(p)); note(v, text); say('woe', about ? 3 : 2, p, text, s ? [s.id] : [], { ...about, villain: v.id }); return v;
  }
  // The day they come out. The nearest town falls first
  function rise(v) {
    const T = VILLAINS[v.kind]; let p = v.p; for (const q of W.patch(v.p, (z) => W.far(v.p, z) < 330, 25)) if (town[q] * (own[q] === NOBODY ? 1 : 1.2 - loyal[q]) > town[p] && !(lord(q)?.villain)) p = q; const was = lord(p), t = W.realm(p, was ? was.id : null, T.cult ? undefined : WARRIORS, { name: v.name, from: 'nobody knows where' }); W.alive.push(t); v.realm = t; t.villain = v; v.phase = 1; v.p = p; t.style = T.style(v.name); t.prov = [p];
    if (was && was.seat === p) was.fallen = t; if (T.cult) t.creed = v.faith; rule(t, v); for (const q of W.patch(p, (z) => z !== was?.seat && !(lord(z)?.villain) && W.far(p, z) < 420, 9)) if (q !== p && (own[q] === NOBODY || R() < 0.8)) { W.take(q, t, 'war'); t.prov.push(q); } t.n = t.prov.length; for (const q of t.prov) { loyal[q] = 0.6; ruin[q] = Math.min(1, ruin[q] + 0.25); } W.rename(t); v.rest = W.year + 5; if (v.mine) { v.might = Math.max(v.might, was ? 1.1 * was.power : 0); for (const u of [was, ...(was?.near || [])]) if (u && !u.dead && u !== t) W.pair(t.id, u.id).peace = W.year + 10; }
    const text = `${cap(T.host)} march at night. ${title(v)}, takes ${placeName(p)}${was ? ` from ${realmName(was)}` : ''}, and the country around it with it.`; note(v, text); say('war', 3, p, text, ids(v, was), { villain: v.id });
  }
  const rule = (t, v) => { t.bond = Math.max(t.bond, 0.9); t.strain = Math.min(t.strain, 0.25); t.skill = 0.92; t.temper = CRUEL; t.plan = CONQUER; t.sway = 0; t.until = VILLAINS[v.kind].dead ? 1e9 : Math.max(t.until, v.born + 75); };
  // The end of it. Most of what they held goes back to those who lived there
  function fall(v, text, about = null) {
    const t = v.realm, p = home(v); v.end = YEAR(); v.phase = 3; v.fate = text; v.might = 0; part(v); note(v, text); say('people', 3, p, text, ids(v), { ...about, villain: v.id }); W.site('tomb', p, `${v.kind === 4 ? 'Scorched circle' : v.kind === 5 ? 'Broken tower' : v.kind === DRAGON ? 'Bones' : 'Grave'} of ${v.name}`, { size: 3, by: v.name, why: text, realm: t ? t.id : -1 });
    if (t && !t.dead) { t.villain = null; t.style = ''; W.crown(t, W.hero(p), W.from()); t.bond = 0.45; if (t.n > 4) W.shatter(t, `when ${v.name} is gone`); if (!t.dead) W.rename(t); } v.realm = null;
  }
  const beaten = (v) => { v.realm = null; part(v); if (VILLAINS[v.kind].dead && R() < 0.6) { v.phase = 2; v.rest = W.year + 60 + 160 * R(); v.might *= 0.5; hone(v, -4); const text = `The realm of ${title(v)}, is gone. No body is found.`; note(v, text); say('fall', 2, v.p, text, [], { villain: v.id }); } else { v.end = YEAR(); v.phase = 3; v.fate = `${title(v)}, loses the last town and is never seen again.`; note(v, v.fate); say('fall', 2, v.p, v.fate, [], { villain: v.id }); } };
  const target = (v, t) => { if (v.aim && !v.aim.dead && v.aim.n) return v.aim; v.aim = null; let best = null, top = -1; for (const u of t.near) { if (u.dead || u.villain || u.liege === t) continue; const d = (1 + 0.5 * R()) * Math.min(3, t.power / (u.power + 1)) * (1 + 0.02 * Math.min(30, u.n)); if (d > top) { top = d; best = u; } } return best; };
  const war = (v, t, u) => { const x = W.pair(t.id, u.id); if (x.war) return false; if (u.liege === t || t.liege === u) W.release(u.liege === t ? u : t); W.declare(t.id, u.id, x, 'doom', null, true); if (!x.war) return false; x.war.told = true; x.seen ||= 1; say('war', u.n > 40 ? 3 : 2, u.seat, `${title(v)}, sends ${VILLAINS[v.kind].host} against ${realmName(u)}.`, ids(v, u), { villain: v.id }); return true; };

  /* ---------- in person ---------- */

  // The longer they rule, and the more, the harder they are to kill. lore: what those who came back have learned about them
  const hone = (v, by) => { v.cr = clamp(v.cr + by, 2, 30); }, need = (v) => v.cr - v.lore, part = (v) => { if (v.party) { v.party.to = YEAR(); v.party = null; v.fresh = true; } };
  function grow(v) {
    const top = VILLAINS[v.kind].cr[1]; if (v.cr < top) v.cr += (top - v.cr) * (v.realm ? 0.022 + 0.03 * Math.min(1, v.realm.n / 120) : 0.01);
    if (v.cr >= 18 && v.realm && !v.feared) { v.feared = true; const text = `${title(v)}, grows stronger with every year on the throne. The soldiers who came close are dead, and nobody ordinary can win this fight any more.`; note(v, text); say('woe', 2, home(v), text, ids(v), { villain: v.id }); }
  }
  // They learn for some years, go in when they think they can win, and go in anyway before they are too old
  function gather(v, p, level) {
    v.party = { from: YEAR(), to: 0, level, who: band(R, W, p, v.realm || v.phase === LURKS ? 6 : 4) }; v.hunts.push(v.party); const text = `${called(v.party.who)} meet in ${placeName(p)} and swear to end ${title(v)}.`; note(v, text); if (v.phase !== LURKS) say('people', 1, p, text, ids(v, lord(p)), { villain: v.id });
  }
  // Says whether the villain is dead
  function hunted(v, p, chance, level) {
    const g = v.party, beast = v.phase === LURKS; if (!g) { if (R() < chance) gather(v, p, level); return false; } g.level = Math.min(20, g.level + 1.5 + 2.5 * R()); const c = odds(need(v), g.level, g.who.length), years = YEAR() - g.from; if (c < 0.5 && years < 20) return false;
    const at = beast ? W.whereis(v.lair) : placeName(home(v)), all = called(g.who); if (c < 0.02) { const text = `${all} give up after ${years} years. ${title(v)}, ${beast ? 'is more than they can handle' : 'has grown faster than they have'}.`; note(v, text); if (!beast) say('people', 1, home(v), text, ids(v), { villain: v.id }); part(v); return false; }
    const win = R() < c, [back, lost] = survivors(R, g.who, win, c);
    if (win) { praise(W, g.who, `${title(v)},`); const text = `After ${years} years of preparing, ${all} ${beast ? `kill ${title(v)}, ${at}` : `fight their way into ${at} and kill ${title(v)}`}. ${losses(lost)}`; if (beast) { const cr = v.cr; gone(v, text); W.slain(v.lair, text); W.hail(p, cr, text, back[0], { villain: v.id }); } else fall(v, text); return true; }
    if (back.length) v.lore = Math.min(10, v.lore + 2); else hone(v, 0.4); const text = `${all} ${beast ? `go after ${title(v)}, ${at}` : `get as far as ${title(v)}, in ${at}`}. ${!back.length ? 'None of them comes back.' : back.length > lost.length ? `They have to flee${lost.length ? `, and ${losses(lost).slice(0, -1)}` : ''}, but now somebody knows how ${v.name} can be hurt.` : `Only ${list(back.map((m) => m.name))} ${back.length > 1 ? 'come' : 'comes'} back, but now somebody knows how ${v.name} can be hurt.`}`; note(v, text); if (beast && lost.length) { v.lair.log.push([YEAR(), `${list(lost.map((m) => m.name))} went in and never came out.`]); v.lair.fresh = true; } if (!beast || v.cr >= 13) say('people', beast ? 1 : 2, home(v), text, beast ? ids(v, lord(v.p)) : ids(v), { villain: v.id }); part(v); return false;
  }

  /* ---------- monsters with a name ---------- */

  // Dragons, liches and their like are villains too, from the day they move in. g: see guestAt in haunts.js. They stay at their place, raid the country, grow with the years, and parties go after them
  function settle(q, g, m) {
    const v = { id: V.length, kind: m.color ? DRAGON : m.name === 'a vampire' ? 3 : /lich|mummy/.test(m.name) ? 0 : MONSTER, what: m.color ? `${m.color} dragon` : m.name.replace(/^an? /, ''), clever: !!m.color || CLEVER.test(m.name), name: g[3], lair: q, age: g[4], m, p: q.p, born: YEAR(), end: 0, fate: '', phase: LURKS, host: 0, might: 0, realm: null, aim: null, rest: 0, cr: m.color ? aged(m, g[4]) : m.cr, lore: 0, hunts: [], party: null, log: [], most: 0, mine: false, fresh: true }; V.push(v); g[5] = v.id; note(v, `${title(v)}, moves in ${W.whereis(q)}.`);
  }
  const aged = (m, age) => (age < 100 ? m.cr[0] + ((m.cr[1] - m.cr[0]) * age) / 100 : age < 800 ? m.cr[1] + ((m.cr[2] - m.cr[1]) * (age - 100)) / 700 : m.cr[2] + Math.min(4, (age - 800) / 300));
  const gone = (v, text) => { if (v.phase === 3) return; part(v); v.end = YEAR(); v.phase = 3; v.fate = text; note(v, text); };
  function lurk(v) {
    if (v.m.color) { v.cr += aged(v.m, v.age + 5) - aged(v.m, v.age); v.age += 5; } else if (v.cr < v.m.cr + 5) v.cr += 0.008 * (v.m.cr + 5 - v.cr);
    let p = v.p; for (let e = first[v.p]; e < first[v.p + 1]; e++) if (town[to[e]] > town[p] && W.kind[e] !== SEA) p = to[e]; if (v.party || pop[p] > 2) hunted(v, p, 0.005 + 0.004 * Math.min(5, v.lair.hoard || 0), 3 + 5 * R() + v.cr / 6);
  }
  // The clever ones may want more than cattle one day
  function emerge(v) {
    const s = lord(v.p), T = VILLAINS[v.kind], text = `${title(v)}, has had enough of cattle and wants the country. ${cap(T.host)} gather ${W.whereis(v.lair)}.`; v.phase = 0; v.host = 1 + 0.03 * pop[v.p]; v.might = (35 + 0.55 * Math.min(900, s ? s.power : 40)) * (0.9 + 0.6 * R()); v.rest = W.year + 5 + 8 * R(); W.vacate(v.lair, `${v.name} left to rule the country around.`); note(v, text); say('woe', 2, v.p, text, s ? [s.id] : [], { villain: v.id });
  }

  function live() { // five years
    if (o.wild && R() < 0.011 * o.wild && V.filter((v) => v.phase < 2).length < 2) { const old = V.filter((v) => v.phase === LURKS && v.clever && v.cr >= 12); if (old.length && R() < 0.35) emerge(old.map((v) => [v, v.cr * (0.5 + R())]).sort((a, b) => b[1] - a[1])[0][0]); else { let p = -1, top = 0; for (let k = 0; k < 40; k++) { const q = Math.floor(R() * N), v = Math.min(1, pop[q] / 20) * (0.3 + ruin[q] + 0.6 * poor[q] + 0.4 * L.ley[q]) * (own[q] === NOBODY ? 0.5 : 1.1 - loyal[q]) * R(); if (v > top) { top = v; p = q; } } const l = VILLAINS.map((_, i) => i).filter((i) => i < PLACED && (o.magic > 0 || !VILLAINS[i].magic)); if (p >= 0 && top > 0.05) come(p, l[Math.floor(R() * l.length)]); } }
    for (const v of V) {
      if (v.phase === 3) continue; if (v.phase === LURKS) { lurk(v); continue; } const T = VILLAINS[v.kind]; if (v.phase === 2) { if (W.year > v.rest) { v.phase = 0; v.rest = W.year + 12; v.might = Math.max(v.might, 60); const text = `${title(v)}, is back. Near ${placeName(v.p)} people bolt their doors again.`; note(v, text); say('woe', 2, v.p, text, [], { villain: v.id }); } continue; }
      if (v.phase === 0) { // in hiding: followers come, and those who can leave
        const p = v.p; W.danger[p] = 1; v.host += 0.4 + 0.02 * pop[p] * (0.5 + poor[p] + ruin[p]); v.might *= 1.08; pop[p] *= 1 - T.rot; loyal[p] -= 0.04; if (T.cult) { const k = v.faith; for (let e = first[p]; e < first[p + 1]; e++) if (R() < 0.3) W.cast.win(to[e], k, 0.1); W.cast.win(p, k, 0.15); } grow(v); if (hunted(v, p, 0.03 * Math.min(1.5, (town[p] + 2) / 12), 2 + 4 * R())) continue; if (W.year > v.rest) rise(v); continue;
      }
      const t = v.realm; if (!t || t.dead || !t.n || own[t.seat] !== t.id && !t.prov.some((p) => own[p] === t.id)) { beaten(v); continue; } rule(t, v); grow(v); v.p = t.seat; if (t.n > v.most) v.most = t.n;
      let dead = 0; for (const x of W.pairs.values()) if (x.war && (x.a === t.id || x.b === t.id)) dead += x.war.dead - (x.war.seen2 || 0), (x.war.seen2 = x.war.dead);
      v.host = v.host * 0.97 + 0.012 * t.pop + (v.kind === 0 ? 0.5 : 0.1) * Math.max(0, dead); v.might = Math.min(v.might * 0.985 + 0.02 * t.power + (v.kind === 0 ? 0.35 : 0.1) * Math.max(0, dead), 3500); for (const p of t.prov) if (own[p] === t.id) { loyal[p] = Math.max(loyal[p], 0.5); if (T.rot > 0.02) pop[p] *= 1 - T.rot * 0.5; if (v.kind === 4 && R() < 0.01) blight[p] = 0.6; }
      if (W.year > v.rest && t.wars < (v.might > 400 ? 3 : 2)) { const u = target(v, t); if (u && war(v, t, u)) v.rest = W.year + 5 + 5 * R(); }
      if (t.n > 22) for (const u of t.near) { if (u.dead || u.villain || u.liege === t || u.wars > 1) continue; const x = W.pair(t.id, u.id); if (!x.war && W.year > x.peace && R() < 0.22) { W.declare(u.id, t.id, x, 'fear', null, true); if (x.war) { x.war.told = true; if (!v.league) { v.league = true; const text = `The neighbors of ${title(v)}, forget their quarrels. ${cap(realmName(u))} marches first.`; note(v, text); say('war', 3, u.seat, text, ids(v, u), { villain: v.id }); } } } }
      const free = t.near.filter((u) => !u.dead && !u.villain); if (hunted(v, free.length ? free[Math.floor(R() * free.length)].seat : v.p, 0.03 + 0.3 * Math.min(1, t.n / 120) + 0.06 * Math.min(1, (W.year - v.born) / 100), 4 + 5 * R() + 3 * Math.min(1, t.n / 300))) continue; if (!T.dead && W.year > v.born + 70) fall(v, `${title(v)}, dies old and in bed, and the captains fight over what is left.`);
    }
  }
  const lift = (t) => (t.villain ? t.villain.might : 0), nearest = (p, beast = false) => { let best = null, d = beast ? 60 : 1e9; /* a monster only counts at its own place */ for (const v of V) if (beast ? v.phase === LURKS : v.phase < 3) { const x = W.far(p, home(v)); if (x < d) { d = x; best = v; } } return best; };
  const picture = () => Float32Array.from(V.filter((v) => v.phase !== 3).flatMap((v) => [v.id, v.phase, home(v), v.realm ? v.realm.id : -1, v.host, v.might, v.cr, need(v), v.party ? v.party.level : 0]));
  return { V, come, rise, fall, live, lift, nearest, picture, war, title, hone, settle, gone, note };
}
