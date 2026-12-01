import { test } from 'node:test';
import assert from 'node:assert/strict';
import { featureKey } from '../../site/js/views/klass.js';

test('featureKey matches table names to Base headings', () => {
  assert.equal(featureKey('Level 3: Improved Critical'), 'improved-critical');
  assert.equal(featureKey('Improved Critical'), 'improved-critical');
  assert.equal(featureKey('Extra Attack (2)'), 'extra-attack');
  assert.equal(featureKey("Tinker's Magic"), 'tinker-s-magic');
});
