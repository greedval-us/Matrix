import { installDesktop, required } from './RendererFixtures.ts';
import type { TabId, IndexStatus, SearchResponse } from '../../../src/shared/ipc/search';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { useSearchStore } from '../../../src/renderer/stores/searchStore.ts';

test('loading remains true until every overlapping connection action finishes', async () => {
  const connections = new Map<TabId, (status: Partial<IndexStatus>) => void>();
  installDesktop({
    searchAPI: {
      createClient: (id) => new Promise((resolve) => connections.set(id, resolve)),
    },
  });
  setActivePinia(createPinia());
  const store = useSearchStore();
  const first = store.createClient(1);
  const second = store.createClient(2);
  required(connections.get(1))({ status: 'ready' });
  await first;
  assert.equal(store.state.isLoading, true);
  required(connections.get(2))({ status: 'ready' });
  await second;
  assert.equal(store.state.isLoading, false);
});

test('rejecting a duplicate request does not clear the running request state', async () => {
  const { promise, resolve: complete } = Promise.withResolvers<SearchResponse>();
  installDesktop({
    searchAPI: {
      createClient: async () => ({}),
      onProgress: () => () => {},
      run: () => promise,
    },
  });
  setActivePinia(createPinia());
  const store = useSearchStore();
  await store.createClient(1);
  const running = store.search(1, {});
  await assert.rejects(store.search(1, {}), /уже выполняется/);
  assert.equal(store.state.isSearching.has(1), true);
  complete({});
  await running;
  assert.equal(store.state.isSearching.has(1), false);
});

test('failed client disposal releases local state even when the search settles later', async () => {
  const { promise, resolve: complete } = Promise.withResolvers<SearchResponse>();
  installDesktop({
    searchAPI: {
      createClient: async () => ({ status: 'ready' }),
      destroyClient: async () => {
        throw new Error('dispose failed');
      },
      onProgress: () => () => {},
      run: () => promise,
    },
  });
  setActivePinia(createPinia());
  const store = useSearchStore();
  await store.createClient(1);
  const pending = store.search(1, {});
  await assert.rejects(store.destroyClient(1), /dispose failed/);
  complete({ cancelled: true });
  await pending;

  assert.equal(store.state.clients.size, 0);
  assert.equal(store.state.isSearching.size, 0);
  await assert.rejects(store.search(1, {}), /Client not found/);
  assert.equal(store.state.isSearching.size, 0);
});
