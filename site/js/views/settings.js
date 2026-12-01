import { store, getEnabledSources, setSourceEnabled, lsDel } from '../store.js';
import { esc } from '../util.js';

export function renderSettings(main) {
  const on = getEnabledSources();
  const group = (title, list) => `<h3>${title}</h3>` + (list.map((s) =>
    `<label><input type="checkbox" data-s="${esc(s.name)}"${on.has(s.name) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('') || '<p class="empty">None.</p>');
  main.innerHTML = `<div class="set"><h2>Sources</h2>${group('Official', store.sources.filter((s) => s.official))}
    ${group('Other', store.sources.filter((s) => !s.official))}
    <h2>Access</h2><button class="btn" id="lock" type="button">Lock (forget password)</button></div>`;
  main.querySelector('.set').addEventListener('change', (ev) => {
    if (ev.target.dataset.s) setSourceEnabled(ev.target.dataset.s, ev.target.checked);
  });
  main.querySelector('#lock').addEventListener('click', () => { lsDel('dnd.key'); location.hash = '#/'; location.reload(); });
  return 'Settings';
}
