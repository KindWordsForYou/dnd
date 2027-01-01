import { clamp, smooth } from './noise.js';
import { NOBODY } from './land.js';
import { ASSEMBLY, MERCHANTS, LAW, HERMIT, COMMON, REASON, HARMONY, RANK, TIGHT, OPEN, WAR } from './people.js';

// How people make a living. Small: what a typical family of a province harvests, owes and keeps decides how many children live, who loses the land and who has had enough.
// Large: realms tax, mint, borrow and trade with one another, and a bankruptcy travels like a sickness. Money is counted in what a thousand people need to live for a year.
// Single families are not kept here: families.js brings those of a place to life when somebody asks.

// What lands sell. best: how well a province suits; bit: the craft it takes; worth: how much of it is worth carrying far
export const WARES = [
  { name: 'grain', worth: 0.5, best: (L, p) => L.soil[p] * L.season[p] }, { name: 'cloth', worth: 1, best: (L, p) => 0.6 * L.graze[p] + 0.35 * L.soil[p] * (1 - L.jungle[p]) }, { name: 'wine and oil', worth: 1, best: (L, p) => smooth(8, 13, L.warm[p]) * smooth(23, 17, L.warm[p]) * (0.3 + 0.7 * L.soil[p]) * (1 - L.cold[p]) }, { name: 'timber and furs', worth: 0.7, best: (L, p) => 0.8 * L.forest[p] * (0.4 + L.cold[p]) },
  { name: 'fish', worth: 0.5, best: (L, p) => 0.7 * L.fish[p] }, { name: 'horses and cattle', worth: 0.8, best: (L, p) => 0.9 * L.graze[p] * (1 - 0.5 * L.soil[p]) }, { name: 'spices', worth: 2.2, best: (L, p) => 0.8 * L.jungle[p] }, { name: 'silk', worth: 2.4, bit: 'WRITE', best: (L, p) => 0.7 * L.rice[p] * L.soil[p] },
  { name: 'iron', worth: 0.9, bit: 'IRON', ore: ['Iron'] }, { name: 'copper and tin', worth: 1.2, bit: 'BRONZE', ore: ['Copper', 'Tin'] }, { name: 'silver and gold', worth: 2.5, ore: ['Lead and silver', 'Gold'] }, { name: 'salt', worth: 1, ore: ['Salt'] }, { name: 'gems', worth: 2, ore: ['Gems'] }, { name: 'star metal and mithral', worth: 3, bit: 'IRON', ore: ['Mithral', 'Adamantine'] }, { name: 'coal', worth: 0.5, bit: 'STEAM', ore: ['Coal'] },
  { name: 'books and fine work', worth: 1.8, bit: 'WRITE', town: true },
];
const NW = WARES.length;
export const MORE = { take: 24, taxes: 25, tolls: 26, mint: 27, due: 28, army: 29, court: 30, interest: 31, tribute: 32, strain: 33, bond: 34, power: 35, skill: 36, hunger: 37, gold: 38, debt: 39, out: 40, trust: 41 }, FRIENDS = [9, 11, 13, 42, 44, 46], SELLS = [15, 16, 17, 48, 49, 50]; // where the rest stands: a year's income and spending, how the realm holds together, then partners and wares four to six
export const BOOK = 51; // numbers for each realm in a picture: id, output per head, tax, treasury and debt (both in years of taxes), prices, inequality, trade (share of output), army (share of output), then three partners with their shares, then three wares, then the share of slaves, the power of the great houses, ships of war, who comes to the throne (see HEIRS in houses.js), whether its coast is closed, and how many may live by their own law

