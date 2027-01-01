// Parties of adventurers, for villains (villains.js) and strong monsters (haunts.js)

// What a party needs: somebody in front, somebody who heals, somebody who knows things, somebody who opens doors. The second list is for worlds without magic
const PARTY = [[['fighter', 'paladin', 'barbarian'], ['soldier', 'veteran']], [['cleric', 'druid', 'bard'], ['physician', 'herbalist']], [['wizard', 'sorcerer', 'warlock'], ['scholar', 'engineer']], [['rogue', 'ranger', 'monk'], ['thief', 'hunter']]];
export const COUNT = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
export const list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`), called = (who) => list(who.map((m) => `${m.name} the ${m.job}`));
// most people from the country around p, three at least
export function band(R, W, p, most) {
  const near = W.patch(p, (z) => W.pop[z] > 0.5 && W.far(p, z) < 700, 40), n = 3 + Math.floor(R() * (most - 2)), who = [], jobs = new Set();
  for (let k = 0; k < n; k++) { const at = k ? near[Math.floor(R() * near.length)] : p, l = PARTY[k % 4][W.o.magic > 0 ? 0 : 1], left = l.filter((j) => !jobs.has(j)), job = (left.length ? left : l)[Math.floor(R() * (left.length || l.length))]; jobs.add(job); who.push({ name: W.hero(at), job, p: at, from: W.from() }); }
  return who;
}
// How likely a party of n is to win. cr: the challenge rating it is up against
export const odds = (cr, level, n) => 1 / (1 + Math.exp((cr - level - 0.8 * (n - 4)) / 1.8));
// Who of them comes back. After a victory at least one does
export function survivors(R, who, win, c) { const back = who.filter(() => R() < (win ? 0.45 + 0.5 * c : 0.3)); if (win && !back.length) back.push(who[Math.floor(R() * who.length)]); for (const m of who) m.back = back.includes(m); return [back, who.filter((m) => !m.back)]; }
export const losses = (lost) => (lost.length ? `${list(lost.map((m) => m.name))} ${lost.length > 1 ? 'don\'t' : 'doesn\'t'} come home.` : 'All of them come home.');
// They are remembered where they came from
export const praise = (W, who, what) => { for (const m of who) W.famed.push({ year: Math.round(W.year), name: m.name, from: m.from, p: m.p, what: `${m.back ? '' : `died when a party of ${COUNT[who.length]} `}killed ${what}` }); };
