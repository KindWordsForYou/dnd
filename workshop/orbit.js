// The sky: the star, the planet's way around it, its turning and its moons, from their elements. Everything else asks here how much sunlight falls where and when, how long the year is,
// how fast the planet turns and how hard the moons pull. Angles in degrees, distances of planets in au, of moons in 1000 km, masses of moons in Earth's Moons, times in Earth's days of 86,400 s.
//
// Two planes, one start. The moons' orbits are measured against the plane of the planet's own orbit; zero is the direction in which the planet sees its sun at the northern spring equinox. The planet's own
// orbit leans against any plane one likes (for the Earth the ecliptic of J2000), which changes nothing here. The start is day 0; for the standard settings that is noon of January 1, 2000 (J2000).
// sun: luminosity (suns), sunMass (suns; 0: a star of the main sequence), dist: semi-major axis, ecc: eccentricity, incl, node: of the orbit against the plane of reference, anom: mean anomaly at the start,
// peri: where the planet is closest to its sun, in degrees after the northern spring equinox. Berger (1978) tabulates the same angle less 180 (102.04 in 1950, 102.94 in 2000) and adds the 180 in his equations.
// A moon's peri is the argument: from its ascending node.

export const MOON = { mass: 1, dist: 384.4, ecc: 0.0554, tilt: 5.16, node: 125.08, peri: 318.15, anom: 135.27 }; // mean elements at J2000, JPL (ssd.jpl.nasa.gov/sats/elem)
export const SKY = { sun: 1, sunMass: 0, dist: 1, ecc: 0.0167, incl: 0, node: 0, peri: 282.94, anom: 357.53, tilt: 23.4, day: 24, moons: [MOON] }; // JPL's approximate elements at J2000 (Standish)
export const MORE = [MOON, { mass: 0.005, dist: 128, ecc: 0.01, tilt: 1, node: 0, peri: 0, anom: 0 }, { mass: 0.001, dist: 75, ecc: 0.01, tilt: 0.5, node: 90, peri: 0, anom: 120 }, { mass: 0.001, dist: 60, ecc: 0.01, tilt: 0.5, node: 200, peri: 90, anom: 240 }]; // the moons a user starts from
export const MOST = 1.3; // times the Earth's sunlight: no climate is worked out beyond, for the seas would be gone
export const LIMITS = { sun: [0.3, 3], sunMass: [0, 2], dist: [0.5, 2], ecc: [0, 0.4], incl: [0, 180], node: [0, 360], peri: [0, 360], anom: [0, 360], tilt: [0, 60], day: [12, 48] };
export const MOONS = { mass: [0.001, 5], dist: [50, 1000], ecc: [0, 0.6], tilt: [0, 40], node: [0, 360], peri: [0, 360], anom: [0, 360] };

const DAY = 86_400, AU = 1.495978707e11, RAD = Math.PI / 180, TURN = 2 * Math.PI; // IAU 2012
const SUN = 1.3271244e20, EARTH = 3.986004e14, FLUX = 1361, SUNSIZE = 6.957e8, WARM = 5772; // GM in m3/s2, W/m2 at 1 au, m, K: IAU 2015 Resolution B3
const LUNA = 0.0123 * EARTH, LUNASIZE = 1737.4e3, RADIUS = 6.371e6, INERTIA = 8.034e37, MASS = 5.972e24; // the Moon's mass and radius (IAU/IAG), the Earth's radius, moment of inertia (kg m2) and mass
const wrap = (x) => ((x % 360) + 360) % 360, by = (a, b) => a * b;

// Kepler's equation: the eccentric anomaly for a mean one (Newton's way from Danby's first guess)
export function kepler(M, e) { M = ((M % TURN) + TURN) % TURN; let E = M + 0.85 * e * Math.sign(Math.sin(M)); for (let k = 0; k < 50; k++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-13) break; } return E; }
const trueOf = (M, e) => { const E = kepler(M, e); return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)); }, meanOf = (v, e) => { const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(v / 2), Math.sqrt(1 + e) * Math.cos(v / 2)); return E - e * Math.sin(E); };

