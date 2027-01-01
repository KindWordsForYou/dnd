import { clamp, mix, smooth } from './noise.js';
import { NOBODY } from './land.js';
import { FAITHS, SPIRITS, GODS, ONE, PATH, POWERS, MYSTERY, TIGHT, OPEN, WAR, SHARED, PIOUS, RANK, apart, word, realmOf, faithName, branchName, blendName } from './people.js';

// How people come to believe. A faith begins as the spirits of a land, as the gods a court has gathered, with a prophet in hard times, in a school of a rich town, as a blend of two
// others, or by breaking away. It travels from town to town with the merchants, tips once a quarter of the people hold it, and grows easy-going where it rules. NATIONS.md has the sources.
// W: what history.js shares. creed[p] is what most people in a province believe, creedB[p] what others there do, crB[p] how many those are (0 to 0.5)
export function faithsOf(W) {
  const { L, o, r, N, S, C, K, first, to, km, pop, town, rich, roof, loyal, ruin, own, folk, creed, creedB, crB, craft, flow, norm, say, realmName, placeName, patch, bit } = W, lord = (p) => (own[p] === NOBODY ? null : S[own[p]]);

  // how: 'land', 'court', 'prophet', 'school', 'blend', 'split' or 'revival'. strict and fire (how eagerly it seeks believers) change with the years; base and zeal are what they were at first
  function faith(f, p, name, god, more = {}) {
    const k = FAITHS[f], v = new Float32Array(6), c = C[folk[p]].v, strict = clamp(k.strict + 0.15 * norm()), zeal = k.zeal ? clamp(k.zeal + 0.2 * norm(), 0.1, 1.2) : 0.02, up = more.parent ?? null; for (let i = 0; i < 6; i++) v[i] = clamp(0.55 * k.want[i] + 0.45 * c[i] + 0.25 * norm(), -1, 1);
    K.push({ id: K.length, name, kind: f, god, v, strict, base: strict, zeal, fire: zeal, order: clamp(k.order + 0.15 * norm()), parent: up, root: up !== null ? K[up].root : K.length, holy: p, born: Math.round(W.year), n: 0, pop: 0, most: 0, court: 0, woe: 0, how: 'land', by: '', union: -999, folk: new Map(), ...more, id: K.length }); return K.length - 1;
  }
  const kin = (a, b) => K[a].root === K[b].root || K[a].root2 === K[b].root || K[b].root2 === K[a].root;
  const sow = (p, k, share, wide = 0.12) => { const put = (q, x) => { if (creed[q] === k) return; if (creedB[q] === k) crB[q] = Math.max(crB[q], x); else if (crB[q] < x + 0.15) { creedB[q] = k; crB[q] = x; } }; put(p, share); if (wide) for (let e = first[p]; e < first[p + 1]; e++) if (flow[e]) put(to[e], wide * (0.5 + r())); };

  /* ---------- spreading ---------- */

  const busy = (p) => { const a = first[p], n = first[p + 1] - a; if (!n) return -1; const e = a + Math.floor(r() * n), f = a + Math.floor(r() * n); return flow[f] * (2 + town[to[f]]) > flow[e] * (2 + town[to[e]]) ? f : e; }; // of two ways the one with more on it
  function preach(step) { for (let p = step & 1; p < N; p += 2) {
    const e = busy(p); if (e < 0) continue; const s = lord(p), g = creed[p];
    if (flow[e] > 0) { const q = to[e], h = r() < crB[q] ? creedB[q] : creed[q]; if (h !== g && h !== NOBODY && h !== creedB[p] && K[h].fire > 0.05 && (crB[p] < 0.04 || K[h].fire > K[creedB[p]].fire * 1.5) && r() < 1.1 * K[h].fire * (0.3 + 0.6 * Math.min(1, rich[p] / 12) + Math.min(0.5, town[p] / 20))) { creedB[p] = h; crB[p] = 0.02; } }
    const b = creedB[p]; if (b === NOBODY) continue; const f = K[b], old = K[g], v = C[folk[p]].v, full = Math.min(1.2, pop[p] / (roof[p] + 0.01));
    let pull = 0.23 * f.fire * (f.kind === GODS ? 0.7 : 1) * (1.25 - 1.5 * apart(f.v, v)) - 0.13 * (old.kind ? old.fire * (0.5 + 0.6 * old.strict) * (1.25 - 1.5 * apart(old.v, v)) : 0.02) + (pop[p] < 30 ? 0.01 : 0);
    pull += 0.6 * (f.strict - old.strict) * (L.harsh[p] - 0.45) + 0.12 * ruin[p] * (f.strict + 0.5 * f.v[SHARED] - old.strict); // a god who sees everything keeps people honest where life is hard, and after a disaster they turn to whoever cares for them
    if (s) { const push = 0.09 * (0.6 + 0.6 * Math.max(0, s.v[TIGHT])) * (0.6 + 0.6 * Math.max(0, s.v[PIOUS])); if (s.creed === b) pull += push * (0.8 + 0.7 * f.strict * full); /* the taxes on unbelievers weigh most on the poor */ else if (s.creed === g) pull -= push * (0.4 + old.strict); }
    if (pull > 0) pull *= crB[p] < 0.25 ? 0.75 : 1.4; // once a quarter of the people have changed, the rest follow
    crB[p] = clamp(crB[p] + pull * crB[p] * (1 - crB[p]) * 5.5 - 0.001); if (crB[p] > 0.5) { creed[p] = b; creedB[p] = g; crB[p] = 1 - crB[p]; } else if (crB[p] < 0.004) { crB[p] = 0; creedB[p] = NOBODY; }
  } }
  // Merchants and monks carry a faith far beyond the next valley
  function travel() { for (let k = 0; k < N / 100; k++) { let p = Math.floor(r() * N); const h = creed[p], f = K[h]; if (town[p] < 2 || f.fire < 0.2 || r() > f.fire * (0.5 + 0.5 * f.v[OPEN])) continue; for (let i = 3 + Math.floor(r() * 7); i > 0; i--) { const e = busy(p); if (e < 0 || !flow[e]) break; p = to[e]; } if (town[p] > 1 && creed[p] !== h) sow(p, h, 0.05, 0); } }

  /* ---------- beginnings ---------- */

  const seen = (p) => { const s = lord(p); return s ? [s.id] : []; };
  // A court gathers the gods of its peoples into one order, with priests who say that the ruler is their friend
  function gather(alive) { for (const s of alive) {
    if (s.n < 20 || !(s.craft & bit.WRITE) || K[s.creed].kind !== SPIRITS || r() > 0.03 * smooth(10, 60, s.n) * (0.6 + 0.6 * Math.max(0, s.v[RANK]))) continue; const c = C[s.folk], god = word(r, c.tongue, 2), old = s.creed, k = faith(GODS, s.seat, faithName(r, 'many gods', god, '', c.name), god, { how: 'court', by: s.lord }); K[k].of = realmOf(r, L, s.seat); K[k].zeal = K[k].fire *= 0.8;
    for (const p of s.prov) if (K[creed[p]].kind === SPIRITS && r() < 0.8) sow(p, k, 0.12 + 0.25 * r(), 0); sow(s.seat, k, 0.45); s.creed = k; s.bond = Math.min(1, s.bond + 0.1); K[k].news = W.news.length; say('faith', 1, s.seat, `The priests of ${realmName(s)} gather the many gods of its peoples under ${god}, lord of ${K[k].of}. So begin the ${K[k].name}.`, [s.id], { k: [k, old] });
  } }
  // A teacher appears: prophets mostly where ways meet and times are hard, thinkers where a town is rich and at peace
  function teach(alive) {
    if (W.year < 400 || r() > 0.026 * Math.min(1, alive.length / 40)) return; let best = -1, top = 0; for (let k = 0; k < 70; k++) { const p = Math.floor(r() * N), s = lord(p); if (!s || !(craft[p] & (bit.WRITE | bit.BRONZE | bit.IRON))) continue; const v = (town[p] + 1) ** 0.5 * (0.4 + 0.9 * L.harsh[p] + 0.6 * Math.min(1, s.strain) + 1.2 * ruin[p] + 0.25 * Math.min(2, s.wars)) * (0.5 + 0.5 * C[folk[p]].v[PIOUS]) * r(); if (v > top) { top = v; best = p; } } if (best >= 0) prophet(best);
  }
  function prophet(p, want = null, about = null) { // f: the kind of faith, if somebody has chosen it
    const s = lord(p), c = C[folk[p]], wars = s ? s.wars : 0, strain = s ? s.strain : 0.3, hard = L.harsh[p], calm = 1 - Math.min(1, wars * 0.5 + ruin[p] + strain * 0.5), odds = [0, 0.7, 0.35 + 2.1 * hard + 0.35 * Math.min(2, wars) + 0.5 * (s ? s.herders : 0), 0.3 + 1.1 * calm * Math.min(1, town[p] / 15) + 0.6 * Math.max(0, -c.v[WAR]) + 0.4 * c.v[SHARED], 0.2 + 0.6 * L.desert[p] + 0.7 * ruin[p] + 0.3 * Math.min(2, wars), 0.35 + 0.7 * Math.max(0, c.v[OPEN])];
    let d = r() * odds.reduce((x, y) => x + Math.max(0, y), 0), f = 0; while (f < 5 && (d -= Math.max(0, odds[f])) > 0) f++; f = want || Math.max(1, f); const god = word(r, c.tongue, 2), of = realmOf(r, L, p), who = word(r, c.tongue, 2), k = faith(f, p, faithName(r, FAITHS[f].kind, f === PATH ? who : god, of, c.name), f === PATH ? who : god, { how: f === PATH ? 'school' : 'prophet', by: who, of });
    sow(p, k, about ? 0.49 : 0.45, about ? 0.3 : 0.12); if (about) K[k].fire = K[k].zeal = Math.max(0.8, K[k].zeal); K[k].news = W.news.length; const why = ruin[p] > 0.25 ? 'Among ruins' : wars ? 'In the midst of war' : s && s.hunger > 0.6 ? 'In years of hunger' : strain > 0.6 ? 'While the lords quarrel' : ''; say('faith', about ? 3 : 2, p, `${why ? `${why}, at` : 'At'} ${placeName(p)}, ${who} teaches the ${K[k].name}: ${FAITHS[f].about.toLowerCase()}${f === GODS || f === ONE || f === POWERS ? `. ${god} is lord of ${of}` : ''}.`, s ? [s.id] : [], { k: [k], ...about });
  }
  // Where two faiths have lived side by side for long, and neither minds, somebody finds that they say the same
  let last = 0; function blend() {
    if (W.year < last + 60) return; for (let k = 0; k < 90; k++) {
      const p = Math.floor(r() * N), a = creed[p], b = creedB[p]; if (b === NOBODY || crB[p] < 0.2 || town[p] < 2) continue; const x = K[a], y = K[b]; if (!x.kind || !y.kind || kin(a, b) || x.strict + y.strict > 1.1 || r() > 0.25 * (1.2 - x.strict - 0.5 * y.strict)) continue; const c = C[folk[p]], who = word(r, c.tongue, 2);
      const n = faith(r() < 0.5 ? x.kind : y.kind, p, blendName(r, x.god, y.god), x.god, { how: 'blend', by: who, of: x.of, parent: a, other: b, root2: y.root }), z = K[n]; for (let i = 0; i < 6; i++) z.v[i] = clamp(0.4 * x.v[i] + 0.4 * y.v[i] + 0.2 * c.v[i] + 0.1 * norm(), -1, 1); z.strict = z.base = clamp((x.strict + y.strict) / 2 - 0.05); z.zeal = z.fire = clamp(Math.max(x.fire, y.fire) + 0.1 * r(), 0.3, 1);
      sow(p, n, 0.45, 0.2); last = W.year; z.news = W.news.length; say('faith', 2, p, `At ${placeName(p)}, where the ${x.name} and the ${y.name} have shared the streets for generations, ${who} teaches that both are one: the ${z.name}.`, seen(p), { k: [n, a, b] }); return;
    }
  }

  /* ---------- growing old ---------- */

  // Counts the believers. What rules grows tolerant and tired; what suffers grows eager; and a teaching slowly becomes what its believers want to hear, the less so the firmer its books
  function tally() {
    for (const f of K) { f.n = f.pop = f.court = f.woe = f.read = 0; f.folk = new Map(); f.sum = new Float64Array(6); } for (let p = 0; p < N; p++) { const f = K[creed[p]], all = pop[p] + town[p], mine = all * (1 - crB[p]), v = C[folk[p]].v, s = lord(p); f.n++; f.pop += mine; f.woe += ruin[p] * mine; if (s && s.creed === f.id) f.court += mine; if (craft[p] & bit.PRINT) f.read += mine; for (let i = 0; i < 6; i++) f.sum[i] += v[i] * mine; if (f.kind) f.folk.set(folk[p], (f.folk.get(folk[p]) || 0) + 1); if (creedB[p] !== NOBODY) { const b = K[creedB[p]]; b.pop += all * crB[p]; } }
    for (const f of K) { if (!f.pop) { f.end ||= f.n ? 0 : Math.round(W.year); continue; } f.end = 0; f.most = Math.max(f.most, f.n); if (!f.kind || !f.n) continue; const at = f.court / f.pop, age = W.year - f.born; f.strict = clamp(f.strict + 0.024 * (f.base - 0.4 * at * smooth(50, 500, age) - f.strict)); f.fire = clamp(f.zeal * (0.6 + 0.4 * Math.exp(-age / 350)) * (1.12 - 0.3 * at) * (1 + Math.min(0.5, f.woe / f.pop)), 0.05, 1.3); const k = 0.024 * (1 - 0.6 * f.order); for (let i = 0; i < 6; i++) f.v[i] += k * (f.sum[i] / f.pop + 0.3 * FAITHS[f.kind].want[i] - f.v[i]); }
  }
  // What grows large splits: soon after a court has forced it into one, where books are cheap, and where a people in it thinks differently. Or a few want the old strictness back
  function split(alive) { const now = K.length; for (let i = 0; i < now; i++) {
    const f = K[i]; if (f.news !== undefined && f.n > 250) { W.news[f.news].weight = 3; f.news = undefined; } if (!f.kind || f.n < 90) continue;
    if (r() > 0.007 * Math.min(4, f.n / 200) * (0.5 + f.base) * (1 + 1.5 * f.read / f.pop) * (1 + 3 * Math.exp(-(W.year - f.union) / 40))) continue; const plain = f.name.replace(/^(Reformed|Old|True) /, ''), root = plain.replace(/ of \w+$/, (m) => (/ of /.test(plain.replace(m, '')) ? '' : m)), lax = f.base - f.strict > 0.12 && r() < 0.6; let who = -1, top = 0;
    for (const [c, n] of [...f.folk].sort((x, y) => x[0] - y[0])) { const v = (apart(C[c].v, f.v) + (lax ? 0.1 * C[c].v[PIOUS] : 0)) * Math.min(1, n / 25) * (0.6 + 0.8 * r()); if (n > 10 && (lax || n < f.n * 0.7) && v > top) { top = v; who = c; } } if (who < 0) continue; const c = C[who], by = word(r, c.tongue, 2), at = c.home;
    const k = faith(f.kind, at, lax ? `${r() < 0.5 ? 'True' : 'Old'} ${root}` : branchName(r, root, by), f.god, { how: lax ? 'revival' : 'split', by, parent: i, of: f.of }), n = K[k]; for (let v = 0; v < 6; v++) n.v[v] = clamp(mix(f.v[v], c.v[v], lax ? 0.3 : 0.6), -1, 1); n.strict = n.base = clamp(f.base + (lax ? 0.12 : 0.05)); n.order = f.order; n.zeal = n.fire = clamp(f.zeal + 0.1, 0.3, 1.2); let some = -1;
    for (let p = 0; p < N; p++) if (creed[p] === i && folk[p] === who && r() < (lax ? 0.5 : 0.85)) { if (lax) { sow(p, k, 0.25 + 0.2 * r(), 0); } else { creed[p] = k; creedB[p] = i; crB[p] = Math.max(crB[p], 0.1); } some = p; } if (some < 0) { n.end = Math.round(W.year); continue; } n.holy = lax || creed[at] === k ? at : some;
    if (!lax) for (const s of alive) if (s.folk === who && s.creed === i) s.creed = k; say('faith', lax ? 2 : 3, n.holy, lax ? `${by} preaches among the ${c.name} that the priests of the ${f.name} have grown fat in the palaces. Those who want the old strictness follow the ${n.name}.` : `A split runs through the ${f.name}${W.year - f.union < 60 ? ' soon after a court has made it its own' : f.read > 0.4 * f.pop ? ', and printed pages carry the quarrel everywhere' : ''}: the ${c.name} no longer follow the rest, and call theirs the ${n.name}.`, alive.filter((s) => s.creed === k).slice(0, 3).map((s) => s.id), { k: [k, i] });
  } }

  /* ---------- faith and power ---------- */

  // The faith of a court: what the people believe, what the ruler likes, what mighty neighbors hold, and what helps to rule
  function court(s, near) {
    let best = s.creed, top = -9; for (const [c, n] of s.creeds) { const f = K[c]; if (!f) continue; let v = 1.7 * (n / (s.pop + 0.01)) - 0.8 * apart(f.v, s.v) + (c === s.creed ? 0.35 : 0) + (f.fire > 0.2 ? 0.2 : 0) + 0.25 * f.order * smooth(8, 60, s.n) * (1.3 - s.bond) + 0.1 * norm(); for (const t of near) if (t.creed === c) v += 0.1 * Math.min(1.5, t.power / (s.power + 1)); if (v > top) { top = v; best = c; } } if (best === s.creed) return;
    const was = s.creed, f = K[best]; s.creed = best; for (const p of s.prov) if (creed[p] !== best && creedB[p] !== best && crB[p] < 0.1) { creedB[p] = best; crB[p] = 0.06; } s.strain += 0.06; if (s.n > 60) f.union = W.year;
    if (s.n > 10) say('faith', f.kind && s.n > 90 ? 3 : f.kind && s.n > 30 ? 2 : 1, s.seat, `${s.lord}, who rules ${realmName(s)}, leaves ${K[was].kind ? `the ${K[was].name}` : `the ${f.kind ? 'old spirits' : K[was].name}`} for the ${f.name}${near.some((t) => t.creed === best && t.power > s.power) ? ', as a mighty neighbor has' : s.creeds.get(best) > 0.5 * s.pop ? ', as most of the people have' : f.order > 0.5 && s.bond < 0.6 ? ', whose priests promise to hold the realm together' : ''}.`, [s.id], { k: [best, was] });
  }
  // A strong realm lets others believe what they want as long as they pay. A weak one looks for somebody to blame when times are bad
  function hunt(s) {
    const f = K[s.creed], bad = 0.5 * s.hunger + 0.6 * Math.min(1, s.strain) - 0.5 * s.bond - 0.3 * s.skill; if (s.n < 8 || f.strict < 0.45 || bad < 0.15 || r() > 0.05 * f.strict * bad * (1 + Math.max(0, s.v[TIGHT]))) return; let who = -1, most = 0.03 * s.pop; for (const [k, n] of s.creeds) if (k !== s.creed && K[k] && K[k].kind && n > most && n < 0.4 * s.pop) { most = n; who = k; } if (who < 0) return;
    let out = 0; const away = s.near.filter((t) => !t.dead && t.creed !== s.creed && (K[t.creed].strict < 0.7 || t.creed === who)); for (const p of s.prov) if (creedB[p] === who) { const go = crB[p] * 0.55, n = (pop[p] + town[p]) * go * 0.4; crB[p] -= go; pop[p] = Math.max(0.02, pop[p] - n); out += n; } else if (creed[p] === who) loyal[p] -= 0.25; if (out < 5) return; const t = away.length ? away[Math.floor(r() * away.length)] : null; if (t) { pop[t.seat] += Math.min(out * 0.5, roof[t.seat] * 0.3); sow(t.seat, who, 0.2); } K[who].woe += 0.3 * K[who].pop;
    say('faith', out > 400 ? 2 : 1, s.seat, `${s.hunger > 0.6 ? 'Hungry crowds' : 'Officials'} in ${realmName(s)} turn on the followers of the ${K[who].name}${t ? `. Many flee to ${realmName(t)} and take their faith and their skills along` : ''}.`, t ? [s.id, t.id] : [s.id], { k: [who, s.creed] });
  }
  // Now and then a god answers
  function miracle() {
    if (!o.gods || r() > 0.04) return; let p = 0; for (let k = 0; k < 40; k++) { p = Math.floor(r() * N); if (K[creed[p]].kind && own[p] !== NOBODY && town[p] > 1) break; } const f = K[creed[p]], s = lord(p); if (!f.kind || !s || town[p] <= 1) return; ruin[p] = 0; for (let e = first[p]; e < first[p + 1]; e++) { const q = to[e]; if (creed[q] !== f.id && r() < 0.5) { creedB[q] = f.id; crB[q] = Math.max(crB[q], 0.3); } } if (s.creed === f.id) { s.strain *= 0.7; s.bond = Math.min(1, s.bond + 0.1); }
    const what = ['a dying child', 'a besieged town', 'a village without water', 'a lost army', 'a blind beggar'][Math.floor(r() * 5)]; say('magic', 2, p, `A miracle at ${placeName(p)}: ${f.kind === PATH || f.kind === MYSTERY ? 'the prayers of the faithful save' : `${f.god} answers`} ${what}. The ${f.name} wins many hearts.`, [s.id], { k: [f.id] });
  }
  // The earth shakes along the seams of the plates, and the temples fill
  function quake() {
    if (r() > 0.02) return; let p = 0, top = -1; for (let k = 0; k < 60; k++) { const q = Math.floor(r() * N), v = L.quake[q] ** 2 * (1 + Math.min(1, pop[q] / 60)) * r(); if (v > top) { top = v; p = q; } } if (top <= 0.02) return; const hard = 0.3 + 0.5 * r(), reach = patch(p, (q) => W.far(p, q) < 180 + 250 * hard, 12); let dead = 0; for (const q of reach) { const h = hard * (q === p ? 1 : 0.55); dead += pop[q] * 0.03 * h + town[q] * 0.25 * h; pop[q] *= 1 - 0.03 * h; town[q] *= 1 - 0.35 * h; ruin[q] = Math.min(1, ruin[q] + h); }
    if (dead > 8) say('woe', dead > 60 ? 2 : 1, p, `The earth shakes at ${placeName(p)} and ${dead > 60 ? 'whole towns fall' : 'houses fall'}. For years afterwards the temples are full.`, seen(p), { k: [creed[p]] });
  }
  return { faith, preach, travel, gather, teach, prophet, blend, tally, split, court, hunt, miracle, quake };
}
