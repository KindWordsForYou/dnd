import { esc } from '../util.js';
import { graph, spread } from '../relations.js';
import { PAGE_GROUPS } from '../party.js';
import { mountStage, zoomButtons } from './stage.js';
import { worldNav, watch } from './world.js';
import { icon } from './charui.js';

// Every page as a dot, with lines for relations and thinner ones for mentions. Drawn from what the pages say.

const off = new Set(); // sections left out, while the app stays open

export function renderGraph(main) {
  let open = null; // the chosen page
  let stage = null;
  const seen = () => {
    const g = graph();
    const nodes = g.nodes.filter((e) => !off.has(e.group));
    const ids = new Set(nodes.map((e) => e.id));
    return { nodes, edges: g.edges.filter((e) => ids.has(e.a) && ids.has(e.b)), groups: PAGE_GROUPS.filter((p) => g.nodes.some((e) => e.group === p)) };
  };
  const key = () => { const g = seen(); return JSON.stringify([g.nodes.map((e) => [e.id, e.name, !!e.hidden]), g.edges, g.groups]); };

  const draw = () => {
    const { nodes, edges, groups } = seen();
    const at = spread(nodes.map((e) => e.id), edges);
    const xs = [...at.values()].map((p) => p[0]);
    const ys = [...at.values()].map((p) => p[1]);
    const [left, top] = [Math.min(0, ...xs) - 110, Math.min(0, ...ys) - 60];
    const [w, h] = [Math.max(0, ...xs) + 110 - left, Math.max(0, ...ys) + 60 - top];
    const p = (id) => { const [x, y] = at.get(id); return [Math.round(x - left), Math.round(y - top)]; };
    if (!nodes.some((e) => e.id === open)) open = null;
    main.innerHTML = `${worldNav('graph')}<div class="world mapview">${groups.length ? `<div class="checks groups" role="group" aria-label="Sections">${groups.map((g) => `<button type="button" class="chip g-${g}" data-group="${g}" aria-pressed="${!off.has(g)}"><i></i>${g}</button>`).join('')}</div>` : ''}
      ${nodes.length ? `<div class="mapbox"><div class="stage graph" tabindex="0" role="group" aria-label="Connections. Arrow keys move it, plus and minus zoom."><div class="layer" style="width:${w}px;height:${h}px"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${edges.map((e) => { const [x1, y1] = p(e.a); const [x2, y2] = p(e.b); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${e.kind ? '' : 'soft'}${e.dm ? ' dm' : ''}" data-a="${esc(e.a)}" data-b="${esc(e.b)}"/>`; }).join('')}</svg></div>
        <div class="pins">${nodes.map((e) => { const [x, y] = p(e.id); return `<button type="button" class="pin node g-${e.group}${e.hidden ? ' dm' : ''}" data-node="${esc(e.id)}" style="--px:${x};--py:${y}"><i></i><span>${esc(e.name)}</span></button>`; }).join('')}</div>${zoomButtons}</div><div class="card" hidden></div></div>
      <p class="hint">Tap a page to see what it is connected with. Thin lines are mentions.</p>` : '<p class="empty">Nothing to connect yet. Pages appear here with their relations and the pages they mention.</p>'}</div>`;
    const root = main.querySelector('.mapview');
    watch(root, key, draw);
    const el = root.querySelector('.stage');
    if (!el) return;
    stage = mountStage(el, { w, h, max: 1.6 });
    const card = root.querySelector('.card');
    const choose = (id) => {
      open = id;
      const mine = edges.filter((e) => e.a === id || e.b === id);
      const near = new Set([id, ...mine.flatMap((e) => [e.a, e.b])]);
      el.classList.toggle('chosen', !!id);
      el.querySelectorAll('[data-node]').forEach((n) => { n.classList.toggle('near', near.has(n.dataset.node)); n.setAttribute('aria-pressed', String(n.dataset.node === id)); });
      el.querySelectorAll('line').forEach((l) => l.classList.toggle('near', l.dataset.a === id || l.dataset.b === id));
      card.hidden = !id;
      if (!id) return;
      const name = (x) => nodes.find((e) => e.id === x).name;
      const say = (e) => (!e.kind ? (e.a === id ? `mentions ${name(e.b)}` : `mentioned by ${name(e.a)}`) : e.a === id ? `${e.kind} ${name(e.b)}` : `${name(e.a)} ${e.kind} this`);
      const me = nodes.find((e) => e.id === id);
      card.innerHTML = `<button type="button" class="rm" data-close aria-label="Close">${icon('x')}</button><h3>${esc(me.name)}</h3><p class="dim">${esc(me.group)}${me.hidden ? ', hidden from players' : ''}</p>
        ${mine.length ? `<ul>${mine.map((e) => `<li><button type="button" class="linkbtn" data-to="${esc(e.a === id ? e.b : e.a)}">${esc(say(e))}</button>${e.dm ? ' <span class="tag only">Only you</span>' : ''}</li>`).join('')}</ul>` : '<p>Not connected with anything yet.</p>'}
        <div class="actions"><a class="btn primary" href="#/e/${esc(id)}">Open the page</a></div>`;
    };
    el.addEventListener('click', (ev) => { if (ev.target.closest('.zoom')) return; const id = ev.target.closest('[data-node]')?.dataset.node; choose(id && id !== open ? id : null); });
    card.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-close]')) choose(null);
      const to = ev.target.closest('[data-to]')?.dataset.to;
      if (to) { choose(to); stage.show(...p(to)); }
    });
    if (open) choose(open);
  };
  main.onclick = (ev) => {
    const g = ev.target.closest('[data-group]')?.dataset.group;
    if (!g) return;
    if (!off.delete(g)) off.add(g);
    draw();
    main.querySelector(`[data-group="${g}"]`)?.focus({ preventScroll: true });
  };
  draw();
  return 'Connections';
}
