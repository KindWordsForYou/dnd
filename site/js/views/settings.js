import { store, getEnabledSources, setSourceEnabled, lsGet, lsSet, lsDel } from '../store.js';
import { esc } from '../util.js';
import { accountsOn, account } from '../sync.js';
import { section, rememberSection, ask, toast } from './charui.js';
import { keptLine } from './account.js';

// Everything the app keeps on this device, except the password key.
const BACKUP_KEYS = ['dnd.chars', 'dnd.lists', 'dnd.favs', 'dnd.recent', 'dnd.compare', 'dnd.combat', 'dnd.sources', 'dnd.journal', 'dnd.brew', 'dnd.encounters'];

function backup() {
  const data = Object.fromEntries(BACKUP_KEYS.map((k) => [k, lsGet(k)]).filter(([, v]) => v != null));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'dnd2024', data })], { type: 'application/json' }));
  a.download = `dnd-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function restore(file) {
  try {
    const o = JSON.parse(await file.text());
    if (o?.app !== 'dnd2024' || typeof o.data !== 'object') throw new Error('not a backup');
    if (!await ask({ title: 'Restore this backup?', text: 'This overwrites the characters, journal, homebrew, encounters, lists, favorites and settings on this device.', ok: 'Restore', danger: true })) return;
    for (const k of BACKUP_KEYS) {
      if (typeof o.data[k] === 'string') { JSON.parse(o.data[k]); lsSet(k, o.data[k]); }
    }
    location.reload();
  } catch {
    toast('That\'s not a backup file from this app.');
  }
}

export function renderSettings(main) {
  const groups = [['official', 'Official sources', store.sources.filter((s) => s.official)], ['other', 'Other sources', store.sources.filter((s) => !s.official)]];
  const tally = (list) => { const on = getEnabledSources(); return `${list.filter((s) => on.has(s.name)).length} of ${list.length} on`; };
  const on = getEnabledSources();
  const boxes = (list) => list.map((s) => `<label><input type="checkbox" data-s="${esc(s.name)}"${on.has(s.name) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('') || '<p class="empty">None.</p>';
  main.innerHTML = `<div class="char set">${groups.map(([k, title, list]) => section(`set/${k}`, title, tally(list), boxes(list), false)).join('')}
    ${accountsOn() ? section('set/account', 'Account', account()?.name || 'Not signed in', keptLine(), false) : ''}
    ${section('set/data', 'Backup', '', `<p class="dim">Saves your characters, journal, homebrew, encounters, lists, favorites and settings to a file.</p>
      <div class="actions"><button class="btn" id="backup" type="button">Back up</button>
      <label class="btn file">Restore<input type="file" id="restore" accept=".json,application/json" hidden></label></div>`, false)}
    ${section('set/access', 'Lock', '', '<p class="dim">Asks for the group password again. Your characters stay.</p><div class="actions"><button class="btn" id="lock" type="button">Lock this device</button></div>', false)}</div>`;
  const box = main.querySelector('.set');
  box.addEventListener('click', rememberSection);
  box.addEventListener('change', (ev) => {
    if (ev.target.dataset.s) {
      setSourceEnabled(ev.target.dataset.s, ev.target.checked);
      for (const [k, , list] of groups) box.querySelector(`[data-sec="set/${k}"] summary .dim`).textContent = tally(list);
    }
    if (ev.target.id === 'restore' && ev.target.files[0]) restore(ev.target.files[0]);
  });
  main.querySelector('#backup').addEventListener('click', backup);
  main.querySelector('#lock').addEventListener('click', () => { lsDel('dnd.key'); location.hash = '#/'; location.reload(); });
  return 'Settings';
}
