import { DEFAULTS, ROCKS } from './world.js';
import { BIOMES, KOPPEN } from './climate.js';
import { mountView } from './view.js';
import { GOODS, WHY, TREES } from './goods.js';
import * as files from './files.js';
import { mountSky, tame as tameSky, link as linkSky } from './sky.js';
import { mountNations, writeActs, readActs } from './nations.js';

// The workshop's page. It stands alone: it knows nothing of the campaign app, and only pictures and world files leave it.

const $ = (q) => document.querySelector(q);
const canvas = $('#world'), narrow = matchMedia('(max-width: 640px)'), FIELDS = { seed: '#seed', land: '#land', plates: '#plates', years: '#years', mountains: '#mountains', warm: '#warm', wet: '#wet', ice: '#ice' };
const sky = mountSky($('#sky')); // star, orbits and moons
let brush = '', ready = false, colors = null, settings = null, growing = false;
const say = (text, at = null) => { $('#busy').hidden = !text; if (!text) return; $('#busy span').textContent = text; $('#busy i').hidden = at === null; if (at !== null) $('#busy i').style.setProperty('--at', at); };

const note = (text) => { const el = $('#note'); el.textContent = text; el.hidden = false; clearTimeout(note.t); note.t = setTimeout(() => { el.hidden = true; }, 12_000); };

let timer = 0, view = null;
try { view = mountView(canvas, () => { if (view) changed(); }); } catch (e) { console.error(e); }
if (!view) say('This browser can\'t draw in 3D (WebGL 2), and the workshop needs it.');

const nations = view && mountNations({ view, note: (t) => note(t), save: (...x) => save(...x), reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, ask: (n) => worker.postMessage({ do: 'lands', ask: n }), told: () => { legend(); if (ready) link(); } });
if (nations) nations.free = () => ready && !growing && !stroke;

/* ---------- settings ---------- */

const random = () => 1 + Math.floor(Math.random() * 999_999);
const read = () => { const o = { ...DEFAULTS }; for (const [k, q] of Object.entries(FIELDS)) o[k] = Number($(q).value); o.seed = Math.abs(Math.trunc(o.seed)) || 1; return Object.assign(o, sky.read()); };
const show = (o) => { for (const [k, q] of Object.entries(FIELDS)) $(q).value = o[k]; sky.show(o); };
const tame = (o) => { const out = { ...DEFAULTS }; for (const [k, q] of Object.entries(FIELDS)) { const n = Number(o[k]), el = $(q); if (o[k] === undefined || o[k] === null || o[k] === '' || !Number.isFinite(n)) continue; out[k] = k === 'seed' ? Math.abs(Math.trunc(n)) % 1e9 || 1 : Math.min(Number(el.max), Math.max(Number(el.min), n)); if (k === 'plates') out[k] = Math.round(out[k]); } return Object.assign(out, tameSky(o)); };
const fromUrl = () => { const q = new URLSearchParams(location.hash.slice(1)); return tame({ seed: random(), ...Object.fromEntries(q) }); }; // the address holds the settings, so a world can be passed on as a link

/* ---------- the worker ---------- */

const hands = []; // the helpers: started here, because the worker has no time to
if (view) try { for (let i = 0; i < Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); i++) { const h = new Worker(new URL('./painter.js', import.meta.url), { type: 'module' }); h.onerror = () => { worker.postMessage({ do: 'lost' }); spare?.w.postMessage({ do: 'lost' }); }; hands.push(h); } } catch { hands.length = 0; }
const hire = (w, few = false) => { const lines = (few ? hands.slice(-Math.ceil(hands.length / 2)) : hands).map((h) => { const c = new MessageChannel(); h.postMessage({ line: c.port1 }, [c.port1]); return c.port2; }); w.postMessage({ do: 'meet', lines }, lines); return w; }; // few: half of them, so that the others are free for what is on the screen
const start = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let worker = view && hire(start());
/* A second worker grows the next world while one looks at this one, and then the two change places. Which one is next: the one with the settings as they stand, or if that is on the screen
   already, the one that New world will bring (not while it is painted on). news: what it has told since. Not where there is little memory or few cores, and not in a hidden window */
