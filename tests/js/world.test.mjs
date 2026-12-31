import { test } from 'node:test';
import assert from 'node:assert/strict';
import { server, SCHEMA } from './d1.mjs';
import { LIMITS } from '../../server/worker.js';

const K = 'a'.repeat(64);
const WEBP = `UklGR${'A'.repeat(59)}`;
const JPEG = `/9j/${'B'.repeat(60)}`;
// A party with a DM and two players, and Eve who isn't in it
async function table() {
  const s = server();
  const t = {};
  for (const [who, name] of [['dm', 'Dana'], ['mira', 'Mira'], ['tom', 'Tom'], ['eve', 'Eve']]) t[who] = (await s.call('register', { proof: 'proof', name, key: K })).token;
  const { id } = await s.call('partynew', { name: 'Aphios' }, t.dm);
  const { code } = (await s.call('party', { party: id, since: 0 }, t.dm)).party;
  for (const who of ['mira', 'tom']) await s.call('partyjoin', { code }, t[who]);
  const party = (who, docs = [], since = 0) => s.call('party', { party: id, since, docs }, t[who]);
  const world = async (who, docs = [], since = 0, after = undefined) => {
    const r = await s.call('world', { party: id, since, after, docs }, t[who]);
    r.ids?.sort(); // in no particular order
    return r;
  };
  const image = (who, img) => s.call('image', { party: id, id: img }, t[who]);
  const imageput = (who, img, doc, body = WEBP) => s.call('imageput', { party: id, id: img, doc, body }, t[who]);
  const count = (name) => s.env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get().n;
  return { s, t, id, party, world, image, imageput, count };
}
const doc = (id, body = '{}', shown = false) => ({ id, body, shown });

test('players never receive anything that is not shown', async () => {
  const { world } = await table();
  const secret = '"The duke is a vampire"';
  const hidden = ['page/x', 'map/x', 'pin/x', 'event/x', 'calendar'].map((id) => doc(id, secret));
  const never = ['note/x', 'session/x'].map((id) => doc(id, secret, true)); // not even when asked to show them
  await world('dm', [...hidden, ...never, doc('front', '"Welcome"')]);
  assert.equal((await world('dm')).ids.length, 8);
  const seen = await world('mira');
  assert.deepEqual([seen.ids, seen.docs.map((x) => x.id)], [['front'], ['front']]);
  assert.ok(!JSON.stringify(seen).includes('vampire'));

  const shown = await world('dm', [doc('page/x', '"The duke"', true), doc('pin/x', '"Here"', true)]);
  const after = await world('mira', [], seen.rev);
  assert.deepEqual(after.docs.map((x) => [x.id, x.body, x.user]), [['page/x', '"The duke"', 'Dana'], ['pin/x', '"Here"', 'Dana']]);
  await world('dm', [doc('page/x', '"The duke fled"')]);
  const again = await world('mira', [], shown.rev);
  assert.deepEqual([again.ids, again.docs], [['front', 'pin/x'], []]);
});

test('only members reach a world, and only the DM writes the DM\'s part', async () => {
  const { world, image, imageput } = await table();
  assert.equal((await world('eve')).error, 'party');
  assert.equal((await image('eve', 'i')).error, 'party');
  assert.equal((await imageput('eve', 'i', 'log/a')).error, 'party');
  const dms = ['front', 'calendar', 'page/x', 'note/x', 'session/x', 'map/x', 'event/x'];
  assert.deepEqual((await world('mira', dms.map((id) => doc(id, '{}', true)))).refused, dms);
  assert.deepEqual((await world('dm')).ids, []);
});

test('journal entries belong to their author; the DM may only take them out', async () => {
  const { world } = await table();
  assert.deepEqual((await world('mira', [doc('log/a', '"mine"'), doc('log/z'), doc('remark/z-b')])).refused, []);
  assert.deepEqual((await world('tom', [doc('log/a', '"his"'), doc('remark/z-b', null)])).refused, ['log/a', 'remark/z-b']);
  assert.deepEqual((await world('dm', [doc('log/a', '"changed"')])).refused, ['log/a']);
  assert.deepEqual((await world('tom')).docs.map((x) => [x.id, x.user, x.body]), [['log/a', 'Mira', '"mine"'], ['log/z', 'Mira', '{}'], ['remark/z-b', 'Mira', '{}']]);
  assert.deepEqual((await world('dm', [doc('log/a', null)])).ids, ['log/z', 'remark/z-b']);
});

