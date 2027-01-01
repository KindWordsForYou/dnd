import { clamp, smooth } from './noise.js';

// What people do to the land, and what the sky does to people. Fields eat forests, slopes without trees lose their soil within some centuries (Montgomery 2007), canals in dry land bring up salt
// (how much is disputed), and all of it heals slowly where people leave. Centuries are warmer or colder by less than a degree, which is enough to starve cold lands (Zhang et al. 2007).
export function natureOf(W) {
  const { L, r, N, ruin, own, pop, town, craft, folk, S, say, placeName, bit } = W, F = (v = 0) => new Float32Array(N).fill(v), woods = F(1), tired = F(), salt = F(), told = new Uint8Array(N);
  const brink = Float32Array.from({ length: N }, (_, p) => 0.3 * smooth(0.85, 0.35, L.season[p]) + 0.05), slope = Float32Array.from({ length: N }, (_, p) => 0.02 + L.rough[p]), dry = Float32Array.from({ length: N }, (_, p) => clamp(1.4 * L.desert[p] + 0.3 * L.graze[p] - (L.river[p] > 6000 ? 0.3 : 0))), tree = Float32Array.from({ length: N }, (_, p) => L.forest[p] + L.jungle[p]); // brink: how much a cold year costs a harvest there
  const phase = [r(), r(), r()].map((x) => x * 6.28), span = [900 + 600 * r(), 350 + 250 * r(), 120 + 90 * r()]; let ash = 0, busy = 0, now = 0, age = '', since = 0;

  // The mean of a generation against the long run, in degrees. Volcanoes come in clusters and chill the world for decades
  function sky(year) {
    if (r() < (busy > 0 ? 0.12 : 0.006)) { const big = 0.25 + 0.55 * r(); if (!busy && r() < 0.35) busy = 12; ash += big; if (big > 0.6) { let p = 0, top = -1; for (let k = 0; k < 60; k++) { const q = Math.floor(r() * N), v = L.quake[q] * r(); if (v > top) { top = v; p = q; } } say('woe', 2, p, `A mountain bursts near ${placeName(p)}. For years the sun is dim all over the world, and harvests are poor.`, own[p] === 65535 ? [] : [own[p]]); ruin[p] = 1; pop[p] *= 0.6; town[p] *= 0.3; } } busy = Math.max(0, busy - 1); ash *= 0.84;
    now = 0.24 * Math.sin(phase[0] + (6.28 * year) / span[0]) + 0.16 * Math.sin(phase[1] + (6.28 * year) / span[1]) + 0.09 * Math.sin(phase[2] + (6.28 * year) / span[2]) - ash; W.warmth = now;
    const is = now < -0.42 ? 'cold' : now > 0.34 ? 'warm' : Math.abs(now) < 0.2 ? '' : age; if (is !== age) { if (is && year - since > 120) { since = year; let p = 0, top = -1; for (let k = 0; k < 50; k++) { const q = Math.floor(r() * N), v = brink[q] * (pop[q] + town[q] * 4); if (v > top) { top = v; p = q; } } say('woe', is === 'cold' ? 3 : 2, p, is === 'cold' ? `Cold years begin. Around ${placeName(p)} grain no longer ripens where it always has, and glaciers creep down the valleys.` : `Mild years begin. Around ${placeName(p)} people sow where only herds have grazed before.`); } age = is; }
  }
  // Twenty years of use. Forests go for fields and fuel; each family needs less land the better its tools are
  function wear(p) {
    const c = craft[p], d = (pop[p] / L.area[p]) * 1000, farm = c & bit.FARM, cut = Math.min(0.96, d * (farm ? (c & bit.PLOW ? 0.02 : c & bit.IRON ? 0.028 : c & bit.BRONZE ? 0.038 : 0.05) : 0.02) + (c & bit.IRON ? 0.04 : 0) + (town[p] > 5 ? 0.06 : 0)), w = 1 - cut; woods[p] += (w - woods[p]) * (w < woods[p] ? 0.44 : 0.135);
    const t = tired[p]; tired[p] = clamp(t + (farm && cut > 0.1 ? 0.042 * slope[p] * cut * (1 - 1.8 * t) : 0) - 0.0032 * woods[p] * woods[p] * woods[p], 0, 0.5); // as it gets worse, people build terraces
    if (L.wet[p] > 0.05) { const on = c & bit.CANAL && d > 4; salt[p] = clamp(salt[p] + (on ? 0.012 * dry[p] * (1 - salt[p] / 0.5) : -0.012), 0, 0.5); if (salt[p] > 0.3 && !told[p] && pop[p] > 120) { told[p] = 1; say('woe', 1, p, `The fields of ${placeName(p)} turn white with salt. Barley still grows where there was wheat.`, own[p] === 65535 ? [] : [own[p]]); } }
    if (tired[p] > 0.27 && !told[p] && pop[p] > 150) { told[p] = 1; say('woe', 1, p, `The hills around ${placeName(p)} are bare. Rain carries the soil into the ${L.coast[p] ? 'harbor' : 'river'}.`, own[p] === 65535 ? [] : [own[p]]); }
  }
  // Timber for ships, forges and building, 0 to 1
  const timber = (p) => tree[p] * woods[p];
  return { sky, wear, timber, woods, tired, salt, brink, tree };
}
