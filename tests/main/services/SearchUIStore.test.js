import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { useTabStore } from '../../../src/renderer/stores/tabStore.ts';
import { useSearchUIStore } from '../../../src/renderer/stores/uistore/serchStoreUI.ts';

function setup(api = {}) {
  globalThis.window = {
    searchAPI: {
      createClient: async () => ({}),
      destroyClient: async () => {},
      onProgress: () => () => {},
      run: async () => ({ returned_hits: '0' }),
      cancel: () => {},
      ...api,
    },
    storeAPI: { addHistoryItem: async (key, value) => ({ id: 'history', key, value }) },
  };
  setActivePinia(createPinia());
  const tabs = useTabStore();
  const id = tabs.addTab();
  const search = useSearchUIStore();
  search.toggleField(id, 'number');
  search.setFieldValue(id, 'number', '70000000000');
  return { tabs, id, search };
}

test('cancelling during disk cleanup never opens a new search session', async () => {
  const cleanup = Promise.withResolvers();
  let opened = 0;
  const { search, id, tabs } = setup({
    clearResults: () => cleanup.promise,
    createClient: async () => { opened++; return {}; },
  });
  tabs.getSearchState(id).largeResults = { token: 'previous' };
  const running = search.search(id);
  search.cancelSearch(id);
  cleanup.resolve();
  await running;
  assert.equal(opened, 0);
  assert.equal(search.getLoading(id), false);
  assert.equal(search.getMeta(id).cancelled, true);
  await search.search(id);
  assert.equal(opened, 1);
});

test('stopping while client connects prevents sending a query and cleans up the client', async () => {
  let connected;
  let queryCalls = 0,
    destroyed = 0;
  const { search, id, tabs } = setup({
    createClient: () =>
      new Promise((resolve) => {
        connected = resolve;
      }),
    run: async () => {
      queryCalls++;
      return {};
    },
    destroyClient: async () => {
      destroyed++;
    },
  });
  const pending = search.search(id);

  search.cancelSearch(id);
  connected({});
  await pending;

  assert.equal(queryCalls, 0);
  assert.equal(destroyed, 1);
  assert.equal(search.getLoading(id), false);
  assert.equal(search.getMeta(id).cancelled, true);
  assert.equal(tabs.getSearchState(id).hasSearched, true);
});

test('duplicate submissions and a closed tab cannot start another request', async () => {
  let connected;
  let clientCalls = 0,
    queryCalls = 0;
  const { search, tabs, id } = setup({
    createClient: () => {
      clientCalls++;
      return new Promise((resolve) => {
        connected = resolve;
      });
    },
    run: async () => {
      queryCalls++;
      return {};
    },
  });
  tabs.addTab();
  const pending = search.search(id);

  await search.search(id);
  search.cancelSearch(id);
  search.clearTab(id);
  tabs.closeTab(id);
  connected({});
  await pending;

  assert.equal(clientCalls, 1);
  assert.equal(queryCalls, 0);
  assert.equal(tabs.getSearchState(id), undefined);
});

test('server results survive a history write failure and duplicate records are removed', async () => {
  let progress;
  const { search, id } = setup({
    onProgress: (callback) => {
      progress = callback;
      return () => {};
    },
    run: async () => {
      progress({
        tabId: id,
        type: 'chunk',
        received: 2,
        items: [
          { object_data: { source_name: 'source', fields: { number: '70000000000', id: '1' } } },
          { object_data: { source_name: 'source', fields: { number: '70000000000', id: '2' } } },
        ],
      });
      return { returned_hits: '2', total_hits: '2', partial: true };
    },
  });
  window.storeAPI.addHistoryItem = async () => {
    throw new Error('history unavailable');
  };

  await search.search(id);

  assert.equal(search.getError(id), '');
  assert.equal(search.getResults(id).length, 1);
  assert.equal(search.getReceived(id), 2);
  assert.equal(search.getMeta(id).partial, true);
  assert.equal(search.getLoading(id), false);
});

test('connection failure is visible and cleanup failure cannot replace it', async () => {
  const { search, id } = setup({
    createClient: async () => {
      throw new Error('connection unavailable');
    },
    destroyClient: async () => {
      throw new Error('cleanup failed');
    },
  });

  await search.search(id);

  assert.equal(search.getError(id), 'connection unavailable');
  assert.equal(search.getLoading(id), false);
});

