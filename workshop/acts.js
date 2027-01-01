import { NOBODY } from './land.js';
import { ASSEMBLY, MERCHANTS, IDEAS, FAITHS } from './people.js';

// What you do to the world yourself. A deed has a year and a place; the history up to that year stays as it was, and everything after it follows from the deed.
// at, to: latitude and longitude in degrees, so that a deed still finds its place when the land has changed a little
export const ACTS = {
  realm: 'Found a realm here', hero: 'Give this realm a great ruler', war: 'Start a war', peace: 'Make peace', prophet: 'Send a prophet', idea: 'Plant an idea', plague: 'Send a plague', drought: 'Hold back the rain', dragon: 'Wake a dragon',
};
const deg = (x, most) => (Number.isFinite(x) ? Math.round(Math.max(-most, Math.min(most, x)) * 100) / 100 : null), pair = (l) => (Array.isArray(l) && deg(l[0], 90) !== null && deg(l[1], 180) !== null ? [deg(l[0], 90), deg(l[1], 180)] : null);
export const tameActs = (l) => (Array.isArray(l) ? l : []).slice(0, 40).map((a) => { const at = pair(a?.at), to = pair(a?.to), year = Math.round(Number(a?.year)); if (!Object.hasOwn(ACTS, a?.do) || !at || !(year >= 1 && year <= 5000) || (a.do === 'war' && !to)) return null; const most = a.do === 'prophet' ? FAITHS.length : a.do === 'idea' ? IDEAS.length : 0, kind = Number.isInteger(a.kind) && a.kind > 0 && a.kind < most ? a.kind : undefined; return { year, do: a.do, at, ...(a.do === 'war' ? { to } : {}), ...(kind ? { kind } : {}) }; }).filter(Boolean).sort((a, b) => a.year - b.year);
// For a link: one deed after another
export const writeActs = (l) => l.map((a) => [a.year, a.do, ...a.at, ...(a.to || []), ...(a.kind ? [`k${a.kind}`] : [])].join('_')).join('~');
export const readActs = (t) => tameActs(String(t || '').split('~').filter(Boolean).map((s) => { const l = s.split('_'), kind = /^k\d+$/.test(l.at(-1)) ? Number(l.pop().slice(1)) : undefined, [year, what, a, b, c, d] = l; return { year: Number(year), do: what, at: [Number(a), Number(b)], to: c === undefined ? null : [Number(c), Number(d)], kind }; }));

export function actsOf(W) {
  const { L, r, N, S, own, town, pop, loyal, say, cap, realmName, placeName } = W, lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), mine = { mine: true };
  const near = ([la, lo]) => { const a = (la * Math.PI) / 180, b = (lo * Math.PI) / 180, v = [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)]; let best = 0, top = -2; for (let p = 0; p < N; p++) { const d = v[0] * L.site[p * 3] + v[1] * L.site[p * 3 + 1] + v[2] * L.site[p * 3 + 2]; if (d > top) { top = d; best = p; } } return best; };
  const DO = {
    realm(p) { const s = lord(p), who = W.hero(p), t = W.realm(p, s ? s.id : null, undefined, { name: who, from: W.from() }); W.alive.push(t); t.prov = [p]; t.bond = 0.95; if (s) { if (s.seat === p) s.fallen = t; const x = W.pair(s.id, t.id); x.grudge = 0.3; x.peace = W.year + 25; } for (const q of W.patch(p, (z) => (own[z] === NOBODY || (s && own[z] === s.id && z !== s.seat)) && W.alike(W.folk[z], t.folk) > 0.3, 7)) if (q !== p) { W.take(q, t, 'kin'); loyal[q] = 0.75; t.prov.push(q); } loyal[p] = 0.9; W.rename(t); say('found', 3, p, `${who} gathers the villages around ${placeName(p)}${s ? ` and leaves ${realmName(s)}` : ''}: ${realmName(t)} is born.`, [t.id, ...(s ? [s.id] : [])], mine); },
    hero(p) { const s = lord(p); if (!s) return DO.realm(p); const old = s.lord; W.crown(s, W.hero(p), W.from()); s.skill = 1; s.bond = Math.min(1, s.bond + 0.3); s.strain *= 0.3; s.until = Math.max(s.until, W.year + 30); say('people', 3, s.seat, `${s.lord} follows ${old} in ${realmName(s)}. Nobody like this has ruled there before.`, [s.id], mine); },
    war(p, q) { const s = lord(p), t = q === null ? null : lord(q); if (!s || !t || s === t) return; const x = W.pair(s.id, t.id); if (x.war) return; if (s.liege === t || t.liege === s) W.release(s.liege === t ? s : t); W.declare(s.id, t.id, x, 'glory', null, true); if (x.war) { x.war.told = true; x.seen ||= 1; } say('war', 3, t.seat, `${s.lord} calls the army of ${realmName(s)} together and marches against ${realmName(t)}.`, [s.id, t.id], mine); },
    peace(p) { const s = lord(p); if (!s) return; let n = 0; for (const x of W.pairs.values()) if (x.war && (x.a === s.id || x.b === s.id)) { W.peace(x); x.peace = W.year + 40; x.grudge *= 0.4; n++; } if (n) say('war', 3, s.seat, `${s.lord} sends envoys to every enemy of ${realmName(s)}, and the weapons rest.`, [s.id], mine); },
    prophet(p, q, kind) { W.prophet(p, kind || null, mine); }, idea(p, q, kind) { W.plant(p, kind || (r() < 0.5 ? ASSEMBLY : MERCHANTS), mine); },
    plague(p) { W.plague(p, 0.35, mine); }, drought(p) { W.parch(p, 1400, 0.55, 20); say('woe', 3, p, `The rain stays away from ${placeName(p)}. It won't come back for many years.`, lord(p) ? [own[p]] : [], mine); },
    dragon(p) { const q = W.wake(p); if (q) say('woe', 3, p, `The ground opens near ${placeName(p)}, and ${q.beast[3]} wakes. The smoke can be seen for miles.`, lord(p) ? [own[p]] : [], mine); },
  };
  const list = W.o.acts.slice(); return (from, to) => { while (list.length && list[0].year < to) { const a = list.shift(); if (a.year >= from || from <= 1) { mine.year = a.year; DO[a.do](near(a.at), a.to ? near(a.to) : null, a.kind); } } };
}
