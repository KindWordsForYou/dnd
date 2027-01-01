import { rng, clamp } from './noise.js';
import { NOBODY } from './land.js';
import { REST, CRUEL, GREEDY } from './cast.js';

// People in need ask the gods, and you can be the one who answers. Every picture of the timeline carries the loudest prayers of that year; an answer is a deed like any other (acts.js).
// devotion[p]: how much a place believes that somebody listens, 0 to 1. It decides who still prays, how pious the people grow and how well they bear a ruler of their faith.
export const NEEDS = [
  { key: 'rain', ask: (a) => `Rain for the fields of ${a}. The wells are dry.`, grant: 'Let it rain' }, { key: 'bread', ask: (a) => `Bread for ${a}. The children are hungry.`, grant: 'Fill the stores' }, { key: 'peace', ask: (a, b) => `An end to the war. ${a} has burned often enough.`, grant: 'Make peace' }, { key: 'victory', ask: (a, b) => `Victory over ${b}.`, grant: 'Give them victory' },
  { key: 'villain', ask: (a, b) => `Help against ${b}, before ${a} falls.`, grant: 'Strike the villain' }, { key: 'beast', ask: (a) => `Somebody to kill what hunts around ${a}.`, grant: 'Send a hero' }, { key: 'freedom', ask: (a, b) => `Freedom from ${b}.`, grant: 'Free them' }, { key: 'justice', ask: (a, b) => `That ${b} gets what they deserve. Nobody in ${a} can bear this ruler any longer.`, grant: 'Bring the ruler down' },
  { key: 'goal', ask: (a, b) => `A little help with what they want most: ${b}.`, grant: 'Help them' }, { key: 'heir', ask: (a, b) => `A long life and a healthy heir. Without one, ${b} will break apart.`, grant: 'Bless the house' }, { key: 'ruins', ask: (a) => `Strength to build ${a} up again.`, grant: 'Raise the town' },
];
export const REPLIES = ['Grant it', 'Stay silent', 'Send a sign', 'Punish them'], GRANT = 0, SILENT = 1, SIGN = 2, PUNISH = 3, PRAYER = 6, RULER = -9;
export const packAnswer = (need, who, reply) => ((who + 10) * 16 + need) * 4 + reply + 1, unpackAnswer = (k) => { const n = k - 1; return { reply: n & 3, need: (n >> 2) & 15, who: (n >> 6) - 10 }; };

