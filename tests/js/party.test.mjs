import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from './d1.mjs';
import { LIMITS } from '../../server/worker.js';

const K = 'a'.repeat(64);
const join = async (s, name) => (await s.call('register', { proof: 'proof', name, key: K })).token;
// A party with a DM and two players; ask(who, docs, since) calls `party`
async function table() {
  const s = server();
  const t = { dm: await join(s, 'Dana'), mira: await join(s, 'Mira'), tom: await join(s, 'Tom'), eve: await join(s, 'Eve') };
  const { id } = await s.call('partynew', { name: 'Aphios' }, t.dm);
  const { code } = (await s.call('party', { party: id, since: 0 }, t.dm)).party;
  for (const who of ['mira', 'tom']) assert.equal((await s.call('partyjoin', { code: ` ${code.toLowerCase()} ` }, t[who])).id, id);
  const ask = (who, docs = [], since = 0) => s.call('party', { party: id, since, docs }, t[who]);
  return { s, t, id, code, ask };
}

test('joining needs the code, and only members reach a party', async () => {
  const { s, t, id, ask } = await table();
  assert.equal((await s.call('partyjoin', { code: 'NOPE' }, t.eve)).error, 'code');
  assert.equal((await ask('eve')).error, 'party');
  assert.equal((await s.call('partyleave', { party: id }, t.eve)).error, 'party');
  assert.deepEqual((await ask('mira')).party.members, [{ name: 'Dana', dm: true }, { name: 'Mira', dm: false }, { name: 'Tom', dm: false }]);
  assert.deepEqual((await s.call('parties', {}, t.mira)).parties, [{ id, name: 'Aphios', dm: false }]);
  assert.equal((await s.call('parties', {})).error, 'session');
});

test('a page reaches players only while it is shown', async () => {
  const { ask } = await table();
  await ask('dm', [{ id: 'page/x', body: '"The duke is a vampire"', shown: false }]);
  const before = await ask('mira');
  assert.deepEqual([before.ids, before.docs], [[], []]);
  assert.ok(!JSON.stringify(before).includes('page'));
  assert.deepEqual((await ask('dm')).ids, ['page/x']);
  await ask('dm', [{ id: 'page/x', body: '"The duke is a vampire"', shown: true }]);
  const shown = await ask('mira', [], before.rev);
  assert.deepEqual(shown.docs.map((x) => [x.id, x.body, x.user]), [['page/x', '"The duke is a vampire"', 'Dana']]);
  await ask('dm', [{ id: 'page/x', body: '"The duke fled"', shown: false }]);
  const hidden = await ask('mira', [], shown.rev);
  assert.deepEqual([hidden.ids, hidden.docs], [[], []]);
});

test('players write only their own characters and homebrew', async () => {
  const { ask } = await table();
  assert.deepEqual((await ask('mira', [{ id: 'char/a', body: '{"hp":9}' }, { id: 'brew/b', body: '{}' }])).refused, []);
  assert.deepEqual((await ask('tom', [{ id: 'char/a', body: '{"hp":1}' }, { id: 'brew/b', body: null }, { id: 'page/p', body: '{}', shown: true }, { id: 'combat', body: '{}' }])).refused,
    ['char/a', 'brew/b', 'page/p', 'combat']);
  assert.deepEqual((await ask('dm', [{ id: 'char/a', body: '{"hp":0}' }])).refused, ['char/a']);
  assert.deepEqual((await ask('tom')).docs.map((x) => [x.id, x.user, x.body]), [['brew/b', 'Mira', '{}'], ['char/a', 'Mira', '{"hp":9}']]);
  assert.deepEqual((await ask('dm', [{ id: 'char/a', body: null }])).ids, ['brew/b']); // the DM may take one out
});

test('polling is cheap: nothing new, nothing sent', async () => {
  const { ask } = await table();
  const a = await ask('dm', [{ id: 'combat', body: '{"round":1}' }]);
  const { status, headers, ...same } = await ask('dm', [], a.rev);
  assert.deepEqual(same, { rev: a.rev, same: true });
  await ask('mira', [{ id: 'char/a', body: '{}' }]);
  const b = await ask('dm', [], a.rev);
  assert.deepEqual([b.docs.map((x) => x.id), b.ids], [['char/a'], ['char/a', 'combat']]);
});

