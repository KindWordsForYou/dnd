import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server, ORIGIN } from './d1.mjs';
import { LIMITS } from '../../server/worker.js';
import { plan, merge, merge3, trusted } from '../../site/js/sync.js';

const K1 = 'a'.repeat(64);
const K2 = 'b'.repeat(64);
const join = async (s, name = 'Mira', key = K1) => (await s.call('register', { proof: 'proof', name, key })).token;

test('signing up needs the group password and a free name', async () => {
  const s = server();
  assert.deepEqual([(await s.call('register', { proof: 'wrong', name: 'Mira', key: K1 })).error, (await s.call('login', { name: 'Mira', key: K1 })).error], ['group', 'group']);
  assert.match(await join(s), /^[0-9a-f]{64}$/);
  assert.equal((await s.call('register', { proof: 'proof', name: ' mira ', key: K2 })).error, 'taken');
  assert.equal((await s.call('register', { proof: 'proof', name: 'x', key: K2 })).error, 'name');
  assert.equal((await s.call('register', { proof: 'proof', name: 'Plain', key: 'my password' })).error, 'password');
  s.env.GROUP_PROOF = '';
  assert.equal((await s.call('register', { proof: '', name: 'Zed', key: K1 })).error, 'setup');
});

test('sign in, lock after wrong passwords, reset by the owner', async () => {
  const s = server();
  await join(s);
  assert.equal((await s.call('login', { proof: 'proof', name: 'MIRA', key: K1 })).name, 'Mira');
  assert.equal((await s.call('login', { proof: 'proof', name: 'Nobody', key: K1 })).error, 'password');
  for (let i = 0; i < LIMITS.fails; i++) assert.equal((await s.call('login', { proof: 'proof', name: 'Mira', key: K2 })).error, 'password');
  assert.equal((await s.call('login', { proof: 'proof', name: 'Mira', key: K1 })).error, 'locked');
  s.env.DB.raw.exec("UPDATE users SET hash = '', locked_until = 0 WHERE name_key = 'mira'");
  assert.ok((await s.call('login', { proof: 'proof', name: 'Mira', key: K2 })).token);
  assert.equal((await s.call('login', { proof: 'proof', name: 'Mira', key: K1 })).error, 'password');
});

test('nothing readable is stored about passwords or tokens', async () => {
  const s = server();
  const token = await join(s);
  const all = JSON.stringify([s.env.DB.raw.prepare('SELECT * FROM users').all(), s.env.DB.raw.prepare('SELECT * FROM sessions').all()]);
  assert.ok(!all.includes(K1) && !all.includes(token));
});

