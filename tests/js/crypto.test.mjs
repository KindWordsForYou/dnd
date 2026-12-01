import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveKey, decryptBlob, exportKey, importKey } from '../../site/js/crypto.js';

const blob = JSON.parse(readFileSync(new URL('../fixtures/vector.enc.json', import.meta.url), 'utf8'));

test('decrypts the python-made vector', async () => {
  const key = await deriveKey('test-password', blob);
  assert.deepEqual(await decryptBlob(blob, key), { hello: 'world' });
});

test('wrong password rejects', async () => {
  const key = await deriveKey('nope', blob);
  await assert.rejects(decryptBlob(blob, key));
});

test('export/import key roundtrip', async () => {
  const key = await deriveKey('test-password', blob);
  const again = await importKey(await exportKey(key));
  assert.deepEqual(await decryptBlob(blob, again), { hello: 'world' });
});
