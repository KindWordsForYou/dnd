// Something large to look around in: a map or the graph. Drag, wheel, two fingers, the buttons, or arrow keys, + and - .
// el holds a .layer of w × h, which is moved and scaled, and things with --px and --py (places on it) that only move (style.css).
export const zoomButtons = '<div class="zoom"><button type="button" data-zoom="in" aria-label="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="all">All</button></div>';

// cover: it starts by filling el, not all of it in view. loose: its edge can be dragged well into el, away from what floats on top
export function mountStage(el, { w, h, max = 3, full = 0.02, cover = false, loose = 0 }) {
  const v = { x: 0, y: 0, k: 1 };
  let size = [0, 0];
  let mode = cover ? 'cover' : 'fit'; // kept when el changes its size, until someone moves it
  let min = 1;
  const limit = () => Math.max(max, min * 4);
  const hold = (at, long, room, tight = !loose) => (!tight ? Math.min(Math.max(0, room - long) + room * loose, Math.max(Math.min(0, room - long) - room * loose, at)) : long <= room ? (room - long) / 2 : Math.min(0, Math.max(room - long, at)));
  const center = () => { v.x = (el.clientWidth - w * v.k) / 2; v.y = (el.clientHeight - h * v.k) / 2; };
  const apply = () => {
    v.x = hold(v.x, w * v.k, el.clientWidth);
    v.y = hold(v.y, h * v.k, el.clientHeight);
    for (const k of ['x', 'y', 'k']) el.style.setProperty(`--${k}`, v[k]);
  };
  const measure = () => { size = [el.clientWidth, el.clientHeight]; min = Math.min(size[0] / w, size[1] / h) * (1 - full) || 1; };
  const fit = (how = 'fit') => { measure(); mode = how; v.k = how === 'cover' ? Math.max(size[0] / w, size[1] / h) || 1 : min; center(); apply(); };
  let still = 0;
  const glide = () => { el.classList.add('glide'); clearTimeout(still); still = setTimeout(() => el.classList.remove('glide'), 300); };
  const zoom = (by, cx = el.clientWidth / 2, cy = el.clientHeight / 2) => {
    const k = Math.min(limit(), Math.max(min, v.k * by));
    v.x = cx - ((cx - v.x) * k) / v.k;
    v.y = cy - ((cy - v.y) * k) / v.k;
    v.k = k;
    mode = null;
    if (k === min) center();
    apply();
  };
  // Brings a place into the middle, no further out than k
  const show = (px, py, k = v.k) => { mode = null; glide(); v.k = Math.min(limit(), Math.max(min, v.k, k)); v.x = el.clientWidth / 2 - px * v.k; v.y = el.clientHeight / 2 - py * v.k; apply(); };
  const at = (ev) => { const r = el.getBoundingClientRect(); return [ev.clientX - r.left - el.clientLeft, ev.clientY - r.top - el.clientTop]; };
  // The place under the pointer, 0 to 1 each way, or null beside it
  const place = (ev) => { const p = raw(ev); return p.every((n) => n >= 0 && n <= 1) ? p : null; };

  // Where the pointer is, also beside it, and where on the screen a place is
  const raw = (ev) => { const [cx, cy] = at(ev); return [(cx - v.x) / v.k / w, (cy - v.y) / v.k / h]; };
  const screen = (px, py) => [px * v.k + v.x, py * v.k + v.y];
  // Moves a place out from under what floats on top. The part of el that is free: {l, t, r, b}
  const clear = (px, py, { l, t, r, b }) => {
    const [x, y] = screen(px, py);
    const to = (n, a, z) => (z < a ? (a + z) / 2 : Math.min(z, Math.max(a, n)));
    const [dx, dy] = [to(x, l, r) - x, to(y, t, b) - y];
    if (!dx && !dy) return;
    mode = null;
    glide();
    v.x += dx;
    v.y += dy;
    apply();
  };
  // Back to filling el, once nothing floats there any more
  const settle = () => { glide(); v.x = hold(v.x, w * v.k, el.clientWidth, true); v.y = hold(v.y, h * v.k, el.clientHeight, true); apply(); };
  const middle = () => [(el.clientWidth / 2 - v.x) / v.k / w, (el.clientHeight / 2 - v.y) / v.k / h];

  const down = new Map(); // pointer -> where it is
  let moved = false;
  let from = null;
  el.addEventListener('pointerdown', (ev) => {
    if (ev.button || ev.target.closest('.zoom')) return;
    el.classList.remove('glide');
    if (!down.size) { moved = false; from = at(ev); }
    if (ev.held) return; // something on it is being dragged
    down.set(ev.pointerId, at(ev));
  });
  el.addEventListener('pointermove', (ev) => {
    const was = down.get(ev.pointerId);
    if (!was) return;
    if (!ev.buttons) { down.delete(ev.pointerId); return; } // let go outside
    const now = at(ev);
    if (moved) mode = null;
    if (down.size === 1) {
      if (!moved && Math.hypot(now[0] - from[0], now[1] - from[1]) < 6) return; // still a tap
      v.x += now[0] - was[0];
      v.y += now[1] - was[1];
      apply();
    } else {
      const other = [...down].find(([id]) => id !== ev.pointerId)[1];
      const gap = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      v.x += (now[0] - was[0]) / 2;
      v.y += (now[1] - was[1]) / 2;
      zoom(gap(now) / gap(was), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    }
    if (!moved) { moved = true; for (const id of down.keys()) el.setPointerCapture(id); }
    down.set(ev.pointerId, now);
  });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, (ev) => down.delete(ev.pointerId));
  el.addEventListener('click', (ev) => { if (moved) { ev.preventDefault(); ev.stopPropagation(); moved = false; } }, true); // the end of a drag is no click
  el.addEventListener('wheel', (ev) => { ev.preventDefault(); zoom(Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0016)), ...at(ev)); }, { passive: false });
  el.addEventListener('dragstart', (ev) => ev.preventDefault());
  el.addEventListener('scroll', () => { el.scrollTop = 0; el.scrollLeft = 0; }); // the browser would scroll to what gets the focus
  el.addEventListener('focusin', (ev) => { const s = ev.target.style; if (s?.getPropertyValue('--px') && ev.target.matches(':focus-visible')) show(Number(s.getPropertyValue('--px')), Number(s.getPropertyValue('--py'))); });
  el.addEventListener('click', (ev) => { const z = ev.target.closest('[data-zoom]')?.dataset.zoom; if (z === 'all') fit(); else if (z) zoom(z === 'in' ? 1.5 : 1 / 1.5); });
  el.addEventListener('keydown', (ev) => {
    if (ev.target !== el || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const go = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[ev.key];
    if (go) { mode = null; v.x += go[0]; v.y += go[1]; apply(); } else if (ev.key === '+' || ev.key === '=') zoom(1.3); else if (ev.key === '-') zoom(1 / 1.3); else if (ev.key === '0') fit(); else return;
    ev.preventDefault();
  });
  new ResizeObserver(() => {
    if (mode) { fit(mode); return; }
    const [mx, my] = [(size[0] / 2 - v.x) / v.k, (size[1] / 2 - v.y) / v.k]; // what is in the middle stays there
    measure();
    v.k = Math.max(min, v.k);
    v.x = size[0] / 2 - mx * v.k;
    v.y = size[1] / 2 - my * v.k;
    apply();
  }).observe(el);
  fit(mode);
  return { show, clear, settle, place, raw, screen, middle, fit };
}
