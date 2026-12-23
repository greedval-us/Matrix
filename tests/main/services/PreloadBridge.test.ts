import { required } from './RendererFixtures.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { preloadFixture } from './PreloadFixtures.ts';
import { IPC_CHANNELS } from '../../../src/shared/constants/ipcChannels.ts';
import { assertRendererStoreKey } from '../../../src/main/services/rendererStorePolicy.ts';

test('preload exposes fixed actions and strips privileged events from subscriptions', async () => {
  type Listener = (event: unknown, payload: { tabId: string }) => void;
  let listener: Listener | undefined;
  let removed;
  let request;
  const renderer = {
    invoke: async (...args: unknown[]) => { request = args; return 'ok'; },
    send() {},
    on(channel: string, handler: Listener) { assert.equal(channel, IPC_CHANNELS.search.progress); listener = handler; },
    removeListener(channel: string, handler: Listener) { removed = [channel, handler]; },
  };
  const apis = preloadFixture(renderer);
  assert.equal(await apis.searchAPI.run('tab', { number: '123' }), 'ok');
  assert.deepEqual(request, [IPC_CHANNELS.search.run, 'tab', { number: '123' }]);
  let received;
  const unsubscribe = apis.searchAPI.onProgress((...args) => { received = args; });
  required(listener)({ sender: 'privileged' }, { tabId: 'tab' });
  assert.deepEqual(received, [{ tabId: 'tab' }]);
  unsubscribe();
  assert.deepEqual(removed, [IPC_CHANNELS.search.progress, listener]);
  assert.equal('invoke' in apis.searchAPI, false);
});

test('generic renderer storage accepts collections and blocks connection secrets', () => {
  assert.equal(assertRendererStoreKey('notes'), 'notes');
  assert.throws(() => assertRendererStoreKey('searchServer'), /недоступ/);
  assert.throws(() => assertRendererStoreKey('searchServer.apiKey'), /недоступ/);
  assert.throws(() => assertRendererStoreKey('__proto__'), /недоступ/);
});

test('records preload API exposes only named record and attachment actions', async () => {
  const calls: unknown[][] = [];
  const { recordsAPI } = preloadFixture({ invoke: async (...args: unknown[]) => { calls.push(args); return true; } });
  assert.deepEqual(Object.keys(recordsAPI).sort(), ['createRecord', 'deleteRecord', 'downloadFile', 'getCapabilities', 'list', 'listFiles', 'readPage', 'removeFile', 'updateRecord', 'uploadFiles']);
  const query: Parameters<typeof recordsAPI.list>[0] = { query: 'Иван', page: 2, pageSize: 25, sort: { key: 'имя', direction: 'asc' } };
  const row = { rowId: 'row-1' };
  const file = { ...row, fileId: 'file-1' };
  await recordsAPI.getCapabilities();
  await recordsAPI.list(query);
  await recordsAPI.listFiles(row);
  await recordsAPI.readPage(query);
  await recordsAPI.uploadFiles(row);
  await recordsAPI.downloadFile(file);
  await recordsAPI.removeFile(file);
  assert.deepEqual(calls, [
    [IPC_CHANNELS.records.getCapabilities], [IPC_CHANNELS.records.list, query], [IPC_CHANNELS.records.listFiles, row], [IPC_CHANNELS.records.readPage, query],
    [IPC_CHANNELS.records.uploadFiles, row], [IPC_CHANNELS.records.downloadFile, file], [IPC_CHANNELS.records.removeFile, file],
  ]);
  assert.equal('read' in recordsAPI, false);
  assert.equal('write' in recordsAPI, false);
});
