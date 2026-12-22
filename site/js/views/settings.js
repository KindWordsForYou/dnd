import { store, getEnabledSources, setSourceEnabled, lsGet, lsSet, lsDel } from '../store.js';
import { esc } from '../util.js';
import { accountsOn } from '../sync.js';
import { keptLine } from './account.js';

// Everything the app keeps on this device, except the password key.
const BACKUP_KEYS = ['dnd.chars', 'dnd.lists', 'dnd.favs', 'dnd.recent', 'dnd.compare', 'dnd.combat', 'dnd.sources'];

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
    if (!confirm('Replace characters, lists, favorites and settings on this device with the backup?')) return;
    for (const k of BACKUP_KEYS) {
      if (typeof o.data[k] === 'string') { JSON.parse(o.data[k]); lsSet(k, o.data[k]); }
    }
    location.reload();
  } catch {
    alert('That file is not a backup from this app.');
  }
}

export function renderSettings(main) {
  const on = getEnabledSources();
  const group = (title, list) => `<h3>${title}</h3>` + (list.map((s) =>
    `<label><input type="checkbox" data-s="${esc(s.name)}"${on.has(s.name) ? ' checked' : ''}> ${esc(s.name)}</label>`).join('') || '<p class="empty">None.</p>');
  main.innerHTML = `<div class="set"><h2>Sources</h2>${group('Official', store.sources.filter((s) => s.official))}
    ${group('Other', store.sources.filter((s) => !s.official))}
    ${accountsOn() ? `<h2>Account</h2>${keptLine()}` : ''}
    <h2>Your data</h2><p class="dim">A backup file holds the characters, lists, favorites and settings on this device.</p>
    <div class="actions"><button class="btn" id="backup" type="button">Back up</button>
    <label class="btn file">Restore<input type="file" id="restore" accept=".json,application/json" hidden></label></div>
    <h2>Access</h2><button class="btn" id="lock" type="button">Lock (forget password)</button></div>`;
  main.querySelector('.set').addEventListener('change', (ev) => {
    if (ev.target.dataset.s) setSourceEnabled(ev.target.dataset.s, ev.target.checked);
    if (ev.target.id === 'restore' && ev.target.files[0]) restore(ev.target.files[0]);
  });
  main.querySelector('#backup').addEventListener('click', backup);
  main.querySelector('#lock').addEventListener('click', () => { lsDel('dnd.key'); location.hash = '#/'; location.reload(); });
  return 'Settings';
}
