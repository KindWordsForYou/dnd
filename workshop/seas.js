import { clamp, smooth } from './noise.js';
import { NOBODY, SEA } from './land.js';
import { MERCHANTS, HERMIT, word } from './people.js';

// War and robbery at sea. Fleets need harbors, money and tall trees (Venice counted hers one by one). Whoever rules the sea lands where he likes and shuts the other's harbors.
// Pirates live where rich ships pass and nobody watches, and above all where a ruler forbids his own people to trade (Kung & Ma 2014).
export function seasOf(W) {
  const { L, r, N, S, C, first, to, km, kind, pop, town, rich, own, craft, flow, folk, ruin, say, cap, realmName, placeName, bit } = W, pirate = new Float32Array(N), coast = [], lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), fights = [], haven = new Map(); for (let p = 0; p < N; p++) if (L.coast[p]) coast.push(p);

  function build(all) { // counted now and then
    for (const s of all) s.yard = s.wood = s.shore = 0; for (const p of coast) { const s = lord(p); if (!s) continue; s.shore++; if (craft[p] & bit.SAIL) s.yard += town[p] + 0.04 * pop[p]; s.wood += W.timber(p); }
    for (const s of all) { const want = Math.max(0, s.yard * (0.35 + 0.65 * Math.min(1, (3 * s.wood) / (s.shore + 1))) * (s.craft & bit.OCEAN ? 1.5 : 1) * (s.craft & bit.GUNS ? 1.4 : 1) * (s.idea === MERCHANTS ? 1.8 : s.idea === HERMIT ? 0.2 : 1) * (0.5 + 0.5 * Math.min(1.5, s.gold / (s.take + 1))) * (0.6 + 0.8 * Math.min(1, (12 * s.shore) / (s.n * 4 + 1)))) ** 0.8; s.fleet += 0.45 * (want - s.fleet); if (s.block && W.year > s.block) s.block = 0; }
  }
  const edge = (s, t) => (s.fleet + 0.5) / (s.fleet + t.fleet + 1); // how the sea between two realms is shared, 0 to 1
  // Two fleets meet
  function clash(x, s, t) {
    if (!x.sea || !x.water || s.fleet + t.fleet < 8 || Math.min(s.fleet, t.fleet) < 2 || r() > 0.22) return; const e = edge(s, t) ** 1.4, [a, b] = r() < e / (e + edge(t, s) ** 1.4) ? [s, t] : [t, s], size = a.fleet + b.fleet, ships = Math.max(6, Math.round(size * (0.8 + 0.6 * r()))); b.fleet *= 0.45; a.fleet *= 0.85; a.deeds.won += 0.5; if (fights.length < 60) fights.push([a.id, b.id, ...x.water]);
    const shut = a.fleet > 2 * b.fleet; if (shut) b.block = W.year + 15; if (x.war && a.id === x.a) x.war.a += 0.5; else if (x.war) x.war.b += 0.5; if (size > 40 || a.n + b.n > 120) say('war', size > 260 ? 3 : size > 90 ? 2 : 1, x.water[0], `Off ${placeName(x.water[0])}, ${ships} ships fight from dawn to dusk. ${cap(realmName(a))} sinks the fleet of ${realmName(b)}${shut ? ` and shuts ${b.yard > 30 ? 'its harbors' : 'its coast'}` : ''}.`, [a.id, b.id]);
  }
  // How many pirates live on a coast: rich ships, no law, and rulers who forbid trade bring them; fleets drive them out
  function rob(site, close) { for (const p of coast) {
    let pass = 0, ways = 0; for (let e = first[p]; e < first[p + 1]; e++) if (kind[e] === SEA && flow[e] > 0) { pass += flow[e] * rich[to[e]]; ways++; } const s = lord(p), law = s ? Math.min(1, (1.6 * s.fleet) / (s.shore * 1.5 + 2)) * (1 - 0.5 * Math.min(1, s.strain)) : 0, ban = s && s.idea === HERMIT ? 0.35 : 0, aim = craft[p] & bit.SAIL && ways ? clamp(smooth(3, 22, pass) * (0.75 - 1.1 * law) + ban * smooth(1, 10, pass) + 0.15 * ruin[p]) : 0; pirate[p] += 0.25 * (aim - pirate[p]); const v = pirate[p];
    if (v > 0.05) for (let e = first[p]; e < first[p + 1]; e++) if (kind[e] === SEA) flow[e] *= 1 - 0.55 * v; const h = haven.get(p);
    if (!h && v > 0.46 && haven.size < 14 && r() < 0.12 && ![...haven.keys()].some((q) => W.far(p, q) < 900)) { const chief = word(r, C[folk[p]].tongue, 2), q = site('haven', p, `${chief}'s Haven`, { by: chief, size: 2 }); haven.set(p, q); say('trade', v > 0.62 ? 2 : 1, p, `${ban ? 'Since honest trade is forbidden, sailors' : 'Sailors without a master'} gather around ${chief} near ${placeName(p)}. No merchant ship is safe there any more.`, s ? [s.id] : []); }
    else if (h && v < 0.2) { close(h, s && s.fleet > 4 ? `The fleet of ${realmName(s)} burned the pirates' ships.` : 'The rich ships stayed away, and so the pirates left.'); haven.delete(p); if (s && s.fleet > 8) say('war', 1, p, `The fleet of ${realmName(s)} burns the ships of the pirates at ${h.name}.`, [s.id]); }
  } }
  return { fleets: build, edge, clash, rob, pirate, fights };
}
