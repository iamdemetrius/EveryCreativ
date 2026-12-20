import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tierFor } from '../lib/spots.js';

const steps = [
  { price: 45, spots: 25 }, { price: 75, spots: 50 }, { price: 95, spots: 75 },
  { price: 135, spots: 100 }, { price: 155, spots: 150 }, { price: 165 },
];

test('spots left move with sales and roll into the next price', () => {
  assert.deepEqual([tierFor(steps, 0).price, tierFor(steps, 0).left], [45, 25]);
  assert.deepEqual([tierFor(steps, 1).price, tierFor(steps, 1).left], [45, 24]);
  assert.deepEqual([tierFor(steps, 24).price, tierFor(steps, 24).left], [45, 1]);
  assert.deepEqual([tierFor(steps, 25).price, tierFor(steps, 25).left], [75, 50]);
  assert.deepEqual([tierFor(steps, 26).price, tierFor(steps, 26).left], [75, 49]);
  assert.deepEqual([tierFor(steps, 75).price, tierFor(steps, 75).left], [95, 75]);
  assert.deepEqual([tierFor(steps, 399).price, tierFor(steps, 399).left], [155, 1]);
  assert.deepEqual([tierFor(steps, 400).price, tierFor(steps, 400).left], [165, null]);
  assert.deepEqual([tierFor(steps, 9999).price, tierFor(steps, 9999).left], [165, null]);
  assert.deepEqual(tierFor(steps, 30).steps.map((s) => s.state), ['gone', 'now', 'later', 'later', 'later', 'later']);
});
