import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= new EventTarget();
globalThis.location ??= { hash: '' };
globalThis.document ??= { visibilityState: 'visible' };
const { loadWorld, putWorld, worldDocs } = await import('../../site/js/world.js');
const P = await import('../../site/js/party.js');
const A = await import('../../site/js/atlas.js');
const R = await import('../../site/js/relations.js');
const C = await import('../../site/js/calendar.js');
const { readJSON } = await import('../../site/js/store.js');

const ref = P.pageRef;
const page = (name, more = {}) => P.savePage({ name, group: 'People', text: '', shown: true, ...more });
// Everything players would receive
const sent = () => JSON.stringify(Object.entries(readJSON('dnd.world', { out: {} }).out).filter(([, x]) => x.shown));

test('a town with two people and a secret: players get everything but the secret', async () => {
  await loadWorld('w1', 'Dana');
  const town = page('Marrowmere', { group: 'Cities', text: 'Osk runs the ferry.', secret: 'The knights are his.', facts: [['People', '4,000'], ['', ''], ['Mood', 'quiet']], pics: [{ id: 'abc', name: 'The gate' }, { id: '"><b>' }] });
  const osk = page('Ferrywoman Osk', { rels: [{ to: ref(town), kind: 'lives in' }] });
  const lord = page('Lord Averin', { shown: false, rels: [{ to: ref(town), kind: 'rules' }] });
  P.savePage({ ...P.pages().find((p) => p.id === osk), rels: [{ to: ref(town), kind: 'lives in' }, { to: ref(lord), kind: 'hates' }, { to: ref(town), kind: 'wants to burn', dm: true }] });
  for (const word of ['knights', 'Averin', ref(lord), 'hates', 'burn']) assert.ok(!sent().includes(word), word);
  assert.ok(sent().includes('lives in') && sent().includes('4,000'));
  // the DM has it all
  const p = P.pages().find((x) => x.id === town);
  assert.deepEqual([p.secret, p.facts, p.pics], ['The knights are his.', [['People', '4,000'], ['Mood', 'quiet']], [{ id: 'abc', name: 'The gate' }]]);
  assert.deepEqual(R.incoming(ref(town)).map((x) => [x.e.name, x.say, x.dm]), [['Ferrywoman Osk', 'lives here', false], ['Ferrywoman Osk', 'wants to burn Marrowmere', true], ['Lord Averin', 'rules', true]]);
  assert.deepEqual(R.outgoing(P.pages().find((x) => x.id === osk)).map(([k, l]) => [k, l.map((x) => [x.e.name, x.dm])]), [['lives in', [['Marrowmere', false]]], ['hates', [['Lord Averin', true]]], ['wants to burn', [['Marrowmere', true]]]]);

  // shown: what leads there becomes known; hidden again: no longer
  const at = P.pages().find((x) => x.id === osk).at;
  P.savePage({ ...P.pages().find((x) => x.id === lord), shown: true });
  assert.ok(sent().includes('hates') && sent().includes('rules') && !sent().includes('burn'));
  P.savePage({ ...P.pages().find((x) => x.id === lord), shown: false });
  assert.ok(!sent().includes('hates') && !sent().includes(ref(lord)));
  assert.equal(P.pages().find((x) => x.id === osk).rels.length, 3); // and nothing is lost
  assert.equal(P.pages().find((x) => x.id === osk).at, at);
  P.removePage(town);
  assert.ok(!worldDocs('note').some((n) => n.id === town));
  assert.ok(!sent().includes(ref(town)));
});

test('saving a page without its new parts keeps them', async () => {
  await loadWorld('w2', 'Dana');
  const id = page('A', { secret: 's', facts: [['k', 'v']], pics: [{ id: 'p', name: '' }] });
  P.savePage({ id, name: 'B', group: 'Lore', text: 'x', shown: true });
  const p = P.pages()[0];
  assert.deepEqual([p.name, p.secret, p.facts, p.pics], ['B', 's', [['k', 'v']], [{ id: 'p', name: '' }]]);
  P.savePage({ ...p, secret: '  ' });
  assert.deepEqual(worldDocs('note'), []);
});

