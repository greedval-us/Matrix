import {
  installDesktop,
  required,
  type ProgressListener,
  type SearchMock,
} from './RendererFixtures.ts';
import type { SearchMeta, SearchQuery } from '../../../src/shared/ipc/search';
import type { FileData } from '../../../src/shared/ipc/files';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { usePackagesSearchStoreUI } from '../../../src/renderer/stores/uistore/packejesSearchStoreUI.ts';
import TxtExportServiceFS from '../../../src/renderer/services/export/TxtExportServiceFS.ts';

interface Setup extends Pick<SearchMock, 'createClient' | 'run' | 'destroyClient'> {
  openFolder?(): Promise<string | null>;
  responseMeta?: SearchMeta;
}

function setup({
  destroyClient = async () => {},
  openFolder = async () => 'C:/exports',
  run,
  responseMeta = { returned_hits: '1', partial: true },
  createClient = async () => ({}),
}: Setup = {}) {
  let progress: ProgressListener;
  const writes: { path: string; content: FileData }[] = [];
  installDesktop({
    searchAPI: {
      createClient,
      destroyClient,
      cancel: () => {},
      onProgress: (callback) => {
        progress = callback;
        return () => {};
      },
      run:
        run ||
        (async (id, payload) => {
          progress({
            tabId: id,
            type: 'chunk',
            items: [
              {
                field_labels: {},
                object_data: { source_name: 'test', fields: { number: required(payload.number) } },
              },
            ],
            received: 1,
          });
          return responseMeta;
        }),
    },
    fileDialog: { openFolder },
    fileAPI: {
      write: async (path, content) => {
        writes.push({ path, content });
        return true;
      },
    },
  });
  setActivePinia(createPinia());
  return { store: usePackagesSearchStoreUI(), writes };
}

test('batch search preserves repeated queries in separate files and labels partial responses', async () => {
  const { store, writes } = setup();
  store.queryText = '70000000000\n70000000000';

  await store.runSearch();

  assert.deepEqual(
    writes.map((file) => file.path),
    ['C:/exports/1-70000000000.txt', 'C:/exports/2-70000000000.txt'],
  );
  assert.ok(
    writes.every(
      (file) => typeof file.content === 'string' && file.content.includes('70000000000'),
    ),
  );
  assert.ok(store.logs.some((log) => log.includes('выдача частичная')));
  assert.equal(store.progress?.total, 2);
  assert.equal(store.progress?.processed, 2);
  assert.equal(store.progress?.partial, 2);
  assert.equal(store.progress?.files, 2);
  assert.equal(store.isRunning, false);
});

test('batch progress counts failures independently of files and never reports a cancelled dialog as a job', async () => {
  const { store } = setup({ run: async () => { throw new Error('offline'); } });
  store.queryText = '79000000000\n79000000001';
  await store.runSearch();
  assert.equal(store.progress?.failed, 2);
  assert.equal(store.progress?.processed, 2);
  assert.equal(store.progress?.files, 0);
  store.resetState();
  assert.equal(store.progress, null);
  const cancelled = setup({ openFolder: async () => null }).store;
  cancelled.queryText = '79000000000';
  await cancelled.runSearch();
  assert.equal(cancelled.progress, null);
});

test('batch export reports a server result limit independently of index progress', async () => {
  const { store, writes } = setup({
    responseMeta: { returned_hits: '1', total_hits: '12', partial: false },
  });
  store.queryText = '70000000000';
  await store.runSearch();
  assert.equal(writes.length, 1);
  assert.ok(store.logs.some((line) => line.includes('Получено 1 из 12')));
  assert.ok(store.logs.every((line) => !line.includes('индекс')));
});

test('stopping during folder selection prevents creating a client and duplicate jobs', async () => {
  const { promise, resolve: selected } = Promise.withResolvers<string>();
  let folderCalls = 0,
    clientCalls = 0;
  const { store, writes } = setup({
    openFolder: () => {
      folderCalls++;
      return promise;
    },
    createClient: async () => {
      clientCalls++;
      return {};
    },
  });
  store.queryText = '70000000000';
  const pending = store.runSearch();

  await store.runSearch();
  store.cancelSearch();
  selected('C:/exports');
  await pending;

  assert.equal(folderCalls, 1);
  assert.equal(clientCalls, 0);
  assert.equal(writes.length, 0);
  assert.equal(store.isRunning, false);
});

test('a batch without export formats never asks for a folder', async () => {
  let opened = false;
  const { store } = setup({
    openFolder: async () => {
      opened = true;
      return null;
    },
  });
  store.queryText = '70000000000';
  store.formats.txt = false;

  await store.runSearch();

  assert.equal(opened, false);
  assert.ok(store.logs.some((log) => log.includes('формат')));
});

test('stopping while export prepares content prevents writing that file', async (t) => {
  const { promise: content, resolve: contentReady } = Promise.withResolvers<string>();
  const { promise: started, resolve: exportStarted } = Promise.withResolvers<void>();
  t.mock.method(TxtExportServiceFS.prototype, 'export', () => {
    exportStarted();
    return content;
  });
  const { store, writes } = setup();
  store.queryText = '70000000000';
  const running = store.runSearch();
  await started;
  store.cancelSearch();
  contentReady('prepared content');
  await running;
  assert.deepEqual(writes, []);
  assert.equal(store.isRunning, false);
});

test('batch removes empty rows while preserving raw whitespace and repeated values', async () => {
  const payloads: SearchQuery[] = [];
  const { store, writes } = setup({
    run: async (_id, payload) => {
      payloads.push(payload);
      return { returned_hits: '0' };
    },
  });
  store.queryText = '\r\n 70000000000 \r\n  \r\n 70000000000 \r\n';
  await store.runSearch();
  assert.deepEqual(payloads, [{ number: ' 70000000000 ' }, { number: ' 70000000000 ' }]);
  assert.equal(writes.length, 2);
});

test('batch continues after one rejected query and closes the shared client once', async () => {
  let calls = 0,
    destroyed = 0;
  const { store, writes } = setup({
    destroyClient: async () => {
      destroyed++;
    },
    run: async () => {
      if (++calls === 1) throw new Error('query unavailable');
      return { returned_hits: '0' };
    },
  });
  store.queryText = 'first\nsecond';
  await store.runSearch();
  assert.equal(calls, 2);
  assert.equal(destroyed, 1);
  assert.deepEqual(
    writes.map(({ path }) => path),
    ['C:/exports/2-second.txt'],
  );
  assert.ok(store.logs.some((line) => line.includes('Ошибка запроса 1: query unavailable')));
  assert.equal(store.isRunning, false);
});
