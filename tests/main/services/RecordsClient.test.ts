import { required } from './RendererFixtures.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRecordsPage } from '../../../src/renderer/services/RecordsService.ts';
import { workflowFixture, rendererWithApi, type Overrides } from './RecordsWorkflowFixtures.ts';
import type { PageRequest, Attachment } from '../../../src/renderer/services/records/recordsTypes';
import type { ListTimers } from '../../../src/renderer/services/records/recordsListWorkflow';
import { getRecordValue, formatRecordValue, formatAttachmentSize } from '../../../src/renderer/utils/records.ts';

const capabilities = { available: true, list: true, upload: true, download: true, remove: true, message: '' };
const file = { id: 'file-1', name: 'report.pdf', size: 0, mimeType: '' };
const row = { id: 'row-1', values: { score: 2 }, files: [file] };
const page = (rows: Array<typeof row & { fileCount?: number }> = [row], total = rows.length) => ({ columns: [{ key: 'score', label: 'Оценка', type: 'number', sortable: true }], rows, total });
type FixturePage = ReturnType<typeof page>;
function setup(overrides: Overrides = {}, timers: Partial<ListTimers> = {}) {
  return workflowFixture(page(), capabilities, overrides, timers);
}

test('a late attachment reply does not replace a refreshed row with the same ID', async () => {
  const reply = Promise.withResolvers<Attachment[]>();
  const { state, actions } = setup({
    list: async () => page([{ ...row, fileCount: 1, files: [] }]),
    listFiles: () => reply.promise,
  });
  await actions.initialize();
  const loading = actions.loadFiles(required(state.rows[0]));
  await actions.refresh();
  reply.resolve([file]);
  await loading;
  assert.deepEqual(required(state.rows[0]).files, []);
  assert.equal(required(state.rows[0]).fileCount, 1);
});

test('a deferred attachment count prevents deletion and failed loading is retryable', async () => {
  let attempts = 0, deletes = 0;
  const { state, actions } = setup({
    list: async () => page([{ ...row, fileCount: 1, files: [] }]),
    getCapabilities: async () => ({ ...capabilities, delete: true }),
    deleteRecord: async () => { deletes++; return { deleted: true }; },
    listFiles: async () => { if (++attempts === 1) throw new Error('offline'); return []; },
  });
  await actions.initialize();
  actions.requestDelete(required(state.rows[0]));
  await actions.confirmDelete();
  assert.equal(deletes, 0);
  actions.closeDelete();
  await actions.loadFiles(required(state.rows[0]));
  assert.equal(required(state.rows[0]).filesError, 'offline');
  await actions.loadFiles(required(state.rows[0]));
  assert.equal(required(state.rows[0]).fileCount, undefined);
  assert.equal(required(state.rows[0]).filesError, undefined);
});

test('unknown columns are derived from all rows and reserved-looking fields stay ordinary values', () => {
  const result = normalizeRecordsPage({ total: 2, rows: [
    { id: 0, values: JSON.parse('{"files":"ordinary data","__proto__":"own value","zero":0}'), files: [file] },
    { id: 'row-2', values: { later_column: false } },
  ] }, { pageSize: 25 });
  assert.deepEqual(result.columns.map(column => column.key), ['files', '__proto__', 'zero', 'later_column']);
  assert.equal(required(result.rows[0]).id, '0');
  assert.equal(getRecordValue(required(result.rows[0]), '__proto__'), 'own value');
  assert.equal(getRecordValue(required(result.rows[1]), 'constructor'), null);
  assert.equal(formatRecordValue(getRecordValue(required(result.rows[0]), 'zero')), '0');
  assert.equal(formatRecordValue(false), 'Нет');
  assert.equal(formatAttachmentSize(0), '0 Б');
});

test('stable row/file IDs and schema uniqueness are required before rendering attachments', () => {
  assert.throws(() => normalizeRecordsPage({ rows: [{ values: {} }], total: 1 }, { pageSize: 25 }), /идентификатор/);
  assert.throws(() => normalizeRecordsPage({ rows: [row, row], total: 2 }, { pageSize: 25 }), /Повторяющиеся/);
  assert.throws(() => normalizeRecordsPage({ rows: [{ ...row, files: [file, file] }], total: 1 }, { pageSize: 25 }), /Повторяющиеся/);
  assert.throws(() => normalizeRecordsPage({ ...page(), columns: [{ key: 'score' }, { key: 'score' }] }, { pageSize: 25 }), /столбцов/);
  assert.throws(() => normalizeRecordsPage(page([row], 0), { pageSize: 25 }), /количество/);
  assert.throws(() => normalizeRecordsPage(page([{ ...row, id: 'row\u0000bad' }]), { pageSize: 25 }), /идентификатор/);
});

