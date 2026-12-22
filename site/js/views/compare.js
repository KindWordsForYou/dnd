import { store, getCompare, toggleCompare, writeJSON } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';
import { icon } from './charui.js';

export function renderCompare(main) {
  const draw = () => {
    const all = getCompare().map((id) => store.byId.get(id)).filter(Boolean);
    main.innerHTML = all.length ? `<div class="actions"><button type="button" class="btn" id="clear">Clear</button></div>
      <div class="compare">${all.map((e) => `<section><div class="detail-head"><h2><a href="#/e/${esc(e.id)}">${esc(e.name)}</a></h2>
        <button class="rm" data-id="${esc(e.id)}" aria-label="Remove ${esc(e.name)} from compare">${icon('x')}</button></div>
        ${meta(e) ? `<div class="metaline">${esc(meta(e))}</div>` : ''}<div class="content t-${e.type}">${e.html || ''}</div></section>`).join('')}</div>`
      : '<p class="empty">Nothing to compare yet. Open a spell, item, monster or other entry and press "Compare". Up to three fit side by side.</p>';
    main.querySelectorAll('.content').forEach(wrapTables);
  };
  main.onclick = (ev) => {
    const r = ev.target.closest('.rm');
    if (r) toggleCompare(r.dataset.id);
    else if (ev.target.closest('#clear')) writeJSON('dnd.compare', []);
    else return;
    draw();
  };
  draw();
  return 'Compare';
}