// A star of the main sequence: mass from luminosity, and radius from mass, Eker et al. (2018), shifted a little so that one sun is one sun. In suns
const PIECES = [[0.179, 2.028, -0.976], [0.45, 4.572, -0.102], [0.72, 5.743, -0.007], [1.05, 4.329, 0.01], [2.4, 3.967, 0.093]]; // mass from which on, and log L = a log M + b
export function massOf(L) { const l = Math.log10(L) - 0.007; let m = 0; for (const [from, a, b] of PIECES) { const x = 10 ** ((l - b) / a); if (x >= from || !m) m = x; } return m; }
const sizeOf = (M) => (0.438 * M * M + 0.479 * M + 0.075) / 0.992;
// How much light is too much and too little for seas like the Earth's (suns at 1 au): runaway greenhouse and maximum greenhouse, Kopparapu et al. (2014), for stars of 2600 to 7200 K
const zone = (T, s, a, b, c, d) => { const t = Math.min(7200, Math.max(2600, T)) - 5780; return s + t * (a + t * (b + t * (c + t * d))); };
const tooHot = (T) => zone(T, 1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15), tooCold = (T) => zone(T, 0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16);

const full = (s) => { const o = { ...SKY, ...s }; return { ...o, moons: (o.moons || []).map((m) => ({ ...MOON, ecc: 0, node: 0, peri: 0, anom: 0, tilt: 0, ...m })) }; };
// Times of the seasons, as parts of the year since the northern winter solstice
function seasonsOf({ ecc: e, peri }) { const at = (lon) => meanOf((lon - peri) * RAD, e) / TURN, w = at(270), since = (lon, later = 0) => (((at(lon) - w + later) % 1) + 1) % 1, late = 25.3 / 365.25; return { winter: w, solstice: since(90), spring: since(0), autumn: since(180), four: [late, since(90, late), since(0, late), since(180, late)] }; } // the middle of January, July, April and October comes 24 to 26 days after the solstice or equinox
// Which of the steps of sunlight() stand for January, July, April and October
export const seasons = (s, steps) => seasonsOf(full(s)).four.map((f) => Math.min(steps - 1, Math.floor(f * steps)));

// Daily mean of the sunlight on top of the air, W/m2 (Milankovitch; Berger 1978), steps x latitudes: every step is the mean over an equal part of the year's time, the first begins at the northern winter solstice
export function sunlight(s, lats, steps = 12) {
  const o = full(s), { ecc: e, peri, tilt } = o, { flux } = heavens(s), w = seasonsOf(o).winter, n = Math.ceil(Math.max(1, 360 / steps)), out = new Float64Array(steps * lats.length);
  for (let k = 0; k < steps * n; k++) { const v = trueOf((w + (k + 0.5) / (steps * n)) * TURN, e), near = (1 + e * Math.cos(v)) / (1 - e * e), q = (flux * near * near) / Math.PI / n, sd = Math.sin(tilt * RAD) * Math.sin(v + peri * RAD), cd = Math.sqrt(Math.max(0, 1 - sd * sd)), at = Math.floor(k / n) * lats.length;
    for (let y = 0; y < lats.length; y++) { const a = Math.sin(lats[y]) * sd, b = Math.cos(lats[y]) * cd, c = -a / Math.max(1e-12, b), h = c >= 1 ? 0 : c <= -1 ? Math.PI : Math.acos(c); out[at + y] += q * (h * a + b * Math.sin(h)); } } return out;
}

// The mean over a month of (a/r)^3 times the cosine of twice the way ahead of the mean moon: what the tide that beats with the month loses or gains through the orbit's shape (Hansen's coefficient X(-3,2;2))
const beat = (e) => { let t = 0; const n = 720; for (let k = 0; k < n; k++) { const M = ((k + 0.5) / n) * TURN, v = trueOf(M, e); t += ((1 + e * Math.cos(v)) / (1 - e * e)) ** 3 * Math.cos(2 * (v - M)); } return t / n; };

