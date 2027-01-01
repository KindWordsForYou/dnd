import { rng, clamp } from './noise.js';
import { NOBODY } from './land.js';
import { word, WARRIORS, HOLY } from './people.js';
import { CRUEL, CONQUER } from './cast.js';

// Villains: somebody settles near a town, gathers followers, takes the town and goes on from there. Neighbors stand together against them, and heroes try their luck.
// might counts like the power of a realm (see weigh in history.js) and comes on top of what the conquered land gives. Some grow on their own where land is wild, others are placed by you (acts.js).
// dead: no old age, and sometimes they come back. host: who follows them. feeds: what makes them stronger. style: what their realm is called
export const VILLAINS = [
  { name: 'Necromancer', magic: true, dead: true, host: 'the dead', style: (n) => `Dominion of ${n}`, comes: (n, a) => `${n}, a necromancer, moves into an old crypt near ${a}. The graves there stand open in the morning.`, feeds: 'every battle and every grave', rot: 0.03 },
  { name: 'Warlord', host: 'sellswords', style: (n) => `Warhost of ${n}`, comes: (n, a) => `${n} pitches a camp near ${a} and pays well. Everybody with a sword and no home goes there.`, feeds: 'plunder', rot: 0.015 },
  { name: 'Cult leader', host: 'believers', style: (n) => `Flock of ${n}`, comes: (n, a) => `${n} preaches in a barn near ${a}. Those who go to listen don't come home.`, feeds: 'the poor and the desperate', rot: 0.01, cult: true },
  { name: 'Vampire lord', magic: true, dead: true, host: 'thralls', style: (n) => `Night Court of ${n}`, comes: (n, a) => `Somebody buys the empty castle near ${a}: ${n}, who never visits by day.`, feeds: 'blood', rot: 0.025 },
  { name: 'Demon lord', magic: true, dead: true, host: 'fiends', style: (n) => `Burning Throne of ${n}`, comes: (n, a) => `A circle burns in the fields near ${a}, and ${n} steps out of it.`, feeds: 'fear', rot: 0.05 },
  { name: 'Mad archmage', magic: true, host: 'golems and apprentices', style: (n) => `Tower of ${n}`, comes: (n, a) => `A tower stands near ${a} that wasn't there yesterday. ${n} lives in it and wants to be left alone, for now.`, feeds: 'old magic', rot: 0.01 },
  { name: 'Bandit king', host: 'outlaws', style: (n) => `Free Blades of ${n}`, comes: (n, a) => `The robbers in the hills around ${a} follow one leader now: ${n}.`, feeds: 'rich roads', rot: 0.015 },
];
export const PHASES = ['gathers followers', 'rules and conquers', 'hides, beaten', 'gone'], DARK_ROW = 6;