let spare = null, turn = 0, seedNext = 0, wait = 0; const able = view && hands.length > 2 && (navigator.deviceMemory || 8) >= 4 && !navigator.connection?.saveData;
const keyOf = (o) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
function prepare(soon = 1200) { clearTimeout(wait); if (able) wait = setTimeout(() => { wait = 0;
  if (!ready || growing || stroke || brush || document.hidden) return; let o = read(); if (keyOf(o) === keyOf(settings)) { if (touched) return; o = { ...o, seed: seedNext ||= random() }; } const key = keyOf(o); if (spare?.key === key) return;
  if (spare?.busy) { spare.again = true; spare.w.postMessage({ do: 'stop' }); return; } if (!spare) { spare = { w: start() }; listen(spare.w); hire(spare.w, true); }
  Object.assign(spare, { key, busy: true, again: false, tile: null, news: [], turn: ++turn, here: false }); spare.w.postMessage({ do: 'behind', on: true }); spare.w.postMessage({ do: 'grow', settings: o, turn }); spare.w.postMessage({ do: 'view', chain: [], have: {}, style: $('#style').value });
}, soon); }
function aside(d) { // the spare one speaks
  if (d.turn) { spare.here = d.turn === spare.turn; return; } if (!spare.here) { for (const k of ['look', 'film']) d[k]?.close?.(); return; }
  if (d.error) { spare.key = ''; spare.busy = false; return; } if (d.tile) { spare.tile = d; spare.style = $('#style').value; } else if (!d.film && !d.rest) spare.news.push(d); if (d.rest) { spare.busy = false; if (spare.again) prepare(0); }
}
const lock = (on) => { growing = on; for (const id of ['grow', 'fresh', 'watch', 'weather', 'savepic', 'saveview', 'savefile']) $(`#${id}`).disabled = on; if (on) $('#undo').disabled = true; };
const PHASES = { plates: (d) => `${Math.round(d.ago)} million years ago: the plates drift`, rise: () => 'Mountains rise', rivers: () => 'Rivers wear the land down', ice: (d) => `Ice age: the sea falls by ${Math.round(d.fall)} m`, melt: () => 'The ice melts and the sea comes back', plants: () => 'Rain falls and forests spread' };
const reel = []; let playing = 0, slow = false, over = false; // the pictures of the growing world. slow: played again to be watched, over: the last one is there
function play(now) {
  if (!reel.length) { if (!slow || over) { playing = 0; if (slow) rewound(); return; } requestAnimationFrame(play); return; }
  const pace = slow ? 85 : reel.length > 4 ? 20 : 45; if (now - playing >= pace) { playing = now; const d = reel.shift(); view.film(d.film, pace * 1.3); if (!goal) view.face(d.face); say(PHASES[d.what](d), d.at); } requestAnimationFrame(play);
}
const cutFilm = () => { for (const d of reel) d.film.close(); reel.length = 0; };
function rewound() { slow = false; lock(false); $('#undo').disabled = !canUndo; growing = false; say('Drawing'); again(); }
let air = null; // the wind and the currents of this planet
function streams() {
  const q = $('#flow').value, f = air && (q === 'sea' ? air.sea : q ? air.wind[q] : null), dark = $('#style').value === 'atlas'; if (!f) { view.flow(null); legend(); return; }
  const mid = dark ? [0.2, 0.26, 0.3] : [0.86, 0.93, 1], hot = dark ? [0.66, 0.18, 0.08] : [1, 0.5, 0.3], cold = dark ? [0.08, 0.26, 0.6] : [0.35, 0.68, 1];
  const ink = (warm, g) => { const t = Math.max(-1, Math.min(1, warm / 4)), to = t > 0 ? hot : cold, a = Math.abs(t); return [...mid.map((m, i) => m + (to[i] - m) * a), 0.3 + 0.65 * Math.sqrt(g)]; };
  view.flow({ w: air.w, h: air.h, ...f, sea: q === 'sea', top: q === 'sea' ? 0.45 : 11, ink }); legend();
}
let ores = []; const off = new Set(); // resources that are switched off
function finds() {
  const on = $('#goods').getAttribute('aria-pressed') === 'true' && ready; $('#finds').hidden = !on; view.signs(on ? ores.filter((d) => !off.has(d.good)).map((d) => ({ ...d, ...GOODS[d.good] })) : null);
  if (on && !$('#finds').children.length) { $('#finds').append(...GOODS.map((g, i) => { const b = document.createElement('button'), m = document.createElement('b'); b.type = 'button'; b.setAttribute('aria-pressed', 'true'); b.title = 'Double-click to see only this'; m.textContent = g.mark; m.style.cssText = `background:${g.color};color:${g.dark ? '#3a2a1c' : '#fff'}`; b.append(m, g.name); const set = () => { press($('#finds').children, (x) => !off.has([...$('#finds').children].indexOf(x))); finds(); }; b.onclick = () => { if (!off.delete(i)) off.add(i); set(); }; b.ondblclick = () => { const alone = off.size === GOODS.length - 1 && !off.has(i); off.clear(); if (!alone) GOODS.forEach((_, k) => { if (k !== i) off.add(k); }); set(); }; return b; })); }
  legend();
}
const amount = (s) => (s > 0.85 ? 'one of the richest in the world' : s > 0.5 ? 'very large' : s > 0.25 ? 'large' : s > 0.1 ? 'medium' : 'small');
function arrive(d) { view.take(d);  if (d.sky) { air = d.sky; streams(); } if (d.kind === 'planet') { ready = true; sky.heat(d); if (growing) performance.measure('grow', 'grow'); if (growing) { growing = false; lock(false); $('#undo').disabled = !canUndo; if (goal) { view.look(...goal); goal = null; } else view.face(d.face, true); say(''); nations.ready(); prepare(500); } } finds(); changed(); }
let canUndo = false, goal = null; // where the link says to look
const listen = (w) => { w.onmessage = ({ data }) => (w === worker ? told(data) : w === spare?.w && aside(data)); w.onerror = (e) => { if (w !== worker) { spare = null; return; } lock(false); say('This browser is too old for the workshop.'); console.error(e.message); }; };
let now = 0; // the turn the worker has come to: what it says of the world before is late
function told(d) {
  if (d.turn !== undefined) { now = d.turn; return; } if (now !== want && !d.colors) { for (const k of ['look', 'film']) d[k]?.close?.(); return; }
  if (d.film) { reel.push(d); if (!playing) { playing = performance.now(); requestAnimationFrame(play); } return; }
  if (d.tile) { if (growing) performance.measure('made', { start: 'grow', detail: d.times }); if (slow) return; if (d.kind === 'planet') cutFilm(); arrive(d); return; }
  if (d.replayed) { over = true; if (!playing) rewound(); return; }
  if (d.tides) return sky.tides(d.tides);
  if (d.lands) return nations.lands(d); if (d.chart) { view.chart(d.chart).then((b) => { save(b, `nations-${settings.seed}.png`); say(''); }); return; }
  if (d.ores) { ores = d.ores; finds(); return; } if (d.sharp) return view.sharpen(d); if (d.dabbed) return view.dabbed(d);
  if (d.undo !== undefined) { canUndo = d.undo; touched = d.touched; if (!growing) $('#undo').disabled = !canUndo; } if (d.colors) colors = d.colors; if (d.finer && !early) say('Adding detail');
  if (d.rest && !growing) { say(''); changed(); } if (d.whole) { save(d.whole, `world-${settings.seed}.png`); say(''); } if (d.file) writeFile(d.file); if (d.redrawn) note('This world was saved by another browser or an older workshop. Its land comes from a rough copy, so small things and its history may differ.');
  if (d.error) { cutFilm(); slow = false; lock(false); view.free(); say('That didn\'t work. Try other settings.'); console.error(d.error); }
}
if (worker) listen(worker);
let want = 0;
function begin(o, message) { seedNext = 0; clearTimeout(wait); wait = 0; settings = o; sky.begun(o); ready = false; slow = false; air = null; ores = []; view.flow(null); view.signs(null); $('#finds').hidden = true; nations.clear(); cutFilm(); clearTimeout(timer); lock(true); view.clear(); link(); performance.mark('grow'); const style = $('#style').value;
  if (message.do === 'grow' && spare?.key === keyOf(o)) { // grown ahead, or nearly
    const s = spare; spare = { w: worker, key: '', busy: false, news: [] }; worker = s.w; hire(worker); hire(spare.w, true); now = s.here ? s.turn : 0; want = s.turn; worker.postMessage({ do: 'behind', on: false }); worker.postMessage({ do: 'view', chain: [], have: s.tile && s.tile.mark.endsWith(`.${style}`) ? { planet: s.tile.mark } : {}, style });
    say('Nearly there'); for (const d of s.news) told(d); if (s.tile) { if (s.tile.mark.endsWith(`.${style}`)) told(s.tile); else s.tile.look.close(); } return;
  }
  if (spare?.busy) { spare.key = ''; spare.w.postMessage({ do: 'stop' }); } say('The plates drift', 0); want = ++turn; worker.postMessage({ ...message, turn: want }); worker.postMessage({ do: 'view', chain: [], have: {}, style }); }