test('pins: everyone places their own, and only "free" ones can be moved by others', async () => {
  const { world } = await table();
  const pin = (o) => JSON.stringify({ map: 'world', x: 0.1, y: 0.1, label: 'Camp', free: true, ...o });
  const body = async (who, id) => (await world(who)).docs.find((x) => x.id === id);
  assert.deepEqual((await world('mira', [doc('pin/a', pin()), doc('pin/b', pin({ free: false }))])).refused, []); // shown, though not asked for
  assert.equal((await body('tom', 'pin/a')).user, 'Mira');
  await world('dm', [doc('pin/d', pin(), true), doc('pin/h', pin())]);
  assert.equal(await body('mira', 'pin/h'), undefined);
  const { rev } = await world('mira');
  assert.deepEqual((await world('tom', [doc('pin/a', pin({ x: 0.7 })), doc('pin/d', pin({ y: 0.9 })), doc('pin/b', pin({ free: false, x: 0.7 })), doc('pin/h', pin({ x: 0.7 }))])).refused, ['pin/b', 'pin/h']);
  const got = (await world('mira', [], rev)).docs.map((x) => [x.id, x.user, x.shown, JSON.parse(x.body).x, JSON.parse(x.body).y]);
  assert.deepEqual(got, [['pin/a', 'Mira', 1, 0.7, 0.1], ['pin/d', 'Dana', 1, 0.1, 0.9]]);
  const now = pin({ x: 0.7 });
  const bad = [pin({ label: 'Trap' }), pin({ x: 2 }), pin({ x: '0.5' }), pin({ to: 'x' }), pin({ free: false }), 'null', '{'];
  for (const b of bad) assert.deepEqual((await world('tom', [doc('pin/a', b)])).refused, ['pin/a'], b);
  assert.deepEqual((await world('dm', [doc('pin/a', pin({ label: 'Trap' }))])).refused, ['pin/a']);
  assert.equal((await body('dm', 'pin/a')).body, now);
  assert.deepEqual((await world('tom', [doc('pin/a', null)])).refused, ['pin/a']);
  assert.deepEqual((await world('dm', [doc('pin/a', null)])).refused, []);
  assert.equal(await body('mira', 'pin/a'), undefined);
});

test('remarks go with their entry, whoever wrote them', async () => {
  const { s, t, id, world, party } = await table();
  await world('mira', [doc('log/a'), doc('log/ab'), doc('remark/ab-1')]);
  await world('tom', [doc('log/c'), doc('remark/a-1'), doc('remark/ab-2'), doc('remark/c-1')]);
  await world('dm', [doc('remark/a-2'), doc('remark/c-2')]);
  const { rev } = await world('tom');
  assert.deepEqual((await world('mira', [doc('log/a', null)])).ids, ['log/ab', 'log/c', 'remark/ab-1', 'remark/ab-2', 'remark/c-1', 'remark/c-2']);
  assert.deepEqual((await world('tom', [], rev)).ids.length, 6);
  assert.deepEqual((await world('mira', [doc('log/c', null)])).refused, ['log/c']); // not hers: nothing goes
  assert.equal((await world('dm')).ids.length, 6);
  await s.call('partyleave', { party: id }, t.tom);
  assert.deepEqual((await world('dm')).ids, ['log/ab', 'remark/ab-1']);
  await world('dm', [doc('remark/ab-3')]);
  const { world: before } = await party('dm');
  await s.call('remove', { key: K }, t.mira);
  assert.deepEqual([(await world('dm')).ids, (await party('dm')).world], [[], before + 1]);
});

test('an invitation says whose party it is, to those who know the group password', async () => {
  const { s, t, id } = await table();
  const { code } = (await s.call('party', { party: id, since: 0 }, t.dm)).party;
  const ask = (c, proof = 'proof') => s.call('invite', { proof, code: c });
  const got = await ask(`${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`);
  assert.deepEqual([got.name, got.dm, got.code, got.id], ['Aphios', 'Dana', undefined, undefined]);
  assert.equal((await ask(code, 'wrong')).error, 'group');
  for (const bad of ['', 'ABCDEFGH', null]) assert.equal((await ask(bad)).error, 'code');
  await s.call('partyleave', { party: id, user: 'Tom' }, t.dm); // a new code
  assert.equal((await ask(code)).error, 'code');
});

test('a big world arrives in parts, each document once', async () => {
  const { world } = await table();
  const all = Array.from({ length: LIMITS.worldPage + 30 }, (_, i) => `page/${String(i).padStart(3, '0')}`);
  for (let i = 0; i < all.length; i += LIMITS.changes) await world('dm', all.slice(i, i + LIMITS.changes).map((id) => doc(id, '{}', true)));
  const first = await world('mira');
  assert.deepEqual([first.docs.length, first.ids], [LIMITS.worldPage, undefined]);
  const second = await world('mira', [], ...first.next);
  assert.deepEqual([...first.docs, ...second.docs].map((x) => x.id), all);
  assert.equal(second.ids.length, all.length);
  assert.deepEqual((await world('mira', [], second.rev)).docs, []);
});

