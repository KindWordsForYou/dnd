import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server } from './d1.mjs';
import { LIMITS } from '../../server/worker.js';
import { loadWorld, resetWorld, worldDocs, putWorld, syncWorld, worldRev, worldPending, hasWorldDoc } from '../../site/js/world.js';
import { fit } from '../../site/js/images.js';
import { readJSON } from '../../site/js/store.js';

// site/js/world.js against the real server code. Node has neither localStorage nor IndexedDB, so everything stays in memory.
const K = 'a'.repeat(64);
async function table() {
  const s = server();
  const dm = (await s.call('register', { proof: 'proof', name: 'Dana', key: K })).token;
  const { id } = await s.call('partynew', { name: 'Aphios' }, dm);
  const ask = async (body) => { const r = await s.call('world', body, dm); if (r.error) throw new Error(r.error); return r; };
  const rev = async () => (await s.call('party', { party: id, since: 0 }, dm)).world;
  resetWorld();
  await loadWorld(id, 'Dana');
  return { s, id, dm, ask, rev };
}
const names = (kind = 'page') => worldDocs(kind).map((x) => [x.id, x.body.name, x.shown]).sort();

test('what is written here shows at once and reaches the server', async () => {
  const { id, ask, rev } = await table();
  assert.equal(putWorld('page/a', { name: 'A' }, false), true);
  assert.equal(putWorld('page/a', { name: 'A' }, false), false); // the same again
  assert.deepEqual([names(), worldPending(), worldRev()], [[['a', 'A', false]], true, 0]);
  await syncWorld(ask, await rev());
  assert.deepEqual([names(), worldPending(), worldRev()], [[['a', 'A', false]], false, 1]);
  putWorld('page/a', null);
  assert.deepEqual([names(), hasWorldDoc('page/a')], [[], false]);
  await syncWorld(ask, await rev());
  assert.deepEqual((await ask({ party: id, since: 0 })).ids, []);
});

test('changes from another device arrive, deletions too', async () => {
  const { id, ask, rev } = await table();
  await ask({ party: id, docs: [{ id: 'page/a', body: '{"name":"A"}', shown: true }, { id: 'page/b', body: '{"name":"B"}' }] });
  assert.equal(await syncWorld(ask, await rev()), true);
  assert.deepEqual(names(), [['a', 'A', true], ['b', 'B', false]]);
  await ask({ party: id, docs: [{ id: 'page/a', body: null }] });
  assert.equal(await syncWorld(ask, await rev()), true);
  assert.deepEqual(names(), [['b', 'B', false]]);
  assert.equal(await syncWorld(ask, await rev()), false);
});

test('more than one request holds goes out and comes back complete', async () => {
  const { ask, rev, id } = await table();
  const n = LIMITS.worldPage + LIMITS.changes + 5;
  for (let i = 0; i < n; i++) putWorld(`page/${i}`, { name: `P${i}` }, true);
  await syncWorld(ask, await rev());
  assert.equal((await ask({ party: id, since: Number.MAX_SAFE_INTEGER })).ids.length, n);
  resetWorld();
  resetWorld(id, 'Dana');
  await syncWorld(ask, await rev());
  assert.deepEqual([worldDocs('page').length, worldPending()], [n, false]);
});

test('an edit made while the last one is on its way is sent too', async () => {
  const { id, ask, rev } = await table();
  putWorld('page/a', { name: 'one' });
  let first = true;
  await syncWorld(async (body) => { const r = await ask(body); if (first) { first = false; putWorld('page/a', { name: 'two' }); } return r; }, await rev());
  assert.deepEqual([names(), worldPending()], [[['a', 'two', false]], false]);
  assert.equal((await ask({ party: id, since: 0 })).docs[0].body, '{"name":"two"}');
});

test('offline or full keeps the changes, one that is too long only drops itself', async () => {
  const { ask, rev } = await table();
  putWorld('page/a', { name: 'A' });
  for (const code of ['offline', 'worldfull']) await assert.rejects(syncWorld(async () => { throw new Error(code); }, 0), { message: code, changed: false });
  assert.deepEqual([names(), worldPending()], [[['a', 'A', false]], true]);
  await syncWorld(ask, await rev());
  putWorld('page/long', { name: 'x'.repeat(120_000) });
  await assert.rejects(syncWorld(ask, await rev()), { message: 'big', changed: true });
  assert.deepEqual([names(), worldPending()], [[['a', 'A', false]], false]);
});

test('a server that started over is read from the beginning', async () => {
  const { s, id, ask, rev } = await table();
  for (const name of ['A', 'B', 'C']) { putWorld('page/a', { name }); await syncWorld(ask, await rev()); }
  s.env.DB.raw.exec('DELETE FROM world_docs; DELETE FROM world');
  await ask({ party: id, docs: [{ id: 'page/z', body: '{"name":"Z"}' }] });
  await syncWorld(ask, await rev());
  assert.deepEqual([names(), worldRev()], [[['z', 'Z', false]], 1]);
});

test('pages from the old place are taken over; another user or party sees none of it', async () => {
  const { id } = await table();
  const page = (name) => ({ user: 'Dana', shown: false, body: { name } });
  const old = { docs: { 'page/a': page('A'), 'char/c': page('C') }, out: { 'page/b': { shown: false, body: { name: 'B' } }, 'brew/x': { shown: true, body: {} } } };
  await loadWorld(id, 'Dana', old);
  assert.deepEqual([names(), Object.keys(readJSON('dnd.world').out)], [[['a', 'A', false], ['b', 'B', false]], ['page/b']]);
  resetWorld(id, 'Tom');
  assert.deepEqual([names(), worldPending(), readJSON('dnd.world', null)], [[], false, null]);
  assert.equal(putWorld('page/x', { name: 'X' }), true);
  resetWorld();
  assert.deepEqual([names(), putWorld('page/x', { name: 'X' })], [[], false]);
  assert.equal(await syncWorld(() => assert.fail('asked without a party'), 5), false);
});

test('pictures are drawn no larger than they are', () => {
  assert.deepEqual([fit(4000, 3000, 1600), fit(3000, 4000, 1600), fit(300, 200, 1600), fit(5000, 1, 1600)], [[1600, 1200], [1200, 1600], [300, 200], [1600, 1]]);
});