export function economyOf(W) {
  const { L, r, N, S, C, first, to, pop, town, rich, roof, ruin, own, folk, craft, flow, fare, bound, poor, price, say, cap, realmName, placeName, bit, G, NG } = W, realmOf = (p) => (own[p] === NOBODY ? null : S[own[p]]);
  const fits = WARES.map((w) => { const a = new Float32Array(N); for (let p = 0; p < N; p++) a[p] = w.ore ? Math.min(1, 1.4 * w.ore.reduce((t, g) => t + L.ore[p * NG + G[g]], 0)) : w.best ? w.best(L, p) : 0; return a; }), ports = Float32Array.from({ length: N }, (_, p) => 1 + (L.coast[p] ? 1.3 : 0) + 0.8 * smooth(300, 3000, L.river[p])); // how much food can be brought to a town there

  /* ---------- a family ---------- */

  // One year of a typical family: the harvest it brings in (1: what it needs), less taxes and rent, plus what it earns at the market. full: people in the province against what the land feeds.
  // Leaves behind fare (what they have to live on), poor (how many can't) and bound (how many work the land of others)
  function household(p, s, full) {
    const harvest = Math.min(2.1, 1.1 / Math.sqrt(full + 0.05)), v = s ? s.v : C[folk[p]].v, rank = v[RANK] > 0 ? v[RANK] : 0, tax = s ? s.tax : 0.01, rent = s ? 0.16 + 0.22 * rank : 0.08, b = bound[p], market = Math.min(0.3, (0.2 * rich[p]) / (pop[p] + 2)), left = harvest * (1 - tax) * (1 - rent * b) + market - 0.12 * (price[p] - 1) * b;
    const bad = b * smooth(1.25, 0.7, left) + (1 - b) * 0.55 * smooth(1.1, 0.6, left), scarce = full < 0.6 ? 0.6 - full : 0; fare[p] = left; poor[p] = bad;
    let aim = s ? 0.12 + 0.5 * rank + 0.3 * bad + (s.idea === COMMON ? -0.45 : s.idea === ASSEMBLY ? -0.15 : s.idea === LAW ? 0.04 : 0) : 0.08; if (scarce) aim += v[TIGHT] > 0.25 && rank > 0.35 ? 0.5 * scarce : -0.6 * scarce; // where hands are few, families can ask for more, or their lords tie them to the soil: both happened after the Black Death
    bound[p] = clamp(b + 0.07 * (aim - b), 0, 0.92); return left;
  }

  /* ---------- a realm ---------- */

  const BASE = (s) => (s.idea === ASSEMBLY ? 0.05 : s.idea === MERCHANTS ? 0.055 : s.idea === LAW ? 0.095 : s.idea === HARMONY ? 0.06 : 0.07) * (s.craft & bit.WRITE ? 1.15 : 0.7) * (1 + 0.2 * s.v[RANK]) * s.levy * (s.edict ? s.edict.tax : 1), rate = (s) => (s.idea === ASSEMBLY || s.idea === MERCHANTS ? 0.05 : s.idea === LAW || s.idea === REASON ? 0.08 : 0.13); // councils of taxpayers borrow cheaply, because the lenders sit in them
  function books(s) { // five years of taxes, tolls, mines, armies and interest
    const got = s.due, reach = 0.5 + (s.craft & bit.WRITE ? 0.2 : 0) + (s.craft & bit.COIN ? 0.12 : 0) + (s.craft & bit.ROADS ? 0.1 : 0), mint = s.craft & bit.COIN ? 0.02 * Math.min(1, s.has[G.Gold] + s.has[G['Lead and silver']]) * s.out : 0, taxes = s.tax * s.out * reach * (1 - 0.25 * Math.min(1, s.strain)) * (1 - 0.22 * s.lords) * (W.year - s.charter < 150 ? 0.9 : 1), take = taxes + 0.05 * s.vol + mint + got; s.take = take + 0.01; s.due = 0; // due: tribute from vassals
    s.army = 0.03 * (1 + 0.5 * Math.max(0, s.v[WAR])) + (s.wars ? 0.035 : 0) - (s.liege ? 0.01 : 0); const spend = (s.army + 0.018 * (1 + Math.max(0, s.v[RANK]))) * s.out * (0.6 + 0.4 * s.skill < 0.75 ? 1.12 : 1), owed = s.debt * rate(s); if (s.liege) s.liege.due += 0.12 * take; s.gold += (take - spend - owed - (s.liege ? 0.12 * take : 0)) * 5; s.sheet = [take, taxes, 0.05 * s.vol, mint, got, spend * s.army / (s.army + 0.018 * (1 + Math.max(0, s.v[RANK]))), spend * (1 - s.army / (s.army + 0.018 * (1 + Math.max(0, s.v[RANK])))), owed, s.liege ? 0.12 * take : 0];
    const base = BASE(s); if (s.gold < 0) {
      const lender = s.friend && !s.friend.dead && s.friend.gold > -s.gold ? s.friend : null, limit = (s.craft & bit.COIN ? 1 : 0.2) * (rate(s) < 0.1 ? 9 : 5) * s.take; if (s.debt - s.gold < limit) { s.debt -= s.gold; if (lender) { lender.gold += s.gold; s.owes = lender; } s.gold = 0; } else broke(s);
      s.tax = Math.min(0.24, s.tax + 0.006 * (s.idea === ASSEMBLY ? 0.5 : 1)); if (s.tax > 1.6 * base) s.strain += 0.012;
    } else { if (s.debt > 0) { const pay = Math.min(s.debt, 0.5 * s.gold); s.debt -= pay; s.gold -= pay; if (s.owes && !s.owes.dead) s.owes.gold += pay; } if (s.gold > 3 * s.take) s.gold -= 0.25 * (s.gold - 3 * s.take); /* palaces, temples, feasts */ s.tax += 0.12 * (base - s.tax); }
    s.price += (1 + 1.2 * mint / (0.02 * s.out + 0.01) * 0.12 - s.price) * 0.12;
  }
  // A treasury is empty and nobody lends any more: the ruler thins the coin, or stops paying, and the lender goes down too
  function broke(s) {
    const size = s.n > 150 ? 3 : s.n > 80 ? 2 : 1, coin = s.craft & bit.COIN && (r() < 0.5 || !s.owes || s.owes.dead) && s.price < 2; s.strain += 0.1; if (coin) { s.price += 0.35 + 0.3 * r(); s.gold = 0.3 * s.take; if (s.n > 40) say('trade', size, s.seat, `${s.lord} has the coins of ${realmName(s)} melted down and struck again with less silver${s.wars ? ', to pay the army' : ''}. Bread costs more every month.`, [s.id]); return; }
    const t = s.owes && !s.owes.dead ? s.owes : null, lost = 0.8 * s.debt; s.debt *= 0.1; s.gold = 0; s.owes = null; s.until2 = W.year + 20; let hit = false; if (t && lost > 0.8 * t.take) { t.gold -= lost; hit = true; t.strain += 0.06; town[t.seat] *= 0.88; W.pair(s.id, t.id).grudge += 0.25; }
    if (s.n > 40) say('trade', hit ? Math.min(3, size + 1) : size, s.seat, `${realmName(s)[0].toUpperCase()}${realmName(s).slice(1)} can't pay its debts any more${hit ? `, and the bankers of ${placeName(t.seat)} in ${realmName(t)} are ruined with it` : ''}.`, hit ? [s.id, t.id] : [s.id]);
  }

  /* ---------- the world ---------- */

  // What every realm has to sell, counted now and then
  function survey(alive) {
    for (const s of alive) s.wares = new Float32Array(NW); const need = WARES.map((w) => (w.bit ? bit[w.bit] : 0)); for (let p = 0; p < N; p++) { const s = realmOf(p); if (!s) continue; const c = craft[p], a = s.wares; for (let w = 0; w < NW; w++) { if (need[w] && !(c & need[w])) continue; const x = WARES[w].town ? Math.min(1, town[p] / 40) * 0.8 : fits[w][p]; if (x > 0.05) a[w] += x * x * WARES[w].worth * (1 + 0.05 * pop[p]); } }
    for (const s of alive) { let l = 0; for (const x of s.wares) l += x * x; s.wide = Math.sqrt(l) || 1; }
  }
  const open = (s) => (s.idea === HERMIT ? 0.15 : s.idea === MERCHANTS ? 1.5 : 1) * (1 + 0.4 * s.v[OPEN]) * (s.craft & bit.COIN ? 1.2 : 0.8);
  // Trade between two realms grows with what both produce and shrinks with the way, nearly with its square (Barjamovic et al. 2019); most of all where one has what the other lacks
  function deal(x, s, t) {
    if (!s.wares || !t.wares) return; if (x.war || W.year < (x.ban || 0)) { x.vol *= 0.4; return; } let same = 0; for (let w = 0; w < NW; w++) same += s.wares[w] * t.wares[w]; same /= s.wide * t.wide; const far = Math.max(1, W.far(s.seat, t.seat) / 350) * (x.sea >= x.len * 0.5 ? 0.6 : 1), least = Math.min(s.out, t.out), v = Math.min(0.08 * least, (0.00006 * s.out * t.out * open(s) * open(t) * (1.35 - same) * (x.ally ? 1.4 : 1)) / far ** 1.9);
    x.vol += 0.3 * (v * (s.block || t.block ? 0.4 : 1) - x.vol); s.vol += x.vol; t.vol += x.vol; if (x.vol > s.best) { s.best = x.vol; s.friend = t; } if (x.vol > t.best) { t.best = x.vol; t.friend = s; } const l = x.vol / (least + 0.01); if (!x.known && l > 0.045 && least > 14000) { x.known = true; const [a, b] = s.out > t.out ? [s, t] : [t, s]; say('trade', Math.min(2, 1 + (least > 30000)), b.seat, `Merchants of ${realmName(a)} and ${realmName(b)} grow rich on each other: ${wares(b)} for ${wares(a, b)}.`, [a.id, b.id]); }
    if (l > 0.008 && r() < 0.004 * (1 - s.v[OPEN]) * (1 + x.grudge) && s.idea !== MERCHANTS && s.v[OPEN] < 0) { x.ban = W.year + 15 + 25 * r(); x.grudge = Math.min(1, x.grudge + 0.12); if (least > 14000) say('trade', 1, s.seat, `${cap(realmName(s))} closes its markets to the merchants of ${realmName(t)}.`, [s.id, t.id]); }
  }
  const wares = (s, t = null) => { let best = 0, top = -1; for (let w = 0; w < NW; w++) { const v = s.wares[w] / s.wide - (t ? t.wares[w] / t.wide : 0) * 0.8; if (v > top) { top = v; best = w; } } return WARES[best].name; };
  const books3 = (alive, pairs) => { // for the picture
    const by = new Map(); for (const x of pairs.values()) if (x.vol > 0) for (const [a, b] of [[x.a, x.b], [x.b, x.a]]) { const l = by.get(a); if (!l) by.set(a, [[b, x.vol]]); else { l.push([b, x.vol]); if (l.length > 12) { l.sort((p, q) => q[1] - p[1]); l.length = 6; } } } const out = new Float32Array(alive.length * BOOK); let i = 0;
    for (const s of alive) { const l = (by.get(s.id) || []).sort((p, q) => q[1] - p[1]), top = s.wares ? [...s.wares.keys()].filter((w) => s.wares[w] > 0).sort((a, b) => s.wares[b] - s.wares[a] || a - b) : [], o = Math.max(1, s.out); out.set([s.id, s.out / (s.pop + 0.01), s.tax, s.gold / s.take, s.debt / s.take, s.price, s.gap, s.vol / o, s.army, l[0]?.[0] ?? -1, (l[0]?.[1] || 0) / o, l[1]?.[0] ?? -1, (l[1]?.[1] || 0) / o, l[2]?.[0] ?? -1, (l[2]?.[1] || 0) / o, top[0] ?? -1, top[1] ?? -1, top[2] ?? -1, s.bondage, s.lords, s.fleet, s.rule, s.block > W.year ? 1 : 0, s.rights.size, ...(s.sheet || [0, 0, 0, 0, 0, 0, 0, 0, 0]), s.strain, s.bond, s.power, s.skill, s.hunger, s.gold, s.debt, s.out, s.trust ?? 0.5, ...[3, 4, 5].flatMap((k) => [l[k]?.[0] ?? -1, (l[k]?.[1] || 0) / o]), top[3] ?? -1, top[4] ?? -1, top[5] ?? -1], i); i += BOOK; } return out;
  };
  return { household, books, survey, deal, picture: books3, ports };
}
