import { smooth, rng } from './noise.js';
import { NOBODY, SEA } from './land.js';
import { word, tongue } from './people.js';
import { GOODS } from './goods.js';
import { LURKS } from './villains.js';
import { band, called, list, losses, odds, praise, survivors } from './parties.js';

// What history leaves behind, and what moves in

// Monsters from the free rules (SRD 5.1). cr: how dangerous one is. live: where, by letter
const MONSTERS = [
  ['goblins', 0.25, 'fhru'], ['kobolds', 0.125, 'hmu'], ['orc raiders', 0.5, 'hgr'], ['hobgoblins', 0.5, 'hfgr'], ['bugbears', 1, 'fur'], ['gnolls', 0.5, 'gdr'], ['lizardfolk', 0.5, 'sj'], ['sahuagin', 0.5, 'o'], ['bandits', 0.125, 'fhrgdo'], ['cultists', 0.125, 'rtu'], ['ghouls', 1, 'rbts'], ['skeletons', 0.25, 'bt'], ['zombies', 0.25, 'bs'], ['ogres', 2, 'hfg'], ['harpies', 1, 'om'], ['giant spiders', 1, 'fjur'], ['worgs', 0.5, 'gfc'], ['werewolves', 3, 'f'], ['owlbears', 3, 'f'], ['manticores', 3, 'mdh'], ['minotaurs', 3, 'ut'], ['mummies', 3, 't'], ['wights', 3, 'bt'], ['basilisks', 3, 'dmr'], ['winter wolves', 3, 'c'], ['phase spiders', 3, 'ua'], ['gargoyles', 2, 'rt'], ['gelatinous cubes', 2, 'u'],
  ['trolls', 5, 'shmc'], ['ettins', 4, 'hm'], ['wraiths', 5, 'bt'], ['bulettes', 5, 'gh'], ['hill giants', 5, 'h'], ['earth elementals', 5, 'ua'], ['ropers', 5, 'u'], ['xorn', 5, 'u'], ['salamanders', 5, 'a'], ['wyverns', 6, 'mh'], ['chimeras', 6, 'mh'], ['stone giants', 7, 'm'], ['frost giants', 8, 'c'], ['fire giants', 9, 'mu'],
  ['a medusa', 6, 'rt', 1], ['a night hag', 5, 'sf', 1], ['an oni', 7, 'fr', 1], ['a spirit naga', 8, 'tj', 1], ['a hydra', 8, 's', 1], ['a behir', 11, 'um', 1], ['a remorhaz', 11, 'c', 1], ['a roc', 11, 'md', 1], ['an efreeti', 11, 'da', 1], ['a gynosphinx', 11, 'dt', 1], ['a rakshasa', 13, 'jr', 1], ['a vampire', 13, 'rt', 1], ['a storm giant', 13, 'o', 1], ['a purple worm', 15, 'u', 1], ['a mummy lord', 15, 't', 1], ['a dragon turtle', 17, 'o', 1], ['a lich', 21, 'at', 1], ['a kraken', 23, 'o', 1],
].map(([name, cr, live, lair], id) => ({ id, name, cr, live, lair: !!lair }));
// Dragons grow: young for a century, adult for eight, and then ancient
const DRAGONS = [['red', 'mh', [10, 17, 24]], ['blue', 'd', [9, 16, 23]], ['green', 'fj', [8, 15, 22]], ['black', 's', [7, 14, 21]], ['white', 'c', [6, 13, 20]], ['bronze', 'o', [8, 15, 22]], ['brass', 'dg', [6, 13, 20]]].map(([color, live, cr], i) => ({ id: 1000 + i, color, live, cr, lair: true }));
export const guestAt = (g, year) => { const d = g[2] >= 1000 ? DRAGONS[g[2] - 1000] : null, age = d ? year - g[0] + (g[4] || 0) : 0; if (!d) return { name: MONSTERS[g[2]].name, cr: MONSTERS[g[2]].cr, own: g[3] || '' }; const k = age < 100 ? 0 : age < 800 ? 1 : 2; return { name: `${['a young', 'an adult', 'an ancient'][k]} ${d.color} dragon`, cr: d.cr[k], own: g[3], dragon: true }; };
export const DARK = { city: 'Dead city', mine: 'Lost mine', tomb: 'Tomb', temple: 'Forsaken temple', field: 'Old battlefield', blight: 'Dead land', lair: 'Lair', haven: 'Pirate haven', wonder: 'Great building', academy: 'Academy' };

