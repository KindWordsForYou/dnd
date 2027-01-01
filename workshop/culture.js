import { clamp, smooth } from './noise.js';
import { NOBODY } from './land.js';
import { FOLK, IDEAS, LAW, REASON, HARMONY, MERCHANTS, KINGS, HOLY, RANK, WAR, PIOUS, OPEN, word } from './people.js';

// What outlives those who made it: great buildings, schools, books, and the words one language takes from another. Places that matter are kept in one list, Q, and haunts.js adds the dark ones
export function cultureOf(W) {
  const { L, o, r, N, S, C, K, J, Q, pop, town, rich, ruin, own, folk, creed, craft, say, realmName, placeName, bit } = W, school = new Uint8Array(N), lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), pick = (l) => l[Math.floor(r() * l.length)];

  // A place worth a sign on the map. kind: wonder, academy, or what haunts.js knows. end: when it was lost or won back. log: what happened there
  function site(kind, p, name, more = {}) { const q = { id: Q.length, kind, p, name, born: Math.round(W.year), end: 0, size: 1, realm: own[p] === NOBODY ? -1 : own[p], folk: folk[p], by: '', why: '', log: [], guests: [], fresh: true, ...more }; Q.push(q); return q; }
  const close = (q, why) => { if (q.end) return; q.end = Math.round(W.year); q.fate = why; q.fresh = true; };

  /* ---------- great buildings ---------- */

  const PLANS = [ // what a realm builds, and when it wants to
    ['Pyramid', (s, p) => (s.v[RANK] > 0.35 && !(s.craft & bit.ROADS) ? 1.4 : 0), (s) => `${s.lord}`], ['Great Temple', (s) => 0.4 + 1.2 * Math.max(0, s.v[PIOUS]), (s) => K[s.creed].kind ? K[s.creed].god : placeName(s.seat)], ['Lighthouse', (s, p) => (L.coast[p] && s.craft & bit.SAIL ? 1 : 0), (s) => placeName(s.seat)], ['Great Library', (s) => (s.craft & bit.WRITE && (s.idea === LAW || s.idea === REASON || s.idea === HARMONY || s.v[OPEN] > 0.1) ? 1.1 : 0), (s) => placeName(s.seat)],
    ['Colossus', (s) => (s.v[WAR] > 0.1 ? 0.7 : 0.2), (s) => s.lord], ['Hanging Gardens', (s, p) => 0.9 * L.wet[p], (s) => placeName(s.seat)], ['Arena', (s) => (s.town > 120 && s.v[WAR] > 0 ? 0.8 : 0), (s) => placeName(s.seat)], ['Deep Halls', (s) => (FOLK[C[s.folk].species].name === 'Dwarf' ? 2.5 : 0), (s) => placeName(s.seat)], ['Living Palace', (s) => (FOLK[C[s.folk].species].name === 'Elf' ? 2.5 : 0), (s) => s.lord], ['Star Tower', (s, p) => (s.craft & bit.WIZARDS ? 1.2 + L.ley[p] : 0), (s) => s.lord], ['Hall of the People', (s) => (s.rule === 3 && s.n > 8 ? 1 : 0), (s) => placeName(s.seat)],
  ];
  // Young realms with rivals of their size build most, to show what they can do
  function build(s) {
    if (s.n < 10 || s.gold < 1.3 * s.take || town[s.seat] < 6) return; const young = W.year - s.born < 160 ? 1.8 : 1, rival = s.near.some((t) => t.wonder && t.power > 0.4 * s.power) ? 1.7 : 1; if (r() > 0.0045 * young * rival * (0.6 + Math.max(0, s.v[RANK]) + 0.4 * Math.max(0, s.v[PIOUS])) * smooth(8, 50, s.n)) return; const p = s.seat;
    let plan = null, top = 0.3; for (const q of PLANS) { const v = q[1](s, p) * (0.4 + r()); if (v > top) { top = v; plan = q; } } if (!plan) return; const name = `${plan[0]} of ${plan[2](s)}`; if (Q.some((q) => q.name === name && !q.end)) return; const big = Math.min(3, 1 + (s.n > 60) + (s.n > 180)); s.gold -= 1.1 * s.take; s.bond = clamp(s.bond + 0.08, 0.1, 1); s.wonder = true; s.deeds.built = 1; if (plan[0] === 'Great Library') school[p] = 1;
    site('wonder', p, name, { size: big, by: s.lord, what: plan[0] }); say('craft', Math.min(3, big + (s.n > 250 ? 1 : 0)), p, `${s.lord} builds the ${name}${/ of /.test(name) && name.endsWith(placeName(p)) ? '' : ` at ${placeName(p)}`}. ${Math.round(3 + 20 * r() * big)},000 people work on it for ${8 + Math.floor(25 * r())} years.`, [s.id]);
  }

  /* ---------- schools and books ---------- */

  const ABOUT = [(s, c) => `the song of ${s.lord}`, (s, c, p) => `a history of ${realmName(s)}`, () => 'a book on the stars and the calendar', () => 'a book on herbs and healing', (s, c) => `the old tales of the ${c.name}`, () => 'a treatise on war', () => 'travels to the end of the world', (s) => (K[s.creed].kind ? `a commentary on the ${K[s.creed].name}` : 'songs for the spirits of the land'), () => 'a play about two families that hate each other', () => 'a book on how to rule'], TITLES = ['The Book of', 'The Song of', 'The Mirror of', 'The Gates of', 'The Garden of', 'The Tale of', 'The Nine Sayings of', 'The Journey of'];
  let towns2 = []; function learn(step) {
    if (step % 4 === 0) { towns2 = []; for (let p = 0; p < N; p++) if (town[p] > 14 || school[p]) towns2.push(p); }
    for (let k = 0; k < towns2.length / 8; k++) { const p = pick(towns2), s = lord(p); if (!s || town[p] < 14 || !(craft[p] & bit.WRITE)) { if (school[p] && town[p] < 5) { school[p] = 0; for (const q of Q) if (q.p === p && !q.end && (q.kind === 'academy' || q.what === 'Great Library')) close(q, 'the town around it died, and nobody came to learn any more'); } continue; }
      if (!school[p] && s.craft & bit.COIN && r() < 0.03 * (s.idea === REASON || s.idea === LAW || s.idea === HARMONY || s.idea === MERCHANTS ? 1.6 : 0.6) * smooth(10, 60, town[p])) { school[p] = 1; site('academy', p, `Academy of ${placeName(p)}`, { by: word(r, C[folk[p]].tongue, 2) }); if (town[p] > 40) say('craft', 1, p, `Teachers and students at ${placeName(p)} swear an oath to one another and found an academy. Lawyers and doctors come from there.`, [s.id]); }
      if (r() < 0.012 * (school[p] ? 2 : 1) * (1 - 0.5 * ruin[p])) { const c = C[folk[p]], by = word(r, c.tongue, 2), what = pick(ABOUT)(s, c, p), name = `${pick(TITLES)} ${r() < 0.5 ? word(r, c.tongue, 2) : pick(['the Morning', 'the Two Rivers', 'Salt', 'the Crane', 'the Empty Throne', 'Kings', 'the Lamp', 'the Seven Winds', 'Ash', 'the Long Road'])}`; W.books.push({ year: Math.round(W.year), name, by, what, p, folk: folk[p] }); if (town[p] > 45 || r() < 0.2) say('craft', 1, p, `${by} of ${placeName(p)} writes ${name}, ${what}.`, [s.id]); }
    }
  }

  /* ---------- words ---------- */

  // A people takes words from those who rule it, and from rich neighbors. Names of places stay when their people are gone
  function borrow(c, from, much) { if (from === c.id || C[from].root === c.root && C[from].parent === c.id) return; const was = c.loans.get(from) || 0, now = Math.min(0.55, was + much); c.loans.set(from, now); if (Math.floor(now * 12) > Math.floor(was * 12)) { const a = c.tongue, b = C[from].tongue, k = pick(['on', 'mid', 'end', 'town']); c.tongue = { ...a, [k]: a[k].map((x, i) => (i === Math.floor(now * 12) % a[k].length ? pick(b[k]) : x)) }; } }
  return { site, close, build, learn, borrow, school };
}