const link = () => { const [lat, lon, km] = view.where; history.replaceState(null, '', `#${new URLSearchParams([...Object.keys(FIELDS).map((k) => [k, settings[k]]), ...linkSky(settings), ...(ready && km < 9000 ? [['at', `${lat.toFixed(3)},${lon.toFixed(3)},${Math.round(km)}`]] : []), ...(view.globe ? [] : [['view', 'map']]), ...past()])}`); };
const past = () => { const k = nations.keep; return k ? [['past', [k.layer, k.plan.seed, k.plan.years, k.plan.magic, k.plan.strife, k.plan.gods ? 1 : 0, k.plan.folk, k.year ?? '', k.plan.wild, writeActs(k.plan.acts)].join(',')]] : []; }; // a history is as good as its settings, so a link can carry it
const fromLink = (t) => { const [layer, seed, years, magic, strife, gods, folk, year, wild, acts] = (t || '').split(','); return layer ? { layer, year: year ? Number(year) : null, plan: { seed, years, magic, strife, gods, folk, wild: wild || undefined, acts: readActs(acts) } } : null; };
const grow = (o) => begin(o, { do: 'grow', settings: o });

let sent = '';
function changed() { // the view has moved: ask for what it lacks, and once it rests for a picture as sharp as the screen
  scale(); if (!ready || growing) return; const chain = view.needs(), have = Object.fromEntries([...view.tiles.values()].filter((t) => t.mark).map((t) => [t.key, t.mark])), style = $('#style').value, now = JSON.stringify([chain.map((c) => c.key), have, style]);
  if (now !== sent) { sent = now; early = false; worker.postMessage({ do: 'view', chain, have, style }); }
  clearTimeout(timer); clearTimeout(ahead); timer = setTimeout(() => { if (!ready || growing || stroke) return; link(); const c = view.close(); if (c) worker.postMessage({ do: 'sharp', ...c, style }); ahead = setTimeout(grow1, c ? 900 : 350); if (!wait) prepare(); }, 220);
}
let ahead = 0, early = false, mouse = null, touched = false; // while one looks around, the worker already grows the next finer window under the pointer, so that it is there when one zooms in. Not on painted worlds: windows that were never looked at would end up in their files
function grow1() { if (!ready || growing || stroke || brush || touched || down.size || document.hidden) return; const list = view.next(mouse && view.pick(...mouse)), have = Object.fromEntries([...view.tiles.values()].filter((t) => t.mark).map((t) => [t.key, t.mark])); if (!list || have[list.at(-1).key]) return; sent = ''; early = true; worker.postMessage({ do: 'view', chain: list, have, style: $('#style').value }); }
const again = () => { sent = ''; changed(); };

