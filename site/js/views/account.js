import { esc } from '../util.js';
import { account, accountsOn, status, sync, signIn, signOut, changePassword, deleteAccount } from '../sync.js';
import { ask, toast } from './charui.js';

const ERRORS = {
  offline: 'Can\'t reach the server. Check your connection and try again.',
  password: 'Wrong name or password.',
  locked: 'Too many wrong passwords. Try again in 15 minutes.',
  taken: 'That name is already taken.',
  name: 'Names need 2 to 30 characters.',
  group: 'The group password has changed. Lock the app in Settings, unlock it with the new one, then sign in.',
  full: 'The server is full.',
  big: 'One character or journal entry is too big to save. Try shortening its text.',
  storage: 'This browser is out of storage space.',
  session: 'You\'ve been signed out. Sign in again to keep syncing.',
};
const errorText = (code) => ERRORS[code] || 'Something went wrong on the server. Try again in a few minutes.';

const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
// One line on where characters are kept
export function whereKept() {
  if (!accountsOn()) return 'Saved on this device only. Export a character to back it up.';
  const acc = account();
  if (!acc) return 'Saved on this device only. <a href="#/account">Sign in</a> to sync.';
  const s = { busy: status.at ? '' : 'Saving…', offline: 'Offline. Changes will sync once you\'re back online.', expired: `${errorText('session')} <a href="#/account">Sign in</a>`, error: esc(errorText(status.error)) }[status.state]
    || (status.at ? `Synced at ${time(status.at)}.` : 'Synced.');
  return `<a href="#/account">${esc(acc.name)}</a>: ${s}`;
}
export const keptLine = () => `<p class="hint" data-kept>${whereKept()}</p>`;
window.addEventListener('dnd-sync-status', () => document.querySelectorAll('[data-kept]').forEach((el) => { el.innerHTML = whereKept(); }));

// Also used by an invitation (join.js)
export const accountForm = ({ create, name = '', text, go = create ? 'Create account' : 'Sign in', title = '' }) => `<form class="account">${title}<p>${text}</p>
  <label class="field">Name<input name="username" autocomplete="username" maxlength="30" required value="${esc(name)}"></label>
  <label class="field">Password<input name="password" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" minlength="${create ? 8 : 1}" maxlength="80" required></label>
  ${create ? '<p class="hint">At least 8 characters. There\'s no email reset, so if you forget it, ask whoever runs this site.</p>' : ''}
  <p class="warn" role="alert"></p>
  <div class="actions"><button type="submit" class="btn primary">${go}</button><button type="button" class="btn" data-a="mode">${create ? 'I have an account' : 'Create account'}</button></div></form>`;
// True when signed in; otherwise the form says why not
export async function sendAccountForm(form, create) {
  const f = form.elements;
  const alert = form.querySelector('[role=alert]');
  const go = form.querySelector('[type=submit]');
  const label = go.textContent;
  go.disabled = true;
  go.textContent = create ? 'Creating…' : 'Signing in…';
  alert.textContent = '';
  try {
    await signIn(f.username.value, f.password.value, create);
    return true;
  } catch (e) {
    alert.textContent = errorText(e.message);
    go.disabled = false;
    go.textContent = label;
    f.password.select();
    return false;
  }
}

export function renderAccount(main) {
  let create = false;
  const draw = () => {
    if (!accountsOn()) { main.innerHTML = '<div class="set"><h2>Account</h2><p>Accounts aren\'t set up on this site yet.</p></div>'; return; }
    const acc = account();
    if (acc && status.state !== 'expired') {
      main.innerHTML = `<div class="set"><h2>${esc(acc.name)}</h2>${keptLine()}
        <p>Your characters, journal, homebrew, encounters, lists and favorites sync to every device you sign in on.</p>
        <div class="actions"><button type="button" class="btn" data-a="sync">Sync now</button><button type="button" class="btn" data-a="out">Sign out</button></div>
        <h2>Manage account</h2><div class="actions"><button type="button" class="btn" data-a="pw">Change password</button><button type="button" class="btn" data-a="del">Delete account</button></div></div>`;
      return;
    }
    main.innerHTML = accountForm({ create, name: acc?.name || '', title: `<h2>${create ? 'Create account' : 'Sign in'}</h2>`,
      text: create ? 'Syncs your characters, journal, homebrew, encounters, lists and favorites between devices, including what\'s already on this one.' : acc ? esc(errorText('session')) : 'Sync your characters, journal, homebrew, encounters, lists and favorites between devices, and play in a party.' });
  };
  main.onsubmit = async (ev) => {
    ev.preventDefault();
    if (await sendAccountForm(ev.target, create) && location.hash === '#/account') draw();
  };
  main.onclick = async (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'mode') { create = !create; draw(); main.querySelector('input').focus(); }
    if (a === 'sync') sync();
    if (a === 'out') {
      if (!await ask({ title: 'Sign out?', text: 'Your characters stay in your account but are removed from this device.', ok: 'Sign out' })) return;
      const safe = await signOut();
      toast(safe ? 'Signed out.' : 'Signed out. Some changes didn\'t sync, so your characters are still on this device.');
      draw();
    }
    if (a === 'pw') {
      const got = await ask({ title: 'Change password', text: 'You\'ll need to sign in again on your other devices.', ok: 'Change password',
        fields: [{ name: 'old', label: 'Current password', type: 'password' }, { name: 'next', label: 'New password, at least 8 characters', type: 'password' }] });
      if (!got) return;
      if ((got.next || '').length < 8) { toast('The new password needs at least 8 characters.'); return; }
      try { await changePassword(got.old, got.next); toast('Password changed.'); } catch (e) { toast(esc(e.message === 'password' ? 'Wrong current password.' : errorText(e.message))); }
    }
    if (a === 'del') {
      const got = await ask({ title: 'Delete your account?', text: 'This deletes your account and everything saved in it. Characters on this device stay. You can\'t undo this.', ok: 'Delete account', danger: true, fields: [{ name: 'pw', label: 'Password', type: 'password' }] });
      if (!got) return;
      try { await deleteAccount(got.pw); toast('Account deleted.'); draw(); } catch (e) { toast(esc(e.message === 'password' ? 'Wrong password.' : errorText(e.message))); }
    }
  };
  draw();
  return 'Account';
}
