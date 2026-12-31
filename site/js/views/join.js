import { esc, swapTo } from '../util.js';
import { accountsOn, account, status, invitation } from '../sync.js';
import { party, isDM, joinParty, isShared, shareChar } from '../party.js';
import { sendPortraits, faceHtml } from '../portraits.js';
import { getChars, normalize } from '../character.js';
import { LETTER } from '../art.js';
import { accountForm, sendAccountForm } from './account.js';
import { newCharacter } from './chars.js';
import { errorText } from './party.js';
import { toast, byName } from './charui.js';

// An invitation: a link with the party's code that opens as a letter. Break the seal, sign in, choose a character.

export const inviteUrl = (code) => `${location.href.split('#')[0]}#/join/${code}`;
// Hands the link to whatever the device shares with, or copies it
export async function shareInvite() {
  const p = party();
  const url = inviteUrl(p.code);
  if (navigator.share) {
    try { await navigator.share({ title: `Join ${p.name}`, url }); return; } catch (e) { if (e.name === 'AbortError') return; /* unsupported: copy it instead */ }
  }
  try { await navigator.clipboard.writeText(url); toast('Invitation link copied. New players also need the group password.'); } catch { prompt('Copy this link:', url); }
}
export const isInvite = () => /^#\/join\/./.test(location.hash);

const letter = (cls, inner) => `<div class="invite ${cls}">${inner}</div>`;

export function renderJoin(main, code) {
  if (!accountsOn()) { main.innerHTML = '<p class="empty">Parties need accounts, and those aren\'t set up on this site yet.</p>'; return 'Invitation'; }
  const here = location.hash;
  const still = () => location.hash === here; // the page may be left while the server answers
  let who = null; // {name, dm}
  let error = '';
  let create = true;
  let step = 'sealed';
  const asking = invitation(code || '').then((r) => { who = r; }, (e) => { error = e.message; }).then(() => { if (still() && step === 'sealed') draw(); });

  const signedIn = () => account() && status.state !== 'expired';
  const views = {
    sealed: () => letter('', `<div class="letter">${LETTER}</div><p role="status">${who ? `A letter for you, from ${esc(who.name)}.` : error ? trouble() : 'A letter for you.'}</p>
      ${error ? '<div class="actions"><button type="button" class="btn" data-a="retry">Try again</button></div>' : '<button type="button" class="btn primary" data-a="break">Break the seal</button>'}`),
    open: () => letter('sheet', `<h2>${esc(who.name)}</h2><p><b>${esc(who.dm)}</b> runs this campaign and would like you to play in it.</p>
      ${party()?.code === code ? `<p>${isDM() ? 'This is what your players see.' : 'You\'re already in this party.'}</p><a class="btn primary" href="#/campaign">Open the campaign page</a>`
    : signedIn() ? `<p class="warn" role="alert"></p><button type="button" class="btn primary" data-a="join">Join as ${esc(account().name)}</button>`
      : accountForm({ create, name: account()?.name || '', text: create ? 'Choose a name and a password. Your characters will then be on all your devices.' : 'Sign in to join.', go: goText() })}`),
    choose: () => {
      const own = Object.values(getChars()).map(normalize).filter((c) => c.levels.length && !isShared(c.id)).sort(byName);
      return letter('sheet', `<h2>Who will you play?</h2><p>${own.length ? 'The others see this character\'s Hit Points, Armor Class and conditions. You can switch characters later.' : 'You have no characters yet. Make one now, or have a look around first.'}</p>
        ${own.length ? `<div class="party">${own.map((c) => `<button type="button" class="hero-card" data-pick="${esc(c.id)}"><span class="face">${faceHtml(c.id)}</span><span class="who"><b>${esc(c.name)}</b></span></button>`).join('')}</div>` : ''}
        <div class="actions"><button type="button" class="btn${own.length ? '' : ' primary'}" data-a="new">New character</button><a class="btn" href="#/campaign" data-a="later">Later</a></div>
        <p class="hint">Share a new character from the campaign page once it has a level.</p>`);
    },
  };
  const goText = () => (create ? 'Create account and join' : 'Sign in and join');
  const trouble = () => (error === 'code' ? 'This invitation no longer works. Ask your DM for a new one.' : error === 'group' ? 'The group password has changed. Lock the app in Settings and unlock it with the new one.' : errorText(error));
  const draw = () => { main.innerHTML = views[step](); };
  const go = (next) => { step = next; draw(); main.querySelector('h2').tabIndex = -1; main.querySelector('h2').focus(); };

  const join = async () => {
    await joinParty(code);
    if (still()) { if (isDM()) swapTo('#/campaign'); else go('choose'); }
  };
  main.onclick = async (ev) => {
    const t = ev.target.closest('[data-a], [data-pick]');
    const a = t?.dataset.a;
    if (!t) return;
    if (t.dataset.pick) {
      shareChar(t.dataset.pick, true);
      sendPortraits();
      swapTo('#/campaign');
      toast(`Welcome to <b>${esc(party().name)}</b>.`);
    }
    if (a === 'retry') swapTo(here);
    if (a === 'break') {
      t.disabled = true;
      const moves = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      main.querySelector('.letter').classList.add('broken');
      await Promise.all([asking, moves && new Promise((r) => { setTimeout(r, 650); })]);
      if (!still() || step !== 'sealed') return;
      if (who) go('open'); else draw();
    }
    if (a === 'mode') { create = !create; const name = main.querySelector('[name=username]').value; draw(); const box = main.querySelector('[name=username]'); box.value = name; box.focus(); }
    if (a === 'join') {
      t.disabled = true;
      try { await join(); } catch (e) { if (still()) { main.querySelector('[role=alert]').innerHTML = errorText(e.message); t.disabled = false; } }
    }
    if (a === 'new') { history.replaceState(history.state, '', '#/campaign'); newCharacter(); } // Back leads to the campaign, not into the letter
    if (a === 'later') { ev.preventDefault(); swapTo('#/campaign'); }
  };
  main.onsubmit = async (ev) => {
    ev.preventDefault();
    if (!await sendAccountForm(ev.target, create) || !still()) return;
    // signed in: a failure from here on is about the party
    try { await join(); } catch (e) { if (still()) { draw(); main.querySelector('[role=alert]').innerHTML = errorText(e.message); } }
  };
  draw();
  return 'Invitation';
}
