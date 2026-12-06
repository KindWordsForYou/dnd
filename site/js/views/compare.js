import { store, getCompare, toggleCompare, writeJSON } from '../store.js';
import { esc, meta, wrapTables } from '../util.js';

export function renderCompare(main) {
  const draw = () => {
    const all = getCompare().map((id) => store.byId.get(id)).filter(Boolean);
    main.innerHTML = all.length ? `<div class="actions"><button type="button" class="btn" id="clear">Clear</button></div>
      <div class="compare">${all.map((e) => `<section><div class="detail-head"><h2><a href="#/e/${esc(e.id)}">${esc(e.name)}</a></h2>
        <button class="rm" data-id="${esc(e.id)}" aria-label="Remove from compare">✕</button></div>
        ${meta(e) ? `<div class="metaline">${esc(meta(e))}</div>` : ''}<div class="content">${e.html || ''}</div></section>`).join('')}</div>`
      : '<p class="empty">Nothing to compare. Use "Compare" on up to three entries.</p>';
    main.querySelectorAll('.content').forEach(wrapTables);
  };
  main.onclick = (ev) => {
    const r = ev.target.closest('.rm');
    if (r) toggleCompare(r.dataset.id);
    else if (ev.target.id === 'clear') writeJSON('dnd.compare', []);
    else return;
    draw();
  };
  draw();
  return 'Compare';
}