test('where a page is mentioned', async () => {
  await loadWorld('w3', 'Dana');
  const gate = page('The Gate', { group: 'Regions' });
  page('Osk', { text: 'She knows the Gate.' });
  page('Bram', { text: 'Gatekeeper', secret: 'Opened [[The Gate|it]].' });
  P.saveLog({ title: 'Low water', group: 'Sessions', day: '2026-12-18', text: 'We saw the Gate.', as: '' });
  P.saveSession({ id: 's', title: 'The knock', day: '2027-01-08', text: 'The Gate opens' });
  assert.deepEqual(R.mentions(ref(gate)).map((m) => [m.name, m.note]), [['Bram', 'in your notes'], ['Osk', ''], ['Low water', 'journal'], ['The knock', 'your session notes']]);
  const g = R.graph();
  assert.deepEqual(g.edges.map((e) => [e.a, e.b, e.dm]).length, 2);
  assert.equal(g.edges.filter((e) => e.dm).length, 1);
});

test('a pin reaches players only when it is revealed and its map is shown', async () => {
  await loadWorld('w4', 'Dana');
  const id = A.saveMap({ name: 'Coast', pic: 'abc', w: 100, h: 50, shown: false });
  const a = A.savePin({ map: id, x: 0.5, y: 2, to: 'campaign/page-x', label: 'Town', open: true });
  A.savePin({ map: id, x: 0.1, y: 0.123456, to: '', label: 'Secret gate', open: false });
  assert.equal(sent(), '[]');
  A.saveMap({ ...A.maps()[0], shown: true });
  assert.ok(sent().includes('Town') && !sent().includes('Secret'));
  assert.deepEqual(A.pins(id).map((p) => [p.y, p.shown]), [[1, true], [0.1235, false]]);
  A.saveMap({ ...A.maps()[0], shown: false });
  assert.equal(sent(), '[]');
  assert.equal(A.pins(id).find((p) => p.id === a).open, true); // still wanted
  const house = A.saveMap({ name: 'House', pic: 'abc', w: 100, h: 50, shown: true });
  A.savePin({ map: id, x: 0, y: 0, to: `map/${house}`, label: '', open: true });
  assert.deepEqual(R.placesOf(`map/${house}`).map((x) => x.map.name), ['Coast']);
  A.removeMap(house);
  assert.deepEqual([A.maps().length, A.pins(id).length], [1, 2]);
});