export function villainsOf(W) {
  const { o, L, N, S, C, first, to, pop, town, ruin, rich, own, folk, loyal, blight, poor, walls, say, cap, realmName, placeName } = W, R = rng(o.seed * 577 + 13), V = [], lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), YEAR = () => Math.round(W.year);
  const note = (v, text) => { v.log.push([YEAR(), text]); v.fresh = true; }, title = (v) => `${v.name}, the ${VILLAINS[v.kind].name.toLowerCase()}`, home = (v) => (v.realm ? v.realm.seat : v.p), ids = (v, ...l) => [...(v.realm ? [v.realm.id] : []), ...l.filter((s) => s && s !== v.realm).map((s) => s.id)];

  // Somebody comes to p. hard: how strong, 1 as usual
  function come(p, kind, about = null, hard = 1) {
    const T = VILLAINS[kind], s = lord(p), v = { id: V.length, kind, name: word(R, C[folk[p]].mother, 2), p, born: about?.year ?? YEAR(), end: 0, fate: '', phase: 0, host: 1 + 0.03 * pop[p], might: hard * (35 + 0.55 * Math.min(900, s ? s.power : 40)) * (0.7 + 0.6 * R()), realm: null, aim: null, rest: W.year + 8 + 12 * R(), log: [], most: 0, mine: !!about, fresh: true }; V.push(v);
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
    const t = v.realm, p = home(v); v.end = YEAR(); v.phase = 3; v.fate = text; v.might = 0; note(v, text); say('people', 3, p, text, ids(v), { ...about, villain: v.id }); W.site('tomb', p, `${v.kind === 4 ? 'Scorched circle' : v.kind === 5 ? 'Broken tower' : 'Grave'} of ${v.name}`, { size: 3, by: v.name, why: text, realm: t ? t.id : -1 });
    if (t && !t.dead) { t.villain = null; t.style = ''; W.crown(t, W.hero(p), W.from()); t.bond = 0.45; if (t.n > 4) W.shatter(t, `when ${v.name} is gone`); if (!t.dead) W.rename(t); } v.realm = null;
  }
  const beaten = (v) => { v.realm = null; if (VILLAINS[v.kind].dead && R() < 0.6) { v.phase = 2; v.rest = W.year + 60 + 160 * R(); v.might *= 0.5; const text = `The realm of ${title(v)}, is gone. No body is found.`; note(v, text); say('fall', 2, v.p, text, [], { villain: v.id }); } else { v.end = YEAR(); v.phase = 3; v.fate = `${title(v)}, loses the last town and is never seen again.`; note(v, v.fate); say('fall', 2, v.p, v.fate, [], { villain: v.id }); } };
  const target = (v, t) => { if (v.aim && !v.aim.dead && v.aim.n) return v.aim; v.aim = null; let best = null, top = -1; for (const u of t.near) { if (u.dead || u.villain || u.liege === t) continue; const d = (1 + 0.5 * R()) * Math.min(3, t.power / (u.power + 1)) * (1 + 0.02 * Math.min(30, u.n)); if (d > top) { top = d; best = u; } } return best; };
  const war = (v, t, u) => { const x = W.pair(t.id, u.id); if (x.war) return false; if (u.liege === t || t.liege === u) W.release(u.liege === t ? u : t); W.declare(t.id, u.id, x, 'doom', null, true); if (!x.war) return false; x.war.told = true; x.seen ||= 1; say('war', u.n > 40 ? 3 : 2, u.seat, `${title(v)}, sends ${VILLAINS[v.kind].host} against ${realmName(u)}.`, ids(v, u), { villain: v.id }); return true; };
  const hero = (v, p, chance) => { if (R() > chance) return false; const who = W.hero(p), from = W.from(); W.famed.push({ year: YEAR(), name: who, from, p, what: `killed ${title(v)},` }); fall(v, `${who}, from ${from} near ${placeName(p)}, gets to ${title(v)}, and ends it.`); return true; };

  function live() { // five years
    if (o.wild && R() < 0.011 * o.wild && V.filter((v) => v.phase < 2).length < 2) { let p = -1, top = 0; for (let k = 0; k < 40; k++) { const q = Math.floor(R() * N), v = Math.min(1, pop[q] / 20) * (0.3 + ruin[q] + 0.6 * poor[q] + 0.4 * L.ley[q]) * (own[q] === NOBODY ? 0.5 : 1.1 - loyal[q]) * R(); if (v > top) { top = v; p = q; } } const l = VILLAINS.map((_, i) => i).filter((i) => o.magic > 0 || !VILLAINS[i].magic); if (p >= 0 && top > 0.05) come(p, l[Math.floor(R() * l.length)]); }
    for (const v of V) {
      if (v.phase === 3) continue; const T = VILLAINS[v.kind]; if (v.phase === 2) { if (W.year > v.rest) { v.phase = 0; v.rest = W.year + 12; v.might = Math.max(v.might, 60); const text = `${title(v)}, is back. Near ${placeName(v.p)} people bolt their doors again.`; note(v, text); say('woe', 2, v.p, text, [], { villain: v.id }); } continue; }
      if (v.phase === 0) { // in hiding: followers come, and those who can leave
        const p = v.p; W.danger[p] = 1; v.host += 0.4 + 0.02 * pop[p] * (0.5 + poor[p] + ruin[p]); v.might *= 1.08; pop[p] *= 1 - T.rot; loyal[p] -= 0.04; if (T.cult) { const k = v.faith; for (let e = first[p]; e < first[p + 1]; e++) if (R() < 0.3) W.cast.win(to[e], k, 0.1); W.cast.win(p, k, 0.15); } if (hero(v, p, 0.05 * Math.min(1.5, (town[p] + 2) / 12) * Math.min(1, 120 / v.might))) continue; if (W.year > v.rest) rise(v); continue;
      }
      const t = v.realm; if (!t || t.dead || !t.n || own[t.seat] !== t.id && !t.prov.some((p) => own[p] === t.id)) { beaten(v); continue; } rule(t, v); v.p = t.seat; if (t.n > v.most) v.most = t.n;
      let dead = 0; for (const x of W.pairs.values()) if (x.war && (x.a === t.id || x.b === t.id)) dead += x.war.dead - (x.war.seen2 || 0), (x.war.seen2 = x.war.dead);
      v.host = v.host * 0.97 + 0.012 * t.pop + (v.kind === 0 ? 0.5 : 0.1) * Math.max(0, dead); v.might = Math.min(v.might * 0.985 + 0.02 * t.power + (v.kind === 0 ? 0.35 : 0.1) * Math.max(0, dead), 3500); for (const p of t.prov) if (own[p] === t.id) { loyal[p] = Math.max(loyal[p], 0.5); if (T.rot > 0.02) pop[p] *= 1 - T.rot * 0.5; if (v.kind === 4 && R() < 0.01) blight[p] = 0.6; }
      if (W.year > v.rest && t.wars < (v.might > 400 ? 3 : 2)) { const u = target(v, t); if (u && war(v, t, u)) v.rest = W.year + 5 + 5 * R(); }
      if (t.n > 22) for (const u of t.near) { if (u.dead || u.villain || u.liege === t || u.wars > 1) continue; const x = W.pair(t.id, u.id); if (!x.war && W.year > x.peace && R() < 0.22) { W.declare(u.id, t.id, x, 'fear', null, true); if (x.war) { x.war.told = true; if (!v.league) { v.league = true; const text = `The neighbors of ${title(v)}, forget their quarrels. ${cap(realmName(u))} marches first.`; note(v, text); say('war', 3, u.seat, text, ids(v, u), { villain: v.id }); } } } }
      if (hero(v, t.near.find((u) => !u.dead)?.seat ?? v.p, 0.012 + 0.05 * Math.min(1, t.n / 120) + (W.year - v.born > 90 ? 0.04 : 0))) continue; if (!T.dead && W.year > v.born + 70) fall(v, `${title(v)}, dies old and in bed, and the captains fight over what is left.`);
    }
  }
  const lift = (t) => (t.villain ? t.villain.might : 0), nearest = (p) => { let best = null, d = 1e9; for (const v of V) if (v.phase < 3) { const x = W.far(p, home(v)); if (x < d) { d = x; best = v; } } return best; };
  const picture = () => Float32Array.from(V.filter((v) => v.phase < 3).flatMap((v) => [v.id, v.phase, home(v), v.realm ? v.realm.id : -1, v.host, v.might]));
  return { V, come, rise, fall, live, lift, nearest, picture, war, title };
}
