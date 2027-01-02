// The star, the planet's orbit and turning, and its moons, from their elements

export const MOON = { mass: 1, dist: 384.4, ecc: 0.0554, tilt: 5.16, node: 125.08, peri: 318.15, anom: 135.27 }; // mean elements at J2000, JPL
export const SKY = { sun: 1, sunMass: 0, dist: 1, ecc: 0.0167, incl: 0, node: 0, peri: 282.94, anom: 357.53, tilt: 23.4, day: 24, moons: [MOON] }; // J2000, JPL (Standish)
const small = (mass, dist, tilt, node, peri, anom) => ({ mass, dist, ecc: 0.01, tilt, node, peri, anom });
export const MORE = [MOON, small(0.005, 128, 1, 0, 0, 0), small(0.001, 75, 0.5, 90, 0, 120), small(0.001, 60, 0.5, 200, 90, 240)];
export const MOST = 1.3; // times the Earth's sunlight
const ROUND = [0, 360];
export const LIMITS = { sun: [0.3, 3], sunMass: [0, 2], dist: [0.5, 2], ecc: [0, 0.4], incl: [0, 180], node: ROUND, peri: ROUND, anom: ROUND, tilt: [0, 60], day: [12, 48] };
export const MOONS = { mass: [0.001, 5], dist: [50, 1000], ecc: [0, 0.6], tilt: [0, 40], node: ROUND, peri: ROUND, anom: ROUND };

const DAY = 86_400, YEAR = 3.15576e7, AU = 1.495978707e11, RAD = Math.PI / 180, TURN = 2 * Math.PI;
const SUN = 1.3271244e20, EARTH = 3.986004e14, FLUX = 1361, SUNSIZE = 6.957e8, WARM = 5772; // GM in m3/s2, W/m2 at 1 au, m, K (IAU 2015)
const LUNA = 0.0123 * EARTH, LUNASIZE = 1737.4e3, RADIUS = 6.371e6, INERTIA = 8.034e37;

// Kepler's equation by Newton's way
function kepler(M, e) { M = ((M % TURN) + TURN) % TURN; let E = M + 0.85 * e * Math.sign(Math.sin(M)); for (let k = 0; k < 50; k++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-13) break; } return E; }
const trueOf = (M, e) => { const E = kepler(M, e); return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)); };
const meanOf = (v, e) => { const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(v / 2), Math.sqrt(1 + e) * Math.cos(v / 2)); return E - e * Math.sin(E); };

// A star of the main sequence, in suns (Eker et al.)
const PIECES = [[0.179, 2.028, -0.976], [0.45, 4.572, -0.102], [0.72, 5.743, -0.007], [1.05, 4.329, 0.01], [2.4, 3.967, 0.093]]; // mass from which on, and log L = a log M + b
function massOf(L) { const l = Math.log10(L) - 0.007; let m = 0; for (const [from, a, b] of PIECES) { const x = 10 ** ((l - b) / a); if (x >= from || !m) m = x; } return m; }
const sizeOf = (M) => (0.438 * M * M + 0.479 * M + 0.075) / 0.992;
// Too much and too little light for seas (suns at 1 au)
const zone = (T, s, a, b, c, d) => { const t = Math.min(7200, Math.max(2600, T)) - 5780; return s + t * (a + t * (b + t * (c + t * d))); };

const full = (s) => { const o = { ...SKY, ...s }; return { ...o, moons: (o.moons || []).map((m) => ({ ...MOON, ecc: 0, node: 0, peri: 0, anom: 0, tilt: 0, ...m })) }; };
// The year's parts: the northern winter solstice since the closest point, and the middle of four months since that solstice
function seasonsOf({ ecc: e, peri }) { const at = (lon) => meanOf((lon - peri) * RAD, e) / TURN, winter = at(270), late = 25.3 / 365.25; return { winter, four: [late, ...[90, 0, 180].map((lon) => (((at(lon) - winter + late) % 1) + 1) % 1)] }; }

// Daily mean of the sunlight on top of the air, W/m2, steps x latitudes
export function sunlight(s, lats, steps) {
  const o = full(s), { ecc: e, peri, tilt } = o, { flux } = heavens(s), { winter } = seasonsOf(o), n = Math.ceil(Math.max(1, 360 / steps)), out = new Float64Array(steps * lats.length);
  for (let k = 0; k < steps * n; k++) { const v = trueOf((winter + (k + 0.5) / (steps * n)) * TURN, e), near = (1 + e * Math.cos(v)) / (1 - e * e), q = (flux * near * near) / Math.PI / n, sd = Math.sin(tilt * RAD) * Math.sin(v + peri * RAD), cd = Math.sqrt(Math.max(0, 1 - sd * sd)), at = Math.floor(k / n) * lats.length;
    for (let y = 0; y < lats.length; y++) { const a = Math.sin(lats[y]) * sd, b = Math.cos(lats[y]) * cd, c = -a / Math.max(1e-12, b), h = c >= 1 ? 0 : c <= -1 ? Math.PI : Math.acos(c); out[at + y] += q * (h * a + b * Math.sin(h)); } } return out;
}

