import { SKY, MORE, LIMITS, MOONS, MOON, heavens, eclipses } from './orbit.js';

// The page's part for the sky: the star, the planet's orbit and its moons, as fields with their units, and below what follows from them. app.js only asks for read, show, tame, link and tells what it learns

const turn = (a, b) => [a, b, '°', 1], COLD = 'Doesn\'t change the climate.'; // name, hint, unit, step
const SIMPLE = { sun: ['Strength of the star', 'Its light: 1 is the Sun\'s.', 'suns', 0.01, true], dist: ['Distance to the star', 'In au: 1 is the Earth\'s. Sets the length of the year too.', 'au', 0.001], tilt: ['Seasons: tilt of the axis', '', '°', 0.1], day: ['Length of the day', '', 'hours', 0.1] };
const WHOLE = { ecc: ['Shape of the orbit', 'Eccentricity: 0 is a circle.', '', 0.0001], peri: ['Closest to the star', 'Degrees after the spring equinox of the north: 283 is early January. Makes one half\'s seasons stronger.', '°', 0.01], anom: ['Place at the start', `Mean anomaly on day 0. ${COLD} Only sets the moons\' phases.`, '°', 0.01], incl: ['Tilt of the orbit', `Inclination. ${COLD}`, '°', 0.01], node: ['Ascending node', `${COLD}`, '°', 0.01], sunMass: ['Mass of the star', '0: as its strength asks for. Sets the length of the year.', 'suns', 0.001] };
const EACH = { mass: ['Mass', '1 is our Moon\'s.', 'Moons', 0.001, true], dist: ['Distance', '', '1,000 km', 0.1, true] }, REST = { ecc: ['Shape of the orbit', 'Eccentricity. Changes tides and eclipses.', '', 0.0001], tilt: ['Tilt of the orbit', 'Against the planet\'s own orbit. Changes tides and how often eclipses come.', '°', 0.01], node: ['Ascending node', 'Only sets when eclipses come.', '°', 0.01], peri: ['Closest to the planet', 'Argument, from the node. Changes only dates.', '°', 0.01], anom: ['Place at the start', 'Mean anomaly on day 0. Sets the phase.', '°', 0.01] };
const make = (tag, o = {}, ...kids) => { const el = Object.assign(document.createElement(tag), o); el.append(...kids); return el; };
const round = (n, k = 3) => Number(n.toPrecision(k)).toLocaleString('en-US'), held = (v, [a, b]) => Math.min(b, Math.max(a, v));

// A number with its unit, and a slider. log: the slider goes by factors
function field([name, hint, unit, step, log], limits, get, set) {
  const to = (v) => (log ? Math.log(v) : v), from = (v) => (log ? Number(Math.exp(v).toPrecision(3)) : v), n = make('input', { type: 'number', min: limits[0], max: limits[1], step: 'any' }), r = make('input', { type: 'range', min: to(limits[0]), max: to(limits[1]), step: log ? 0.001 : step }); r.setAttribute('aria-label', `${name}, slider`); n.setAttribute('aria-label', unit ? `${name}, ${unit}` : name);
  const el = make('div', { className: 'field' }, make('span', {}, name), make('span', { className: 'unit' }, n, unit), r, ...(hint ? [make('small', {}, hint)] : []));
  n.onchange = () => { const v = Number(n.value); if (n.value !== '' && Number.isFinite(v)) set(held(v, limits)); el.show(); }; r.oninput = () => { set(held(from(Number(r.value)), limits)); n.value = get(); }; el.show = () => { n.value = get(); r.value = to(get()); }; return el;
}

// Moons in a link: numbers between _, moons between *
const KEYS = Object.keys(MOON), SET = Object.keys(SKY).filter((k) => k !== 'moons'), pack = (moons) => moons.map((m) => KEYS.map((k) => m[k]).join('_')).join('*');
const number = (v, limits, other) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? other : held(Number(v), limits));
export function tame(o) { // what comes from links and files, with the Earth's values where something is missing
  const out = {}; for (const k of SET) out[k] = number(o[k], LIMITS[k], SKY[k]); let l = o.moons; if (typeof l === 'string') l = l ? l.split('*').map((t) => Object.fromEntries(t.split('_').map((v, i) => [KEYS[i], v]))) : [];
  out.moons = (Array.isArray(l) ? l.slice(0, 4) : SKY.moons).map((m) => Object.fromEntries(KEYS.map((k) => [k, number(m?.[k], MOONS[k], MOON[k])]))); return out;
}
export const link = (o) => { const out = SET.filter((k) => o[k] !== SKY[k]).map((k) => [k, o[k]]), m = pack(o.moons); return m === pack(SKY.moons) ? out : [...out, ['moons', m]]; }; // only what differs from the Earth's sky