test('the party\'s answer says when the world changed, and a fight never reads the world', async () => {
  const { s, party, world } = await table();
  const a = await party('mira');
  assert.equal(a.world, 0);
  await world('dm', [doc('page/x')]);
  const b = await party('mira', [], a.rev);
  assert.deepEqual([b.same, b.world], [true, 1]);

  const asked = [];
  const { prepare } = s.env.DB;
  s.env.DB.prepare = (sql) => { asked.push(sql); return prepare(sql); };
  await party('dm', [{ id: 'combat', body: '{"round":1}' }]);
  await party('mira', [], a.rev);
  s.env.DB.prepare = prepare;
  assert.ok(asked.length > 4 && !asked.some((q) => /world_docs|DELETE|images/.test(q)));
});

test('pages move to the world once, and nothing gets lost on the way', async () => {
  const { s, t, id, party, world } = await table();
  const db = s.env.DB.raw;
  const { id: dana } = db.prepare("SELECT id FROM users WHERE name = 'Dana'").get();
  const old = (page, shown, body) => db.prepare('INSERT INTO party_docs (party_id, id, user_id, shown, rev, body) VALUES (?, ?, ?, ?, 7, ?)').run(id, page, dana, shown, body);
  await party('mira', [{ id: 'char/a', body: '{}' }]);
  old('page/open', 1, '"open"');
  old('page/secret', 0, '"secret"');
  db.exec(SCHEMA);
  assert.deepEqual((await world('dm')).docs.map((x) => [x.id, x.shown, x.body, x.user]), [['page/open', 1, '"open"', 'Dana'], ['page/secret', 0, '"secret"', 'Dana']]);
  assert.deepEqual((await world('mira')).ids, ['page/open']);
  assert.deepEqual((await party('mira')).ids, ['char/a']);
  // the old worker saved one more before the new one was online
  const { rev } = await world('mira');
  old('page/open', 1, '"newer"');
  db.exec(SCHEMA);
  assert.deepEqual((await world('mira', [], rev)).docs.map((x) => x.body), ['"newer"']);
  // running it again changes nothing
  const before = JSON.stringify(await world('dm'));
  db.exec(SCHEMA);
  assert.equal(JSON.stringify(await world('dm')), before);
  // an app still open from before saves pages the old way
  const r = await party('dm', [{ id: 'page/late', body: '"late"', shown: false }, { id: 'combat', body: '{}' }]);
  assert.deepEqual([r.refused, r.ids], [[], ['char/a', 'combat']]);
  assert.deepEqual((await world('dm')).ids, ['page/late', 'page/open', 'page/secret']);
  assert.deepEqual((await world('mira')).ids, ['page/open']);
  assert.deepEqual((await party('mira', [{ id: 'page/open', body: '"hers"', shown: true }])).refused, ['page/open']);
  assert.ok(t.dm);
});

test('a picture is seen by whoever sees what it is on', async () => {
  const { party, world, image, imageput } = await table();
  for (const [img, on] of [['a', 'page/x'], ['b', 'note/x'], ['c', 'front']]) assert.equal((await imageput('dm', img, on)).status, 200);
  assert.equal((await image('mira', 'c')).error, 'image'); // no front page yet
  await world('dm', [doc('page/x'), doc('note/x', '{}', true), doc('front')]);
  assert.deepEqual([(await image('dm', 'a')).body, (await image('mira', 'a')).error, (await image('mira', 'c')).body], [WEBP, 'image', WEBP]);
  await world('dm', [doc('page/x', '{}', true)]);
  assert.deepEqual([(await image('mira', 'a')).body, (await image('mira', 'a')).doc, (await image('mira', 'b')).error], [WEBP, 'page/x', 'image']);
  await world('dm', [doc('page/x')]);
  assert.equal((await image('mira', 'a')).error, 'image');

  // a portrait: on a character once that is shared
  await imageput('mira', 'p', 'char/m', JPEG);
  assert.deepEqual([(await image('mira', 'p')).body, (await image('tom', 'p')).error], [JPEG, 'image']);
  await party('mira', [{ id: 'char/m', body: '{}' }]);
  assert.equal((await image('tom', 'p')).body, JPEG);
  await party('mira', [{ id: 'char/m', body: null }]);
  assert.equal((await image('dm', 'p')).error, 'image'); // gone with it
});