/* ---------- moving about ---------- */

const down = new Map(); let stroke = null, grip = null;
const spot = (ev) => { const b = canvas.getBoundingClientRect(); return [ev.clientX - b.x, ev.clientY - b.y]; };
const reach = () => (Number($('#size').value) / 100) * view.kmPerPixel * Math.min(innerWidth, innerHeight); // the brush's radius in km
function ring(x, y) { const r = $('#ring'); r.hidden = !brush || !ready; if (r.hidden) return; const s = (Number($('#size').value) / 50) * Math.min(innerWidth, innerHeight); Object.assign(r.style, { width: `${s}px`, height: `${s}px`, left: `${x}px`, top: `${y}px` }); }
function touch(x, y) { const c = view.pick(x, y); if (c) worker.postMessage({ do: 'dab', key: stroke.key, kind: brush, r: stroke.r, f: Number($('#force').value), seed: stroke.seed, c, style: $('#style').value }); }
function done() { if (!stroke) return; stroke = null; worker.postMessage({ do: 'lift' }); nations.changed(); again(); }

if (view) {
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button > 2) return; canvas.setPointerCapture(ev.pointerId); const p = spot(ev); down.set(ev.pointerId, p); $('#spot').hidden = true;
    if (down.size > 1) { if (stroke) { done(); worker.postMessage({ do: 'undo' }); } grip = null; return; } // a second finger: it is a zoom after all
    if (brush && ready && ev.button === 0 && !ev.shiftKey) { const c = view.pick(...p), at = c && view.probe(c); if (!at) return; stroke = { x: p[0], y: p[1], key: at.key, r: Math.round(reach() * 100) / 100, seed: Math.floor(Math.random() * 1e6) }; touch(...p); return; }
    grip = ev.button === 2 ? { lean: view.tilt, turn: view.cam.turn, p } : { v: view.pick(...p), from: p };
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = spot(ev); if (ev.pointerType === 'mouse') mouse = p; ring(ev.clientX, ev.clientY); const was = down.get(ev.pointerId); if (!was) { if (!down.size) tell(p); return; }
    if (stroke) { const far = Math.hypot(p[0] - stroke.x, p[1] - stroke.y), step = Math.max(3, (stroke.r / view.kmPerPixel) * 0.3), n = Math.min(24, Math.floor(far / step)); for (let i = 1; i <= n; i++) touch(stroke.x + ((p[0] - stroke.x) * i) / n, stroke.y + ((p[1] - stroke.y) * i) / n); if (n) { stroke.x = p[0]; stroke.y = p[1]; } }
    else if (down.size > 1) { const o = [...down].find(([id]) => id !== ev.pointerId)[1], gap = (a) => Math.hypot(a[0] - o[0], a[1] - o[1]) || 1, turn = Math.atan2(p[1] - o[1], p[0] - o[0]) - Math.atan2(was[1] - o[1], was[0] - o[0]); view.pan((p[0] - was[0]) / 2, (p[1] - was[1]) / 2); view.zoom(gap(was) / gap(p), (p[0] + o[0]) / 2, (p[1] + o[1]) / 2); if (Math.abs(turn) < 1) view.lean(view.tilt, view.cam.turn + turn); }
    else if (grip?.p) { view.lean(grip.lean + (grip.p[1] - p[1]) / 260, grip.turn + (p[0] - grip.p[0]) / 260); $('#tilt').setAttribute('aria-pressed', String(view.tilt > 0.05)); }
    else if (grip?.v && !view.follow(grip.v, ...p)) { view.pan(p[0] - was[0], p[1] - was[1]); } else if (!grip?.v) view.pan(p[0] - was[0], p[1] - was[1]);
    view.ask(); if (!stroke) changed(); down.set(ev.pointerId, p);
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (ev) => { const p = spot(ev), from = grip?.from; const tap = t === 'pointerup' && from && down.size === 1 && Math.hypot(p[0] - from[0], p[1] - from[1]) < (ev.pointerType === 'mouse' ? 4 : 8); if (tap && ev.pointerType !== 'mouse') tell(p); if (tap && nations.on && ready && !brush) { const v = view.pick(...p); if (v && !view.sign(...p)) nations.click(v); } down.delete(ev.pointerId); done(); const rest = [...down.values()][0]; grip = rest ? { v: view.pick(...rest) } : null; });
  canvas.addEventListener('pointerleave', () => { mouse = null; $('#ring').hidden = $('#spot').hidden = true; });
  canvas.addEventListener('wheel', (ev) => { ev.preventDefault(); view.zoom(Math.exp(ev.deltaY * (ev.deltaMode ? 0.05 : 0.0014)), ...spot(ev)); }, { passive: false });
  canvas.addEventListener('dblclick', (ev) => { if (!brush) view.zoom(0.5, ...spot(ev)); });
  canvas.addEventListener('keydown', (ev) => { const go = { ArrowLeft: () => view.pan(70, 0), ArrowRight: () => view.pan(-70, 0), ArrowUp: () => view.pan(0, 70), ArrowDown: () => view.pan(0, -70), '+': () => view.glide(0.7), '=': () => view.glide(0.7), '-': () => view.glide(1.4), 0: () => view.all() }[ev.key]; if (go && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); go(); } });
}

