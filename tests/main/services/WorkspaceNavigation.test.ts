import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { NavigationIndex } from '../../../src/renderer/utils/navigationIndex.ts';
import { useSearchStore } from '../../../src/renderer/stores/searchStore.ts';
import { config, indexStatus, installDesktop } from './RendererFixtures.ts';

test('navigation ranks title prefixes first, searches across words and retains duplicate tab titles', () => {
  const items = [
    { label: 'Пакетный поиск', category: 'Раздел' },
    { label: 'Поиск', category: 'Раздел' },
    { label: 'Документы', category: 'Вкладка 1' },
    { label: 'Документы', category: 'Вкладка 2' },
  ];
  const index = new NavigationIndex(items);
  assert.deepEqual(index.find('   '), items);
  assert.deepEqual(index.find('ПОИСК'), [items[1], items[0]]);
  assert.deepEqual(index.find('док'), items.slice(2));
  assert.deepEqual(index.find('  2 вкладка   Док  '), [items[3]]);
  assert.deepEqual(index.find('каталог'), []);
});

test('index indicator ignores older replies, clears stale status on errors and resets when the server changes', async () => {
  const first = Promise.withResolvers<ReturnType<typeof indexStatus>>();
  const second = Promise.withResolvers<ReturnType<typeof indexStatus>>();
  let request = 0;
  installDesktop({ searchAPI: {
    getIndexStatus: async () => {
      request++;
      if (request === 1) return first.promise;
      if (request === 2) return indexStatus();
      if (request === 3) throw new Error('offline');
      return second.promise;
    },
    setConfig: async () => config(),
  } });
  setActivePinia(createPinia());
  const store = useSearchStore();
  const older = store.getIndexStatus();
  await store.getIndexStatus();
  first.resolve(indexStatus({ status: 'running' }));
  await older;
  assert.equal(store.state.indexStatus?.status, 'ready');
  await assert.rejects(store.getIndexStatus(), /offline/);
  assert.equal(store.state.indexStatus, null);
  assert.ok(store.state.lastCheck);
  const oldServer = store.getIndexStatus();
  await store.setConfig({ endpoint: 'next:50051', apiKey: '' });
  second.resolve(indexStatus());
  await oldServer;
  assert.equal(store.state.indexStatus, null);
  assert.equal(store.state.lastCheck, null);
});