test('leaving, removing a player, ending the party', async () => {
  const { s, t, id, code, ask } = await table();
  await ask('mira', [{ id: 'char/a', body: '{}' }]);
  await ask('tom', [{ id: 'char/b', body: '{}' }]);
  assert.equal((await s.call('partyleave', { party: id, user: 'Tom' }, t.mira)).error, 'dm');
  await s.call('partyleave', { party: id, user: 'Tom' }, t.dm);
  assert.equal((await ask('tom')).error, 'party');
  assert.equal((await s.call('partyjoin', { code }, t.tom)).error, 'code'); // the old code no longer works
  assert.deepEqual((await ask('dm')).ids, ['char/a']);
  await s.call('partyleave', { party: id }, t.mira);
  assert.deepEqual((await ask('dm')).ids, []);
  await s.call('partyleave', { party: id }, t.dm);
  assert.equal((await ask('dm')).error, 'party');
  for (const table2 of ['parties', 'members', 'party_docs']) assert.equal(s.env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${table2}`).get().n, 0);
});

test('deleting an account takes its shared things along, and the parties it runs', async () => {
  const { s, t, ask } = await table();
  await ask('mira', [{ id: 'char/a', body: '{}' }]);
  const { rev } = await ask('dm');
  await s.call('remove', { key: K }, t.mira);
  const after = await ask('dm', [], rev);
  assert.deepEqual([after.ids, after.party.members.length], [[], 2]);
  await s.call('remove', { key: K }, t.dm);
  assert.equal((await ask('tom')).error, 'party');
  assert.equal(s.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM members').get().n, 0);
});

test('party limits and bad input', async () => {
  const { s, t, ask } = await table();
  assert.equal((await ask('dm', [{ id: 'page/../x', body: '{}' }])).error, 'doc');
  assert.equal((await ask('dm', [{ id: 'char/a', body: 'x'.repeat(4001) }])).error, 'big');
  assert.equal((await ask('dm', Array.from({ length: LIMITS.changes + 1 }, (_, i) => ({ id: `page/${i}`, body: '{}' })))).error, 'changes');
  for (let i = 0; i < LIMITS.parties; i++) assert.ok((await s.call('partynew', { name: `Party ${i}` }, t.eve)).id);
  assert.equal((await s.call('partynew', { name: 'One more' }, t.eve)).error, 'full');
});

test('what the DM sends reaches one player, who clears it', async () => {
  const { s, t, id, code, ask } = await table();
  await ask('mira', [{ id: 'char/a', body: '{}' }]);
  const send = (x, to = 'a') => ({ id: `send/${x}`, to, body: `{"to":"${to}","kind":"damage","n":8}` });
  assert.deepEqual((await ask('dm', [send(1), send(2), send(3, 'nobody')])).refused, ['send/3']);
  assert.deepEqual((await ask('tom', [send(4)])).refused, ['send/4']);
  const got = (await ask('mira')).docs.find((x) => x.id === 'send/1');
  assert.deepEqual([got.body, got.shown], ['{"to":"a","kind":"damage","n":8}', 1]); // not the number of a user
  assert.ok(!JSON.stringify(await ask('tom')).includes('send/'));
  assert.deepEqual((await ask('tom', [{ id: 'send/1', body: null }])).refused, ['send/1']);
  assert.deepEqual((await ask('mira', [send(1)])).refused, ['send/1']); // she can't rewrite it
  assert.deepEqual((await ask('mira', [{ id: 'send/1', body: null }])).ids, ['char/a', 'send/2']);
  assert.deepEqual((await ask('dm')).ids, ['char/a', 'send/2']);
  await s.call('partyleave', { party: id }, t.mira);
  assert.deepEqual((await ask('dm')).ids, []);
  await s.call('partyjoin', { code }, t.mira);
  assert.deepEqual((await ask('mira')).ids, []);
});
