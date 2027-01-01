import { NOBODY, SEA } from './land.js';

// Disasters that you set off: how far they reach (km), what share of the people and the towns they take, and what else they do. hard: 1 (bad) to 3 (the end of an age)
export const WOES = {
  quake: { name: 'An earthquake', wide: 260, pop: 0.05, town: 0.3, ruin: 0.55, text: (a) => `The earth shakes at ${a}. Towers fall, and the fires burn for days.` },
  flood: { name: 'A flood', wide: 420, pop: 0.08, town: 0.18, ruin: 0.35, low: true, text: (a) => `The water rises at ${a} and doesn't stop. Whole villages drift away.` },
  volcano: { name: 'An eruption', wide: 340, pop: 0.14, town: 0.35, ruin: 0.6, text: (a) => `The mountain above ${a} bursts. Ash falls for weeks, and the next summers have no sun.` },
  fire: { name: 'A great fire', wide: 90, pop: 0.02, town: 0.45, ruin: 0.5, text: (a) => `${a} burns. It starts in a bakery, and by morning half the town is gone.` },
  storm: { name: 'A great storm', wide: 480, pop: 0.03, town: 0.16, ruin: 0.3, coast: true, text: (a) => `A storm comes over ${a} as nobody has ever seen one. Ships lie in the fields.` },
  winter: { name: 'Years without summer', wide: 2600, pop: 0.02, town: 0.03, ruin: 0, text: (a) => `Snow falls at ${a} in the middle of summer, and the year after too.` },
  locusts: { name: 'Locusts', wide: 1100, pop: 0.01, town: 0.01, ruin: 0, text: (a) => `The sky over ${a} turns brown. Where the locusts land, nothing green is left.` },
  meteor: { name: 'A falling star', wide: 300, pop: 0.3, town: 0.6, ruin: 0.9, text: (a) => `A star falls on ${a}. The flash is seen in lands that have never heard of the place.` },
};
export const HARD = ['bad', 'terrible', 'the end of an age'];
export function woesOf(W) {
  const { L, N, S, pop, town, ruin, own, tired, woods, blight, road, first, kind, say, placeName } = W;
  return function strike(key, p, hard, about) {
    const T = WOES[key], wide = T.wide * (0.7 + 0.35 * hard), k = [0.6, 1, 1.7][hard - 1]; let dead = 0; for (let q = 0; q < N; q++) { const d = W.far(p, q); if (d > wide && q !== p) continue; const near = q === p ? 1 : (1 - d / wide) ** 0.7 * (T.low ? 1.3 * Math.min(1, 0.25 + L.river[q] / 800 + 0.6 * (L.coast[q] > 0)) * (1 - 0.7 * L.rough[q]) : T.coast ? (L.coast[q] ? 1 : 0.35) : 1), h = Math.min(0.96, near * k), a = Math.min(0.93, T.pop * h * 1.2), b = Math.min(0.96, T.town * h * 1.3); dead += pop[q] * a + town[q] * b; pop[q] *= 1 - a; town[q] *= 1 - b; ruin[q] = Math.min(1, ruin[q] + T.ruin * h);
      if (T.ruin > 0.3) for (let e = first[q]; e < first[q + 1]; e++) road[e] *= 1 - 0.5 * h; if (key === 'quake' || key === 'meteor') W.cast.walls[q] = 0; if (key === 'volcano') tired[q] *= 0.3; /* ash makes good soil, later */ if (key === 'fire' || key === 'volcano') woods[q] *= 1 - 0.5 * h; if (key === 'flood') W.salt[q] *= 0.5; }
    if (key === 'volcano') W.parch(p, 2400, 0.14 + 0.12 * hard, 6 + 4 * hard); if (key === 'winter') W.parch(p, T.wide * (0.6 + 0.4 * hard), 0.2 + 0.15 * hard, 6 * hard); if (key === 'locusts') W.parch(p, T.wide, 0.3 + 0.2 * hard, 5); if (key === 'meteor') { blight[p] = 0.5 + 0.17 * hard; W.site('blight', p, `Crater of ${placeName(p)}`, { size: 3, why: 'A star fell here.' }); }
    const s = own[p] === NOBODY ? null : S[own[p]]; if (s && key === 'storm') s.fleet *= 0.4; if (s) s.strain += 0.06 * hard; const n = dead >= 950 ? `${(dead / 1000).toFixed(1)} million` : dead >= 1 ? `${Math.round(dead).toLocaleString('en-US')},000` : 'Some hundred'; say('woe', 3, p, `${T.text(placeName(p))} ${n} people die.`, s ? [s.id] : [], about);
  };
}
