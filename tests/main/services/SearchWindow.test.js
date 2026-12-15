import test from 'node:test';
import assert from 'node:assert/strict';
import { searchWindowStart, WINDOW_ROWS } from '../../../src/renderer/utils/searchWindow.ts';

test('jump keeps both ends of a disk result set in a full window when possible', () => {
  assert.equal(searchWindowStart(1, 500000), 0);
  assert.equal(searchWindowStart(500000, 500000), 500000 - WINDOW_ROWS);
  assert.equal(searchWindowStart(10, 10), 0);
  for (const position of [1, 2, 36, 37, 240000, 499999, 500000]) {
    const start = searchWindowStart(position, 500000);
    assert.ok(start >= 0 && start + WINDOW_ROWS <= 500000);
    assert.ok(position > start && position <= start + WINDOW_ROWS);
  }
});

test('invalid positions never start a disk read', () => {
  for (const position of [0, -5, NaN, 0.5, 51, Infinity]) {
    assert.equal(searchWindowStart(position, 50), null);
  }
});
