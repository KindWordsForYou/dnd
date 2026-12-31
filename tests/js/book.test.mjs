import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= new EventTarget();
globalThis.location ??= { hash: '' };
globalThis.document ??= { visibilityState: 'visible' };
const { toHtml } = await import('../../site/js/text.js');
const { writeJSON } = await import('../../site/js/store.js');
const { loadWorld, putWorld, syncWorld } = await import('../../site/js/world.js');
const P = await import('../../site/js/party.js');

const char = (user, name) => ({ user, shown: true, body: { name } });
// Mira's party: she plays Fenn, Tom plays Bram
async function sitDown(party) {
  writeJSON('dnd.account', { name: 'Mira', token: 't' });
  writeJSON('dnd.party', { list: [], cur: party, info: { name: 'P', dm: false, members: [] }, rev: 1, docs: { 'char/c1': char('Mira', 'Fenn'), 'char/c2': char('Tom', 'Bram') }, out: {} });
  await loadWorld(party, 'Mira');
}
// What others wrote arrives
const arrive = (rev, docs) => syncWorld(async () => ({ rev, refused: [], docs: docs.map(([id, user, body]) => ({ id, user, shown: 1, rev, body: JSON.stringify(body) })), ids: docs.map(([id]) => id) }), rev);

test('entries are read safely, newest day first, whatever was stored', async () => {
  await sitDown('b1');
  const now = Date.now();
  await arrive(1, [['log/a', 'Tom', { title: 5, group: '<b>', day: 'soon', text: ['x'], as: 'c1', at: now + 1e9 }], ['log/b', 'Tom', { title: 'Two', group: 'People', day: '2027-01-08', text: 'y', as: 'c2', at: 7, made: 6 }], ['log/c', 'Tom', 'text']]);
  const [b, a, ...rest] = P.logs();
  assert.equal(rest.length, 0);
  assert.deepEqual([b.id, b.title, b.group, b.day, b.by, b.mine, b.at, b.made], ['b', 'Two', 'People', '2027-01-08', 'Bram', false, 7, 6]);
  assert.deepEqual([a.title, a.group, a.day, a.text], ['5', 'Sessions', '', 'x']);
  assert.equal(a.by, 'Tom'); // not Mira's character
  assert.ok(a.at <= Date.now()); // written in the future
});

test('writing, changing and deleting an entry; remarks belong to one entry', async () => {
  await sitDown('b2');
  const id = P.saveLog({ title: 'Low water', group: 'Sessions', day: '2026-12-18', text: 'x', as: 'c1' });
  const first = P.logs()[0];
  assert.deepEqual([first.by, first.user, first.mine], ['Fenn', 'Mira', true]);
  P.saveLog({ id, title: 'Lower water', group: 'Places', day: '2026-12-18', text: 'y', as: '' });
  const [now] = P.logs();
  assert.deepEqual([P.logs().length, now.title, now.group, now.by, now.made], [1, 'Lower water', 'Places', 'Mira', first.made]);
  P.saveRemark({ log: id, text: 'later', as: 'c1', at: 20 });
  P.saveRemark({ log: id, text: 'sooner', as: 'c2', at: 10 });
  P.saveRemark({ log: `${id}x`, text: 'elsewhere', as: '' });
  const list = P.remarks(id);
  assert.deepEqual(list.map((r) => [r.by, r.text]), [['Mira', 'sooner'], ['Fenn', 'later']]); // c2 isn't hers to speak for
  P.removeRemark(list[0].id);
  P.saveRemark(list[0]); // undone
  assert.deepEqual(P.remarks(id).map((r) => r.text), ['sooner', 'later']);
  P.removeLog(id);
  assert.deepEqual(P.logs(), []);
});

test('who one can write as: the one used last comes first', async () => {
  await sitDown('b3');
  assert.deepEqual(P.voices(), [['c1', 'Fenn'], ['', 'Mira']]);
  P.saveRemark({ log: 'x', text: 'a', as: '', at: 5 });
  assert.deepEqual(P.voices(), [['', 'Mira'], ['c1', 'Fenn']]);
  P.saveRemark({ log: 'x', text: 'b', as: 'c1', at: 6 });
  assert.equal(P.voices()[0][0], 'c1');
  P.saveRemark({ log: 'x', text: 'c', as: 'gone', at: 7 }); // a character no longer shared
  assert.deepEqual(P.voices(), [['c1', 'Fenn'], ['', 'Mira']]);
});

test('a link of its own gets the words to show', () => {
  assert.equal(toHtml('[[Osk|the ferrywoman]] and [[Osk]]', { special: (name, words) => `<a>${name}: ${words}</a>` }), '<p><a>Osk: the ferrywoman</a> and <a>Osk: Osk</a></p>');
});