function tell(p) { // what is under the pointer
  const el = $('#spot'), v = ready && !growing && view.pick(...p), q = v && view.probe(v); el.hidden = !q; if (!q) return;
  const d = view.sign(...p), style = $('#style').value; if (d) { el.textContent = `${d.name}, ${amount(d.size)}. ${WHY[d.way]}.`; return; } const who = nations.at(v); if (who) { el.textContent = who; return; }
  if (style === 'soil' && q.soil !== undefined) { const n = q.soil; el.textContent = q.z > 0 ? `${n > 80 ? 'Black, deep soil: the best farmland' : n > 60 ? 'Good farmland' : n > 40 ? 'Fair farmland' : n > 20 ? 'Poor soil, good for grazing' : 'Hardly anything grows for people'}${ROCKS[q.rock] ? `, on ${ROCKS[q.rock].toLowerCase()}` : ''}` : n > 60 ? 'Rich fishing grounds' : n > 30 ? 'Good fishing' : 'Few fish'; return; }
  if (style === 'wood' && q.wood !== undefined && q.z > 0) { const t = TREES[BIOMES[q.bio]]; el.textContent = t && q.wood > 1 ? `${t[0].toUpperCase() + t.slice(1)}, about ${Math.round((q.wood * 4) / 10) * 10} m³ of wood per hectare` : 'No timber'; return; }
  if (style === 'salt' && q.salt && q.z <= 0) { const v = q.salt / 100; el.textContent = `${v < 30 ? 'Brackish water' : v < 34 ? 'Fresher than most seas' : v < 35.5 ? 'Salty as most seas' : 'Very salty sea'}, ${v.toFixed(1)} g of salt in a kg`; return; }
  if (style === 'tides' && q.tide !== undefined && (q.z <= 0 || q.shore)) { const m = (v) => `${(v / 100).toFixed(1)} m`, t = q.tide; el.textContent = `${['Sea', 'Falls dry at low tide', 'Salt marsh, under water at high tide', 'Mangroves, in water at high tide'][q.shore]}, ${t < 200 ? 'small' : t < 400 ? 'medium' : 'large'} tides: ${m(t)} at spring tide, ${m(q.neap)} at neap tide${q.dry > 30 ? `. The strip between high and low water is about ${q.dry < 1000 ? `${Number(q.dry.toPrecision(1))} m` : `${(q.dry / 1000).toFixed(1)} km`} wide` : ''}`; return; }
  el.textContent = q.z > 0 ? `${BIOMES[q.bio] === 'Sea' ? 'New land' : BIOMES[q.bio]}, ${Math.round(q.z).toLocaleString('en-US')} m, ${q.temp} °C, ${q.rain.toLocaleString('en-US')} mm rain${ROCKS[q.rock] ? `, ${ROCKS[q.rock].toLowerCase()}` : ''}` : `Sea, ${Math.round(-q.z).toLocaleString('en-US')} m deep, ${q.temp} °C`;
}
function scale() { if (!view) return; const k = view.kmPerPixel, most = k * 130, ten = 10 ** Math.floor(Math.log10(most)), n = [5, 2, 1].find((q) => q * ten <= most) * ten; $('#scale').style.width = `${n / k}px`; $('#scale span').textContent = `${n.toLocaleString('en-US')} km`; }

