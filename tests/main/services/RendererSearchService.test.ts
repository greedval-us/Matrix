import {
  searchService,
  required,
  indexStatus,
  type SearchApi,
  type ProgressListener,
} from './RendererFixtures.ts';
import type { SearchItem, SearchResponse, TabId } from '../../../src/shared/ipc/search';
import assert from 'node:assert/strict';
import test from 'node:test';

type Finish = (response: SearchResponse) => void;
const record = (value: string): SearchItem => ({
  field_labels: {},
  object_data: { source_name: 'source', fields: { value } },
});

test('numeric and string session IDs have independent lifetimes and cancellation', async () => {
  const pending = new Map<TabId, Finish>();
  const cancelled: TabId[] = [];
  const service = searchService({
    createClient: async () => indexStatus(),
    destroyClient: async () => true,
    onProgress: () => () => {},
    run: (id) => new Promise((resolve) => pending.set(id, resolve)),
    cancel: (id) => cancelled.push(id),
  });
  await service.createClient(1);
  await service.createClient('1');
  const numeric = service.search(1, {});
  service.cancelSearch('1');
  assert.deepEqual(cancelled, []);

  const textual = service.search('1', {});
  service.cancelSearch('1');
  required(pending.get('1'))({ cancelled: true });
  await textual;
  await service.destroyClient('1');
  await assert.rejects(service.search('1', {}), /Client not found/);
  await assert.rejects(service.search(1, {}), /уже выполняется/);
  service.cancelSearch(1);
  assert.deepEqual(cancelled, ['1', 1]);
  required(pending.get(1))({ cancelled: true });
  await numeric;
});

test('a replaced client cannot consume progress or clear the new search in the same tab', async () => {
  const listeners = new Set<ProgressListener>();
  const replies: Finish[] = [];
  const service = searchService({
    createClient: async () => indexStatus(),
    onProgress(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    run: () => new Promise((resolve) => replies.push(resolve)),
  });
  const chunks: string[] = [];
  await service.createClient(1);
  const previous = service.search(1, {}, { onChunk: () => chunks.push('previous') });
  await service.createClient(1);
  const current = service.search(1, {}, { onChunk: () => chunks.push('current') });
  for (const listener of listeners) listener({ tabId: 1, type: 'chunk', items: [], received: 0 });
  required(replies[0])({ cancelled: true });
  await previous;
  assert.equal(service.isSearching.has(1), true);
  required(replies[1])({});
  await current;
  assert.deepEqual(chunks, ['current']);
  assert.equal(listeners.size, 0);
});

test('renderer delivers progress only to its tab and rejects another search until cancellation settles', async () => {
  let listener: ProgressListener | undefined;
  const { promise, resolve: complete } = Promise.withResolvers<SearchResponse>();
  let removed = 0,
    cancelled = 0,
    calls = 0;
  const api: Partial<SearchApi> = {
    createClient: async () => indexStatus({ status: 'running' }),
    onProgress: (callback) => {
      listener = callback;
      return () => {
        removed++;
      };
    },
    run: () => {
      calls++;
      return promise;
    },
    cancel: () => {
      cancelled++;
    },
  };
  const service = searchService(api);
  await service.createClient(1);
  const received: { items: SearchItem[]; count: number }[] = [];
  const searching = service.search(
    1,
    { number: '70000000000' },
    { onChunk: (items, count) => received.push({ items, count }) },
  );

  required(listener)({ tabId: 2, type: 'chunk', items: [record('wrong')], received: 1 });
  required(listener)({ tabId: 1, type: 'chunk', items: [record('right')], received: 1 });
  service.cancelSearch(1);
  await assert.rejects(service.search(1, {}), /уже выполняется/);
  complete({ cancelled: true });
  const result = await searching;

  assert.deepEqual(received, [{ items: [record('right')], count: 1 }]);
  assert.equal(cancelled, 1);
  assert.equal(calls, 1);
  assert.equal(removed, 1);
  assert.equal(service.isSearching.has(1), false);
  assert.equal(result.meta.cancelled, true);
});

test('a streamed search receives its final chunk when the invoke reply arrives first', async () => {
  let listener: ProgressListener | undefined;
  const meta = { returned_hits: '2' };
  const service = searchService({
    createClient: async () => indexStatus(),
    onProgress(callback) {
      listener = callback;
      return () => {
        listener = undefined;
      };
    },
    run: async () => ({ meta, streamed: true }),
  });
  await service.createClient(1);
  const received: SearchItem[] = [];
  const searching = service.search(
    1,
    { number: '123' },
    {
      onChunk: (items) => received.push(...items),
    },
  );

  required(listener)({ tabId: 1, type: 'chunk', items: [record('first')], received: 1 });
  await new Promise((resolve) => setImmediate(resolve));
  required(listener)({ tabId: 2, type: 'completed', meta, received: 2 });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(service.isSearching.has(1), true, 'The invoke reply must not end the result stream');
  required(listener)({ tabId: 1, type: 'chunk', items: [record('last')], received: 1 });
  required(listener)({ tabId: 1, type: 'completed', meta, received: 2 });

  assert.deepEqual(await searching, { meta });
  assert.deepEqual(received, [record('first'), record('last')]);
  assert.equal(listener, undefined);
  assert.equal(service.isSearching.has(1), false);
});

test('renderer removes progress listener when server rejects the request', async () => {
  let removed = false;
  const service = searchService({
    createClient: async () => indexStatus(),
    onProgress: () => () => {
      removed = true;
    },
    run: async () => {
      throw new Error('server unavailable');
    },
  });
  await service.createClient(1);

  await assert.rejects(service.search(1, {}), /server unavailable/);

  assert.equal(removed, true);
  assert.equal(service.isSearching.has(1), false);
});

test('listener setup failure releases the tab so a subsequent search can run', async () => {
  let failSetup = true;
  const service = searchService({
    createClient: async () => indexStatus(),
    onProgress() {
      if (failSetup) throw new Error('listener unavailable');
      return () => {};
    },
    run: async () => ({ returned_hits: '0' }),
  });
  await service.createClient(1);
  await assert.rejects(service.search(1, {}), /listener unavailable/);
  failSetup = false;
  assert.equal((await service.search(1, {})).meta.returned_hits, '0');
});

test('listener cleanup failure releases the tab and preserves the request error', async () => {
  const service = searchService({
    createClient: async () => indexStatus(),
    onProgress: () => () => {
      throw new Error('listener cleanup failed');
    },
    run: async () => {
      throw new Error('request failed');
    },
  });
  await service.createClient(1);
  await assert.rejects(service.search(1, {}), /request failed/);
  assert.equal(service.isSearching.has(1), false);
});
