import { required } from './RendererFixtures.ts';
import type { SearchResult } from '../../../.cache/proto/base_search/SearchResult';
import type { ParsedResult } from '../../../src/shared/utils/ResultParser.ts';
import { createSearchState } from '../../../src/renderer/utils/searchState.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope, nextTick, ref } from 'vue';
import { loadProto } from '../../../src/main/utils/grpcLoader.ts';
import { useSearchResults } from '../../../src/renderer/composables/useSearchResults.ts';
import { createResultAccumulator } from '../../../src/renderer/services/search/resultAccumulator.ts';

interface Options {
  addNote?(text: string): Promise<void>;
  getFieldLabel?(key: string): string;
  clipboard?: Pick<Clipboard, 'writeText'>;
}

function memorySource(view: ReturnType<typeof useSearchResults>, index: number) {
  const source = required(view.bases.value[index]);
  assert.ok('data' in source);
  return source;
}

function setup({
  addNote = async () => {},
  clipboard = { writeText: async () => {} },
  getFieldLabel = (key) => key,
}: Options = {}) {
  const results = ref<ParsedResult[]>([
    { type: 'object_data', source: 'A', fields: [['number', '<123>']] },
  ]);
  const searchUI = {
    getResults: () => results.value,
    getLargeResults: () => null,
    getLoading: () => false,
    getError: () => '',
    getMeta: () => null,
    getReceived: () => 1,
    getSelectedFields: () => ({}),
    getActiveBase: () => 'A',
    getFieldLabel,
    search: async () => {},
    quickSearch: async () => {},
  };
  const scope = effectScope();
  const view = scope.run(() =>
    useSearchResults({
      tabId: () => 1,
      searchUI,
      tabStore: {
        getSearchState: () => ({ ...createSearchState(), hasSearched: true }),
        addTab: () => 2,
      },
      notesStore: {
        async addNote(text) {
          await addNote(text);
          return { id: '1', text, createdAt: '' };
        },
      },
      clipboard,
    }),
  );
  return { results, scope, view: required(view) };
}

test('result cards and notes use the dictionary delivered with the current search', async () => {
  const stream = loadProto('base_search.proto').base_search.BaseSearches.service.StreamSearch;
  const parse = (frames: SearchResult[]) =>
    createResultAccumulator().append(
      frames.map((frame) => stream.responseDeserialize(stream.responseSerialize(frame))),
    );
  let note = '';
  const { view, scope, results } = setup({
    addNote: async (value) => {
      note = value;
    },
    getFieldLabel: (key) => (key === 'number' ? 'Номер телефона' : key),
  });
  try {
    const source = { object_data_base: { name_table: 'A', name: 'Archive' } };
    const row = { object_data: { source_name: 'B', fields: { number: '123', new_key: 'value' } } };
    results.value = parse([
      { ...source, field_labels: { number: 'Телефон', new_key: 'Новое поле' } },
      row,
    ]);

    assert.equal(view.fieldLabel('number'), 'Телефон');
    assert.equal(view.fieldLabel('new_key'), 'Новое поле');
    assert.equal(view.fieldLabel('toString'), 'toString');
    await view.saveNote(memorySource(view, 1));
    assert.match(note, /<dt>Новое поле<\/dt><dd>value<\/dd>/);

    results.value = parse([{ ...source, field_labels: { number: 'Обновлённая подпись' } }, row]);
    assert.equal(view.fieldLabel('number'), 'Обновлённая подпись');
    assert.equal(view.fieldLabel('new_key'), 'new_key');

    results.value = parse([source, row]);
    assert.equal(view.fieldLabel('number'), 'Номер телефона');
  } finally {
    scope.stop();
  }
});

test('result note actions escape content, prevent overlapping saves and update action state', async () => {
  const { promise, resolve: complete } = Promise.withResolvers<void>();
  let calls = 0,
    text = '';
  const { view, scope } = setup({
    addNote: (value) => {
      calls++;
      text = value;
      return promise;
    },
  });
  try {
    const saving = view.saveNote(memorySource(view, 0));
    await view.saveNote(memorySource(view, 0));
    assert.equal(calls, 1);
    assert.match(text, /&lt;123&gt;/);
    assert.equal(view.savingSources.value.has('A'), true);
    complete();
    await saving;
    assert.equal(view.savedSources.value.has('A'), true);
    assert.equal(view.savingSources.value.has('A'), false);
  } finally {
    scope.stop();
  }
});

test('late note completion does not mark a new search as saved', async () => {
  const { promise, resolve: complete } = Promise.withResolvers<void>();
  const { view, scope, results } = setup({ addNote: () => promise });
  try {
    const saving = view.saveNote(memorySource(view, 0));
    results.value = [{ type: 'object_data', source: 'A', fields: [['number', '456']] }];
    await nextTick();
    complete();
    await saving;
    assert.equal(view.savedSources.value.size, 0);
  } finally {
    scope.stop();
  }
});

test('a pending save for an old result does not block or unlock the new result from the same source', async () => {
  const saves: PromiseWithResolvers<void>[] = [];
  const { view, scope, results } = setup({
    addNote() {
      const save = Promise.withResolvers<void>();
      saves.push(save);
      return save.promise;
    },
  });
  try {
    const first = view.saveNote(memorySource(view, 0));
    results.value = [{ type: 'object_data', source: 'A', fields: [['number', '456']] }];
    await nextTick();
    const second = view.saveNote(memorySource(view, 0));
    assert.equal(saves.length, 2);
    required(saves[0]).reject(new Error('stale error'));
    await first;
    assert.equal(view.notice.value, '');
    assert.equal(view.savingSources.value.has('A'), true);
    required(saves[1]).resolve();
    await second;
    assert.equal(view.savedSources.value.has('A'), true);
  } finally {
    scope.stop();
  }
});

test('clipboard feedback belongs to the latest copy in the current results', async () => {
  const pending = Promise.withResolvers<void>();
  const { view, scope, results } = setup({
    clipboard: {
      writeText: (value) => (value === 'old' ? pending.promise : Promise.resolve()),
    },
  });
  try {
    const old = view.copyValue('old');
    await view.copyValue('new');
    pending.reject(new Error('obsolete'));
    await old;
    assert.equal(view.notice.value, '');
    assert.equal(view.copied.value, 'new');
    results.value = [];
    await nextTick();
    assert.equal(view.copied.value, '');
  } finally {
    scope.stop();
  }
});

test('clipboard and note errors release action state and expose a useful message', async () => {
  const { view, scope } = setup({
    addNote: async () => {
      throw new Error('storage unavailable');
    },
    clipboard: {
      writeText: async () => {
        throw new Error('denied');
      },
    },
  });
  try {
    await view.copyValue('123');
    assert.match(view.notice.value, /Не удалось скопировать/);
    await view.saveNote(memorySource(view, 0));
    assert.equal(view.notice.value, 'storage unavailable');
    assert.equal(view.savingSources.value.size, 0);
  } finally {
    scope.stop();
  }
});