export function mountSky(box) {
  let s = tame({}), grown = null, sea = null, warm = null; const facts = make('div', { className: 'facts' }), moons = make('div'), spare = MORE.map((m) => ({ ...m })), fields = [];
  const own = (list, limits, o) => Object.entries(list).map(([k, about]) => { const f = field(about, limits[k], () => o()[k], (v) => { o()[k] = v; tell(); }); fields.push(f); return f; }), more = (...kids) => make('details', { className: 'more' }, make('summary', {}, 'All elements'), ...kids);
  const count = make('div', { className: 'seg' }, ...[0, 1, 2, 3, 4].map((n) => make('button', { type: 'button', textContent: n, onclick: () => { for (const [k, m] of s.moons.entries()) spare[k] = m; s.moons = spare.slice(0, n).map((m) => ({ ...m })); show(s); } }))); count.setAttribute('role', 'group'); count.setAttribute('aria-label', 'Number of moons');
  const earth = make('button', { type: 'button', textContent: 'Earth and Moon', title: 'Sets everything here back to the Earth\'s sky', onclick: () => { MORE.forEach((m, k) => { spare[k] = { ...m }; }); show(tame({})); } }), fixed = [...own(SIMPLE, LIMITS, () => s), more(...own(WHOLE, LIMITS, () => s))], first = fields.length;
  box.append(...fixed, make('div', { className: 'field' }, make('span', {}, 'Moons'), count), moons, make('div', { className: 'acts' }, earth), make('p', {}, 'Grow makes the world anew under this sky.'), facts);
  function show(o) {
    s = tame(o); fields.length = first; moons.replaceChildren(...s.moons.map((_, k) => make('fieldset', {}, make('legend', {}, s.moons.length > 1 ? `Moon ${k + 1}` : 'Moon'), ...own(EACH, MOONS, () => s.moons[k]), more(...own(REST, MOONS, () => s.moons[k])))));
    for (const f of fields) f.show(); [...count.children].forEach((b, n) => b.setAttribute('aria-pressed', String(n === s.moons.length))); tell();
  }
  function tell() { // what follows from the settings
    const H = heavens(s), same = grown && JSON.stringify(grown) === JSON.stringify(s), rows = [`A year has ${round(H.year, 4)} days of 24 hours${s.day !== 24 ? `, or ${round(H.daysInYear, 4)} of its own` : ''}. The planet gets ${Math.round(H.light * 100)}% of the Earth's sunlight.`], words = ['nearly upright: hardly any seasons', 'mild seasons', 'seasons like the Earth\'s', 'harsh seasons', 'extreme seasons']; rows[0] += ` The axis makes ${words[s.tilt < 3 ? 0 : s.tilt < 17 ? 1 : s.tilt < 30 ? 2 : s.tilt < 50 ? 3 : 4].replace('nearly upright: ', '')}.`;
    H.moons.forEach((m, k) => { if (m.lost) return; const e = eclipses(s, k), often = (n) => (n < 0.02 ? 'almost never' : n < 0.95 ? `about every ${round(1 / n, 2)} years` : `about ${round(n, 2)} times a year`); rows.push(`${m.name}: full every ${round(m.synodic)} days, looks ${m.ratio > 0.9 && m.ratio < 1.1 ? 'as big as the sun' : `${round(m.ratio, 2)} times as wide as the sun`}. ${e.total > 0.02 ? `Hides the sun completely somewhere ${often(e.total)}` : m.ratio < 0.15 ? 'Only a dot before the sun' : 'Never or almost never hides the sun completely'}. Eclipse seasons go around in ${round(Math.abs(m.nodes))} years.`); });
    rows.push(H.steady ? 'The axis stays steady for hundreds of millions of years.' : `Without a ${s.moons.length ? 'stronger' : 'large'} moon the tilt of the axis can wander over millions of years, and seasons with it.`);
    if (sea && same) rows.push(`Spring tides: ${sea.usual.toFixed(1)} m between high and low water on a usual coast, ${round(sea.high, 2)} m and more on the strongest twentieth. They take ${round(sea.power, 2)} TW from the planet's turning (Earth 3.5): a day grows by ${round(sea.day, 2)} thousandths of a second in a century${sea.later > 12 ? '. That could not go on for long' : sea.later > 0.05 ? `, ${round(sea.later, 2)} hours in 200 million years` : ''}.${H.moons.map((m, k) => (!m.lost && Math.abs(sea.away[k]) >= 0.5 ? ` ${m.name} ${sea.away[k] > 0 ? 'moves away' : 'comes closer'} by ${round(Math.abs(sea.away[k]) / 10, 2)} cm a year.` : '')).join('')}`); else rows.push(`Tides take about ${round(H.tidal, 2)} TW (Earth 3.5). Their height shows once the world is grown.`);
    const warn = [...H.warn]; if (s.ecc > 0.2) warn.push('On such a long orbit the seasons of closeness are beyond what the climate here was checked for.'); if (s.tilt > 45) warn.push('With so much tilt the winds and rains are a guess.'); if (s.day < 18 || s.day > 36) warn.push('With such a day the belts of wind are a guess.'); if (sea && same && sea.usual > 10) warn.push('Such tides would sweep over the lowlands again and again. The land here is as it would be without them.'); if (warm !== null && same && warm > 30) warn.push(`This planet's mean is ${Math.round(warm)} °C. Above about 30 °C the numbers only mean "overheated": what heat and steam would do then is not worked out here.`);
    facts.replaceChildren(...rows.map((t) => make('p', {}, t)), ...warn.map((t) => make('p', { className: 'warn' }, t)));
  }
  show(s);
  return { read: () => structuredClone(s), show, begun: (o) => { grown = tame(o); sea = warm = null; tell(); }, tides: (t) => { sea = t; tell(); },
    heat({ w, h, temp }) { let a = 0, t = 0; for (let y = 0, i = 0; y < h; y++) { const c = Math.cos(Math.PI * (0.5 - (y + 0.5) / h)); for (let x = 0; x < w; x++, i++) { a += c; t += c * temp[i]; } } warm = t / a; tell(); } };
}
