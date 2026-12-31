import { store } from './store.js';
import { pages, pageRef, logs, sessions, linksIn } from './party.js';
import { events, maps, allPins } from './atlas.js';
import { heading } from './journal.js';

// What ties the campaign's pages together: relations the DM entered, and links in texts. Nothing here is stored.

// What the DM can choose from, and how it reads on the other page. Any other words work too
export const KINDS = { 'lives in': 'lives here', 'is in': 'is here', 'is from': 'comes from here', rules: 'rules', 'member of': 'member', 'works for': 'works here', worships: 'worshiper',
  'parent of': 'parent', 'child of': 'child', 'married to': 'married', 'sibling of': 'sibling', 'friend of': 'friend', 'enemy of': 'enemy' };
const PERSON = { 'works for': 'works for them' };

const entry = (id) => store.byId.get(id);
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
const hiddenTo = (e) => !!e?.hidden;

// Relations written on this page, by kind: [[kind, [{e, dm}]]]. dm: players don't know
export function outgoing(page) {
  const by = new Map();
  for (const r of page.rels) {
    const e = entry(r.to);
    if (!e || e.id === pageRef(page.id)) continue;
    by.set(r.kind, [...(by.get(r.kind) || []), { e, dm: r.dm || (page.shown && hiddenTo(e)) }]);
  }
  return [...by];
}
// Relations written on other pages: [{e, say, dm}]
export function incoming(id) {
  const me = entry(id);
  if (!me) return [];
  return pages().flatMap((p) => p.rels.filter((r) => r.to === id && pageRef(p.id) !== id).map((r) => {
    const e = entry(pageRef(p.id));
    const say = (me.group === 'People' && PERSON[r.kind]) || KINDS[r.kind] || `${r.kind} ${me.name}`;
    return e && { e, say, dm: r.dm || (!me.hidden && hiddenTo(e)) };
  })).filter(Boolean).sort((a, b) => a.e.name.localeCompare(b.e.name));
}

const textOf = (p) => [p.text, ...p.facts.map((f) => f[1])].join('\n');
// Where a page is mentioned: [{href, name, note}]
export function mentions(id) {
  const has = (t) => linksIn(t).has(id);
  return [
    ...pages().filter((p) => pageRef(p.id) !== id && (has(textOf(p)) || has(p.secret))).map((p) => ({ href: `#/e/${pageRef(p.id)}`, name: p.name, note: has(textOf(p)) ? '' : 'in your notes' })),
    ...logs().filter((x) => has(x.text)).map((x) => ({ href: `#/campaign/journal/${x.id}`, name: heading({ title: x.title, date: x.day }), note: 'journal' })),
    ...sessions().filter((x) => has(x.text)).map((x) => ({ href: '#/campaign/planner', name: heading({ title: x.title, date: x.day }), note: 'your session notes' })),
  ];
}
export const eventsOf = (id) => events().filter((x) => x.to === id || linksIn(x.text).has(id));
// Maps with a pin that leads here: [{map, pin}]
export function placesOf(id) {
  const all = new Map(maps().map((m) => [m.id, m]));
  return allPins().filter((p) => p.to === id && all.has(p.map)).map((pin) => ({ map: all.get(pin.map), pin }));
}

/* ---------- family ---------- */