// Everything that follows from the settings. Used by others: year (days), spin (1/s, against the stars), flux (W/m2 at the mean distance), mean (W/m2: the year's and the planet's mean), seasons (four parts of the year, see above)
export function heavens(s) {
  const o = full(s), e = o.ecc, mass = o.sunMass || massOf(o.sun), size = o.sunMass || o.sun !== 1 ? sizeOf(mass) : 1, temp = WARM * (o.sun / (size * size)) ** 0.25, a = o.dist * AU, n = Math.sqrt((SUN * mass + EARTH) / a ** 3), year = TURN / n / DAY, spin = TURN / (o.day * 3600) + n, flux = (FLUX * o.sun) / (o.dist * o.dist);
  const part = seasonsOf(o), light = flux / FLUX / Math.sqrt(1 - e * e), hill = (o.dist * AU) * Math.cbrt(EARTH / (3 * SUN * mass)), oblate = 1.0826e-3 * (spin / 7.292115e-5) ** 2, warn = []; // oblate: J2; a turning body bulges with the square of its spin
  const sun = { mass, size, temp, seen: (2 * Math.atan((size * SUNSIZE) / a)) / RAD }, hot = tooHot(temp), cold = tooCold(temp);
  if (light > hot) warn.push('So much light boils the seas away: no climate like the Earth\'s can hold here. The map shows the weather at no more than 1.3 times the Earth\'s light.'); else if (light > 0.95 * hot) warn.push('A little more light and the seas would boil away.'); if (light < cold) warn.push('Too little light: no greenhouse effect can keep the seas from freezing.'); else if (light < 0.92) warn.push('With so little light the seas freeze over unless the air holds more CO2 than the Earth\'s.'); // 91 to 94%: Voigt and Marotzke (2010)
  const moons = o.moons.map((m, k) => lunar(o, m, k, { n, year, hill, oblate, sun, a, spin, warn })); crowd(o, moons, warn);
  const pull = moons.reduce((t, m) => t + (m.lost ? 0 : m.pull) * (1 - 1.5 * Math.sin(m.tilt * RAD) ** 2), (n * n) / (1 - e * e) ** 1.5), precession = (1.5 / spin) * 0.0032738 * (spin / 7.292115e-5) ** 2 * pull * 3.15576e7 / RAD * 3600, nod = precession * Math.cos(o.tilt * RAD); // seconds of arc a year
  const out = { year, spin, flux, mean: (flux / 4) / Math.sqrt(1 - e * e), light, seasons: part.four, seasonLengths: { spring: wrapYear(part.solstice - part.spring) * year, summer: (part.autumn - part.solstice) * year, autumn: wrapYear(1 - part.autumn) * year, winter: part.spring * year }, sun, zone: [Math.sqrt(o.sun / hot), Math.sqrt(o.sun / cold)], moons, hill: hill / 1e6, precession, nod, steady: nod > 27, daysInYear: (year * 24) / o.day, warn };
  const work = rule(o, out); out.tidal = work.all; out.mixing = work.all / 3.5; if (work.stop < 4.5) warn.push('So close to its sun, the sun\'s tides would have stopped the planet\'s turning long ago. Here it goes on turning all the same.'); return out;
}
// The power of the tides before there are any seas: as on the Earth (Egbert and Ray 2003: 2.435 TW for M2, 0.343 for K1), by the square of each line's size. Slower in a shorter day: a fit to the full solution
// (tides.js) for eight worlds, of which every one is off by a quarter or so. mixing: what goes into mixing the deep sea, 1 TW of 3.5 on the Earth (Egbert and Ray 2000). stop: in how many billion years the sun's part alone would stop the turning
function rule(o, H) {
  const pace = Math.min(1.1, (o.day / 24) ** 1.35), part = (l) => (l.kind === 2 ? 2.435 * (l.size * l.soft / 0.1685) ** 2 : 0.343 * (l.size * l.soft / 0.1042) ** 2) * pace; let all = 0, torque = 0; const lines = linesOf(o, H); for (const l of lines) { all += part(l); if (l.name.startsWith('sun') && l.om) torque += (part(l) * 1e12 * l.kind) / Math.abs(l.om); }
  return { all, stop: (INERTIA * H.spin) / torque / 3.15576e16 };
}

