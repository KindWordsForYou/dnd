import { esc } from '../util.js';
import { portrait, setPortrait, removePortrait, faceHtml } from '../portraits.js';
import { toast } from './charui.js';

const ERRORS = { image: 'This browser can\'t open that file. Try a JPEG or PNG.', bigpic: 'That picture is too big, even after shrinking it. Try another one.' };

// The portrait on a sheet: a button that opens the dialog below, on whatever page it is
export const faceButton = (ch) => `<button type="button" class="face" data-portrait="${esc(ch.id)}" aria-label="Portrait of ${esc(ch.name)}: ${portrait(ch.id)?.data ? 'change' : 'add a picture'}">${faceHtml(ch.id)}</button>`;

function portraitDialog(id, name) {
  const dlg = document.createElement('dialog');
  dlg.className = 'ask portrait';
  dlg.setAttribute('aria-labelledby', 'portrait-title');
  const draw = () => {
    const has = !!portrait(id)?.data;
    dlg.innerHTML = `<h3 id="portrait-title">${esc(name)}</h3><div class="face">${faceHtml(id)}</div>
      <p class="hint">The picture is cropped to an upright shape. Everyone in your party sees it once you share this character.</p>
      <div class="actions"><label class="btn primary file" tabindex="0">${has ? 'Choose another' : 'Choose a picture'}<input type="file" accept="image/*" hidden></label>
        ${has ? '<button type="button" class="btn" data-x="remove">Remove</button>' : ''}<button type="button" class="btn" data-x="close">Close</button></div>`;
  };
  const refresh = () => {
    draw();
    document.querySelectorAll(`[data-portrait="${CSS.escape(id)}"]`).forEach((el) => { el.innerHTML = faceHtml(id); });
  };
  const close = () => dlg.close();
  dlg.addEventListener('click', (ev) => {
    const x = ev.target.closest('[data-x]')?.dataset.x;
    if (x === 'remove') { removePortrait(id); refresh(); dlg.querySelector('.file').focus(); }
    if (x === 'close' || ev.target === dlg) close();
  });
  dlg.addEventListener('keydown', (ev) => { if (ev.target.matches('.file') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.querySelector('input').click(); } });
  dlg.addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    dlg.setAttribute('aria-busy', 'true');
    try { await setPortrait(id, file); refresh(); } catch (e) { toast(ERRORS[e.message] || 'That didn\'t work. Try another picture.'); }
    dlg.removeAttribute('aria-busy');
  });
  dlg.addEventListener('close', () => { window.removeEventListener('hashchange', close); setTimeout(() => dlg.remove(), 200); });
  window.addEventListener('hashchange', close);
  draw();
  document.body.append(dlg);
  dlg.showModal();
}

export function startPortraitDialog() {
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-portrait]');
    if (b) portraitDialog(b.dataset.portrait, b.dataset.name || document.querySelector('.charhead h2')?.textContent || 'Portrait');
  });
  window.addEventListener('dnd-portrait-error', (ev) => toast(ev.detail === 'imagesfull' ? 'The party has no room for more pictures, so your portrait stays on your devices.' : 'Your portrait couldn\'t be shared with the party.'));
}