test('only the site may call it from a browser, and only with a session', async () => {
  const s = server();
  assert.equal((await s.call('sync', { since: 0, docs: [] })).error, 'session');
  assert.equal((await s.call('sync', { since: 0, docs: [] }, 'c'.repeat(64))).error, 'session');
  assert.equal((await s.call('constructor', {})).error, 'call');
  assert.equal((await s.call('login', {}, null)).headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal((await s.call('login', {}, null, { headers: { origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
});

test('users only reach their own documents', async () => {
  const s = server();
  const [a, b] = [await join(s), await join(s, 'Tom')];
  await s.call('sync', { since: 0, docs: [{ id: 'c/x', base: 0, body: '{"n":1}' }] }, a);
  assert.deepEqual((await s.call('sync', { since: 0, docs: [] }, b)).docs, []);
  await s.call('sync', { since: 0, docs: [{ id: 'c/x', base: 1, body: null }] }, b);
  assert.equal((await s.call('sync', { since: 0, docs: [] }, a)).docs[0].body, '{"n":1}');
  await s.call('remove', { key: K1 }, b);
  assert.equal((await s.call('sync', { since: 0, docs: [] }, b)).error, 'session');
  assert.equal((await s.call('sync', { since: 0, docs: [] }, a)).docs.length, 1);
});

test('limits and bad input', async () => {
  const s = server();
  const t = await join(s);
  const send = async (docs) => (await s.call('sync', { since: 0, docs }, t)).error;
  assert.equal(await send([{ id: '../x', base: 0, body: '{}' }]), 'doc');
  assert.equal(await send([{ id: 'c/x', base: 0, body: { a: 1 } }]), 'doc');
  assert.equal(await send([{ id: 'c/x', base: 0, body: 'x'.repeat(LIMITS.bodyChars + 1) }]), 'big');
  assert.equal(await send(Array.from({ length: LIMITS.changes + 1 }, (_, i) => ({ id: `c/${i}`, base: 0, body: '{}' }))), 'changes');
});

test('a new password ends the other sessions', async () => {
  const s = server();
  const t = await join(s);
  const other = (await s.call('login', { proof: 'proof', name: 'Mira', key: K1 })).token;
  assert.equal((await s.call('password', { key: K2, newKey: K2 }, t)).error, 'password');
  await s.call('password', { key: K1, newKey: K2 }, t);
  assert.equal((await s.call('sync', { since: 0, docs: [] }, other)).error, 'session');
  assert.equal((await s.call('sync', { since: 0, docs: [] }, t)).error, undefined);
});

// A device: its documents and sync state, using the app's own plan() and merge()
let made = 0;
function device(s, token, local = {}) {
  const d = { local, st: { seq: 0, docs: {} }, copies: [] };
  d.sync = async () => {
    for (let i = 0; i < 5; i++) {
      const sent = plan(d.local, d.st);
      const res = await s.call('sync', { since: d.st.seq, docs: sent }, token);
      const m = merge(d.local, d.st, sent, res, () => `new${++made}`);
      Object.assign(d, { local: m.local, st: m.st });
      d.copies.push(...m.copies);
      if (!sent.length && !res.docs.length) return;
    }
    throw new Error('did not settle');
  };
  return d;
}
const hero = (id, name, hp) => JSON.stringify({ id, name, hp });

test('two devices end up the same: new, changed and deleted characters', async () => {
  const s = server();
  const t = await join(s);
  const phone = device(s, t, { 'c/a': hero('a', 'Lucan', 10), 'c/b': hero('b', 'Brida', 8) });
  const tablet = device(s, t);
  await phone.sync(); await tablet.sync();
  assert.deepEqual(tablet.local, phone.local);
  tablet.local['c/a'] = hero('a', 'Lucan', 4);
  delete tablet.local['c/b'];
  await tablet.sync(); await phone.sync();
  assert.deepEqual(phone.local, { 'c/a': hero('a', 'Lucan', 4) });
  assert.deepEqual([phone.copies, tablet.copies], [[], []]);
});

test('different changes to one character are merged', async () => {
  const s = server();
  const t = await join(s);
  const lucan = (o) => JSON.stringify({ id: 'a', name: 'Lucan', hp: { cur: 10, temp: 0 }, coins: { gp: 5 }, items: [], ...o });
  const phone = device(s, t, { 'c/a': lucan() });
  const tablet = device(s, t);
  await phone.sync(); await tablet.sync();
  phone.local['c/a'] = lucan({ hp: { cur: 4, temp: 0 } });
  tablet.local['c/a'] = lucan({ hp: { cur: 10, temp: 6 }, coins: { gp: 90 }, picks: {} });
  await phone.sync(); await tablet.sync(); await phone.sync();
  assert.deepEqual(JSON.parse(phone.local['c/a']), JSON.parse(lucan({ hp: { cur: 4, temp: 6 }, coins: { gp: 90 }, picks: {} })));
  assert.deepEqual([phone.local, phone.copies, tablet.copies], [tablet.local, [], []]);
  assert.throws(() => merge3({ items: [] }, { items: [1] }, { items: [2] }));
});

test('a character changed in the same place on both devices is kept twice', async () => {
  const s = server();
  const t = await join(s);
  const phone = device(s, t, { 'c/a': hero('a', 'Lucan', 10) });
  const tablet = device(s, t);
  await phone.sync(); await tablet.sync();
  phone.local['c/a'] = hero('a', 'Lucan', 7);
  tablet.local['c/a'] = hero('a', 'Lucan', 3);
  await phone.sync(); await tablet.sync(); await phone.sync();
  assert.deepEqual(tablet.copies, ['Lucan (copy)']);
  assert.deepEqual(phone.local, tablet.local);
  assert.deepEqual(Object.values(phone.local).map((x) => JSON.parse(x).hp).sort(), [3, 7]);
});

test('of two portraits the later one stays, on every device', async () => {
  const s = server();
  const t = await join(s);
  const face = (v) => JSON.stringify({ id: 'a', v, data: `UklGR${v}` });
  for (const [mine, theirs] of [['m2', 'm1'], ['m3', 'm4']]) {
    const phone = device(s, t);
    const tablet = device(s, t);
    await phone.sync(); await tablet.sync();
    phone.local['p/a'] = face(mine);
    tablet.local['p/a'] = face(theirs);
    await phone.sync(); await tablet.sync(); await phone.sync();
    assert.deepEqual([phone.local, tablet.copies], [{ 'p/a': face(mine > theirs ? mine : theirs) }, []]);
    assert.deepEqual(tablet.local, phone.local);
  }
});

test('a change wins over a deletion on the other device', async () => {
  const s = server();
  const t = await join(s);
  for (const deleterFirst of [true, false]) {
    const id = `c/${deleterFirst}`;
    const phone = device(s, t, { [id]: hero('x', 'Lucan', 10) });
    const tablet = device(s, t);
    await phone.sync(); await tablet.sync();
    delete phone.local[id];
    tablet.local[id] = hero('x', 'Lucan', 2);
    for (const d of deleterFirst ? [phone, tablet, phone] : [tablet, phone, tablet]) await d.sync();
    assert.equal(phone.local[id], hero('x', 'Lucan', 2));
    assert.equal(tablet.local[id], hero('x', 'Lucan', 2));
  }
});

test('lists and favorites from two devices are joined', async () => {
  const s = server();
  const t = await join(s);
  const phone = device(s, t, { favs: '["a"]', lists: '{"Loot":["x"]}' });
  const tablet = device(s, t, { favs: '["b"]', lists: '{"Loot":["y"],"Spells":["z"]}' });
  await phone.sync(); await tablet.sync(); await phone.sync();
  assert.deepEqual(JSON.parse(phone.local.favs), ['a', 'b']);
  assert.deepEqual(JSON.parse(phone.local.lists), { Loot: ['x', 'y'], Spells: ['z'] });
  assert.deepEqual(tablet.local, phone.local);
});

test('an edit made while a sync is on its way is not lost', () => {
  const sent = [{ id: 'c/a', base: 0, body: 'old' }];
  const m = merge({ 'c/a': 'newer' }, { seq: 0, docs: {} }, sent, { seq: 1, saved: { 'c/a': 1 }, docs: [] }, () => 'n');
  assert.deepEqual(plan(m.local, m.st), [{ id: 'c/a', base: 1, body: 'newer' }]);
});

test('journal, homebrew and encounters sync like characters', async () => {
  const s = server();
  const t = await join(s);
  const phone = device(s, t, { 'j/a': '{"id":"a","title":"Session 1","text":"x"}', 'b/a': '{"id":"a","name":"Frost Bow"}', 'n/a': '{"id":"a","name":"Ambush"}' });
  const tablet = device(s, t);
  await phone.sync(); await tablet.sync();
  assert.deepEqual(tablet.local, phone.local);
  delete tablet.local['n/a'];
  phone.local['j/a'] = '{"id":"a","title":"Session 1","text":"phone"}';
  tablet.local['j/a'] = '{"id":"a","title":"Session 1","text":"tablet"}';
  await phone.sync(); await tablet.sync(); await phone.sync();
  assert.deepEqual([tablet.copies, 'n/a' in phone.local, phone.local], [['Session 1 (copy)'], false, tablet.local]);
});

test('cleared storage and older sync state never look like deletions', () => {
  const docs = { 'c/a': { rev: 1, base: 'A' }, 'j/a': { rev: 2, base: 'J' }, lists: { rev: 1, base: '{}' } };
  const st = { v: 3, seq: 5, docs };
  assert.equal(trusted(st, ['c', 'j', 'b', 'n', 'p']), st);
  assert.deepEqual(trusted(st, ['c', 'b', 'n']), { v: 3, seq: 0, docs: { 'c/a': docs['c/a'], lists: docs.lists } });
  // the version before knew the journal, but not portraits
  const p = { rev: 3, base: 'P' };
  assert.deepEqual(trusted({ v: 2, seq: 5, docs: { ...docs, 'p/a': p } }, ['c', 'j', 'b', 'n']), { v: 3, seq: 0, docs });
  // the first one knew neither: the journal was received but not kept
  const old = trusted({ seq: 5, docs }, ['c', 'j']);
  assert.deepEqual(old, { v: 3, seq: 0, docs: { 'c/a': docs['c/a'], lists: docs.lists } });
  assert.deepEqual(plan({ 'c/a': 'A', lists: '{}' }, old), []);
});