export function hauntsOf(W) {
  const { L, o, r, N, S, C, K, Q, G, NG, first, to, km, kind, pop, town, rich, own, creed, creedB, craft, ruin, blight, dry, tired, salt, say, cap, realmName, placeName, site, close, bit, lord, here, wreck, seek } = W, wild = o.wild, drake = tongue(r, 'Dragonborn');
  const peak = new Float32Array(N), peakAt = new Int32Array(N), peakOwn = new Int32Array(N).fill(-1), dead = new Map(), danger = new Float32Array(N), lairs = [];
  const land = Array.from({ length: N }, (_, p) => { let s = ''; if (L.forest[p] > 0.35) s += 'f'; if (L.jungle[p] > 0.3) s += 'j'; if (L.marsh[p] > 0.08) s += 's'; if (L.desert[p] > 0.35) s += 'd'; if (L.rough[p] > 0.12) s += 'h'; if (L.rough[p] > 0.35) s += 'm'; if (L.cold[p] > 0.5) s += 'c'; if (L.coast[p]) s += 'o'; if (L.graze[p] > 0.4) s += 'g'; if (L.ley[p] > 0.6 && o.magic > 0) s += 'a'; return s || 'g'; });
  const INSIDE = { city: 'rr', mine: 'uuu', tomb: 'ttt', temple: 'tt', field: 'bbb', blight: 'aab', wonder: 'rt', academy: 'rta', lair: '' };

  // most: how dangerous it may be
  function guest(q, most) {
    const where = (INSIDE[q.kind] || '') + land[q.p], fit = (m) => { let n = 0; for (const c of where) if (m.live.includes(c)) n++; return n; }; let best = null, top = 0; for (let k = 0; k < 26; k++) { const m = r() < (q.size > 1 ? 0.16 : 0.07) * (0.5 + wild) ? DRAGONS[Math.floor(r() * DRAGONS.length)] : MONSTERS[Math.floor(r() * MONSTERS.length)], cr = m.cr[0] ?? m.cr; if (cr > most || (cr > 4 && !o.magic && m.live.includes('a'))) continue; const v = fit(m) * (0.4 + r()) * (m.lair ? 0.55 + 0.3 * q.size : 1); if (v > top) { top = v; best = m; } } if (!best) return null;
    const g = [W.year, 0, best.id, best.id >= 1000 ? word(r, drake, 2) : best.lair ? word(r, C[q.folk].tongue, 2) : '', best.id >= 1000 ? Math.floor(140 * r()) : 0]; q.guests.push(g); q.fresh = true; if (best.id >= 1000) { q.beast = g; } if (g[3]) W.dark.settle(q, g, best); return g;
  }
  const named = (q) => { const g = q.guests.at(-1); return g && !g[1] && g[5] !== undefined ? W.dark.V[g[5]] : null; };
  const leave = (q, text = '') => { const g = q.guests.at(-1), v = named(q); if (v && v.phase === LURKS) W.dark.gone(v, text || `${W.dark.title(v)}, moves on, and nobody knows where.`); if (g && !g[1]) g[1] = W.year; q.fresh = true; };
  const now = (q) => { const g = q.guests.at(-1); if (!g || g[1]) return null; const at = guestAt(g, W.year), v = named(q); if (v) at.cr = v.cr; return at; };

  // ---- what falls

  function ruinOf(p) {
    const was = peakOwn[p] >= 0 ? S[peakOwn[p]] : null, why = blight[p] > 0 ? 'Wizards burned the land around it.' : ruin[p] > 0.3 ? 'War took it again and again, until nobody came back.' : salt[p] > 0.25 ? 'Its fields turned to salt.' : tired[p] > 0.25 ? 'Its fields washed away.' : dry[p] < 0.85 ? 'The rains stayed away.' : was && was.dead ? `When ${realmName(was)} fell, nobody brought it bread any more.` : 'Trade found other ways.';
    const q = site('city', p, placeName(p), { size: peak[p] > 60 ? 3 : peak[p] > 22 ? 2 : 1, most: Math.round(peak[p]), top: peakAt[p], realm: peakOwn[p], why, seat: !!was && was.seat === p }); dead.set(p, q); if (q.size > 1) say('fall', q.size > 2 ? 2 : 1, p, `${placeName(p)} lies ${town[p] > 0.5 ? 'almost ' : ''}empty. ${Math.round(peak[p])},000 people once lived there. ${why}`, was ? [was.id] : []);
    for (const z of Q) if (z.p === p && !z.end && (z.kind === 'wonder' || z.kind === 'academy')) close(z, 'The city around it died.');
  }
  function watch() { // every twenty years
    for (let p = 0; p < N; p++) { const t = town[p]; if (t > peak[p]) { peak[p] = t; peakAt[p] = W.year; peakOwn[p] = own[p] === NOBODY ? -1 : own[p]; const q = dead.get(p); if (q) { if (t > 0.5 * q.most || t > 12) { dead.delete(p); leave(q); close(q, `People settled there again${lord(p) ? ` under ${lord(p).lord}` : ''} and built with the old stones.`); } } } else if (peak[p] > 13 && t < 0.13 * peak[p] && !dead.has(p) && W.year - peakAt[p] > 60) { ruinOf(p); peak[p] = Math.max(1, 1.3 * t); } else if (dead.has(p)) peak[p] = Math.max(1, peak[p] * 0.96); }
    for (const f of K) if (f.kind && f.most > 50 && !f.shrine && (f.end || (creed[f.holy] !== f.id && creedB[f.holy] !== f.id && r() < 0.05))) { f.shrine = true; if (r() < 0.7) site('temple', f.holy, `Temple of ${f.god}`, { size: f.most > 300 ? 2 : 1, why: f.end ? `The last who believed in the ${f.name} died in the year ${f.end}.` : `The ${f.name} began here. Then the people around it turned to the ${K[creed[f.holy]].name}.`, faith: f.id }); }
    for (const q of Q) if (q.kind === 'wonder' && !q.end && ruin[q.p] > 0.55 && r() < 0.35) { close(q, 'It was broken in the wars or by the shaking of the earth.'); say('fall', q.size > 1 ? 2 : 1, q.p, `The ${q.name}, ${Math.round((W.year - q.born) / 10) * 10} years old, is a heap of stones.`, here(q.p)); }
  }
  function dig() {
    if (r() > 0.11 * (0.4 + wild)) return; const precious = (g) => g === G.Mithral || g === G.Adamantine, p = seek(70, (q) => {
      if (!(craft[q] & (bit.IRON | bit.BRONZE)) || pop[q] < 3) return 0; let m = 0; for (let g = 0; g < NG; g++) m = Math.max(m, L.ore[q * NG + g] * (precious(g) ? 2.2 : 1)); const v = m * (0.5 + L.rough[q]) * r(); return v > 0.12 && Q.some((z) => z.kind === 'mine' && z.p === q && !z.end) ? 0 : v;
    }, 0.12); if (p < 0) return;
    let g = 0; for (let i = 0; i < NG; i++) if (L.ore[p * NG + i] * (precious(i) ? 2.2 : 1) > L.ore[p * NG + g]) g = i; const ore = GOODS[g].name.toLowerCase().replace('lead and ', ''), q = site('mine', p, `${placeName(p)} ${ore === 'silver' || ore === 'gold' || ore === 'mithral' ? 'Delve' : 'Pit'}`, { size: precious(g) ? 3 : 1 + (r() < 0.4), ore, why: `Miners looking for ${ore} dug too deep.` }), w = wild > 0 ? guest(q, 8 + 18 * r() * wild) : null;
    say('woe', q.size > 2 ? 2 : 1, p, `The ${ore} miners of ${placeName(p)} dig too deep.${w ? ` ${cap(guestAt(w, W.year).name)} come${guestAt(w, W.year).name.startsWith('a') && !/s$/.test(guestAt(w, W.year).name) ? 's' : ''} out of the dark,` : ' The galleries flood,'} and nobody goes down there any more.`, here(p));
  }
  const bury = (s, name, why) => { if (Q.some((z) => z.kind === 'tomb' && z.p === s.seat && !z.end && W.year - z.born < 250)) return; const q = site('tomb', s.seat, `Tomb of ${name}`, { size: s.n > 250 ? 3 : 2, by: name, why }); q.guests.length = 0; };
  const field = (p, a, b, n) => site('field', p, `Field of ${placeName(p)}`, { size: n > 60 ? 2 : 1, why: `${cap(realmName(a))} and ${realmName(b)} fought here. Nobody has counted the dead.` });

  // ---- what comes

  let turn = 0; function creep() { if (!wild) return;
    for (let k = 0; k < 4; k++) { if (!Q.length) break; const q = Q[Math.floor(r() * Q.length)]; if (q.kind === 'lair' || q.kind === 'haven' || ((q.kind === 'wonder' || q.kind === 'academy') ? !q.end : q.end)) continue; const g = q.guests.at(-1), age = W.year - (q.end || q.born); if (!g || g[1]) { if (age > 25 && r() < 0.5 * (0.4 + wild) * (1 - 0.8 * smooth(5, 60, (pop[q.p] / L.area[q.p]) * 1000)) * (q.kind === 'tomb' ? 0.5 : 1)) guest(q, 3 + 5 * q.size + 9 * wild * r()); } else if (g[5] === undefined && r() < 0.05) { leave(q); } }
    if (r() < 0.55 * wild) { const p = seek(40, (q) => { const v = (1 - smooth(0.5, 9, (pop[q] / L.area[q]) * 1000)) * (0.4 + L.rough[q] + 0.5 * L.ley[q] + 0.4 * L.forest[q] + 0.4 * L.marsh[q] + 0.5 * ruin[q]) * r(); return v > 0.35 && lairs.some((z) => W.far(z.p, q) < 420) ? 0 : v; }, 0.35); if (p >= 0 && lairs.length < 30 + 150 * wild) { const q = site('lair', p, '', { size: 1 + (r() < 0.5) + (r() < 0.15) }), g = guest(q, 5 + 12 * r() + 8 * wild * r()); if (!g) Q.pop(); else { const at = guestAt(g, W.year); q.name = g[3] ? `Lair of ${g[3]}` : `${cap(at.name)} of ${placeName(p)}`; lairs.push(q); if (at.cr >= 11 && own[p] !== NOBODY || at.dragon) say('woe', 1, p, `${g[3] ? `${g[3]}, ${at.name},` : cap(at.name)} settle${g[3] ? 's' : ''} near ${placeName(p)}.`, here(p)); } } }
    if (turn++ & 1) return; danger.fill(0); for (const q of Q) { const g = now(q); if (!g) continue; const d = Math.min(1, 0.12 + g.cr / 18) * (0.5 + 0.5 * wild); if (d > danger[q.p]) danger[q.p] = d; if (g.cr >= 8) for (let e = first[q.p]; e < first[q.p + 1]; e++) if (danger[to[e]] < 0.5 * d && km[e] < 300) danger[to[e]] = 0.5 * d; }
  }
  function wake(p) { const q = site('lair', p, '', { size: 3 }), l = DRAGONS.filter((d) => [...d.live].some((c) => land[p].includes(c))), d = l.length ? l[Math.floor(r() * l.length)] : DRAGONS[0]; q.beast = [W.year, 0, d.id, word(r, drake, 2), 850]; q.guests.push(q.beast); W.dark.settle(q, q.beast, d); q.name = `Lair of ${q.beast[3]}`; lairs.push(q); return q; }
  // Those with a name have hunters of their own (villains.js)
  function raid() { if (!lairs.length) return; for (let k = 0; k < 3; k++) {
    const q = r() < 0.75 ? lairs[Math.floor(r() * lairs.length)] : Q[Math.floor(r() * Q.length)], g = q && now(q); if (!g) continue; let p = q.p; if (g.cr >= 6) for (let e = first[q.p]; e < first[q.p + 1]; e++) if (town[to[e]] > town[p] && (g.dragon || kind[e] !== SEA)) p = to[e];
    if (g.cr >= 5 && r() < 0.16 * (0.5 + wild) && pop[p] > 2) maul(q, p); if (!g.own && pop[p] > 4 && r() < 0.05 + 0.03 * Math.min(1, town[p] / 20) + 0.05 * danger[p]) quest(q, g, p);
  } }
  function maul(q, p, about = null) { const g = now(q), s = lord(p), v = named(q), loss = Math.min(0.3, g.cr / 70) * (0.5 + r()), one = g.own || /^an? /.test(g.name), text = `${g.own ? `${g.own}, ${g.name},` : cap(g.name)} ${one ? 'falls' : 'fall'} upon ${placeName(p)} and ${one ? 'carries' : 'carry'} off what is worth carrying.`; pop[p] *= 1 - 0.25 * loss; town[p] *= 1 - loss; wreck(p, loss); rich[p] *= 1 - 0.5 * loss; q.hoard = (q.hoard || 0) + 1; if (v) W.dark.note(v, text); if (about || (g.cr >= 9 && (town[p] > 2 || g.dragon))) say('woe', about ? 3 : g.cr >= 16 && town[p] > 15 ? 2 : 1, p, text, s ? [s.id] : [], { ...about, ...(v ? { villain: v.id } : {}) }); }
  const whereis = (q) => (q.kind === 'lair' ? `near ${placeName(q.p)}` : `in the ${DARK[q.kind].toLowerCase()} of ${q.name.replace(/^.* of /, '')}`);
  const vacate = (q, why) => { leave(q); if (q.kind === 'lair') { close(q, why); lairs.splice(lairs.indexOf(q), 1); } danger[q.p] *= 0.3; }, slain = (q, text) => { q.log.push([W.year, text]); vacate(q, text); };
  // People thank whoever killed something, sometimes with a throne
  function hail(p, cr, text, m, about = null) {
    const s = lord(p), c = craft[p]; if (s && s.n > 2 && cr >= 7 && r() < 0.3 * (0.3 + s.strain) * (1.3 - s.bond)) { const old = s.lord; W.crown(s, m.name, m.from); s.bond = Math.min(1, s.bond + 0.2); s.strain *= 0.6; say('people', s.n > 60 ? 3 : 2, p, `${text} The people carry ${m.name} to ${placeName(s.seat)} and put ${old} off the throne of ${realmName(s)}.`, [s.id], about); }
    else if (!s && pop[p] > 8 && c & (bit.FARM | bit.HERD) && r() < 0.5) { const t = W.realm(p, null, undefined, { name: m.name, from: m.from }); W.alive.push(t); t.prov = [p]; t.bond = 0.95; say('people', 2, p, `${text} The villages around choose ${m.name} as their ruler.`, [t.id], about); } else if (cr >= 5) say('people', cr >= 15 ? 2 : 1, p, text, s ? [s.id] : [], about);
  }
  // Alone against small things, as a party against strong ones
  function quest(q, g, p) {
    const c = craft[p], able = (c & bit.IRON ? 1.15 : 0.9) * (c & bit.WIZARDS ? 1 + 0.25 * o.magic : 1) * (c & bit.HEAL ? 1.1 : 1), at = whereis(q), year = W.year, know = q.lore && q.lore[0] === q.guests.at(-1)[0] ? q.lore[1] : 0;
    if (g.cr < 5) { const m = { name: W.hero(p), from: W.from(), p, back: true }; if ((4 + 9 * r() + 5 * r() * r()) * able > g.cr) { slain(q, `${m.name}, from ${m.from}, killed ${g.name} here.`); praise(W, [m], `${g.name} ${at}`); hail(p, g.cr, `${m.name}, from ${m.from} near ${placeName(p)}, kills ${g.name} ${at}.`, m); } else { q.log.push([year, `${m.name}, from ${m.from}, went in and never came out.`]); q.fresh = true; } return; }
    const who = band(r, W, p, 6), chance = odds(g.cr - know, Math.min(20, (3 + 8 * r() + 6 * r() * r()) * able), who.length), win = r() < chance, [back, lost] = survivors(r, who, win, chance), all = called(who);
    if (win) { slain(q, `${all} killed ${g.name} here.`); praise(W, who, `${g.name} ${at}`); hail(p, g.cr, `${all} set out from ${placeName(p)} and kill ${g.name} ${at}. ${losses(lost)}`, back[0]); }
    else { if (lost.length) q.log.push([year, `${list(lost.map((m) => m.name))} went in and never came out.`]); if (back.length) q.lore = [q.guests.at(-1)[0], Math.min(6, know + 2)]; q.fresh = true; }
  }
  // Ends whatever hunts near p, if there is anything
  const rid = (p) => { let best = null, d = 600; for (const q of Q) if (now(q)) { const x = W.far(p, q.p); if (x < d) { d = x; best = q; } } if (!best) return false; { const v = named(best); leave(best, v ? `A stranger kills ${W.dark.title(v)}, and asks for nothing.` : ''); } best.log.push([W.year, 'A stranger killed what lived here and asked for nothing.']); danger[best.p] = danger[p] = 0; if (best.kind === 'lair') { close(best, 'A stranger killed what lived here.'); lairs.splice(lairs.indexOf(best), 1); } return true; };
  Object.assign(W, { whereis, slain, vacate, hail, maul });
  return { rid, watch, dig, wake, bury, field, creep, raid, danger, dead, lairs, guest, land };
}

