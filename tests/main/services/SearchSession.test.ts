import assert from 'node:assert/strict';
import test from 'node:test';
import { withSearchClient } from '../../../src/renderer/services/search/searchSession.ts';

const cleanupError = new Error('cleanup failed');
const client = {
  async createClient() {},
  async destroyClient() { throw cleanupError; },
};

test('a failed cleanup cannot replace even a falsy rejection from the search', async () => {
  const result = await withSearchClient(client, 1, () => Promise.reject(null)).catch(reason => reason);
  assert.equal(result, null);
});

test('a successful search surfaces cleanup failure unless a caller handles the warning', async () => {
  await assert.rejects(withSearchClient(client, 1, async () => 42), cleanupError);
  const warnings: unknown[] = [];
  const result = await withSearchClient(client, 1, async () => 42, { onCleanupError: error => warnings.push(error) });
  assert.equal(result, 42);
  assert.deepEqual(warnings, [cleanupError]);
});
