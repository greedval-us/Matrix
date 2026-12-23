import assert from 'node:assert/strict';
import test from 'node:test';
import { effectScope, nextTick, reactive, shallowRef } from 'vue';
import { useRecordDetails } from '../../../src/renderer/composables/useRecordDetails.ts';

test('details follow the refreshed row and stop fetching attachments when filters change', async t => {
  const scope = effectScope();
  t.after(() => scope.stop());
  const row = { id: '1', fileCount: 1, files: [], values: {} };
  const table = reactive({ rows: [row], page: 1, pageSize: 25, query: '', filters: {}, sort: null });
  const requests: import('../../../src/renderer/services/records/recordsTypes').Row[] = [];
  const details = scope.run(() => useRecordDetails(table, current => requests.push(current), shallowRef(null)));
  assert.ok(details);
  await details.toggleDetails(row.id, 'details');
  assert.equal(requests.length, 1);
  assert.equal(requests[0], table.rows[0]);

  table.rows = [{ ...row, fileCount: 2 }];
  await nextTick();
  assert.equal(requests.length, 2);
  assert.equal(requests[1], table.rows[0]);

  table.filters = { note: 'обновлено' };
  table.rows = [{ ...row }];
  await nextTick();
  assert.equal(details.expandedId.value, null);
  assert.equal(requests.length, 2);
});
