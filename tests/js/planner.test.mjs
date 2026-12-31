import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= new EventTarget();
globalThis.location ??= { hash: '' };
globalThis.document ??= { visibilityState: 'visible' };
const { toHtml, tick } = await import('../../site/js/text.js');
const { readJSON, writeJSON } = await import('../../site/js/store.js');
const { loadWorld, putWorld } = await import('../../site/js/world.js');
const P = await import('../../site/js/party.js');
const { server } = await import('./d1.mjs');

test('read-aloud boxes and checklists', () => {
  assert.equal(toHtml('> The mud is **quiet**.\n> No gulls.\n>\n> <b>Warm air.</b>\nThen'),
    '<blockquote class="aloud"><p>The mud is <strong>quiet</strong>.<br>No gulls.</p><p>&lt;b&gt;Warm air.&lt;/b&gt;</p></blockquote>\n<p>Then</p>');
  const list = 'Start\n- [ ] one\n- two\n\n- [x] three';
  assert.equal(toHtml(list).match(/disabled/g).length, 2); // only the planner lets you tick them
  const html = toHtml(list, { checks: true });
  assert.match(html, /<input type="checkbox" data-check="0"><span>one/);
  assert.match(html, /<li>two<\/li>/);
  assert.match(html, /<input type="checkbox" checked data-check="1"><span>three/);
});

test('ticking a box changes that line and nothing else', () => {
  const text = 'a - [ ] b\n- [ ] one\n  * [X] two\n- three\n- [ ] four [ ]';
  assert.equal(tick(text, 0, true), text.replace('- [ ] one', '- [x] one'));
  assert.equal(tick(text, 1, false), text.replace('[X]', '[ ]'));
  assert.equal(tick(text, 2, true), text.replace('- [ ] four', '- [x] four'));
  assert.equal(tick(text, 9, true), text);
  assert.equal(tick(tick(text, 2, true), 2, false), text);
});

test('names in [[ ]] can stand for something else than an entry', () => {
  const special = (n) => (n.startsWith('Fight:') ? '<button>go</button>' : undefined);
  assert.equal(toHtml('Now [[Fight: The knock]] or [[Light]]', { special }), '<p>Now <button>go</button> or Light</p>');
  assert.equal(toHtml('[[Fight: <i>]]'), '<p>Fight: &lt;i&gt;</p>');
});

test('session notes: latest first, and safe whatever was stored', async () => {
  await loadWorld('p1', 'Dana');
  P.saveSession({ id: 'a', title: 'One', day: '2027-01-01', text: 'x' });
  P.saveSession({ id: 'b', title: 'Two', day: '2027-01-08', text: 'y' });
  putWorld('session/c', { title: 5, day: 'soon' });
  assert.deepEqual(P.sessions(), [{ id: 'b', title: 'Two', day: '2027-01-08', text: 'y' }, { id: 'a', title: 'One', day: '2027-01-01', text: 'x' }, { id: 'c', title: '5', day: '', text: '' }]);
  P.removeSession('b');
  assert.deepEqual(P.sessions().map((x) => x.id), ['a', 'c']);
  assert.ok(Object.values(readJSON('dnd.world', {}).out).every((x) => !x.shown));
});

// A signed-in player or DM with one shared character
function sitDown(dm) {
  writeJSON('dnd.account', { name: 'Mira', token: 't' });
  writeJSON('dnd.chars', { c1: { id: 'c1', name: 'Fenn', levels: [], hp: { cur: 5, temp: 0 }, conds: [], spells: [], items: [], feats: [], extras: [] } });
  writeJSON('dnd.party', { list: [], cur: 'p1', info: { name: 'P', dm, members: [] }, rev: 1, docs: { 'char/c1': { user: 'Mira', shown: true, body: { name: 'Fenn', rolled: { v: 9, at: Date.now() } } } }, out: {} });
}
const roll = (total) => ({ at: total, label: 'L'.repeat(200), total, how: 'Rolled' });

test('the last rolls of a shared character travel with it, until the player turns that off', () => {
  sitDown(false);
  for (const n of [1, 2, 3, 4]) P.tellRoll('c1', roll(n));
  P.tellRoll('other', roll(5));
  P.tellRoll(undefined, roll(6));
  const [fenn] = P.roster();
  assert.deepEqual(fenn.rolls.map((r) => r.total), [4, 3, 2]);
  assert.equal(fenn.rolls[0].label.length, 60);
  assert.equal(fenn.rolled, 9); // what else was shared stays
  P.tellInitiative('c1', 17);
  assert.deepEqual([P.roster()[0].rolled, P.roster()[0].rolls.length], [17, 3]);
  P.setSharesRolls(false);
  assert.deepEqual(P.roster()[0].rolls, []);
  P.tellRoll('c1', roll(7));
  assert.deepEqual([P.roster()[0].rolls, P.roster()[0].rolled], [[], 17]);
  P.setSharesRolls(true);
  sitDown(true);
  P.tellRoll('c1', roll(8)); // the DM's own rolls stay with the DM
  assert.deepEqual(P.roster()[0].rolls, []);
});

test('a full summary with rolls fits into what the server takes', async () => {
  const s = server();
  const { token } = await s.call('register', { proof: 'proof', name: 'Dana', key: 'a'.repeat(64) });
  const { id } = await s.call('partynew', { name: 'Aphios' }, token);
  const pet = { id: 'x'.repeat(12), name: 'N'.repeat(40), hp: 100, max: 100, ac: 15, init: 3, src: 'monster/some-long-name-of-a-beast', solo: true, conds: ['Incapacitated', 'Unconscious'] };
  const body = JSON.stringify({ name: 'N'.repeat(80), line: 'L'.repeat(80), level: 20, hp: 300, max: 300, conds: ['Blinded', 'Prone'], pets: Array(8).fill(pet), got: Array(10).fill(['x'.repeat(12), 1]),
    rolls: Array(3).fill({ at: Date.now(), label: 'L'.repeat(60), total: 100, how: 'H'.repeat(120) }) });
  assert.equal((await s.call('party', { party: id, since: 0, docs: [{ id: 'char/a', body, shown: true }] }, token)).error, undefined);
});