const wrapYear = (x) => ((x % 1) + 1) % 1;
function lunar(o, m, k, { n, year, hill, oblate, sun, a, spin, warn }) {
  const A = m.dist * 1e6, GM = LUNA * m.mass, slow = (n / Math.sqrt((EARTH + GM) / A ** 3)) ** 2, n1 = Math.sqrt(((EARTH + GM) / A ** 3) * Math.max(0.1, 1 - slow / 2)), month = TURN / n1 / DAY, size = LUNASIZE * Math.cbrt(m.mass), ci = Math.cos(m.tilt * RAD), q = n / n1, name = o.moons.length > 1 ? `Moon ${k + 1}` : 'The moon'; // slow: the sun's pull loosens the orbit a little
  const synodic = TURN / Math.abs(n1 - n) / DAY, solar = (2 * Math.atan(size / A)) / RAD, ratio = solar / sun.seen, big = (size / (A * (1 - m.ecc))) / ((sun.size * SUNSIZE) / (a * (1 + o.ecc))), roche = 2.44 * RADIUS * Math.cbrt(5514 / 3344), most = 0.4895 * hill * Math.max(0, 1 - 1.0305 * o.ecc - 0.2738 * m.ecc), sync = Math.cbrt(EARTH / (spin * spin));
  // How node and closest point wander: the sun's part as Delaunay's series in q = year's rate over month's, the bulge's part to first order
  const J = 1.5 * oblate * (RADIUS / A) ** 2 / (1 - m.ecc ** 2) ** 2, back = (q * q * (0.75 - q * (9 / 32 + (q * 273) / 128))) * ci + J * ci, on = q * q * (0.75 + q * (225 / 32 + q * (4071 / 128 + q * (265493 / 2048)))) + J * (2 - 2.5 * Math.sin(m.tilt * RAD) ** 2), nodes = month / back / 365.25, apsides = month / on / 365.25;
  const sunAt = wrap(o.anom + o.peri), lon = wrap(m.node + m.peri + m.anom), phase = wrap(lon - sunAt), mine = { ...m, name, month, synodic, size: size / 1000, seen: solar, ratio, total: big >= 1, roche: roche / 1e6, most: most / 1e6, sync: sync / 1e6, nodes, apsides, phase, firstNew: ((360 - phase) / 360) * synodic, pull: GM / A ** 3 / (1 - m.ecc ** 2) ** 1.5, high: Math.min(90, o.tilt + m.tilt), n: n1, GM, laplace: (oblate * RADIUS ** 2 * a ** 3 * (EARTH / (SUN * sun.mass)) * (1 - o.ecc ** 2) ** 1.5) ** 0.2 / 1e6 };
  mine.lost = true; if (A * (1 - m.ecc) < RADIUS + size) warn.push(`${name} would hit the planet.`); else if (A * (1 - m.ecc) < roche) warn.push(`${name} comes closer than ${Math.round(roche / 1e6)},000 km, where the planet's pull tears a moon apart into a ring.`); else if (A > most) warn.push(`${name} is too far out: beyond about ${Math.round(most / 1e6)},000 km the sun pulls a moon away.`); else mine.lost = false;
  if (!mine.lost && A < sync) warn.push(`${name} runs around faster than the planet turns, so the tides draw it slowly down.`); return mine;
}
// Too close to one another: two moons need 2 sqrt(3) mutual Hill radii between them (Gladman 1993), three and more about 10 (Chambers et al. 1996)
function crowd(o, moons, warn) { const l = [...moons].sort((p, q) => p.dist - q.dist), need = l.length > 2 ? 10 : 2 * Math.sqrt(3); for (let k = 1; k < l.length; k++) { const p = l[k - 1], q = l[k], r = Math.cbrt((0.0123 * (p.mass + q.mass)) / 3) * (p.dist + q.dist) / 2, gap = (q.dist * (1 - q.ecc) - p.dist * (1 + p.ecc)) / r; q.gap = gap; if (gap < 2 * Math.sqrt(3)) warn.push(`${p.name} and ${q.name.replace('Moon', 'moon')} are too close to one another: their orbits can't last.`); else if (gap < need) warn.push(`${p.name} and ${q.name.replace('Moon', 'moon')} are close to one another: with more than two moons such orbits may not last for billions of years.`); } }
// Eclipses in 365.25 days, somewhere on the planet, by the k-th moon: {any, central, total: of the sun, moon: of the moon, partly or wholly in the shade}. Means over all places of node, closest point and sun
export function eclipses(s, k = 0) {
  const o = full(s), H = heavens(s), m = H.moons[k], size = m.size * 1000, A = m.dist * 1e6, a = o.dist * AU, S = H.sun.size * SUNSIZE, sin = Math.sin(m.tilt * RAD), tan = Math.tan(m.tilt * RAD), N = 360; let any = 0, central = 0, total = 0, moon = 0;
  for (let j = 0; j < 24; j++) for (let l = 0; l < 6; l++) { const r = A * (1 - m.ecc * Math.cos(kepler(((j + 0.5) / 24) * TURN, m.ecc))), d = a * (1 - o.ecc * Math.cos(((l + 0.5) / 6) * Math.PI)), outer = size + ((S + size) * r) / (d - r), inner = (x) => size - ((S - size) * (r - x)) / (d - r), shade = RADIUS - ((S - RADIUS) * r) / d; // outer: the half shade where it meets the planet, inner: the full one, negative once its tip is passed
    for (let i = 0; i < N; i++) { const u = ((i + 0.5) / N) * TURN, off = (r * Math.abs(sin * Math.sin(u))) / Math.hypot(1, tan * Math.cos(u)); if (off < RADIUS + outer) any++; if (off < RADIUS) { central++; if (inner(Math.sqrt(RADIUS ** 2 - off ** 2)) > 0) total++; } if (off < 1.02 * shade + size) moon++; } } // 1.02: the air widens the shadow
  const q = 365.25 / m.synodic / (N * 24 * 6); return { any: any * q, central: central * q, total: total * q, moon: moon * q };
}

