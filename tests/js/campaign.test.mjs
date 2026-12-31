import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= new EventTarget();
const { loadWorld, putWorld } = await import('../../site/js/world.js');
const { front, saveFront, pages, savePage } = await import('../../site/js/party.js');
const { inDays, nextText } = await import('../../site/js/journal.js');
const { portrait, importPortrait, removePortrait, faceHtml } = await import('../../site/js/portraits.js');
const { drawnFace } = await import('../../site/js/art.js');
const { writeJSON } = await import('../../site/js/store.js');

test('the next session: how far off, and gone the day after', () => {
  const now = new Date(2026, 11, 31, 23, 30);
  assert.deepEqual(['2026-12-31', '2027-01-01', '2027-01-08', '2026-12-30', '2026-12-28'].map((d) => inDays(d, now)), ['Today', 'Tomorrow', 'In 8 days', 'Yesterday', '3 days ago']);
  assert.equal(inDays('2027-03-29', new Date(2027, 2, 27, 12)), 'In 2 days'); // the clocks change in between
  assert.match(nextText({ day: '2026-12-31', time: '19:00' }, now), /, 19:00$/);
  assert.equal(nextText({ day: '2026-12-30', time: '19:00' }, now), null);
  assert.equal(nextText(null, now), null);
});

test('the front page is read as text, a picture id, a known color and a date, whatever was stored', async () => {
  await loadWorld('p1', 'Dana');
  assert.deepEqual(front(), { text: '', pic: '', tint: 'oxblood', next: null });
  putWorld('front', { text: 5, pic: '"><script>', tint: 'red;}', next: { day: 'soon', time: 1 } }, true);
  assert.deepEqual(front(), { text: '5', pic: '', tint: 'oxblood', next: null });
  putWorld('front', { text: 'Hi', pic: 'abc', tint: 'sea', next: { day: '2027-01-08', time: '<b>', note: 'x'.repeat(200) } }, true);
  assert.deepEqual(front(), { text: 'Hi', pic: 'abc', tint: 'sea', next: { day: '2027-01-08', time: '', note: 'x'.repeat(120) } });
  saveFront({ text: 'Later' });
  assert.deepEqual([front().text, front().pic], ['Later', 'abc']);
});

test('a page is new when players first get it and changed after that', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  await loadWorld('p2', 'Dana');
  const get = (id) => { const { at, made } = pages().find((x) => x.id === id); return [at, made]; };
  const page = { name: 'A', group: 'Lore', text: 'x' };
  const id = savePage({ ...page, shown: false });
  assert.deepEqual(get(id), [1000, 0]);
  t.mock.timers.setTime(2000);
  savePage({ ...page, id, shown: true });
  assert.deepEqual(get(id), [2000, 2000]);
  t.mock.timers.setTime(3000);
  savePage({ ...page, id, shown: true }); // nothing changed
  assert.deepEqual(get(id), [2000, 2000]);
  savePage({ ...page, id, text: 'y', shown: true });
  assert.deepEqual(get(id), [3000, 2000]);
});

test('portraits: only pictures, and a removed one is remembered as removed', () => {
  writeJSON('dnd.chars', { c1: { id: 'c1' } });
  for (const bad of ['"><img onerror=x>', 'PHN2Zz4=', 5, `UklGR${'A'.repeat(60_000)}`]) importPortrait('c1', bad);
  assert.equal(portrait('c1'), null);
  importPortrait('c1', 'UklGRAAA');
  const first = portrait('c1');
  assert.equal(first.data, 'UklGRAAA');
  assert.match(faceHtml('c1'), /<img src="data:image\/webp;base64,UklGRAAA"/);
  removePortrait('c1');
  assert.equal(portrait('c1').data, '');
  assert.notEqual(portrait('c1').v, first.v);
  assert.ok(!faceHtml('c1', 'shared').includes('<img')); // not the one the party still has
  assert.match(faceHtml('other', 'shared'), /data-pic="shared"/);
  assert.equal(drawnFace('c1'), drawnFace('c1'));
});