// ---- a place, told

// What a party finds there, always the same for the same place. about: { year, books, seed, plain (a world without magic) }
const ODD = /curse|old language|statues that watch|leads the wrong way|wards|never goes blunt|heals|still warm|hammering|bargained/;
export function delve(q, about) {
  const r = rng((q.id * 7919 + q.p * 31 + about.seed) >>> 0), pick = (l) => { if (about.plain) l = l.filter((t) => !ODD.test(t)); return l[Math.floor(r() * l.length)]; }, g = q.guests.findLast((x) => x[0] <= about.year && (!x[1] || x[1] > about.year)), age = about.year - (q.end || q.born), floors = q.kind === 'field' || q.kind === 'blight' ? 0 : q.size + Math.floor(3 * r()), out = {};
  const WAYS = { city: ['a broken gate behind thorns', 'the dry water channel under the wall', 'the harbor stairs, half under water', 'a cellar that somebody has dug out'], mine: ['the old shaft with a rotten ladder', 'an air hole on the mountain side', 'a river that runs out of the rock'], tomb: ['a sealed door with a curse on it', 'a tunnel that robbers have dug', 'a stair under the altar next door'], temple: ['the great door, which is never shut', 'the crypt of the priests', 'a hole in the dome'], lair: ['a cave mouth with bones in front of it', 'a crack that only a thin person fits through', 'a path the cattle once took'], wonder: ['the fallen main gate', 'a stair for servants'], academy: ['the reading hall, open to the rain', 'the cellar where the books were kept'], haven: ['a cove behind the reef', 'a goat path down the cliff'] };
  const TRAPS = ['floors that give way', 'a door that only opens for the old language', 'foul air in the lowest rooms', 'statues that watch', 'water that rises at night', 'darts in the walls, and some still work', 'a stair that ends in nothing', 'walls that lean further in every year', 'a floor of loose stones over a deep well', 'a light that leads the wrong way', 'old wards that hum when somebody lies'];
  const GOODS2 = { city: ['the town treasury, walled in on the last day', 'bronze doors worth more than a farm', 'the seal of the last governor'], mine: [`a vein of ${q.ore} nobody has touched`, 'the pay chest of the miners', 'a pickaxe that never goes blunt'], tomb: [`the crown of ${q.by || 'the dead'}`, 'a sword laid across the coffin', 'jars of gold dust'], temple: ['the silver lamp of the altar', 'a relic that heals once a year', 'offerings of three hundred years'], field: ['rusted helmets, and one that isn\'t', 'a banner that no moth has eaten'], blight: ['a wizard\'s staff that is still warm', 'glass where there was sand'], lair: ['what the beast has carried off', 'the gear of those who came before'], wonder: ['the builder\'s plans', 'gold leaf in the cracks'], academy: ['a shelf that stayed dry', 'a map with a land nobody knows'], haven: ['three chests under the boat shed', 'a letter from a minister who takes a share'] };
  const ways = WAYS[q.kind]; if (ways) out.way = pick(ways); if (floors) out.floors = floors; if (floors || q.kind === 'blight') out.risk = pick(TRAPS); const loot = [pick(GOODS2[q.kind] || ['old coins'])]; if (age > 60 && about.books.length && (q.kind !== 'field') && r() < 0.5) { const b = pick(about.books); loot.push(`a copy of ${b.name}, ${b.what}`); } if (q.hoard > 2) loot.push(`the gold of ${q.hoard} raids`); const lost = q.log.filter((l) => l[0] <= about.year && /never came out/.test(l[1])).at(-1); if (lost) loot.push(`the gear of ${lost[1].split(/,| and | went/)[0]}, lost in the year ${lost[0].toLocaleString('en-US')}`); out.loot = loot;
  const now = g ? guestAt(g, about.year) : null; out.guest = now; out.since = g ? g[0] : 0; out.talk = pick(now ? [`Shepherds keep their flocks away since the year ${Math.max(q.born, out.since + 2).toLocaleString('en-US')}.`, 'Somebody in the next village sells maps of it. They are wrong.', 'On still nights people hear hammering.', 'A lord nearby pays for proof that it is empty.', `They say that ${now.own || 'whatever lives there'} can be bargained with.`] : ['Children play there by day, and nobody goes there at night.', 'Farmers take stones from it for their barns.', 'Somebody has lit a fire there lately.', 'People leave bread and salt at the gate, and it is gone in the morning.']); return out;
}
