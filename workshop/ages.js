import { story } from './history.js';

// Lets the years pass, away from the page, and sends a picture of every 25 of them, and of the years that somebody asks for. What is new since the last one comes with it
// First comes { L, plan, until }. It stops there and waits with everything as it was. { until } sends it on, or stops it early when it has come further already; { acts, years } are new deeds and a later end.
// fine: a picture of every 5 years from there on, and none before. brief: without the long lists at the end. n: comes back with the answer, so that the page knows which question it belongs to
const MARK = 25, pause = new MessageChannel(); let t = null, goal = 0, fine = Infinity, quiet = 0, brief = false, n = 0, busy = false, woken = null; pause.port1.onmessage = () => woken();
onmessage = async ({ data: d }) => {
  try {
    if (d.L) t = start(d.L, d.plan); if (d.acts) t.more(d.acts, d.years); goal = 1 + Math.floor(((d.until ?? Infinity) - 1) / 5) * 5; fine = d.fine ?? Infinity; quiet = d.fine ?? 0; brief = !!d.brief; n = d.n; if (busy) return;
    busy = true; let end = false, since = performance.now(); while (!end && t.year < goal) { const y = t.year; end = t.go(Math.min(goal, 1 + (Math.floor((y - 1) / MARK) + 1) * MARK), goal, fine); if (performance.now() - since > 40) { await new Promise((ok) => { woken = ok; pause.port2.postMessage(0); }); since = performance.now(); } } busy = false; // now and then it listens whether the page wants something else
    if (brief) { postMessage({ done: true, brief, n }); return; } const R = t.result();
    postMessage({ done: true, n, news: R.news, towns: R.towns, peoples: R.C.map(folk), faiths: R.K.map(creed), schools: R.J.map(school), houses: R.H.map(house), places: R.Q.map(spot), villains: R.V.map(foe), books: R.books, famed: R.famed, loans: R.C.map((c) => [...c.loans]), courts: R.S.map((s) => ({ reigns: s.reigns, rights: [...s.rights] })), dead: R.S.map((s) => s.dead), craft: R.now.craft, known: [...R.known] });
  } catch (e) { postMessage({ error: String(e?.stack || e) }); }
};
function start(L, plan) {
  const told = []; let peoples = 0, faiths = 0, items = 0, ideas = 0, lines = 0;
  return story(L, plan, (frame, { step, steps, people, news, S, C, K, J, H, Q, V, towns }) => {
    if (frame.year < quiet) { postMessage({ passed: frame.year }); return; }
    const places = [], villains = V.filter((v) => v.fresh).map((v) => { v.fresh = false; return foe(v); }); for (const q of Q) if (q.fresh) { q.fresh = false; places.push(spot(q)); }
    const realms = []; for (const s of S) if (s.log.length > (told[s.id] || 0)) { realms.push({ id: s.id, color: s.color, born: s.born, parent: s.parent, log: s.log.slice(told[s.id] || 0) }); told[s.id] = s.log.length; }
    postMessage({ frame, at: step / steps, people, realms, peoples: C.slice(peoples).map(folk), faiths: K.slice(faiths).map(creed), schools: J.slice(ideas).map(school), houses: H.slice(lines).map(house), places, villains, news: news.slice(items), towns: step % 50 ? null : towns.slice() }); peoples = C.length; faiths = K.length; items = news.length; ideas = J.length; lines = H.length;
  });
}
const folk = (c) => ({ id: c.id, name: c.name, species: c.species, parent: c.parent, born: c.born, v: [...c.v], tongue: c.tongue, mother: c.mother });
const creed = (k) => ({ id: k.id, name: k.name, kind: k.kind, parent: k.parent, other: k.other, root: k.root, born: k.born, holy: k.holy, god: k.god, of: k.of, how: k.how, by: k.by, strict: k.strict, v: [...k.v] }), school = (j) => ({ id: j.id, name: j.name, kind: j.kind, parent: j.parent, root: j.root, born: j.born, home: j.home, how: j.how, by: j.by, v: [...j.v] });
const house = (h) => ({ id: h.id, name: h.name, folk: h.folk, home: h.home, born: h.born, founder: h.founder, from: h.from, parent: h.parent, most: h.most, end: h.end }), spot = ({ fresh, beast, ...q }) => q, foe = (v) => ({ id: v.id, kind: v.kind, name: v.name, p: v.p, born: v.born, end: v.end, fate: v.fate, most: v.most, mine: v.mine, log: v.log.slice(), hunts: v.hunts, what: v.what, clever: v.clever, lair: v.lair ? v.lair.id : -1 });