// The mean over a month of (a/r)^3 times the cosine of twice the way ahead of the mean moon
const beat = (e) => { let t = 0; const n = 720; for (let k = 0; k < n; k++) { const M = ((k + 0.5) / n) * TURN, v = trueOf(M, e); t += ((1 + e * Math.cos(v)) / (1 - e * e)) ** 3 * Math.cos(2 * (v - M)); } return t / n; };

// Everything that follows from the settings
export function heavens(s) {
  const o = full(s), e = o.ecc, mass = o.sunMass || massOf(o.sun), size = o.sunMass || o.sun !== 1 ? sizeOf(mass) : 1, temp = WARM * (o.sun / (size * size)) ** 0.25, a = o.dist * AU, n = Math.sqrt((SUN * mass + EARTH) / a ** 3), year = TURN / n / DAY, spin = TURN / (o.day * 3600) + n, flux = (FLUX * o.sun) / (o.dist * o.dist), light = flux / FLUX / Math.sqrt(1 - e * e), warn = [];
  const hot = zone(temp, 1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15), cold = zone(temp, 0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16);
  if (light > hot) warn.push('So much light boils the seas away: no climate like the Earth\'s can hold here. The map shows the weather at no more than 1.3 times the Earth\'s light.'); else if (light > 0.95 * hot) warn.push('A little more light and the seas would boil away.'); if (light < cold) warn.push('Too little light: no greenhouse effect can keep the seas from freezing.'); else if (light < 0.92) warn.push('With so little light the seas freeze over unless the air holds more CO2 than the Earth\'s.');
  const moons = o.moons.map((m, k) => lunar(o, m, k, { n, a, mass, size, spin, warn })); crowd(moons, warn);
  const pull = moons.reduce((t, m) => t + (m.lost ? 0 : m.pull) * (1 - 1.5 * Math.sin(m.tilt * RAD) ** 2), (n * n) / (1 - e * e) ** 1.5), nod = (1.5 / spin) * 0.0032738 * (spin / 7.292115e-5) ** 2 * pull * YEAR / RAD * 3600 * Math.cos(o.tilt * RAD); // arc seconds a year
  const out = { year, spin, flux, light, seasons: seasonsOf(o).four, sun: { mass, size }, moons, steady: nod > 27, daysInYear: (year * 24) / o.day, warn };
  // the power of the tides before there are any seas
  const pace = Math.min(1.1, (o.day / 24) ** 1.35); let torque = 0; out.tidal = 0; for (const l of linesOf(o, out)) { const part = (l.kind === 2 ? 2.435 * (l.size * l.soft / 0.1685) ** 2 : 0.343 * (l.size * l.soft / 0.1042) ** 2) * pace; out.tidal += part; if (l.name.startsWith('sun') && l.om) torque += (part * 1e12 * l.kind) / Math.abs(l.om); }
  out.mixing = out.tidal / 3.5; if ((INERTIA * spin) / torque / 3.15576e16 < 4.5) warn.push('So close to its sun, the sun\'s tides would have stopped the planet\'s turning long ago. Here it goes on turning all the same.'); return out;
}
function lunar(o, m, k, { n, a, mass, size: star, spin, warn }) {
  const A = m.dist * 1e6, GM = LUNA * m.mass, slow = (n / Math.sqrt((EARTH + GM) / A ** 3)) ** 2, n1 = Math.sqrt(((EARTH + GM) / A ** 3) * Math.max(0.1, 1 - slow / 2)), size = LUNASIZE * Math.cbrt(m.mass), ci = Math.cos(m.tilt * RAD), q = n / n1, name = o.moons.length > 1 ? `Moon ${k + 1}` : 'The moon';
  const wide = (r, d) => (2 * Math.atan(r / d)) / RAD, close = A * (1 - m.ecc), roche = 2.44 * RADIUS * Math.cbrt(5514 / 3344), hill = a * Math.cbrt(EARTH / (3 * SUN * mass)), most = 0.4895 * hill * Math.max(0, 1 - 1.0305 * o.ecc - 0.2738 * m.ecc);
  // How the node wanders: Delaunay's series for the sun, and the planet's bulge
  const J = 1.5 * (1.0826e-3 * (spin / 7.292115e-5) ** 2) * (RADIUS / A) ** 2 / (1 - m.ecc ** 2) ** 2, back = (q * q * (0.75 - q * (9 / 32 + (q * 273) / 128))) * ci + J * ci;
  const fate = close < RADIUS + size ? 'would hit the planet.' : close < roche ? `comes closer than ${Math.round(roche / 1e6)},000 km, where the planet's pull tears a moon apart into a ring.` : A > most ? `is too far out: beyond about ${Math.round(most / 1e6)},000 km the sun pulls a moon away.` : ''; if (fate) warn.push(`${name} ${fate}`); else if (A < Math.cbrt(EARTH / (spin * spin))) warn.push(`${name} runs around faster than the planet turns, so the tides draw it slowly down.`);
  return { ...m, name, size, n: n1, GM, lost: fate !== '', synodic: TURN / Math.abs(n1 - n) / DAY, ratio: wide(size, A) / wide(star * SUNSIZE, a), nodes: TURN / n1 / DAY / back / 365.25, pull: GM / A ** 3 / (1 - m.ecc ** 2) ** 1.5 };
}
// Hill radii between moons: 2 sqrt(3) for two, about 10 for more
function crowd(moons, warn) {
  const l = [...moons].sort((p, q) => p.dist - q.dist), least = 2 * Math.sqrt(3), need = l.length > 2 ? 10 : least; for (let k = 1; k < l.length; k++) { const p = l[k - 1], q = l[k], r = Math.cbrt((0.0123 * (p.mass + q.mass)) / 3) * (p.dist + q.dist) / 2, gap = (q.dist * (1 - q.ecc) - p.dist * (1 + p.ecc)) / r, both = `${p.name} and ${q.name.replace('Moon', 'moon')} are`; if (gap < least) warn.push(`${both} too close to one another: their orbits can't last.`); else if (gap < need) warn.push(`${both} close to one another: with more than two moons such orbits may not last for billions of years.`); }
}
// How often in 365.25 days the k-th moon hides the sun completely
export function eclipses(s, k) {
  const o = full(s), H = heavens(s), m = H.moons[k], { size } = m, A = m.dist * 1e6, a = o.dist * AU, S = H.sun.size * SUNSIZE, sin = Math.sin(m.tilt * RAD), tan = Math.tan(m.tilt * RAD), N = 360; let total = 0;
  for (let j = 0; j < 24; j++) for (let l = 0; l < 6; l++) { const r = A * (1 - m.ecc * Math.cos(kepler(((j + 0.5) / 24) * TURN, m.ecc))), d = a * (1 - o.ecc * Math.cos(((l + 0.5) / 6) * Math.PI));
    for (let i = 0; i < N; i++) { const u = ((i + 0.5) / N) * TURN, off = (r * Math.abs(sin * Math.sin(u))) / Math.hypot(1, tan * Math.cos(u)); if (off < RADIUS && size - ((S - size) * (r - Math.sqrt(RADIUS ** 2 - off ** 2))) / (d - r) > 0) total++; } }
  return total * (365.25 / m.synodic / (N * 24 * 6));
}