const MANY = 60;
// Everyone related by blood or marriage to this one: {people: [{id, row, x}], couples: [[a, b, dm]], children: [{parents: [ids], id, dm}], rows, wide}
// row: generation, 0 is the oldest. x: place in it, in boxes. null when there is nobody
export function family(start) {
  const kin = new Map(); // id -> [[id, difference in generation]]
  const parents = new Map(); // child -> Map(parent -> dm)
  const couples = new Map();
  const sisters = [];
  const tie = (a, b, up) => { for (const [x, y, n] of [[a, b, up], [b, a, -up]]) kin.set(x, [...(kin.get(x) || []), [y, n]]); };
  for (const p of pages()) {
    const a = pageRef(p.id);
    for (const r of p.rels) {
      const b = r.to;
      if (a === b || !entry(b)) continue;
      const dm = r.dm || !!entry(a).hidden !== !!entry(b).hidden;
      const child = r.kind === 'parent of' ? [a, b] : r.kind === 'child of' ? [b, a] : null;
      if (child) { const m = parents.get(child[1]) || new Map(); m.set(child[0], (m.get(child[0]) ?? true) && dm); parents.set(child[1], m); tie(child[0], child[1], 1); }
      if (r.kind === 'married to') { const k = [a, b].sort().join(' '); couples.set(k, (couples.get(k) ?? true) && dm); tie(a, b, 0); }
      if (r.kind === 'sibling of') { sisters.push([a, b, dm]); tie(a, b, 0); }
    }
  }
  if (!kin.has(start)) return null;
  const row = new Map([[start, 0]]);
  for (const id of row.keys()) for (const [other, n] of kin.get(id)) if (!row.has(other) && row.size < MANY) row.set(other, row.get(id) + n);
  const top = Math.min(...row.values());
  const rows = Array.from({ length: Math.max(...row.values()) - top + 1 }, () => []);
  for (const [id, n] of row) rows[n - top].push(id);

  const pairs = [...couples].map(([k, dm]) => [...k.split(' '), dm]).filter(([a, b]) => row.has(a) && row.has(b));
  // married or siblings without known parents stand next to each other
  const close = [...pairs, ...sisters.filter(([a, b]) => row.has(a) && row.has(b) && !parents.has(a) && !parents.has(b))].filter(([a, b]) => row.get(a) === row.get(b));
  const units = rows.map((ids) => {
    const unit = new Map(ids.map((id) => [id, [id]]));
    for (const [a, b] of close) if (unit.has(a) && unit.has(b) && unit.get(a) !== unit.get(b)) { const all = [...unit.get(a), ...unit.get(b)]; for (const id of all) unit.set(id, all); }
    return [...new Set(unit.values())];
  });
  const x = new Map();
  rows.forEach((ids) => ids.forEach((id, i) => x.set(id, i)));
  const up = (id) => [...(parents.get(id)?.keys() || [])].filter((p) => row.has(p));
  const down = new Map();
  for (const id of row.keys()) for (const p of up(id)) down.set(p, [...(down.get(p) || []), id]);
  const mean = (l) => l.reduce((t, v) => t + v, 0) / l.length;
  // each unit goes over its parents or under its children, as near as the others leave room
  const settle = (list, next) => {
    const want = (unit) => { const at = unit.flatMap((id, i) => next(id).map((o) => x.get(o) - i)); return at.length ? mean(at) : x.get(unit[0]); };
    const todo = list.map((unit) => ({ unit, want: want([...unit].sort((a, b) => mean(next(a).map((o) => x.get(o)).concat(next(a).length ? [] : x.get(a))) - mean(next(b).map((o) => x.get(o)).concat(next(b).length ? [] : x.get(b))))), size: unit.length })).sort((a, b) => a.want - b.want);
    let free = -Infinity;
    for (const t of todo) { t.at = Math.max(t.want, free); free = t.at + t.size; }
    const off = mean(todo.map((t) => t.at - t.want));
    for (const t of todo) t.unit.forEach((id, i) => x.set(id, t.at - off + i));
  };
  for (let i = 0; i < 6; i++) {
    for (let r = 1; r < units.length; r++) settle(units[r], up);
    for (let r = units.length - 2; r >= 0; r--) settle(units[r], (id) => down.get(id) || []);
  }
  for (let r = 1; r < units.length; r++) settle(units[r], up);
  const left = Math.min(...x.values());
  return { rows: rows.length, wide: Math.max(...x.values()) - left + 1, people: [...row].map(([id, n]) => ({ id, row: n - top, x: x.get(id) - left })), couples: pairs,
    children: [...row.keys()].filter((id) => up(id).length).map((id) => ({ id, parents: up(id), dm: up(id).every((p) => parents.get(id).get(p)) })),
    siblings: sisters.filter(([a, b]) => row.has(a) && row.has(b) && !up(a).length && !up(b).length) };
}

/* ---------- graph ---------- */

// Pages and what connects them: {nodes: [entry], edges: [{a, b, kind: relation or '' for a mention, dm}]}
export function graph() {
  const nodes = (store.byType.get('rule') || []).filter((e) => e.id.startsWith('campaign/'));
  const known = new Set(nodes.map((e) => e.id));
  const edges = [];
  const tied = new Set();
  const key = (a, b) => (a < b ? `${a} ${b}` : `${b} ${a}`);
  const all = pages();
  for (const p of all) for (const r of p.rels) if (known.has(r.to) && r.to !== pageRef(p.id)) { edges.push({ a: pageRef(p.id), b: r.to, kind: r.kind, dm: r.dm }); tied.add(key(pageRef(p.id), r.to)); }
  for (const p of all) {
    const a = pageRef(p.id);
    const open = linksIn(textOf(p));
    for (const b of new Set([...open, ...linksIn(p.secret)])) if (known.has(b) && b !== a && !tied.has(key(a, b))) { edges.push({ a, b, kind: '', dm: !open.has(b) }); tied.add(key(a, b)); }
  }
  return { nodes, edges };
}
// Places for them: Map(id -> [x, y]), always the same for the same graph. Connected ones pull each other near, all others push away
export function spread(ids, edges) {
  const n = ids.length;
  const at = new Map(ids.map((id, i) => [id, i]));
  const X = ids.map((_, i) => Math.sqrt(i + 0.5) * 70 * Math.cos(i * 2.39996));
  const Y = ids.map((_, i) => Math.sqrt(i + 0.5) * 70 * Math.sin(i * 2.39996));
  const links = edges.map((e) => [at.get(e.a), at.get(e.b)]).filter(([a, b]) => a !== undefined && b !== undefined);
  const K = 120; // how far apart connected ones like to be
  const turns = n > 150 ? 120 : 250;
  for (let t = 0; t < turns; t++) {
    const dx = new Float64Array(n);
    const dy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ex = X[i] - X[j] || 0.1;
        const ey = Y[i] - Y[j] || 0.1;
        const f = (K * K) / Math.max(100, ex * ex + ey * ey);
        dx[i] += ex * f; dy[i] += ey * f; dx[j] -= ex * f; dy[j] -= ey * f;
      }
      dx[i] -= X[i] * 0.35; dy[i] -= Y[i] * 0.5; // towards the middle, a little flatter than round
    }
    for (const [a, b] of links) {
      const ex = X[a] - X[b];
      const ey = Y[a] - Y[b];
      const f = Math.hypot(ex, ey) / K;
      dx[a] -= ex * f; dy[a] -= ey * f; dx[b] += ex * f; dy[b] += ey * f;
    }
    const step = 40 * (1 - t / turns) + 1;
    for (let i = 0; i < n; i++) { const d = Math.hypot(dx[i], dy[i]) || 1; const go = Math.min(step, d * 0.2); X[i] += (dx[i] / d) * go; Y[i] += (dy[i] / d) * go; }
  }
  return new Map(ids.map((id, i) => [id, [X[i], Y[i]]]));
}