export function prayersOf(W) {
  const { o, L, N, S, C, K, pop, town, ruin, dry, poor, own, folk, creed, loyal, luck, say, cap, realmName, placeName } = W, lord = (p) => (own[p] === NOBODY ? null : S[own[p]]), devotion = new Float32Array(N).fill(0.4), cast = W.cast;
  // The loudest prayers of this year: place, who asks (slot, or -9 for the ruler), what for, whom it is about, how badly, and the number of the person
  function hear() {
    if (!o.gods) return new Int32Array(0); const r = rng(Math.round(o.seed * 37 + W.year)), l = [], seen = new Set(), wars = new Map(); for (const x of W.pairs.values()) if (x.war) { wars.set(x.a, x.b); wars.set(x.b, x.a); }
    const ask = (p, who, need, a, hot) => l.push([p, who, need, a, Math.round(100 * clamp(hot * (0.45 + 0.9 * devotion[p]))), r()]);
    for (const s of W.alive) { if (s.dead || s.villain || !s.n || own[s.seat] !== s.id || s.n < 3) continue; const p = s.seat, big = Math.min(1, 0.3 + s.n / 60); if (s.wars && wars.has(s.id)) ask(p, RULER, 3, wars.get(s.id), big * (0.55 + 0.4 * r())); else if (s.until - W.year < 12 && s.rule !== 3) ask(p, RULER, 9, s.id, big * (0.35 + 0.5 * r())); }
    for (const v of W.dark.V) if (v.phase < 2) { const p = v.realm ? v.realm.near.find((u) => !u.dead && u.n)?.seat : v.p; if (p !== undefined) ask(p, 0, 4, v.id, 1.2); }
    for (let k = 0; k < 900; k++) { const p = Math.floor(r() * N), s = lord(p), size = Math.min(1, 0.25 + (pop[p] + 4 * town[p]) / 90); if (pop[p] < 1.5) continue; if (dry[p] < 0.85) ask(p, 0, 0, -1, size * (0.6 + 2 * (1 - dry[p]))); else if (ruin[p] > 0.35 && s && s.wars) ask(p, 1, 2, s.id, size * (0.3 + ruin[p])); else if (ruin[p] > 0.5) ask(p, 0, 10, -1, size * ruin[p]); else if (poor[p] > 0.45) ask(p, 1, 1, -1, size * (0.2 + poor[p])); else if (W.danger[p] > 0.55) ask(p, 0, 5, -1, size * W.danger[p]); else if (s && loyal[p] < 0.4 && folk[p] !== s.folk && p !== s.seat) ask(p, 0, 6, s.id, size * (1.1 - loyal[p])); else if (s && (s.temper === CRUEL || s.temper === GREEDY) && loyal[p] < 0.5) ask(p, 1, 7, s.id, size * (1 - loyal[p])); }
    for (const [p, c] of cast.at) { const x = c[Math.floor(r() * c.length)]; if (x && x.goal !== REST && r() < 0.08) ask(p, x.slot, 8, x.goal, Math.min(1, 0.35 + town[p] / 60) * (0.4 + 0.6 * r())); }
    l.sort((a, b) => b[4] + 15 * b[5] - a[4] - 15 * a[5]); const many = new Map(), out = []; for (const q of l) { const n = many.get(q[2]) || 0; if (n >= 4 || seen.has(q[0])) continue; many.set(q[2], n + 1); seen.add(q[0]); const x = q[1] === RULER ? null : cast.at.get(q[0])?.find((y) => y.slot === q[1]) || cast.at.get(q[0])?.[0]; out.push(q[0], x ? x.slot : q[1], q[2], q[3], q[4], x ? x.id : -1); if (out.length >= 24 * PRAYER) break; } return Int32Array.from(out);
  }
  const belief = (p, much) => { for (const q of [p, ...L.to.subarray(L.first[p], L.first[p + 1])]) devotion[q] = clamp(devotion[q] + (q === p ? much : 0.4 * much)); };
  const god = (p) => { const f = K[creed[p]]; return f.kind && f.god ? f.god : 'Whoever listens'; };
  // What you say to them
  function answer(p, k, about, DO) {
    const { need, who, reply } = unpackAnswer(k), s = lord(p), a = placeName(p), ids = s ? [s.id] : [], tell = (text, weight = 3) => say('magic', weight, p, text, ids, about);
    if (reply === SILENT) { belief(p, -0.22); loyal[p] -= 0.03; tell(`At ${a} they pray, and nothing happens. ${devotion[p] < 0.25 ? 'The temple stays empty after that.' : 'The priests say that it is a test.'}`, 2); return; }
    if (reply === SIGN) { belief(p, 0.14); loyal[p] = Math.min(1, loyal[p] + 0.08); luck[p] *= 1.05; tell(`A light stands over ${a} for three nights. Nobody knows what it means, but people sing in the streets.`); return; }
    if (reply === PUNISH) { const hurt = 0.08 + 0.1 * (W.r() < 0.5); pop[p] *= 1 - hurt; town[p] *= 1 - 2 * hurt; ruin[p] = Math.min(1, ruin[p] + 0.35); belief(p, W.r() < 0.6 ? 0.25 : -0.3); C[folk[p]].v[1] = clamp(C[folk[p]].v[1] + 0.05, -1, 1); tell(`${a} asks for help, and lightning strikes the market. ${devotion[p] > 0.5 ? 'People kneel in the ashes.' : 'People say that no god would do this, and some take down the altars.'}`); return; }
    belief(p, 0.3); const key = NEEDS[need]?.key; let text = '';
    if (key === 'rain') { W.ease(p); for (const q of W.patch(p, (z) => W.far(p, z) < 500, 40)) { dry[q] = 1; luck[q] *= 1.05; } text = `The sky over ${a} turns black, and then it rains for nine days.`; }
    else if (key === 'bread') { for (const q of W.patch(p, (z) => W.far(p, z) < 250, 9)) { poor[q] *= 0.3; pop[q] *= 1.05; loyal[q] = Math.min(1, loyal[q] + 0.1); } text = `The stores of ${a} are full in the morning, and nobody can say who filled them.`; }
    else if (key === 'peace' || key === 'victory') { const won = key === 'victory'; let n = 0; if (s) for (const x of [...W.pairs.values()]) if (x.war && (x.a === s.id || x.b === s.id)) { const t = S[x.a === s.id ? x.b : x.a]; if (won) { let take = 2 + Math.floor(0.12 * t.n); for (const q of t.prov) if (take > 0 && own[q] === t.id && q !== t.seat && L.to.subarray(L.first[q], L.first[q + 1]).some((z) => own[z] === s.id)) { W.take(q, s, 'war'); loyal[q] = 0.5; take--; if (x.a === s.id) x.war.a++; else x.war.b++; } } W.peace(x); x.peace = W.year + 30; n++; if (won) break; } if (!n) return; text = won ? `The enemies of ${realmName(s)} see something in the clouds and throw their weapons away.` : `Soldiers on both sides have the same dream. ${cap(realmName(s))} and its enemies make peace.`; }
    else if (key === 'villain') { const v = W.dark.nearest(p); if (!v) return; v.might *= 0.35; v.host *= 0.5; W.dark.hone(v, -3); if (v.realm) v.realm.bond = 0.5; text = `Lightning falls on ${W.dark.title(v)}, and half of those who followed are gone.`; if (v.might < 25) W.dark.fall(v, `Fire from the sky ends ${W.dark.title(v)}.`, about); }
    else if (key === 'beast') { if (!W.hunt(p)) W.danger[p] = 0; text = `A stranger with a shining spear comes to ${a}, asks for the way, and is back before evening. The roads are safe again.`; }
    else if (key === 'freedom') { DO.realm(p); text = `The gates of ${a} open on their own, and the soldiers of the old ruler walk out as if asleep.`; }
    else if (key === 'justice') { if (!s) return; const old = s.lord; W.crown(s, W.hero(p), W.from()); s.strain *= 0.6; text = `${old}, who ruled ${realmName(s)}, falls from a horse on a dry road. ${s.lord} rules now.`; }
    else if (key === 'goal') { const [x, l] = cast.find(p, who), what = cast.called(x, p), name = cast.name(x); x.sway = 1; x.until = Math.max(x.until, W.year + 20); cast.act(x, p, l, s, true); text = `${name}, ${what} at ${a}, wakes with a smile. From that day on everything goes their way.`; }
    else if (key === 'heir') { if (!s) return; s.until = Math.max(s.until, W.year + 30); s.bond = clamp(s.bond + 0.2); s.strain *= 0.5; text = `${s.lord} of ${realmName(s)} grows strong again, and a healthy child is born.`; }
    else if (key === 'ruins') { for (const q of W.patch(p, (z) => W.far(p, z) < 200, 7)) ruin[q] = 0; town[p] = town[p] * 1.25 + 0.3; text = `At ${a} the stones are lighter than they should be. The walls stand again within a year.`; }
    if (!text) return; tell(text); if (devotion[p] > 0.75 && W.r() < 0.35 && !K[creed[p]].kind) W.prophet(p, null, about);
  }
  // Belief fades to what is usual, and shows in how people bear their rulers
  const fade = () => { for (let p = 0; p < N; p++) devotion[p] += (0.4 - devotion[p]) * 0.05; };
  return { hear, answer, fade, devotion, god };
}
