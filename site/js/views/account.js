import { esc } from '../util.js';
import { account, accountsOn, status, sync, signIn, signOut, changePassword, deleteAccount } from '../sync.js';
import { ask, toast } from './charui.js';

const ERRORS = {
  offline: 'The account server can\'t be reached. Check your connection and try again.',
  password: 'That name and password don\'t match an account.',
  locked: 'Too many wrong passwords. Wait 15 minutes, then try again.',
  taken: 'That name is taken. Sign in instead, or pick another name.',
  name: 'Use a name of 2 to 30 characters.',
  group: 'This device\'s group password is out of date. Lock the app under Settings, unlock it again, then sign in.',
  full: 'There is no room for more on the account server.',
  big: 'One character is too large to save to your account. Shorten its notes.',
  storage: 'This browser has no storage left for your characters.',
  session: 'You were signed out. Sign in again to keep saving to your account.',
};
const errorText = (code) => ERRORS[code] || 'The account server had a problem. Try again in a few minutes.';

const time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
// One line on where characters are kept
export function whereKept() {
  if (!accountsOn()) return 'Characters are kept on this device only. Export one to keep a copy or move it.';
  const acc = account();
  if (!acc) return 'Characters are kept on this device only. <a href="#/account">Sign in</a> to have them on all your devices.';
  const s = { busy: status.at ? '' : 'Saving…', offline: 'Offline. Changes are saved to your account when you are back online.', expired: `${errorText('session')} <a href="#/account">Sign in</a>`, error: esc(errorText(status.error)) }[status.state]
    || (status.at ? `Saved to your account at ${time(status.at)}.` : 'Saved to your account.');
  return `<a href="#/account">${esc(acc.name)}</a>: ${s}`;
}
export const keptLine = () => `<p class="hint" data-kept>${whereKept()}</p>`;
window.addEventListener('dnd-sync-status', () => document.querySelectorAll('[data-kept]').forEach((el) => { el.innerHTML = whereKept(); }));

export function renderAccount(main) {
  let create = false;
  let err = '';
  const draw = () => {
    if (!accountsOn()) { main.innerHTML = '<div class="set"><h2>Account</h2><p>Accounts are not set up for this site yet.</p></div>'; return; }
    const acc = account();
    if (acc && status.state !== 'expired') {
      main.innerHTML = `<div class="set"><h2>${esc(acc.name)}</h2>${keptLine()}
        <p>Your characters, lists and favorites are on every device where you sign in.</p>
        <div class="actions"><button type="button" class="btn" data-a="sync">Sync now</button><button type="button" class="btn" data-a="out">Sign out</button></div>
        <h2>Manage account</h2><div class="actions"><button type="button" class="btn" data-a="pw">Change password</button><button type="button" class="btn" data-a="del">Delete account</button></div></div>`;
      return;
    }
    main.innerHTML = `<form class="account"><h2>${create ? 'Create account' : 'Sign in'}</h2>
      <p>${create ? 'With an account your characters, lists and favorites are on all your devices. What is on this device is added to it.' : acc ? esc(errorText('session')) : 'Your characters, lists and favorites, on all your devices.'}</p>
      <label class="field">Name<input name="username" autocomplete="username" maxlength="30" required value="${esc(acc?.name || '')}"></label>
      <label class="field">Password<input name="password" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" minlength="${create ? 8 : 1}" maxlength="80" required></label>
      ${create ? '<p class="hint">At least 8 characters. There is no email reset: if you forget it, ask the person who runs this site.</p>' : ''}
      <p class="warn" role="alert">${esc(err)}</p>
      <div class="actions"><button type="submit" class="btn primary">${create ? 'Create account' : 'Sign in'}</button><button type="button" class="btn" data-a="mode">${create ? 'I have an account' : 'Create account'}</button></div></form>`;
  };
  main.onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target.elements;
    const alert = main.querySelector('[role=alert]');
    const go = main.querySelector('[type=submit]');
    const label = go.textContent;
    go.disabled = true;
    go.textContent = create ? 'Creating…' : 'Signing in…';
    alert.textContent = '';
    try {
      await signIn(f.username.value, f.password.value, create);
      if (location.hash === '#/account') draw();
    } catch (e) {
      alert.textContent = errorText(e.message);
      go.disabled = false;
      go.textContent = label;
      f.password.select();
    }
  };
  main.onclick = async (ev) => {
    const a = ev.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'mode') { create = !create; err = ''; draw(); main.querySelector('input').focus(); }
    if (a === 'sync') sync();
    if (a === 'out') {
      if (!await ask({ title: 'Sign out?', text: 'Your characters stay in your account and are removed from this device.', ok: 'Sign out' })) return;
      const safe = await signOut();
      toast(safe ? 'Signed out.' : 'Signed out. Some changes could not be saved to your account, so your characters stay on this device.');
      draw();
    }
    if (a === 'pw') {
      const got = await ask({ title: 'Change password', text: 'Your other devices will have to sign in again.', ok: 'Change password',
        fields: [{ name: 'old', label: 'Current password', type: 'password' }, { name: 'next', label: 'New password, at least 8 characters', type: 'password' }] });
      if (!got) return;
      if ((got.next || '').length < 8) { toast('The new password needs at least 8 characters. Nothing was changed.'); return; }
      try { await changePassword(got.old, got.next); toast('Password changed.'); } catch (e) { toast(esc(e.message === 'password' ? 'The current password is wrong. Nothing was changed.' : errorText(e.message))); }
    }
    if (a === 'del') {
      const got = await ask({ title: 'Delete your account?', text: 'Your account and everything saved in it are deleted. Characters on this device stay here. This cannot be undone.', ok: 'Delete account', danger: true, fields: [{ name: 'pw', label: 'Password', type: 'password' }] });
      if (!got) return;
      try { await deleteAccount(got.pw); toast('Account deleted.'); draw(); } catch (e) { toast(esc(e.message === 'password' ? 'That password is wrong. The account was not deleted.' : errorText(e.message))); }
    }
  };
  draw();
  return 'Account';
}
