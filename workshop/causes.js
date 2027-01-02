import { clamp, smooth } from './noise.js';
import { NOBODY } from './land.js';
import { IDEAS, ELDERS, KINGS, WARRIORS, ASSEMBLY, MERCHANTS, LAW, HOLY, HERMIT, COMMON, REASON, RANK, TIGHT, OPEN, WAR, SHARED, PIOUS, apart, word, big } from './people.js';

// How people come to want another kind of rule
export function causesOf(W) {
  const { r, N, S, C, K, J, first, to, pop, town, roof, ruin, own, folk, craft, flow, cause, heat, civic, loyal, norm, say, cap, realmName, placeName, bit, lord, wreck, seek } = W;

  // how: 'custom' (always there), 'thought', 'court' or 'branch'. star: how much the world looks up to it
  function school(kind, p, by = '', parent = null, how = 'thought') { const c = C[folk[p]], v = Float32Array.from(IDEAS[kind].want, (x, i) => (how === 'custom' ? x : clamp(x + 0.22 * c.v[i] + 0.12 * norm(), -1, 1))); J.push({ id: J.length, kind, name: how === 'custom' ? IDEAS[kind].name : IDEAS[kind].call(by, placeName(p)), by, v, size: 1 / Math.hypot(...v), home: p, born: W.year, parent, root: parent !== null ? J[parent].root : J.length, how, star: 0, might: 0, rise: 0, wave: -999, n: 0, pop: 0, most: 0 }); return J.length - 1; }
  const suits = (j, v) => { const q = J[j]; let d = 0; for (let k = 0; k < 6; k++) d += q.v[k] * v[k]; return d * q.size; };
  const called = (j) => (J[j].how === 'custom' ? IDEAS[J[j].kind].name.toLowerCase() : `the ${J[j].name}`), told = (j) => (J[j].how === 'custom' ? `${called(j)} (${IDEAS[J[j].kind].about})` : `${called(j)} (${IDEAS[J[j].kind].name.toLowerCase()}: ${IDEAS[J[j].kind].about})`);
  school(ELDERS, 0, '', null, 'custom'); school(ASSEMBLY, 0, '', null, 'custom'); school(WARRIORS, 0, '', null, 'custom');
  const custom = (p) => { const v = C[folk[p]].v; let best = 0, top = -9; for (let j = 0; j < 3; j++) { const x = suits(j, v) + (j ? -0.1 : 0.15) + 0.3 * norm() + (j === 1 ? 0.5 * civic[p] : 0); if (x > top) { top = x; best = j; } } return best; }; // what a new realm lives by

  // ---- how a realm changes

  function adopt(s, j, why, extra = {}) {
    if (j === s.school) return; const old = s.name, was = s.school; s.school = j; s.idea = J[j].kind; s.heard.add(j); s.ideas.push([W.year, j]); W.mind(s, 0.7); W.rename(s); for (const p of s.prov) if (cause[p] === j) heat[p] *= 0.4;
    if (s.n > 18) say('idea', extra.weight || big(s), s.seat, `${cap(/^(the|The) /.test(old) ? old : `the ${old}`)} ${J[was].kind === J[j].kind ? `takes up ${called(j)}, another reading of ${IDEAS[J[j].kind].name.toLowerCase()},` : `turns ${J[was].kind === ELDERS || extra.short ? '' : `from ${called(was)} `}to ${told(j)}`} ${why}${s.name !== old ? `, and becomes the ${s.name}` : ''}.`, [s.id, ...(extra.who || [])], { j: [j, was], ...extra.about });
  }
  // A ruler or a council looks for another way
  function turn(s, why, near = [], shake = 0.3) {
    const c = W.state(s), v = C[s.folk].v, f = K[s.creed]; let best = s.school, top = -9; for (const j of s.heard) { const q = J[j], i = q.kind, I = IDEAS[i]; if (I.needs && !I.needs(c)) continue; let x = 1.15 * suits(j, v) + shake * norm() + (j === s.school ? 0.42 - 0.5 * s.strain : 0) + 0.45 * q.star + 1.2 * ((s.stir.get(j) || 0) / (s.mass + 1));
      for (const t of near) if (t.school === j) x += 0.12 * Math.min(2, t.power / (s.power + 1)) * (0.5 + I.preach); if (i === HOLY) x += 0.2 * f.v[PIOUS] + 0.3 * f.strict - 0.3; if (i === KINGS) x -= 0.2; if (i === ASSEMBLY || i === MERCHANTS) x += 0.1 + 0.15 * Math.min(1, (s.town / (s.pop + 1)) * 8) + 0.3 * s.civic - 0.0035 * Math.max(0, s.n - 25) * (s.craft & bit.PRINT ? 0.3 : 1); if (i === COMMON) x += 0.35 * (s.strain - 0.7); if (i === ELDERS) x -= 0.02 * s.n; if (i === KINGS || i === LAW) x += Math.min(0.15, s.n * 0.004); if (x > top) { top = x; best = j; } }
    if (best === s.school) return false; s.strain *= 0.75; adopt(s, best, why); return true;
  }

  // ---- how an idea is born

  const share = (j) => J[j].pop; function think(alive) {
    if (alive.length < 3 || r() > 0.16 * Math.min(1, alive.length / 60)) return; const p = seek(60, (q) => { const s = lord(q); return s && craft[q] & (bit.FARM | bit.HERD) ? (town[q] + 0.5) ** 0.5 * (0.4 + s.strain + 0.25 * Math.min(2, s.wars) + ruin[q]) * (craft[q] & bit.PRINT ? 1.6 : craft[q] & bit.WRITE ? 1.2 : 0.7) * r() : 0; }); if (p < 0) return;
    const s = lord(p), c = C[folk[p]], v = c.v, L = W.L, f = K[s.creed], write = craft[p] & bit.WRITE ? 1 : 0, h = { grain: L.soil[p] * (1 - L.tuber[p]) + L.wet[p], rank: Math.max(0, v[RANK]), even: Math.max(0, -v[RANK]), herd: s.herders, war: Math.min(1, s.wars / 2) + 0.4 * Math.max(0, v[WAR]), n: s.n, town: Math.min(1, town[p] / 30), port: L.coast[p] || L.river[p] > 800 ? Math.min(1, town[p] / 8) : 0, trade: Math.min(1, s.trade / 3), rivals: Math.min(1, s.near.filter((t) => !t.dead && t.power > 0.4 * s.power).length / 5) * write, strain: Math.min(1, s.strain) * (0.3 + write), tight: Math.max(0, v[TIGHT]) * write,
      strict: f.strict * (f.kind ? 1 : 0), pious: Math.max(0, v[PIOUS]), broken: Math.exp(-(W.year - s.broke) / 60) * write, shared: Math.max(0, v[SHARED]) * write, power: s.n > 12 ? Math.min(1, s.n / 60) * Math.max(0, s.won) : 0, hurt: Math.min(1, ruin[p] + 0.5 * Math.min(1, s.lost / 8)), closed: Math.max(0, -v[OPEN] - 0.2), hunger: s.hunger, print: craft[p] & bit.PRINT ? 1 : 0, feud: craft[p] & bit.PRINT && s.creeds.size > 2 ? 0.6 : 0, free: 0.5 * civic[p] + Math.max(0, v[SHARED]) * 0.5 };
    const old = new Set([...s.heard].filter((j) => J[j].how !== 'custom').map((j) => J[j].kind)), new_ = (i) => !old.has(i), odds = IDEAS.map((I, i) => (Math.max(0, I.hour(h) - 0.25) * (new_(i) ? 1.7 : 1)) ** 2); let d = r() * odds.reduce((a, b) => a + b, 0), kind = -1; if (d <= 0) return; for (let i = 0; i < odds.length; i++) if (odds[i] > 0 && (d -= odds[i]) <= 0) { kind = i; break; } if (kind < 0) return;
    let up = null; for (const j of s.heard) if (J[j].kind === kind && J[j].how !== 'custom' && (up === null || share(j) > share(up))) up = j; if (up !== null && r() < 0.65) { if (cause[p] === NOBODY || heat[p] < 0.1) { if (up !== s.school) { cause[p] = up; heat[p] = 0.2; } } return; } // the idea finds another town
    const by = word(r, c.tongue, 2), newest = !J.some((q) => q.kind === kind && q.how !== 'custom'), j = school(kind, p, by, up, up !== null ? 'branch' : 'thought'); s.heard.add(j); cause[p] = j; heat[p] = 0.35; for (let e = first[p]; e < first[p + 1]; e++) if (flow[e] && heat[to[e]] < 0.1) { cause[to[e]] = j; heat[to[e]] = 0.08; } J[j].news = W.news.length;
    const mood = s.strain > 0.7 ? 'while the great houses quarrel' : h.broken > 0.4 ? 'after the war at home' : s.wars ? 'while armies march' : h.hunger > 0.7 ? 'in a hungry year' : town[p] > 25 ? 'in the busy streets' : ''; say('idea', newest ? 3 : 2, p, `At ${placeName(p)}${mood ? `, ${mood}` : ''}, ${by} ${up !== null ? `gives ${called(up)} a meaning of ${r() < 0.5 ? 'its' : 'their'} own`.replace('their own', 'its own') : craft[p] & bit.WRITE ? 'writes' : 'tells all who will listen'} that ${IDEAS[kind].about}: ${called(j)}.${newest ? ` Nobody has thought of ${IDEAS[kind].name.toLowerCase()} in this way before.` : ''}`, [s.id], { j: up !== null ? [j, up] : [j] });
  }
  function plant(p, kind, about) { const s = lord(p), c = C[folk[p]], by = word(r, c.tongue, 2), j = school(kind, p, by); J[j].star = 0.3; if (s) s.heard.add(j); cause[p] = j; heat[p] = 0.6; for (let e = first[p]; e < first[p + 1]; e++) if (own[to[e]] !== NOBODY) { cause[to[e]] = j; heat[to[e]] = 0.3; S[own[to[e]]].heard.add(j); } say('idea', 3, p, `At ${placeName(p)}, ${by} teaches that ${IDEAS[kind].about}: ${called(j)}. People come from far away to listen.`, s ? [s.id] : [], { j: [j], ...about }); }
  // The first kings
  function crown(s) { if (s.idea === KINGS || s.n < 6 || C[s.folk].v[RANK] < 0.02 || [...s.heard].some((j) => J[j].kind === KINGS) || r() > 0.007 + 0.01 * Math.max(0, C[s.folk].v[RANK])) return; const j = school(KINGS, s.seat, s.lord, null, 'court'); s.heard.add(j); if (s.idea <= WARRIORS && r() < 0.75) adopt(s, j, `under ${s.lord}, whose stores feed the people`); }

  // ---- how it wins people over

  const RULED = [KINGS, LAW, HOLY, HERMIT];
  function stir(step) { for (let p = step & 1; p < N; p += 2) {
    const s = lord(p); if (!s) { if (heat[p] > 0 && (heat[p] *= 0.93) < 0.02) { heat[p] = 0; cause[p] = NOBODY; } civic[p] *= 0.99; continue; } const mine = s.school, i = s.idea, own2 = i === ASSEMBLY || i === MERCHANTS || i === REASON; civic[p] = clamp(civic[p] + (own2 ? 0.006 : RULED.includes(i) ? -0.005 : -0.002));
    const v = C[folk[p]].v, a = first[p], many = first[p + 1] - a; if (!many) continue; const e1 = a + Math.floor(r() * many), e2 = a + Math.floor(r() * many), e = flow[e2] * (2 + town[to[e2]]) > flow[e1] * (2 + town[to[e1]]) ? e2 : e1;
    if (flow[e] > 0 && heat[p] < 0.05) { const q = to[e], h = own[q] !== own[p] && own[q] !== NOBODY && r() < 0.35 ? S[own[q]].school : cause[q] !== NOBODY && r() < 2.5 * heat[q] ? cause[q] : NOBODY; if (h !== NOBODY && h !== mine && h !== cause[p] && r() < (0.08 + 0.4 * Math.min(1, town[p] / 10) + (craft[p] & bit.WRITE ? 0.15 : 0) + (craft[p] & bit.PRINT ? 0.4 : 0)) * (i === HERMIT ? 0.3 : 1) * (0.7 + 0.5 * v[OPEN])) { cause[p] = h; heat[p] = 0.025; } }
    const c = cause[p]; if (c === NOBODY) continue; if (c === mine) { if ((heat[p] *= 0.85) < 0.03) { heat[p] = 0; cause[p] = NOBODY; } continue; }
    const q = J[c], free = q.kind === ASSEMBLY || q.kind === MERCHANTS || q.kind === REASON, gain = 0.5 * (suits(c, v) - suits(mine, v)) + 0.45 * (s.strain - 0.25) + 0.35 * (Math.min(1.2, pop[p] / (roof[p] + 0.01)) - 0.8) + 0.35 * (q.star - J[mine].star) + (free ? 0.3 : -0.2) * civic[p] - 0.12 * Math.max(0, s.v[TIGHT]) - 0.1 * (s.bond - 0.5) - 0.06;
    heat[p] = clamp(heat[p] + 0.42 * gain * (0.5 + Math.min(1, town[p] / 15)) * (craft[p] & bit.PRINT ? 1.5 : 1) * heat[p] * (1 - heat[p]) * (gain > 0 ? (heat[p] < 0.25 ? 0.8 : 1.4) : 1) - 0.0012, 0, 0.95); if (heat[p] < 0.01) { heat[p] = 0; cause[p] = NOBODY; }
  } }
  // When enough people want something else, it comes to a trial. Soon after another rising it is less prepared
  function rise(s) {
    let j = -1, x = 0; for (const [c, m] of s.stir) { const v = m / (s.mass + 1); if (v > 0.03) s.heard.add(c); if (c !== s.school && v > x) { x = v; j = c; } } if (j < 0 || x < 0.12 || s.n < 4 || W.year - s.tried < 15 || r() > 0.9 * smooth(0.12, 0.42, x) * (0.35 + s.strain) * (1.3 - 0.6 * s.bond)) return; const q = J[j], I = IDEAS[q.kind]; if (I.needs && !I.needs({ ...W.state(s), strain: 1 })) return;
    s.tried = W.year; const rash = 0.3 * Math.exp(-(W.year - q.wave) / 15), d = 1.7 * x + 0.45 * Math.min(1, s.strain) - 0.45 * s.bond * (0.5 + s.skill) - 0.05 - rash + 0.22 * norm(), size = big(s), near = s.near.filter((t) => !t.dead);
    if (d > 0.42) { q.wave = W.year; const old = s.lord; s.bond = clamp(s.bond + 0.12, 0.1, 1); s.strain *= 0.45; W.ruler(s, 'rising'); for (const p of s.prov) { wreck(p, 0.12 * r()); if (cause[p] !== j) loyal[p] -= 0.12; } adopt(s, j, `when crowds that want ${I.plea} drive out ${old}`, { short: true, weight: size }); for (const t of near) if (t.school !== j) { t.heard.add(j); const p = t.seat; if (heat[p] < 0.15) { cause[p] = j; heat[p] = 0.15; } } }
    else if (d > 0.22 && s.skill > 0.3) { q.wave = W.year; s.strain *= 0.6; adopt(s, j, `because ${s.lord} gives way to those who ask for ${I.plea}`, { short: true }); }
    else { let hot = 0; for (const p of s.prov) if (cause[p] === j) { if (heat[p] > 0.4) hot++; loyal[p] -= 0.3 * heat[p]; heat[p] *= 0.5; } s.strain += 0.05; const t = near.length ? near[Math.floor(r() * near.length)] : null; if (t && t.school !== j) { t.heard.add(j); if (heat[t.seat] < 0.1) { cause[t.seat] = j; heat[t.seat] = 0.1; } } if (s.n > 25) say('idea', Math.max(1, size - 1), s.seat, `People in ${realmName(s)} rise for ${called(j)} and ask for ${I.plea}. ${s.lord} has the leaders hanged${t ? `, and the rest flee to ${realmName(t)}` : ''}.`, t ? [s.id, t.id] : [s.id], { j: [j, s.school] }); }
  }
  // Whoever wins a war decides how the loser is ruled
  function impose(win, lose, much) { const I = IDEAS[win.idea]; if (win.school === lose.school || lose.dead || win.power < 1.3 * lose.power || r() > (0.08 + 0.55 * I.preach + 0.5 * apart(J[win.school].v, J[lose.school].v)) * Math.min(1, much / 6)) return; lose.bond *= 0.85; adopt(lose, win.school, `because ${realmName(win)}, which has won the war, wants it so`, { who: [win.id] }); }
  function fame(alive) { let all = 1; for (const q of J) { q.n = q.pop = 0; q.sum = 0; } for (const s of alive) { all += s.power; const q = J[s.school]; q.sum += s.power; q.n += s.n; q.pop += s.pop; } for (const q of J) { const m = q.sum / all; q.rise = clamp(q.rise * 0.9 + 2.5 * (m - q.might), -0.5, 0.5); q.might = m; q.star = clamp(0.35 * Math.sqrt(m) + q.rise, -0.4, 0.6); q.most = Math.max(q.most, q.n); if (q.how !== 'custom') q.end = q.n || q.pop ? 0 : q.end || (q.most ? W.year : 0); if (q.news !== undefined && q.n > 400) { W.news[q.news].weight = 3; q.news = undefined; } } }
  function shame(s) { const q = J[s.school]; if (s.most > 90 && q.how !== 'custom') { q.rise -= 0.2; for (let p = 0; p < N; p++) if (cause[p] === q.id) heat[p] *= 0.7; } }
  return { school, suits, called, custom, adopt, turn, think, plant, crown, stir, rise, impose, fame, shame };
}