test('cancelled searches keep earlier records but ignore chunks arriving after cancellation', async () => {
  let progress, complete;
  const history = [];
  const { search, id } = setup({
    onProgress: (callback) => { progress = callback; return () => {}; },
    run: () => new Promise((resolve) => { complete = resolve; }),
  });
  window.storeAPI.addHistoryItem = async (key, value) => {
    history.push({ key, value });
    return { id: key, key, value };
  };
  const running = search.search(id);
  await new Promise((resolve) => setImmediate(resolve));
  progress({ tabId: id, type: 'chunk', received: 1, items: [{ object_data: { source_name: 'source', fields: { number: 'first' } } }] });
  search.cancelSearch(id);
  progress({ tabId: id, type: 'chunk', received: 2, items: [{ object_data: { source_name: 'source', fields: { number: 'late' } } }] });
  complete({ cancelled: true });
  await running;
  assert.deepEqual(search.getResults(id).map((item) => item.fields), [[['number', 'first']]]);
  assert.equal(search.getReceived(id), 1);
  assert.equal(search.getMeta(id).cancelled, true);
  assert.deepEqual(history, [{ key: 'number', value: '70000000000' }]);
});

test('concurrent tabs preserve complete raw queries and deduplicate independently', async () => {
  const listeners = new Set();
  const requests = new Map();
  const { search, tabs, id } = setup({
    onProgress: (callback) => { listeners.add(callback); return () => listeners.delete(callback); },
    run: (tabId, payload) => new Promise((resolve) => requests.set(tabId, { payload, resolve })),
  });
  search.setFieldValue(id, 'number', ' 123 ');
  const second = tabs.addTab();
  search.toggleField(second, 'mail');
  search.setFieldValue(second, 'mail', 'sample@example.test');
  const firstRun = search.search(id);
  const secondRun = search.search(second);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests.get(id).payload, {
    fio: '', date_of_birth: '', number: ' 123 ', mail: '', passport: '', inn: '', snils: '',
    telegram: '', vk: '', facebook: '', imei: '', imsi: '', grz: '', vin: '',
  });
  assert.equal(search.getSelectedFields(id).number.valid, false);
  const record = { object_data: { source_name: 'shared-source', fields: { number: 'same', id: 'hidden' } } };
  for (const tabId of [id, second]) {
    for (const listener of listeners) listener({ tabId, type: 'chunk', received: 2, items: [record, record] });
  }
  requests.get(id).resolve({ returned_hits: '2' });
  await firstRun;
  assert.equal(search.getLoading(id), false);
  assert.equal(search.getLoading(second), true);
  assert.equal(search.getResults(id).length, 1);
  assert.equal(search.getResults(second).length, 1);
  requests.get(second).resolve({ returned_hits: '2' });
  await secondRun;
  assert.equal(listeners.size, 0);
});

test('resetting tabs cancels an active search and drops all source selections before late chunks', async () => {
  let progress, finish, notifyStarted;
  const started = new Promise(resolve => { notifyStarted = resolve; });
  const cancelled = [];
  const { tabs, search, id } = setup({
    onProgress(listener) { progress = listener; return () => {}; },
    run: () => new Promise(resolve => { finish = resolve; notifyStarted(); }),
    cancel: tabId => cancelled.push(tabId),
  });
  const second = tabs.addTab();
  const running = search.search(id);
  await started;
  search.setActiveBase('first-source', id);
  search.setActiveBase('second-source', second);

  tabs.resetTabs();
  progress({ tabId: id, type: 'chunk', received: 1, items: [{ object_data: { source_name: 'late', fields: {} } }] });
  finish({ cancelled: true });
  await running;

  assert.deepEqual(cancelled, [id]);
  assert.deepEqual(Object.keys(search.activeBases), []);
  assert.deepEqual(search.getResults(tabs.state.activeTabId), []);
});

test('appended records remain unique across streamed chunks and later appends', async () => {
  let deliver;
  const row = { object_data: { source_name: 'source', fields: { value: 'one' } } };
  const { search, id } = setup({
    onProgress(listener) { deliver = listener; return () => {}; },
    async run(tabId) {
      for (const received of [1, 2]) deliver({ tabId, type: 'chunk', received, items: [row] });
      return { returned_hits: '2' };
    },
  });
  await search.search(id);
  search.appendResults(id, [row, { object_data: { source_name: 'source', fields: { value: 'two' } } }]);
  assert.deepEqual(search.getResults(id).map(item => item.fields), [[['value', 'one']], [['value', 'two']]]);
});