// Every body's lines in the tide (Darwin, Doodson). kind: how often a day. om: 1/s. size: m. soft: what the ground's own tide leaves
export const pulls = (s) => linesOf(full(s), heavens(s));
function linesOf(o, H) {
  const st = o.tilt * RAD, c4 = Math.cos(st / 2) ** 4, lines = [], all = [...H.moons.filter((m) => !m.lost).map((m, k) => ({ name: k ? `moon ${k + 1}` : 'moon', GM: m.GM, a: m.dist * 1e6, e: m.ecc, i: m.tilt * RAD, n: m.n, moon: m })), { name: 'sun', GM: SUN * H.sun.mass, a: o.dist * AU, e: o.ecc, i: 0, n: TURN / H.year / DAY }]; let K1 = 0, K2 = 0;
  for (const b of all) { const B = (0.75 * (b.GM / EARTH) * RADIUS ** 4) / b.a ** 3, x = beat(b.e), d = Math.cos(b.i / 2) ** 4, even = (1 - 1.5 * Math.sin(b.i) ** 2) / (1 - b.e * b.e) ** 1.5; lines.push({ name: `${b.name} 2`, body: b, kind: 2, om: 2 * (H.spin - b.n), ahead: 2, size: B * x * c4 * d, soft: 0.693 }, { name: `${b.name} 1`, body: b, kind: 1, om: H.spin - 2 * b.n, ahead: 2, size: B * x * Math.sin(st) * Math.cos(st / 2) ** 2 * d, soft: 0.695 }); K1 += B * Math.sin(st) * Math.cos(st) * even; K2 += B * 0.5 * Math.sin(st) ** 2 * even; }
  lines.push({ name: 'both 1', kind: 1, om: H.spin, size: K1, soft: 0.736 }, { name: 'both 2', kind: 2, om: 2 * H.spin, size: K2, soft: 0.693 }); return lines;
}
// What friction does to the day and to the moons. day: ms a century, away: mm a year, later: hours in 200 My
export function slowing(s, lines) {
  const H = heavens(s), day = ((TURN * lines.reduce((t, l) => t + (l.kind / l.om) * l.power, 0)) / INERTIA / H.spin ** 2) * 3.15576e9 * 1000;
  const away = H.moons.map((m) => lines.filter((l) => l.body?.moon?.name === m.name).reduce((t, l) => t + ((2 * (m.dist * 1e6) ** 2) / (EARTH * (m.GM / 6.6743e-11))) * l.power * ((l.ahead * m.n) / l.om) * YEAR * 1000, 0)); return { day, away, later: (day / 1000) * 2e6 / 3600 };
}