/* ---------- what the colors mean ---------- */

const CLIMATES = { A: 'Tropical', B: 'Dry', C: 'Mild', D: 'Snowy', E: 'Polar' };
function legend() {
  const style = $('#style').value, el = $('#legend'), T = view.tiles.get(view.needs().at(-1)?.key) || view.tiles.get('planet'); let rows = [];
  if (colors && T?.used) { if (style === 'biomes') rows = T.used.map((i) => BIOMES[i]).filter((b) => b && b !== 'Sea').map((b) => [colors.biomes[b], b]); if (style === 'climate') rows = T.used.map((i) => KOPPEN[i]).filter(Boolean).sort().map((k) => [colors.climate[k], `${k}, ${CLIMATES[k[0]].toLowerCase()}`]); if (style === 'rock') rows = T.used.filter(Boolean).map((i) => [colors.rock[i], ROCKS[i]]); }
  if (style === 'height') rows = [['#608e60', 'Lowland'], ['#cec484', '600 m'], ['#ba9060', '1,500 m'], ['#907062', '2,800 m'], ['#ffffff', '6,000 m']]; if (style === 'rain') rows = [['#e8d0a0', 'None'], ['#a2be7a', '600 mm a year'], ['#549a8a', '1,200 mm'], ['#286096', '2,200 mm']]; if (style === 'warmth') rows = [['#96b4d6', '−12 °C'], ['#92bca0', '2 °C'], ['#e2ce74', '14 °C'], ['#dc8442', '24 °C'], ['#a42c28', '32 °C']];
  if (style === 'soil') rows = [['#cebca0', 'Barren'], ['#daca82', 'Poor soil'], ['#a8b64a', 'Fair'], ['#5c8e36', 'Good'], ['#2a5c20', 'Best farmland'], ['#0a6078', 'Rich fishing']]; if (style === 'wood') rows = [['#ded0ac', 'No timber'], ['#c4c482', '60 m³ per hectare'], ['#789e52', '140 m³'], ['#3a743a', '240 m³'], ['#103a2c', '500 m³']];
  if (style === 'salt') { const at = (v, a, b) => `${Math.abs(Math.round(v))}° ${v < 0 ? b : a}`; rows = [['#d6e2a8', 'Nearly fresh'], ['#5caabc', '32 g of salt in a kg'], ['#5c5caa', '35 g'], ['#8a4896', '36 g'], ['#ac3468', '38 g'], ...(air?.sinks || []).filter((s) => s.flow >= 1).slice(0, 4).map((s) => ['#203040', `Sinks to the deep at ${at(s.lat, 'N', 'S')}, ${at(s.lon, 'E', 'W')}: ${Math.round(s.flow)} million m³ a second`])]; }
  if (style === 'tides') rows = [['#e8ece8', 'No tide'], ['#8cc2d4', '1 m from low to high'], ['#4e98be', '2 m'], ['#2a5c9e', '4 m'], ['#3e226c', '8 m'], ['#967e62', 'Falls dry'], ['#92a44a', 'Salt marsh'], ['#2e6a3e', 'Mangroves']];
  if (nations.layer) rows = nations.legend();
  if ($('#flow').value === 'sea' && air) rows = [...rows, ['#ff804d', 'Warm current'], ['#59adff', 'Cold current']];
  const f = [$('#finds'), $('#time')].filter((x) => !x.hidden).sort((x, y) => x.getBoundingClientRect().top - y.getBoundingClientRect().top)[0]; el.classList.toggle('up', !!f); if (f) el.style.setProperty('--up', `${innerHeight - f.getBoundingClientRect().top + 8}px`);
  el.hidden = !rows.length || !ready; el.replaceChildren(...rows.map(([c, t]) => { const s = document.createElement('span'), i = document.createElement('i'); i.style.background = c; s.append(i, t); return s; }));
}

