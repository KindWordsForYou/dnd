import { clamp, smooth } from './noise.js';
import { ELDERS, WARRIORS, ASSEMBLY, MERCHANTS, LAW, KINGS, HERMIT, REASON, RANK, WAR, word } from './people.js';

// Ruling houses: who follows whom, who marries whom, and who bows to whom. A throne goes to the strongest of a family, is shared among the heirs, or falls to the firstborn, and that decides
// how dangerous a ruler's death is (Kokkonen & Sundell 2014). Marriages keep the peace until somebody dies (Benzell & Cooke 2021). Ability runs in families, and marrying among
// themselves costs it (Ottinger & Voigtlaender 2020). Mighty realms leave strong neighbors their ruler and take tribute, until roads make it cheaper to rule them (Gerring et al. 2011).
export const HEIRS = ['the strongest of the family', 'all heirs, who divide the land', 'the firstborn', 'whoever the council elects'];
const TRADES = ['a family of smiths', 'a family of millers', 'a family of farmers', 'a family of shepherds', 'a family of fishers', 'a family of merchants', 'a family of soldiers'];

export function housesOf(W) {
  const { o, r, S, C, H, L, norm, say, cap, realmName, placeName, loyal, pop, town, own, ruin, folk, bit } = W, council = (s) => s.idea === ASSEMBLY || s.idea === MERCHANTS || s.idea === REASON, alive = (x) => x.wed && W.year < x.wed.until && x.wed.a === S[x.a].house && x.wed.b === S[x.b].house;

  // A new house. home: where its family comes from, so that families.js can show them there
  function house(s, name, more = {}) { H.push({ id: H.length, name, folk: s.folk, home: s.seat, born: Math.round(W.year), founder: s.lord, from: '', parent: null, gift: clamp(0.5 + 0.22 * norm(), 0.1, 0.95), blood: 0, kin: new Map(), lords: 0, realms: 0, most: 0, end: 0, ...more, id: H.length }); return H.length - 1; }
  const heirsOf = (s) => (council(s) ? 3 : s.herders > 0.55 || s.idea === ELDERS ? 0 : r() < 0.35 ? 1 : 0);
  const byname = (s) => { const g = s.deeds, l = []; if (g.won > 1 && s.n > 40) l.push('the Conqueror'); if (s.skill > 0.88 && s.n > 90 && W.year - s.since > 15) l.push('the Great'); if (g.built) l.push('the Builder'); if (s.strain > 1) l.push('the Hated'); if (g.lost > 1) l.push('the Unlucky'); if (s.skill < 0.12) l.push('the Mad'); if (g.law) l.push('the Lawgiver'); if (s.minor && W.year - s.since < 15) l.push('the Child'); if (!l.length && s.n > 50 && r() < 0.3) l.push(s.skill > 0.62 ? 'the Wise' : s.skill < 0.36 ? 'the Weak' : s.v[WAR] > 0.4 ? 'the Bold' : 'the Old'); return l[0] || ''; };
  // One ruler follows another. how: 'new' (a realm is born), 'heir', 'rising' (the old house is driven out)
  function follow(s, how, name = '', from = '') {
    const c = C[s.folk], old = s.house, h = old !== null ? H[old] : null, out = { end: '', heir: null }; if (s.lord && s.most > 12) { const by = byname(s); s.reigns.push([s.since, Math.round(W.year), s.lord, old, by]); if (s.n > 80 && /Great|Conqueror|Builder/.test(by) && how === 'heir') W.bury(s, `${s.lord} ${by}`, `${s.lord} ${by} ruled ${realmName(s)} for ${Math.max(1, Math.round(W.year - s.since))} years and was buried with everything a ruler needs.`); } const was = s.skill; s.lord = name || word(r, c.tongue, 2); s.since = Math.round(W.year); s.deeds = { won: 0, lost: 0, built: 0, law: 0 }; s.minor = false; if (s.rule === undefined) s.rule = heirsOf(s); else if (council(s)) s.rule = 3; else if (s.rule === 3) s.rule = heirsOf(s);
    if (s.rule === 3) { // a council picks, mostly among the same few families
      if (!s.great) s.great = old !== null ? [old] : []; if (s.great.length < 2 || r() < 0.18) { s.great.push(house(s, word(r, c.tongue, 2), from ? { from } : {})); if (s.great.length > 5) s.great.shift(); } s.house = s.great[Math.floor(r() * s.great.length)]; s.skill = clamp(0.53 + 0.22 * norm(), 0.1, 0.95); H[s.house].lords++; return out;
    }
    const grab = h ? 0.2 * Math.min(1.4, s.strain) * (s.rule === 2 ? 0.4 : 1) * (1.3 - s.bond) : 0, gone = h ? 0.07 + 0.25 * h.blood : 0, d = r(); let keep = how === 'heir' && h && d > grab + gone;
    if (keep) { s.skill = clamp(0.25 * was + 0.35 * h.gift + 0.2 + 0.3 * norm() - 0.5 * h.blood, 0.04, 1); if (r() < 0.1) { s.minor = true; s.skill *= 0.5; } }
    else { if (how === 'heir' && h) { out.end = d < grab ? 'seized' : 'extinct'; out.house = h; } s.house = house(s, word(r, c.tongue, 2), { from: from || (how !== 'heir' && r() < 0.3 ? TRADES[Math.floor(r() * TRADES.length)] : '') }); s.skill = clamp(0.45 * H[s.house].gift + 0.3 + 0.3 * norm(), 0.05, 1); }
    H[s.house].lords++; if (s.rule < 2 && s.craft & bit.WRITE && r() < 0.05 + (s.idea === LAW || s.idea === KINGS ? 0.1 : 0) + (s.near.some((t) => t.rule === 2) ? 0.1 : 0)) { s.rule = 2; if (s.n > 40) say('people', s.n > 120 ? 2 : 1, s.seat, `${s.lord} decrees that the throne of ${realmName(s)} goes to the firstborn from now on, and not to whoever takes it.`, [s.id]); }
    return out;
  }
  // The new ruler looks for a husband or a wife in a house next door
  function wed(s, near) {
    if (council(s) || s.n < 5 || s.idea === HERMIT) return; const l = near.filter((t) => !council(t) && t.house !== null && t.house !== s.house && t.n > 0.15 * s.n && !(W.K[s.creed].strict > 0.6 && t.creed !== s.creed)); if (!l.length || r() > 0.55) return; const t = l[Math.floor(r() * l.length)], x = W.pair(s.id, t.id); if (x.war || alive(x)) return; match(x, s, t);
  }
  function match(x, s, t) { const a = H[s.house], b = H[t.house], close = a.kin.get(t.house) || 0; x.wed = { a: S[x.a].house, b: S[x.b].house, until: W.year + 15 + 30 * r(), since: W.year }; x.claim = 0; for (const [p, q] of [[a, b], [b, a]]) { p.kin.set(q.id, close + 1); p.blood = clamp(p.blood * 0.75 + 0.07 * Math.min(4, close), 0, 0.6); } x.grudge *= 0.7; if (s.n + t.n > 160 && r() < 0.5) say('people', 1, s.seat, `${s.lord} of the house of ${a.name} marries into the house of ${b.name}. ${cap(realmName(s))} and ${realmName(t)} are kin now.`, [s.id, t.id]); }
  // The old line has ended. Whoever married into it may inherit, or come for what they call theirs
  function claim(s, why, near) {
    if (!why.end) return; const h = why.house; if (s.n > 30) say('people', s.n > 110 ? 2 : 1, s.seat, why.end === 'seized' ? `${s.lord} takes the throne of ${realmName(s)} from the house of ${h.name}.` : `The house of ${h.name} dies out. ${s.lord} is the first ruler of ${realmName(s)} from the house of ${H[s.house].name}.`, [s.id]);
    for (const t of near) { const x = W.pair(s.id, t.id); if (!x.wed || W.year > x.wed.until + 15 || (S[x.a] === t ? x.wed.a : x.wed.b) !== t.house || x.war || t.n < 0.3 * s.n || council(t)) continue;
      if (why.end === 'extinct' && r() < 0.3 && s.n < 1.3 * t.n && s.n + t.n < 900) { const n = s.n; for (const p of s.prov) if (own[p] === s.id) { W.take(p, t, 'bow'); loyal[p] = 0.45 + 0.2 * W.alike(folk[p], t.folk); } if (n > 8) say('people', n > 60 ? 3 : n > 25 ? 2 : 1, s.seat, `${t.lord}, whose family married into the house of ${h.name}, inherits ${realmName(s)}. ${cap(realmName(t))} grows without a battle.`, [t.id, s.id]); s.bowed = t; s.quiet = n > 8; return true; }
      if (r() < 0.45) { x.claim = W.year + 30; if (!x.war && t.wars < 2 && t.power > 0.5 * s.power && r() < 0.6) W.declare(t.id, s.id, x, 'claim'); } }
  }

  /* ---------- lords and vassals ---------- */

  const free = (s) => { if (s.liege) { s.liege.vassals.delete(s); s.liege = null; } };
  function submit(small, big, text) { free(small); for (const v of small.vassals) { v.liege = big; big.vassals.add(v); } small.vassals.clear(); small.liege = big; small.bowedAt = W.year; big.vassals.add(small); small.friends.clear(); for (const t of big.near) t.friends.delete(small.id); const x = W.pair(small.id, big.id); x.ally = false; x.grudge *= 0.5; if (small.n > 8) say('found', small.n > 70 ? 3 : small.n > 25 ? 2 : 1, small.seat, text || `${small.lord}, who rules ${realmName(small)}, bows to ${big.lord} and pays tribute to ${realmName(big)}.`, [small.id, big.id]); }
  // A mighty neighbor: does it swallow the small one, or leave it its ruler? What is well ruled already is easier to leave as it is
  const leaves = (big, small) => small.n > 2 && r() < 0.25 + 0.35 * smooth(3, 14, small.n) + (small.craft & bit.WRITE ? 0.12 : 0) + (big.craft & bit.ROADS ? -0.15 : 0.1) - 0.1 - 0.3 * W.alike(big.folk, small.folk);
  // Between a lord and a vassal: tribute is paid, refused, or at last the vassal is made a province
  function bond(x, s, t) {
    const [big, v] = t.liege === s ? [s, t] : [t, s], long = W.year - v.bowedAt, weak = 0.6 * smooth(1.6, 0.8, big.power / (v.power + 1)) + 0.5 * Math.min(1, Math.max(0, big.strain - 0.5)) + 0.15 * (big.wars > 1) + 0.3 * x.grudge + 0.45 * smooth(6, 30, big.vassals.size); // nobody can watch over thirty princes
    if (r() < 0.16 * weak * (1.2 - W.alike(big.folk, v.folk))) { free(v); x.grudge = Math.min(1, x.grudge + 0.3); if (v.n > 12) say('fall', v.n > 60 ? 2 : 1, v.seat, `${v.lord} sends the tax collectors of ${realmName(big)} home with empty carts. ${cap(realmName(v))} pays no more tribute.`, [v.id, big.id]); if (!x.war && big.wars < 2 && r() < 0.5) W.declare(big.id, v.id, x, 'tribute'); return; }
    if (long > 40 && big.craft & bit.ROADS && big.idea !== HERMIT && big.power > 3 * v.power && r() < 0.025 * (0.5 + 2 * W.alike(big.folk, v.folk))) { const n = v.n; for (const p of v.prov) if (own[p] === v.id) { W.take(p, big, 'bow'); loyal[p] = 0.5; } v.bowed = big; v.quiet = n > 8; free(v); if (n > 8) say('found', n > 60 ? 2 : 1, v.seat, `After ${Math.round(long / 10) * 10} years of tribute, ${realmName(v)} becomes a province of ${realmName(big)}, with governors from ${placeName(big.seat)}.`, [big.id, v.id]); }
  }
  // Counts who still rules
  function census(all) { for (const h of H) h.realms = 0; for (const s of all) if (!s.dead && s.house !== null) { const h = H[s.house]; h.realms++; h.most = Math.max(h.most, s.n); } for (const h of H) { if (h.realms) h.end = 0; else h.end ||= Math.round(W.year); h.blood *= 0.985; } }
  return { house, follow, wed, match, claim, submit, leaves, bond, free, council, wedded: alive, census, TRADES };
}