test('the world\'s own calendar', async () => {
  const cal = C.cleanCalendar({ months: C.readMonths('Thaw 30\nLong Rain: 45\n\nDark'), era: 'after the tide' });
  assert.deepEqual(cal.months, [{ name: 'Thaw', days: 30 }, { name: 'Long Rain', days: 45 }, { name: 'Dark', days: 30 }]);
  assert.equal(C.readMonths(C.monthsText(cal)).length, 3);
  assert.equal(C.worldDate({ y: 271, m: 1, d: 9 }, cal), '9 Thaw, 271 after the tide');
  assert.equal(C.worldDate({ y: 271, m: 0, d: 0 }, cal), '271 after the tide');
  assert.equal(C.worldDate({ y: 271, m: 0, d: 0 }, C.cleanCalendar()), 'Year 271');
  assert.equal(C.worldDate({ y: 271, m: 2, d: 0 }, C.cleanCalendar()), 'February 271');
  assert.deepEqual(C.cleanDate({ y: '12', m: 9, d: 99 }, cal), { y: 12, m: 3, d: 30 });
  assert.deepEqual([C.cleanDate({ y: '' }, cal), C.cleanDate({ y: 'x' }, cal), C.cleanDate(null, cal)], [null, null, null]);
  const gap = (a, b) => C.between(a, b, cal).text;
  assert.equal(gap({ y: 1, m: 0, d: 0 }, { y: 1212, m: 1, d: 1 }), '1,211 years later');
  assert.equal(gap({ y: 270, m: 3, d: 30 }, { y: 271, m: 1, d: 1 }), '1 day later');
  assert.equal(gap({ y: 271, m: 1, d: 1 }, { y: 271, m: 3, d: 10 }), '2 months later');
  assert.equal(gap({ y: 271, m: 1, d: 1 }, { y: 271, m: 1, d: 1 }), '');
  assert.equal(gap({ y: 271, m: 0, d: 0 }, { y: 271, m: 2, d: 1 }), '');

  await loadWorld('w5', 'Dana');
  A.saveCalendar(cal);
  A.saveEvent({ title: 'Crossing', text: '', to: '', date: { y: 268, m: 1, d: 2 }, shown: false });
  A.saveEvent({ title: 'The first tide', text: '', to: '', date: { y: 1, m: 0, d: 0 }, shown: true });
  P.saveLog({ title: 'Low water', group: 'Sessions', day: '2026-12-18', text: '', as: '', when: { y: 271, m: 1, d: 9 } });
  P.saveLog({ title: 'Undated', group: 'Sessions', day: '2026-12-19', text: '', as: '' });
  assert.deepEqual(A.timeline().map((x) => [x.title, !!x.session]), [['The first tide', false], ['Crossing', false], ['Low water', true]]);
  assert.ok(!sent().includes('Crossing'));
  putWorld('event/bad', { title: ['x'], y: 'soon' }, true);
  assert.equal(A.timeline()[0].title, 'x');
});

test('a family: generations, couples side by side, everyone with a place of their own', async () => {
  await loadWorld('w6', 'Dana');
  const [corvin, maud, lord, sela, pip, wife, loner] = ['Corvin', 'Maud', 'Lord', 'Sela', 'Pip', 'Wife', 'Loner'].map((n) => page(n));
  const rel = (id, rels) => P.savePage({ ...P.pages().find((p) => p.id === id), rels: rels.map(([to, kind, dm]) => ({ to: ref(to), kind, dm })) });
  rel(corvin, [[lord, 'parent of'], [maud, 'married to'], [loner, 'enemy of']]);
  rel(sela, [[corvin, 'child of'], [maud, 'child of']]);
  rel(lord, [[maud, 'child of'], [wife, 'married to', true]]);
  rel(pip, [[lord, 'child of']]);
  const f = R.family(ref(pip));
  const at = (id) => f.people.find((p) => p.id === ref(id));
  assert.equal(f.people.length, 6);
  assert.deepEqual([corvin, maud, lord, sela, wife, pip].map((id) => at(id).row), [0, 0, 1, 1, 1, 2]);
  assert.equal(Math.abs(at(corvin).x - at(maud).x), 1);
  assert.equal(Math.abs(at(lord).x - at(wife).x), 1);
  for (const a of f.people) for (const b of f.people) if (a !== b && a.row === b.row) assert.ok(Math.abs(a.x - b.x) > 0.999);
  assert.deepEqual([f.couples.length, f.couples.filter((c) => c[2]).length, f.children.length], [2, 1, 3]);
  assert.equal(R.family(ref(loner)), null);
  rel(pip, [[lord, 'child of'], [lord, 'parent of'], [pip, 'married to']]); // nonsense must not hang
  assert.ok(R.family(ref(pip)));
});

test('the graph spreads out and stays the same', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `n${i}`);
  const edges = ids.slice(1).map((id, i) => ({ a: id, b: ids[Math.floor(i / 3)] }));
  const at = R.spread(ids, edges);
  assert.deepEqual([...at], [...R.spread(ids, edges)]);
  const p = [...at.values()];
  let near = Infinity;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]));
  assert.ok(near > 25, String(near));
  assert.ok(p.flat().every(Number.isFinite));
  assert.equal(R.spread([], []).size, 0);
});