test('client service forwards server pagination/search/sort and requires confirmed file outcomes', async () => {
  let received;
  const service = rendererWithApi({
    list: async request => { received = request; return page(); },
    removeFile: async () => ({ removed: false }),
    downloadFile: async () => ({ cancelled: true }),
    uploadFiles: async () => ({ cancelled: true }),
  });
  const request: PageRequest = { query: 'server query', page: 3, pageSize: 25, sort: { key: 'score', direction: 'desc' } };
  await service.list(request);
  assert.equal(received, request);
  await assert.rejects(service.removeFile({ rowId: row.id, fileId: file.id }), /не подтвердил/);
  assert.deepEqual(await service.downloadFile({ rowId: row.id, fileId: file.id }), { cancelled: true, saved: false });
  assert.deepEqual(await service.uploadFiles({ rowId: row.id }), { cancelled: true, files: [] });
});

test('unconfigured client is honest and never requests rows or opens file dialogs', async () => {
  let requests = 0;
  const { state, actions } = setup({ getCapabilities: async () => ({ available: false, list: false }), list: async () => { ++requests; return page(); } });
  await actions.initialize();
  await actions.upload(row);
  assert.equal(requests, 0);
  assert.deepEqual(state.rows, []);
  assert.equal(state.connecting, false);
  actions.dispose();
});

test('late page replies and errors cannot overwrite a newer search result', async () => {
  const older = Promise.withResolvers<FixturePage>();
  const newer = Promise.withResolvers<FixturePage>();
  let requests = 0;
  const { state, actions } = setup({ list: () => (++requests === 1 ? older.promise : newer.promise) });
  const initial = actions.initialize();
  await Promise.resolve();
  state.query = 'new query';
  const refresh = actions.refresh();
  newer.resolve(page([{ ...row, id: 'new-row' }]));
  await refresh;
  older.reject(new Error('stale failure'));
  await initial;
  assert.equal(required(state.rows[0]).id, 'new-row');
  assert.equal(state.error, '');
  assert.equal(state.loading, false);
  actions.dispose();
});

test('search is debounced and invalidates pending replies immediately', async () => {
  const queued = new Map<ReturnType<typeof setTimeout>, () => void>();
  const queries: string[] = [];
  const { state, actions } = setup({ list: async request => { queries.push(request.query); return page(); } }, {
    setTimer: callback => {
      const id = setTimeout(() => {}, 0);
      clearTimeout(id);
      queued.set(id, callback);
      return id;
    },
    clearTimer: id => { if (id) queued.delete(id); },
  });
  await actions.initialize();
  actions.setQuery('first');
  actions.setQuery(' second ');
  assert.equal(queued.size, 1);
  assert.equal(state.page, 1);
  await required([...queued.values()][0])();
  assert.deepEqual(queries, ['', 'second']);
  actions.dispose();
  assert.equal(queued.size, 0);
});

test('sort, page size and page controls use the full server result, not a local page subset', async () => {
  const requests: PageRequest[] = [];
  const { state, actions } = setup({ list: async request => { requests.push(request); return page([row], 101); } });
  await actions.initialize();
  await actions.setPage(4);
  assert.equal(required(requests.at(-1)).page, 4);
  await actions.setSort('score');
  assert.deepEqual(required(requests.at(-1)).sort, { key: 'score', direction: 'asc' });
  assert.equal(state.page, 1);
  await actions.setSort('score');
  assert.equal(required(requests.at(-1)).sort?.direction, 'desc');
  await actions.setPageSize(50);
  assert.equal(required(requests.at(-1)).pageSize, 50);
  assert.equal(required(requests.at(-1)).page, 1);
  const count = requests.length;
  actions.setPageSize(999);
  actions.setSort('unknown column');
  assert.equal(requests.length, count);
  actions.dispose();
});

test('a deleted last server page is recovered using the new last page', async () => {
  const requests: PageRequest[] = [];
  const { state, actions } = setup({ list: async request => { requests.push(request); return request.page === 1 ? page() : page([], 1); } });
  await actions.initialize();
  state.total = 51;
  await actions.setPage(3);
  assert.deepEqual(requests.map(request => request.page), [1, 3, 1]);
  assert.equal(state.page, 1);
  assert.equal(required(state.rows[0]).id, row.id);
  assert.equal(state.loading, false);
  actions.dispose();
});

