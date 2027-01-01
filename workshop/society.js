import { clamp, smooth } from './noise.js';
import { NOBODY } from './land.js';
import { ASSEMBLY, MERCHANTS, LAW, HOLY, HARMONY, COMMON, REASON, HERMIT, RANK, TIGHT, OPEN, SHARED } from './people.js';

// Who stands where inside a realm: captives who belong to others, great lords who bargain with the crown, guilds that guard their trade, and minorities with rights of their own.
// slave[p]: share of the people who are not free. guild[p]: how firmly guilds hold a town, 0 to 1. s.lords: how strong the great houses are against the ruler, 0 to 1. s.rights: who may live by their own law
export function societyOf(W) {
  const { r, N, S, C, K, J, pop, town, rich, poor, own, folk, creed, loyal, ruin, civic, cause, heat, norm, say, cap, realmName, placeName, bit } = W, slave = new Float32Array(N), guild = new Float32Array(N), FOLKS = 65536, lord = (p) => (own[p] === NOBODY ? null : S[own[p]]);
  const council = (s) => s.idea === ASSEMBLY || s.idea === MERCHANTS || s.idea === REASON;

  // Ten years in a province. Captives are sold where markets are rich, and the poorest sell themselves where rank is high. Most families of slaves are free again after some generations
  function labor(p, s) {
    let v = slave[p] * 0.95; if (s) { if (s.freed) v *= 0.4; else { if (s.captives > 0.3) { const n = Math.min(s.captives, pop[p] * 0.1 * Math.min(1, (3 * rich[p]) / (pop[p] + 2))); v += n / (pop[p] + 1); s.captives -= n; } if (s.v[RANK] > 0) v += (0.05 * poor[p] + 0.012 * Math.min(1, (4 * rich[p]) / (pop[p] + 2))) * s.v[RANK]; } } slave[p] = v < 0.003 ? 0 : Math.min(0.45, v);
    if (town[p] > 6 && W.craft[p] & bit.COIN) guild[p] = clamp(guild[p] + 0.02 * ((s && council(s) ? 1 : 0.55) - guild[p])); else if (guild[p] > 0) guild[p] = Math.max(0, guild[p] - 0.05);
  }
  // Towns that rule themselves grow fast for about a century; then the guilds shut their doors (Stasavage 2014)
  const thrive = (p) => 1 + 0.22 * civic[p] * (1 - guild[p]) - 0.2 * smooth(0.55, 1, guild[p]);
  const seize = (p, n) => { const s = lord(p); if (s) s.captives += n; };

  // What goes on between ruler, lords and people, every five years
  function inside(s) {
    s.captives *= 0.8; const c = s.craft, free = council(s), aim = (0.22 + 0.5 * s.tied + 0.25 * Math.max(0, s.v[RANK]) + 0.15 * smooth(40, 300, s.n) - (c & bit.ROADS ? 0.22 : 0) - (c & bit.GUNS ? 0.2 : 0)) * (free ? 0.5 : 1); s.lords = clamp(s.lords + 0.03 * (aim - s.lords)); if (s.n < 9) return; const size = s.n > 160 ? 3 : s.n > 60 ? 2 : 1;
    if (!free && s.lords > 0.42 && s.strain > 0.45 && s.skill < 0.45 && W.year - s.charter > 150 && r() < 0.035 * (s.lords + s.strain)) { // a weak ruler needs the lords, and they name their price
      s.charter = W.year; s.strain *= 0.55; s.lords = Math.min(1, s.lords + 0.1); s.tax *= 0.8; for (const p of s.prov) civic[p] = clamp(civic[p] + 0.1 + (town[p] > 5 ? 0.12 : 0)); for (const q of J) if (q.kind === ASSEMBLY && q.how !== 'custom' && r() < 0.3) s.heard.add(q.id); let j = -1; for (const i of s.heard) if (J[i].kind === ASSEMBLY) j = i; if (j >= 0) for (const p of s.prov) if (town[p] > 4 && heat[p] < 0.15) { cause[p] = j; heat[p] = 0.15; }
      if (s.n > 30) say('people', Math.max(1, size - (s.n < 110 ? 1 : 0)), s.seat, r() < 0.4 ? `${s.lord} needs money, and the great lords of ${realmName(s)} want something for it: from now on they sit in a council, and no war begins without them.` : `The great lords of ${realmName(s)} come to ${placeName(s.seat)} with armed men. ${s.lord} swears to raise no tax without them and puts a seal on it.`, [s.id]); }
    if (s.bondage > 0.12 && !s.freed && r() < 0.045 * (s.bondage - 0.08) * (0.5 + s.strain + 0.5 * Math.min(1, s.wars)) * 8) { // those who are not free rise
      let p = s.seat, top = 0; for (let k = 0; k < 20; k++) { const q = s.prov[Math.floor(r() * s.prov.length)], v = slave[q] * pop[q] * (0.5 + r()); if (v > top) { top = v; p = q; } } const who = W.hero(p), n = Math.round(Math.min(900, slave[p] * pop[p] * 1.5) / 10) * 10; if (n >= 20) { const win = r() < 0.16 * (1.4 - s.bond) * (1 + s.strain) && p !== s.seat; for (const q of W.patch(p, (z) => own[z] === s.id, 7)) { ruin[q] = Math.min(1, ruin[q] + 0.3); slave[q] *= win ? 0 : 0.6; pop[q] *= 0.95; }
        if (win) { const t = W.realm(p, s.id, s.school, { name: who, from: 'people who had been slaves' }); W.alive.push(t); t.prov = [p]; t.freed = true; t.bond = 0.95; for (const q of W.patch(p, (z) => own[z] === s.id && z !== s.seat, 6)) if (q !== p) { W.take(q, t, 'kin'); loyal[q] = 0.7; t.prov.push(q); } say('people', Math.max(2, size), p, `${n},000 slaves rise around ${placeName(p)} under ${who}. ${cap(realmName(s))} can't put them down, and they found a realm of the free: ${t.name}.`, [t.id, s.id]); }
        else { s.strain += 0.1; if (n > 60 || s.n > 60) say('people', size, p, `${n},000 slaves rise around ${placeName(p)} under ${who}. It takes ${realmName(s)} ${1 + Math.floor(3 * r())} years to put them down.`, [s.id]); } }
    }
    if (!s.freed && s.bondage > 0.03 && (s.v[RANK] < -0.15 || s.idea === COMMON || s.idea === REASON) && r() < 0.035) { s.freed = true; s.strain += 0.1; say('people', size, s.seat, `${cap(realmName(s))} forbids that one person owns another. ${s.bondage * s.pop > 950 ? `${(s.bondage * s.pop / 1000).toFixed(1)} million` : `${Math.max(1, Math.round(s.bondage * s.pop))},000`} people are free.`, [s.id]); }
  }
  // Some rulers let others live by their own law, as long as they pay; others take it back (Johnson & Koyama 2019)
  function grant(s) {
    if (s.n < 12) return; const K0 = K[s.creed], eased = s.v[OPEN] * 0.5 + 0.4 * (s.idea === LAW || s.idea === HARMONY || s.idea === MERCHANTS || s.idea === REASON) - 0.6 * K0.strict * (s.idea === HOLY ? 1.5 : 1) - 0.25 * s.v[TIGHT] + 0.3;
    if (s.rights.size && r() < 0.05 * Math.max(0, 0.25 - eased) * (1 + s.strain)) { const k = [...s.rights][0]; s.rights.delete(k); const name = k >= FOLKS ? `followers of the ${K[k - FOLKS].name}` : C[k].name; for (const p of s.prov) if (k >= FOLKS ? creed[p] === k - FOLKS : folk[p] === k) { loyal[p] -= 0.2; W.flee(p, pop[p] * 0.08); } if (s.n > 40) say('people', s.n > 160 ? 2 : 1, s.seat, `${s.lord} takes the old rights of the ${name} in ${realmName(s)} away. Those who can, leave.`, [s.id], k >= FOLKS ? { k: [k - FOLKS] } : null); return; }
    if (eased < 0.25 || s.rights.size > 3 || r() > 0.14 * eased) return; const by = new Map(); for (const p of s.prov) { const n = pop[p] + town[p]; if (folk[p] !== s.folk) by.set(folk[p], (by.get(folk[p]) || 0) + n); if (creed[p] !== s.creed && K[creed[p]].kind) by.set(creed[p] + FOLKS, (by.get(creed[p] + FOLKS) || 0) + n); }
    let k = -1, top = 0.05 * s.pop; for (const [i, n] of by) if (!s.rights.has(i) && n > top && n < 0.5 * s.pop) { top = n; k = i; } if (k < 0) return; s.rights.add(k); const name = k >= FOLKS ? `followers of the ${K[k - FOLKS].name}` : C[k].name; if (s.n > 40) say('people', s.n > 220 ? 2 : 1, s.seat, `The ${name} in ${realmName(s)} may live by their own law from now on, and have their own judges, if they pay for it.`, [s.id], k >= FOLKS ? { k: [k - FOLKS] } : null);
  }
  const own2 = (s, p) => (s.rights.size && (s.rights.has(folk[p]) || s.rights.has(creed[p] + FOLKS)) ? 0.14 : 0); // what rights are worth to those who have them
  return { labor, thrive, seize, inside, grant, rights: own2, slave, guild };
}