test('who may add and delete pictures, and which', async () => {
  const { world, image, imageput } = await table();
  await world('mira', [doc('log/a')]);
  assert.deepEqual([(await imageput('mira', '1', 'page/x')).error, (await imageput('tom', '1', 'log/a')).error, (await imageput('dm', '1', 'log/a')).error], ['dm', 'dm', 'dm']);
  for (const bad of ['PHN2Zz48L3N2Zz4=', 'UklGR<script>', `${WEBP}\n`, '']) assert.equal((await imageput('mira', '1', 'log/a', bad)).error, 'image');
  assert.equal((await imageput('mira', '1', 'log/a', `UklGR${'A'.repeat(LIMITS.imageChars)}`)).error, 'big');
  assert.deepEqual([(await imageput('dm', 'm', 'map/a', `UklGR${'A'.repeat(LIMITS.imageChars + 2)}`)).error, (await imageput('dm', 'n', 'map/a', `UklGR${'A'.repeat(LIMITS.mapChars)}`)).error], [undefined, 'big']); // maps may be larger
  await imageput('dm', 'm', 'map/a', null);
  assert.equal((await imageput('mira', '../1', 'log/a')).error, 'doc');
  assert.equal((await imageput('mira', '1', 'remark/a')).error, 'doc');
  assert.equal((await imageput('mira', '1', 'log/a')).status, 200);
  assert.equal((await imageput('mira', '1', 'log/a')).status, 200); // sent twice
  assert.equal((await imageput('mira', '1', 'log/a', JPEG)).error, 'taken');
  await imageput('tom', '1', 'log/a', null);
  assert.equal((await image('tom', '1')).body, WEBP);
  await imageput('mira', '1', 'log/a', null);
  assert.equal((await image('tom', '1')).error, 'image');
});

test('pictures: a limit per party, and leftovers are cleared', async () => {
  const { s, imageput, world, count } = await table();
  const db = s.env.DB.raw;
  await world('dm', [doc('page/x')]);
  await imageput('dm', 'kept', 'page/x');
  await imageput('dm', 'left', 'page/never-saved');
  db.exec(`UPDATE images SET created = created - ${LIMITS.orphanMs + 1}`);
  await imageput('dm', 'new', 'page/also-not-saved-yet');
  assert.deepEqual(db.prepare('SELECT id FROM images ORDER BY id').all().map((x) => x.id), ['kept', 'new']);
  for (let i = count('images'); i < LIMITS.images; i++) assert.equal((await imageput('dm', `i${i}`, 'page/x')).status, 200);
  assert.equal((await imageput('dm', 'more', 'page/x')).error, 'imagesfull');
  await world('dm', [doc('page/x', null)]);
  assert.equal(count('images'), 1);
});

test('leaving, ending a party and deleting an account clean up the world', async () => {
  const { s, t, id, party, world, imageput, count } = await table();
  await world('dm', [doc('page/x', '{}', true)]);
  await world('mira', [doc('log/a')]);
  await world('tom', [doc('log/b')]);
  await imageput('mira', 'm', 'log/a');
  await imageput('dm', 'd', 'page/x');
  const { rev } = await world('dm');
  await s.call('partyleave', { party: id }, t.mira);
  assert.equal((await party('dm')).world, rev + 1); // the others notice
  assert.deepEqual([(await world('dm')).ids, count('images')], [['log/b', 'page/x'], 1]);
  await s.call('remove', { key: K }, t.tom);
  assert.deepEqual([(await party('dm')).world, (await world('dm')).ids], [rev + 2, ['page/x']]);
  await s.call('partyleave', { party: id }, t.dm);
  for (const name of ['world', 'world_docs', 'images']) assert.equal(count(name), 0);
});

test('a full world says so and stores nothing of the request', async () => {
  const { s, id, world, count } = await table();
  const db = s.env.DB.raw;
  await world('dm', [doc('page/x')]);
  const add = db.prepare("INSERT INTO world_docs VALUES (?, ?, 1, 0, 1, '{}')");
  for (let i = 1; i < LIMITS.worldDocs; i++) add.run(id, `page/f${i}`);
  assert.equal((await world('dm', [doc('page/x', '"new"'), doc('page/more')])).error, 'worldfull');
  assert.equal((await world('dm', [doc('page/f1', null), doc('page/more')])).status, 200); // room made in the same request
  assert.equal(count('world_docs'), LIMITS.worldDocs);
  assert.equal((await world('dm', [doc('page/x', 'x'.repeat(110_001))])).error, 'big');
  assert.equal((await world('dm', [doc('char/x')])).error, 'doc');
});