// What pulls at the sea: every body's lines in the tide (Darwin, Doodson): kind 2 comes twice a day, 1 once. om: 1/s. size: m, the tide that the sea would follow without delay, on a stiff planet, for the shapes
// cos2(lat) cos(om t + 2 lon) and sin(2 lat) cos(om t + lon). soft: 1 + k - h, what the yielding ground leaves of it (Wahr 1981, as tabulated by Arbic et al. 2004). Means over the node's round
export const pulls = (s) => linesOf(full(s), heavens(s));
function linesOf(o, H) {
  const st = o.tilt * RAD, c4 = Math.cos(st / 2) ** 4, lines = [], all = [...H.moons.filter((m) => !m.lost).map((m, k) => ({ name: k ? `moon ${k + 1}` : 'moon', GM: m.GM, a: m.dist * 1e6, e: m.ecc, i: m.tilt * RAD, n: m.n, moon: m })), { name: 'sun', GM: SUN * H.sun.mass, a: o.dist * AU, e: o.ecc, i: 0, n: TURN / H.year / DAY }]; let K1 = 0, K2 = 0;
  for (const b of all) { const B = (0.75 * (b.GM / EARTH) * RADIUS ** 4) / b.a ** 3, x = beat(b.e), d = Math.cos(b.i / 2) ** 4, even = (1 - 1.5 * Math.sin(b.i) ** 2) / (1 - b.e * b.e) ** 1.5; lines.push({ name: `${b.name} 2`, body: b, kind: 2, om: 2 * (H.spin - b.n), ahead: 2, size: B * x * c4 * d, soft: 0.693 }, { name: `${b.name} 1`, body: b, kind: 1, om: H.spin - 2 * b.n, ahead: 2, size: B * x * Math.sin(st) * Math.cos(st / 2) ** 2 * d, soft: 0.695 }); K1 += B * Math.sin(st) * Math.cos(st) * even; K2 += B * 0.5 * Math.sin(st) ** 2 * even; }
  lines.push({ name: 'both 1', kind: 1, om: H.spin, ahead: 0, size: K1, soft: 0.736 }, { name: 'both 2', kind: 2, om: 2 * H.spin, ahead: 0, size: K2, soft: 0.693 }); return lines;
}
// What friction does to the day and to the moons. lines: as above, with power (W). day: ms a century longer, away: mm a year for each moon, years: how long the day gets in 200 million years if it went on like that
export function slowing(s, lines) {
  const H = heavens(s); let torque = 0; const away = H.moons.map(() => 0); for (const l of lines) { if (!l.power) continue; torque += (l.kind / l.om) * l.power; const k = l.body?.moon ? H.moons.findIndex((m) => m.name === l.body.moon.name) : -1; if (k >= 0) { const m = H.moons[k]; away[k] += ((2 * (m.dist * 1e6) ** 2) / (EARTH * (m.GM / 6.6743e-11))) * l.power * ((l.ahead * m.n) / l.om) * 3.15576e7 * 1000; } }
  const day = ((TURN * torque) / INERTIA / H.spin ** 2) * 3.15576e9 * 1000; return { day, away, later: (day / 1000) * 2e6 / 3600 };
}
