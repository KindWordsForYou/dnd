import { clamp, smooth } from './noise.js';
import { NOBODY, LAND, SEA } from './land.js';
import { FOLK, WARRIORS, WAR } from './people.js';

// Whole peoples on the move. War drives people next door, and they take their skills along (Hornung 2014). Drought and cold set herders on the march (Bai & Kung 2011), a hundred thousand
// and more at once. And where ships join two worlds that knew nothing of each other, sickness kills most of one of them (Koch et al. 2019), while new crops feed more people than before (Nunn & Qian 2011).
export function movesOf(W) {
  const { L, o, r, N, S, C, K, first, to, km, kind, wall, pop, town, rich, ruin, dry, own, folk, folkB, mixB, creed, creedB, crB, craft, loyal, roof, say, cap, realmName, placeName, bit, herds } = W, treks = [];

  // n thousand people leave p for a quieter province next door
  function flee(p, n) {
    if (n < 0.3) return; let best = -1, top = 0; for (let e = first[p]; e < first[p + 1]; e++) { const q = to[e]; if (kind[e] === SEA && (km[e] > 300 || !(craft[p] & bit.SAIL))) continue; const v = (1 - ruin[q]) * (1 - 0.7 * wall[e]) * (own[q] === own[p] ? 0.7 : 1) * (folk[q] === folk[p] ? 1.4 : 1) * (0.4 + r()); if (v > top) { top = v; best = q; } } if (best < 0) return;
    const q = best, part = n / (pop[q] + n); pop[q] += n; craft[q] |= craft[p] & W.fits[q] & bit.SKILLS; if (folk[q] !== folk[p] && part > mixB[q]) { folkB[q] = folk[p]; mixB[q] = Math.min(0.5, part); } if (creed[q] !== creed[p] && part > crB[q]) { creedB[q] = creed[p]; crB[q] = Math.min(0.5, part); }
  }

  /* ---------- a people takes to the road ---------- */

  // Herders when grass fails, others when war and hunger leave them nothing. They go where land is good and its rulers are weak
  function trek() {
    if (r() > 0.07 * (1 + 2 * Math.max(0, -W.warmth))) return; let from = -1, top = 0.4; for (let k = 0; k < 50; k++) { const p = Math.floor(r() * N), ride = herds(p) && craft[p] & bit.RIDE; if (pop[p] < 3) continue; const v = (ride ? 0.35 + 2.4 * (1 - dry[p]) + 0.8 * Math.max(0, -W.warmth) : 0.1 + 1.6 * (1 - dry[p])) + 0.5 * ruin[p] + 0.3 * Math.min(0.5, pop[p] / (roof[p] + 0.1) - 0.9) + 0.25 * C[folk[p]].v[WAR] + 0.25 * r(); if (v > top) { top = v; from = p; } } if (from < 0) return;
    const c = folk[from], ride = herds(from) && craft[from] & bit.RIDE, line = W.patch(from, (q) => folk[q] === c && herds(q) === herds(from), 16); let host = 0; for (const p of line) host += 0.55 * pop[p]; if (host < 40) return; host = Math.min(host, 320); const span = ride ? 4200 : 1900, was = own[from];
    const cost = new Map([[from, 0]]), back = new Map(), q = [from]; let goal = -1, best = 0; for (let k = 0; k < q.length && k < 2600; k++) { const p = q[k], d = cost.get(p); for (let e = first[p]; e < first[p + 1]; e++) { const z = to[e]; if (cost.has(z) || (kind[e] === SEA && km[e] > 160)) continue; const x = d + km[e] * (1 + 1.5 * (kind[e] === LAND ? wall[e] : 0)); if (x > span) continue; cost.set(z, x); back.set(z, p); q.push(z); if (x < 0.25 * span || folk[z] === c) continue; const t = own[z] === NOBODY ? null : S[own[z]], v = (Math.min(1.5, pop[z] / 40) + 0.5 * L.soil[z] + Math.min(1, town[z] / 15)) * (ride ? 1 + 0.5 * L.graze[z] : 1) * (t ? 1.3 - 0.9 * Math.min(1, t.power / (40 * host)) + 0.5 * Math.min(1, t.strain) : 1.1) * (0.5 + r()); if (v > best) { best = v; goal = z; } } } if (goal < 0) return;
    const path = [goal]; while (path.at(-1) !== from) path.push(back.get(path.at(-1))); path.reverse(); for (const p of line) pop[p] *= 0.45; for (const p of path) if (p !== from) ruin[p] = Math.min(1, ruin[p] + 0.12);
    const land = W.patch(goal, (z) => folk[z] !== c, 22), won = [], lords = new Map(); let left = host * (ride ? 5 : 2.2) * FOLK[C[c].species].fight; for (const z of land) { const t = own[z] === NOBODY ? null : S[own[z]], guard = (pop[z] * 0.5 + 2 * town[z]) * (t ? 0.35 + 0.8 * t.bond * (1 - 0.5 * Math.min(1, t.strain)) : 0.35) * (1 + L.rough[z]) * (0.5 + r()); if (guard > left * 0.5) { if (z === goal) break; continue; } left -= guard * 0.7; won.push(z); if (t) lords.set(t, (lords.get(t) || 0) + 1); if (left < 8 || won.length > 20) break; }
    if (treks.length < 60) treks.push([c, won.length ? 1 : 0, path]); const [lost] = [...lords].sort((a, b) => b[1] - a[1])[0] || [null], why = dry[from] < 0.85 ? 'After years without rain' : W.warmth < -0.35 ? 'As the winters grow longer' : ruin[from] > 0.3 ? 'Driven from their homes by war' : 'With too many mouths to feed', name = C[c].name, crowd = `${Math.round(host / 10) * 10},000`;
    if (!won.length) { ruin[goal] = Math.min(1, ruin[goal] + 0.3); W.seize(goal, 0.15 * host); say('people', host > 150 ? 2 : 1, goal, `${why}, ${crowd} ${name} leave ${placeName(from)}${ride ? ' with their herds' : ''}. At ${placeName(goal)}${own[goal] === NOBODY ? ' they scatter' : `, ${realmName(S[own[goal]])} scatters them`}.`, own[goal] === NOBODY ? [] : [own[goal]]); return; }
    const t = W.realm(won[0], null, WARRIORS); W.alive.push(t); t.folk = c; t.prov = won; let all = 0; for (const z of won) all += pop[z]; for (const z of won) { if (z !== won[0]) W.take(z, t, 'kin'); loyal[z] = 0.6; const n = (0.85 * host) / won.length, part = n / (pop[z] + n); pop[z] += n; ruin[z] = Math.min(1, ruin[z] + 0.35); town[z] *= 0.75; if (ride) craft[z] |= bit.RIDE | bit.HERD; if (part > 0.5) { folkB[z] = folk[z]; mixB[z] = 1 - part; folk[z] = c; } else { folkB[z] = c; mixB[z] = part; } if (creed[z] !== creed[from]) { creedB[z] = creed[from]; crB[z] = Math.max(0.08, Math.min(0.45, part)); } }
    t.creed = creed[from]; t.craft |= craft[from]; t.bond = 0.95; W.rename(t); say('people', won.length > 12 || host > 260 ? 3 : 2, goal, `${why}, ${crowd} ${name} leave ${placeName(from)}${ride ? ' with their herds' : ''} and take ${placeName(goal)}${won.length > 1 ? ' and the land around it' : ''}${lost ? ` from ${realmName(lost)}` : ''}. ${t.lord} rules them there.`, [t.id, ...(lost ? [lost.id] : []), ...(was !== NOBODY && was !== lost?.id ? [was] : [])]);
  }

  /* ---------- two worlds meet ---------- */

  // Lands that only ocean ships can join: each has its own sicknesses and its own crops
  const shore = new Int32Array(N).fill(-1), worlds = []; for (let p = 0; p < N; p++) if (shore[p] < 0) { const all = [p]; shore[p] = worlds.length; for (let k = 0; k < all.length; k++) for (let e = first[all[k]]; e < first[all[k] + 1]; e++) if (shore[to[e]] < 0 && !(kind[e] === SEA && km[e] > 900)) { shore[to[e]] = worlds.length; all.push(to[e]); } worlds.push({ all, met: worlds.length, waves: [], born: 0 }); }
  const far = []; for (let p = 0; p < N; p++) for (let e = first[p]; e < first[p + 1]; e++) if (p < to[e] && shore[p] !== shore[to[e]]) far.push(p, e);
  const group = (i) => { while (worlds[i].met !== i) i = worlds[i].met; return i; };
  function contact(p, q) { // ships go back and forth between p and q
    const a = group(shore[p]), b = group(shore[q]); if (a === b) return; const size = (g) => { let n = 0, sick = 0; worlds.forEach((w, i) => { if (group(i) === g) for (const z of w.all) { const x = pop[z] + town[z]; n += x; sick += x * (L.germs[z] + 0.02 * town[z] + (craft[z] & bit.HERD ? 0.5 : 0)); } }); return [n, n * (0.3 + sick / (n + 1))]; }, x = size(a), y = size(b), [weak, strong, at, sa] = x[1] < y[1] ? [a, b, p, q] : [b, a, q, p], [n] = x[1] < y[1] ? x : y, other = x[1] < y[1] ? y[0] : x[0];
    craft[p] |= bit.CROPS & W.fits[p]; craft[q] |= bit.CROPS & W.fits[q]; const gap = clamp(Math.log(Math.max(x[1], y[1]) / (Math.min(x[1], y[1]) + 1)) / 1.6), hit = []; worlds.forEach((w, i) => { if (group(i) === weak) hit.push(i); }); for (const i of hit) worlds[i].met = strong; if (gap > 0.15 && n > 20) W.virgin.push({ of: new Set(hit), at, left: 5, next: W.year + 10 * r(), hard: 0.42 * gap, dead: 0, n, sa });
    if (n > 400 && other > 400) say('found', 3, at, `Ships from ${placeName(sa)} reach ${placeName(at)}. Two worlds that knew nothing of each other trade seeds, animals and sicknesses.`, [own[sa], own[at]].filter((i) => i !== NOBODY));
  }
  W.virgin = [];
  function meet() { for (let i = 0; i < far.length; i += 2) { const p = far[i], e = far[i + 1], q = to[e]; if ((craft[p] | craft[q]) & bit.OCEAN && group(shore[p]) !== group(shore[q]) && r() < 0.12) contact(p, q); } }
  // Sickness runs through a land where nobody has had it before, again and again for a century
  function sicken() { for (const v of W.virgin) { if (W.year < v.next) continue; v.next = W.year + 10 + 22 * r(); v.left--; const h = v.hard * (0.8 + 0.4 * r()); for (const i of v.of) for (const p of worlds[i].all) { const d = h * (0.6 + 0.6 * r()) * (craft[p] & bit.HEAL ? 0.55 : 1), n = pop[p] + town[p]; v.dead += n * d; pop[p] *= 1 - d; town[p] *= 1 - d; } if (!v.left && v.dead > 150) say('woe', v.dead > 2500 ? 3 : 2, v.at, `A century after the first ships came to ${placeName(v.at)}, ${v.dead > 950 ? `${(v.dead / 1000).toFixed(1)} million` : `${Math.round(v.dead / 10) * 10},000`} people are dead of sicknesses they had never known. Whole valleys lie empty.`, own[v.at] === NOBODY ? [] : [own[v.at]]); } W.virgin = W.virgin.filter((v) => v.left > 0); }
  return { flee, trek, meet, sicken, treks };
}
