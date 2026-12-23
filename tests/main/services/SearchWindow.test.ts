import test from 'node:test';
import assert from 'node:assert/strict';
import { searchBlocks, searchWindowStart, SHIFT_ROWS, WINDOW_ROWS } from '../../../src/renderer/utils/searchWindow.ts';

test('jump keeps both ends of a disk result set in a full window when possible', () => {
  assert.equal(searchWindowStart(1, 500000), 0);
  assert.equal(searchWindowStart(500000, 500000), 500000 - WINDOW_ROWS);
  assert.equal(searchWindowStart(10, 10), 0);
  for (const position of [1, 2, 36, 37, 240000, 499999, 500000]) {
    const start = searchWindowStart(position, 500000);
    assert.ok(start !== null);
    assert.ok(start >= 0 && start + WINDOW_ROWS <= 500000);
    assert.ok(position > start && position <= start + WINDOW_ROWS);
  }
});

test('invalid positions never start a disk read', () => {
  for (const position of [0, -5, NaN, 0.5, 51, Infinity]) {
    assert.equal(searchWindowStart(position, 50), null);
  }
});

test('table blocks preserve the shared row anchor when the disk window shifts', () => {
  const blocks = [...searchBlocks(WINDOW_ROWS, false, true)];
  assert.deepEqual(blocks, [{ start: 0, end: SHIFT_ROWS }, { start: SHIFT_ROWS, end: WINDOW_ROWS }]);
  assert.deepEqual([...searchBlocks(SHIFT_ROWS + 1, true, true)].at(-1), { start: SHIFT_ROWS, end: SHIFT_ROWS + 1 });
});

test('ordinary and disk-backed searches share block boundaries but keep distinct empty states', () => {
  assert.deepEqual([...searchBlocks(0)], []);
  assert.deepEqual([...searchBlocks(0, true)], [{ start: 0, end: 0 }]);
  assert.deepEqual([...searchBlocks(13)], [{ start: 0, end: 6 }, { start: 6, end: 12 }, { start: 12, end: 13 }]);
  assert.deepEqual([...searchBlocks(12, true)], [...searchBlocks(12)]);
});