/* ---------- files ---------- */

function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function writeFile(d) { save(new Blob([await files.write(d)], { type: 'application/json' }), `world-${d.settings.seed}.json`); }

/* ---------- controls ---------- */

const press = (list, on) => { for (const b of list) b.setAttribute('aria-pressed', String(on(b))); };
if (view) {
  $('#grow').onclick = () => grow(read());
  $('#fresh').onclick = () => { $('#seed').value = seedNext || random(); grow(read()); };
  $('#watch').onclick = () => { if (!ready || growing) return; lock(true); clearTimeout(timer); view.all(); view.clear(); slow = true; over = false; say('The plates drift', 0); worker.postMessage({ do: 'watch' }); };
  $('#weather').onclick = () => { if (!ready) return; lock(true); view.clear(); nations.clear(true); ready = false; clearTimeout(timer); say('Rivers wear the land down', 0); worker.postMessage({ do: 'weather', years: Number($('#age').value) }); sent = ''; worker.postMessage({ do: 'view', chain: [], have: {}, style: $('#style').value }); };
  $('#undo').onclick = () => { if (growing || !canUndo) return; worker.postMessage({ do: 'undo' }); nations.changed(); say('Going back'); again(); };
  for (const id of ['#seed', '#land', '#sky']) $(id).closest('details').addEventListener('change', () => prepare(120)); document.addEventListener('visibilitychange', () => { if (!document.hidden) prepare(); });
  $('#age').oninput = (ev) => { $('#yearsout').textContent = ev.target.value; };
  $('#style').onchange = () => { if (ready) { say('Drawing'); again(); } streams(); };
  $('#flow').onchange = streams;
  $('#goods').onclick = (ev) => { const on = ev.target.getAttribute('aria-pressed') !== 'true'; press([ev.target], () => on); finds(); };
  $('#tall').oninput = (ev) => view.tall(Number(ev.target.value));
  const aside = () => view.shift($('#side').hidden || narrow.matches ? 0 : 288 / innerWidth); aside(); addEventListener('resize', aside); // the middle of what the panel leaves free
  $('#panel').onclick = (ev) => { const s = $('#side'); s.hidden = !s.hidden; ev.target.setAttribute('aria-expanded', String(!s.hidden)); aside(); legend(); };
  $('#mode').onclick = (ev) => { const m = ev.target.dataset.mode; if (!m) return; view.mode(m === 'globe'); press($('#mode').children, (b) => b === ev.target); };
  $('#tilt').onclick = (ev) => { const on = view.tilt < 0.05; if (on) $('#tallbox').open = true; view.lean(on ? 0.95 : 0, on ? view.cam.turn : 0); press([ev.target], () => on); };
  $('#brush').onclick = (ev) => { const b = ev.target.dataset.brush; if (b === undefined) return; brush = b; canvas.classList.toggle('brush', !!b); press($('#brush').children, (x) => x === ev.target); };
  $('.zoom').onclick = (ev) => { const z = ev.target.dataset.zoom; if (z === 'all') view.all(); else if (z) view.glide(z === 'in' ? 0.55 : 1.8); };
  $('#saveview').onclick = async () => { save(await view.shot(), `world-${settings.seed}-view.png`); };
  $('#savepic').onclick = () => { say('Drawing the whole map'); worker.postMessage({ do: 'whole', style: $('#style').value }); };
  $('#savefile').onclick = () => worker.postMessage({ do: 'file', nations: nations.keep });
  $('#savenations').onclick = () => { if (!ready || growing) return; if (!nations.on) { note('Show the nations first.'); return; } say('Drawing the whole map'); worker.postMessage({ do: 'whole', style: $('#style').value, past: true }); };
  $('#open').onchange = async (ev) => {
    const file = ev.target.files[0]; ev.target.value = ''; if (!file || growing) return;
    try { const d = await files.read(await file.text()), o = tame(d.settings); if (growing) return; show(o); nations.later(d.nations); begin(o, { do: 'load', ...d, settings: o }); } catch { say('That isn\'t a world file from this workshop.'); }
  };
  document.addEventListener('keydown', (ev) => { if ((ev.ctrlKey || ev.metaKey) && ev.key === 'z' && !ev.target.matches('input:not([type=range])')) { ev.preventDefault(); $('#undo').click(); } if (ev.target.matches('label.btn') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.querySelector('input').click(); } });
  if (narrow.matches) $('#panel').click();
  { const q = new URLSearchParams(location.hash.slice(1)), at = q.get('at')?.split(',').map(Number); if (at?.length === 3 && at.every(Number.isFinite)) goal = at; if (q.get('view') === 'map') $('[data-mode=map]').click(); }
  if (new URLSearchParams(location.search).has('app')) $('#home').hidden = false; // opened from the app next to it
  view.fit(); nations.later(fromLink(new URLSearchParams(location.hash.slice(1)).get('past'))); const start = fromUrl(); show(start); grow(start);
}