test('column filters combine with quick search and stay active across pages and sorting', async () => {
  const requests: PageRequest[] = [];
  const { state, actions } = setup({
    getCapabilities: async () => ({ ...capabilities, columnFilters: true }),
    list: async request => {
      requests.push(request);
      return { ...page([row], 101), columns: [{ key: 'location', label: 'location', type: 'text', sortable: true }, { key: 'initiator', label: 'initiator', type: 'text', sortable: true }] };
    },
  });
  await actions.initialize();
  await actions.setPage(4);
  state.query = ' quick ';
  const filters = { location: 'В РФ', initiator: ' Отдел ' };
  await actions.setFilters(filters);
  assert.deepEqual(requests.at(-1), {
    query: 'quick', filters: { location: 'В РФ', initiator: 'Отдел' }, sort: null, page: 1, pageSize: 25,
  });
  await actions.setSort('location');
  await actions.setPage(2);
  assert.equal(required(requests.at(-1)).page, 2);
  assert.deepEqual(required(requests.at(-1)).filters, state.filters);
  await actions.setFilters({});
  assert.equal(required(requests.at(-1)).query, 'quick');
  assert.equal(required(requests.at(-1)).filters, undefined);
  actions.dispose();
});

test('cancelled upload/download are normal outcomes without false success notices', async () => {
  let listCalls = 0;
  const { state, actions } = setup({
    list: async () => { ++listCalls; return page(); },
    uploadFiles: async () => ({ cancelled: true, files: [] }), downloadFile: async () => ({ cancelled: true, saved: false }),
  });
  await actions.initialize();
  await actions.upload(row);
  await actions.download({ row, file });
  assert.equal(state.notice, '');
  assert.equal(state.error, '');
  assert.equal(listCalls, 1);
  assert.equal(required(state.rows[0]).files.length, 1);
  assert.deepEqual(state.pendingRows, []);
  actions.dispose();
});

test('confirmed upload is retained when the following refresh fails', async () => {
  const uploaded = { id: 'new-file', name: 'archive.zip', size: 12, mimeType: '' };
  let listCalls = 0;
  const { state, actions } = setup({
    list: async () => { if (++listCalls > 1) throw new Error('refresh offline'); return page(); },
    uploadFiles: async () => ({ cancelled: false, files: [uploaded] }),
  });
  await actions.initialize();
  await actions.upload(row);
  assert.deepEqual(required(state.rows[0]).files.map(item => item.id), [file.id, uploaded.id]);
  assert.equal(state.notice, 'Файлы добавлены.');
  assert.equal(state.error, 'refresh offline');
  assert.deepEqual(state.pendingRows, []);
  actions.dispose();
});

test('failed deletion keeps the file and confirmation open for retry', async () => {
  const { state, actions } = setup({ removeFile: async () => { throw new Error('access denied'); } });
  await actions.initialize();
  actions.requestRemove({ row, file });
  await actions.confirmRemove();
  assert.equal(required(state.deleteTarget).file.id, file.id);
  assert.equal(state.deleteError, 'access denied');
  assert.equal(required(state.rows[0]).files.length, 1);
  assert.equal(state.deleteBusy, false);
  assert.equal(state.notice, '');
  assert.deepEqual(state.pendingRows, []);
  actions.closeRemove();
  assert.equal(state.deleteTarget, null);
  actions.dispose();
});

test('delete confirmation locks the row and double-submit until remote confirmation', async () => {
  const deletion = Promise.withResolvers<void>();
  let calls = 0;
  let removed = false;
  const { state, actions } = setup({
    list: async () => page([{ ...row, files: removed ? [] : [file] }]),
    removeFile: async () => { ++calls; await deletion.promise; removed = true; return { removed: true }; },
  });
  await actions.initialize();
  actions.requestRemove({ row, file });
  const pending = actions.confirmRemove();
  actions.closeRemove();
  await actions.confirmRemove();
  assert.equal(calls, 1);
  assert.equal(state.deleteBusy, true);
  assert.ok(state.deleteTarget);
  assert.equal(required(state.rows[0]).files.length, 1);
  deletion.resolve();
  await pending;
  assert.equal(state.deleteTarget, null);
  assert.equal(required(state.rows[0]).files.length, 0);
  assert.equal(state.notice, 'Файл удалён.');
  assert.deepEqual(state.pendingRows, []);
  actions.dispose();
});

test('unmounted page ignores late data replies and scheduled searches', async () => {
  const reply = Promise.withResolvers<FixturePage>();
  const { state, actions } = setup({ list: () => reply.promise });
  const initial = actions.initialize();
  await Promise.resolve();
  actions.dispose();
  reply.resolve(page());
  await initial;
  assert.deepEqual(state.rows, []);
});
