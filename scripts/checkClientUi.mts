import assert from 'node:assert/strict';
import { createSSRApp, h, type Component } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createServer } from 'vite';

// Compile and render the extracted presentation components without Electron or a server.
const vite = await createServer({
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom',
  logLevel: 'error',
});

async function renderComponent(path: string, props: Record<string, unknown>) {
  const module = await vite.ssrLoadModule(path);
  const component: Component = module.default;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/settings', component: { render: () => null } },
    ],
  });
  const app = createSSRApp({ render: () => h(component, props) });
  app.use(router);
  app.config.warnHandler = (message) => {
    throw new Error(message);
  };
  await router.push('/');
  await router.isReady();
  return renderToString(app);
}

try {
  const catalogPage = await renderComponent('/components/catalog/CatalogPagination.vue', {
    page: 3,
    pageCount: 3,
    total: 121,
  });
  assert.match(catalogPage, /101–121 из 121/);
  assert.match(catalogPage, /Страница 3 из 3/);
  assert.match(catalogPage, /aria-label="Страницы каталога"/);
  assert.match(catalogPage, /aria-label="Следующая страница"[^>]*disabled/);
  assert.doesNotMatch(catalogPage, /aria-label="Предыдущая страница"[^>]*disabled/);
  const emptyCatalog = await renderComponent('/components/catalog/CatalogPagination.vue', {
    page: 1,
    pageCount: 1,
    total: 0,
  });
  assert.match(emptyCatalog, /0–0 из 0/);
  assert.match(emptyCatalog, /aria-label="Предыдущая страница"[^>]*disabled/);
  assert.match(emptyCatalog, /aria-label="Следующая страница"[^>]*disabled/);

  const card = await renderComponent('/components/search/SearchSourceCard.vue', {
    base: {
      source: 'A',
      name: '<Source>',
      info: 'Details',
      trust: '1',
      data: Array.from({ length: 52 }, (_, index) => [
        ['number', index === 0 ? '<unsafe>' : String(index)],
      ]),
    },
    fieldLabel: () => 'Телефон',
    end: 2,
    saved: true,
  });
  assert.equal((card.match(/class="mx-eyebrow mb-3"/g) || []).length, 2);
  assert.match(card, /&lt;unsafe&gt;/);
  assert.match(card, /&lt;Source&gt;/);
  assert.doesNotMatch(card, /Показать ещё/);
  assert.match(card, /Доступна/);
  assert.match(card, /Сохранено в заметки/);
  const continuation = await renderComponent('/components/search/SearchSourceCard.vue', {
    base: {
      source: 'A',
      name: 'Источник',
      data: Array.from({ length: 52 }, (_, index) => [['number', index]]),
    },
    start: 50,
    end: 52,
    fieldLabel: () => 'Телефон',
  });
  assert.match(continuation, /Запись 51/);
  assert.match(continuation, /Запись 52/);
  assert.doesNotMatch(continuation, /Сохранить источник|Запись 50|Показать ещё/);

  const resultTable = await renderComponent('/components/search/SearchSourceCard.vue', {
    tabular: true,
    recordOffset: 36,
    base: { source: 'table', name: 'Архив', data: [
      [['number', '001'], ['number', '002'], ['blank', '   ']],
      [['mail', '<email>'], ['number', '003']],
    ] },
    fieldLabel: (key: string) => key,
  });
  assert.match(resultTable, /data-record-number="37"[\s\S]*001[\s\S]*002[\s\S]*—/);
  assert.match(resultTable, /data-record-number="38"[\s\S]*003[\s\S]*&lt;email&gt;/);
  assert.doesNotMatch(resultTable, /blank/);
  assert.equal(resultTable.match(/title="Скопировать значение"/g)?.length, 4);

  const resultFields = [
    ['null-field', null],
    ['missing-field', undefined],
    ['empty-field', ''],
    ['spaces-field', ' \t\r\n\u00a0 '],
    ['zero-number', 0],
    ['zero-text', '0'],
    ['false-field', false],
    ['text-field', '  Значение  '],
    ['unsafe-field', '<value>'],
    ['array-field', []],
    ['object-field', {}],
  ];
  const filteredCard = await renderComponent('/components/search/SearchSourceCard.vue', {
    base: { source: 'nonempty', name: 'Источник', data: [resultFields] },
    fieldLabel: (key: string) => key,
  });
  for (const key of ['null-field', 'missing-field', 'empty-field', 'spaces-field']) {
    assert.doesNotMatch(
      filteredCard,
      new RegExp(key),
      `Empty result field ${key} should be hidden`,
    );
  }
  for (const key of [
    'zero-number',
    'zero-text',
    'false-field',
    'text-field',
    'unsafe-field',
    'array-field',
    'object-field',
  ]) {
    assert.match(filteredCard, new RegExp(key));
  }
  assert.equal((filteredCard.match(/<dt /g) || []).length, 7);
  assert.equal((filteredCard.match(/<dd /g) || []).length, 7);
  assert.equal((filteredCard.match(/title="Скопировать значение"/g) || []).length, 7);
  assert.match(filteredCard, />0<\/span>/);
  assert.match(filteredCard, />false<\/span>/);
  assert.match(filteredCard, />  Значение  <\/span>/);
  assert.match(filteredCard, /&lt;value&gt;/);
  assert.equal(resultFields.length, 11, 'Rendering must preserve the original result');
  assert.deepEqual(resultFields[0], ['null-field', null]);

  const status = await renderComponent('/components/search/SearchResultsStatus.vue', {
    hasSearched: true,
    loading: false,
    error: 'offline',
    received: 3,
    recordCount: 2,
    meta: { partial: true, indexed_shards: 1, total_shards: 4 },
  });
  assert.match(status, /offline/);
  assert.match(status, /Частичная выдача/);
  assert.match(status, /Повторить запрос/);
  assert.match(status, /Запрос не завершён/);

  const limited = await renderComponent('/components/search/SearchResultsStatus.vue', {
    hasSearched: true,
    received: 1000,
    recordCount: 990,
    meta: { returned_hits: '1000', total_hits: '1200', partial: false },
  });
  assert.match(limited, /Получено 1000 из 1200/);
  assert.doesNotMatch(limited, /обновляет индекс/);

  const log = await renderComponent('/components/packages/PackageSearchLog.vue', {
    logs: Array.from({ length: 3000 }, (_, index) => 'Событие #' + (index + 1)),
  });
  assert.equal((log.match(/<li\b/g) || []).length, 100);
  assert.match(log, /Событие #3000</);
  assert.doesNotMatch(log, /Событие #1</);
  assert.match(log, /Предыдущие события/);

  const suggestions = await renderComponent('/components/search/SearchSuggestions.vue', {
    suggestions: [
      {
        fieldKey: 'number',
        fieldValue: '<123>',
        preload: { number: { key: 'number', value: '<123>' } },
      },
    ],
    fieldLabel: () => 'Телефон',
  });
  assert.match(suggestions, /Телефон/);
  assert.match(suggestions, /&lt;123&gt;/);
  assert.match(suggestions, /Поиск в новой вкладке/);
  const records = await renderComponent('/components/records/RecordsTable.vue', {
    available: true,
    columns: [
      { key: 'files', label: '<Dynamic column>' },
      { key: '__proto__', label: 'Special key' },
    ],
    rows: [
      {
        id: 'row-1',
        values: JSON.parse('{"files":"<unsafe>","__proto__":false}'),
        files: [{ id: 'file-1', name: '<script>.pdf', size: 0 }],
      },
    ],
    sort: { key: 'files', direction: 'asc' },
    capabilities: { upload: true, download: false, remove: false },
  });
  assert.match(records, /&lt;Dynamic column&gt;/);
  assert.match(records, /&lt;unsafe&gt;/);
  assert.match(records, /aria-sort="ascending"/);
  assert.match(records, /Нет/);
  assert.doesNotMatch(records, /<script>/);
  assert.equal((records.match(/class="records-cell/g) || []).length, 3);
  assert.match(records, /aria-expanded="false"[^>]*aria-label="Открыть запись row-1"/);
  assert.doesNotMatch(records, /record-attachment-list/);
  const compactRecords = await renderComponent('/components/records/RecordsTable.vue', {
    available: true,
    columns: [{ key: 'id', label: 'ID' }],
    rows: [{ id: '7', values: { id: '7' }, files: [], fileCount: 800 }],
    capabilities: { delete: true },
  });
  assert.match(compactRecords, /Подробности записи · файлов 800/);
  assert.match(compactRecords, /Сначала удалите прикреплённые файлы/);
  const recordDates = await renderComponent('/components/records/RecordsTable.vue', {
    available: true,
    columns: [
      { key: 'date', label: 'Дата', type: 'date' },
      { key: 'number', label: 'Номер' },
    ],
    rows: [
      { id: 'record-dated', values: { date: '2026-11-05', number: '2026-11-05' }, files: [] },
      { id: 'record-undated', values: { date: '' }, files: [] },
    ],
  });
  assert.match(
    recordDates,
    /data-field="date"[^>]*><span[^>]*title="05\.11\.2026"[^>]*>05\.11\.2026<\/span>/u,
  );
  assert.match(recordDates, /data-field="date"[^>]*><span[^>]*>—<\/span>/u);
  assert.match(recordDates, /data-field="number"[^>]*><span[^>]*>2026-11-05<\/span>/u);
  const attachments = await renderComponent('/components/records/RecordAttachments.vue', {
    row: { id: 'row-1', files: [{ id: 'file-1', name: '<script>.pdf', size: 0 }] },
    capabilities: { upload: true, download: false, remove: false },
  });
  assert.match(attachments, /&lt;script&gt;\.pdf/);
  assert.match(attachments, /0 Б/);
  assert.doesNotMatch(attachments, /<script>/);
  assert.match(attachments, /aria-label="Скачать файл [^"]+"[^>]*disabled/);
  assert.match(attachments, /aria-label="Удалить файл [^"]+"[^>]*disabled/);
  const pagination = await renderComponent('/components/records/RecordsPagination.vue', {
    page: 1,
    pageSize: 25,
    total: 350,
  });
  assert.match(pagination, /1–25\s*из 350/);
  assert.match(pagination, /Страница 1 из 14/);
  assert.match(pagination, /aria-label="Первая страница"[^>]*disabled/);
  assert.match(pagination, /aria-label="Последняя страница"/);
  const reportData = {
    seedQuery: { number: '<unsafe seed>' },
    complete: false,
    cancelled: false,
    stats: { records: 2, queries: 3, sources: 1, duplicates: 4 },
    warnings: ['<partial warning>'],
    identifiers: [{ field: 'passport', value: '<document>', sources: ['source'] }],
    sources: [{ id: 'source', name: '<Report source>', info: '<Source info>' }],
    records: [{ id: 'record-1', fields: [['number', '<unsafe seed>']] }],
  };
  const report = await renderComponent('/components/report/ReportPanel.vue', {
    state: { loading: false, saving: false, report: reportData, error: '', notice: '' },
  });
  assert.match(report, /Отчёт собран частично/);
  assert.match(report, /Полнота сбора не подтверждена/);
  assert.match(report, /Сохранить DOCX/);
  assert.match(report, /&lt;unsafe seed&gt;/);
  assert.match(report, /&lt;document&gt;/);
  assert.match(report, /&lt;Report source&gt;/);
  assert.match(report, /&lt;partial warning&gt;/);
  assert.match(
    report,
    /В DOCX сначала перечислены все найденные поисковые значения, затем показаны связанные данные отдельно по каждой базе/,
  );
  assert.doesNotMatch(report, /Полные записи, связи и ход поиска включены в DOCX/);
  assert.doesNotMatch(report, /<document>|<Report source>/);
  const collectingReport = await renderComponent('/components/report/ReportPanel.vue', {
    state: {
      loading: true,
      stopping: false,
      report: null,
      error: '',
      progress: {
        query: { id: 'query-1', query: { passport: '<current document>' } },
        stats: { queries: 1 },
      },
    },
  });
  assert.match(collectingReport, /Остановить сбор/);
  assert.match(collectingReport, /&lt;current document&gt;/);
  assert.doesNotMatch(collectingReport, /Сохранить DOCX/);
  const reportGraph = await renderComponent('/components/report/ReportGraph.vue', {
    graph: {
      nodes: Array.from({ length: 20 }, (_, index) => ({
        id: index + 1,
        field: 'number',
        value: String(70000000100 + index),
        seed: index === 0,
      })),
      edges: [{ from: 1, to: 2, sourceIds: ['archive', 'contacts'] }],
      sources: [
        { id: 'archive', name: 'Архив контактных данных за несколько лет' },
        { id: 'contacts', name: 'Контакты' },
      ],
    },
  });
  assert.equal(reportGraph.match(/class="report-graph-node-label"/g)?.length, 20);
  assert.equal(reportGraph.match(/class="report-graph-edge"/g)?.length, 1);
  assert.match(reportGraph, /data-source-count="2"/);
  assert.match(
    reportGraph,
    /class="report-graph-legend"[\s\S]*Архив контактных данных за несколько лет/,
  );
  assert.doesNotMatch(reportGraph, /class="report-graph-selection"/);
  assert.match(reportGraph, /class="[^"]*report-graph-expand[^"]*"[^>]*aria-expanded="false"/);
  const aggregateReport = await renderComponent('/components/report/ReportPanel.vue', {
    state: {
      loading: false,
      report: {
        ...reportData,
        records: [],
        identifiers: [],
        aggregates: [{ id: 'aggregate-1', key: 'region', items: [{ value: '<city>', count: 3 }] }],
        stats: { ...reportData.stats, records: 0, aggregates: 1 },
      },
    },
  });
  assert.match(aggregateReport, /Сводок сервера<\/dt><dd[^>]*>1<\/dd>/);
  assert.match(aggregateReport, /Сводные данные сервера: 1/);
  assert.match(aggregateReport, /Сохранить DOCX/);
  const batchReports = await renderComponent('/components/packages/PackageSearchForm.vue', {
    mode: 'report',
    queryText: '70000000000',
    searchField: 'number',
    formats: { txt: false },
    isRunning: false,
  });
  assert.match(batchReports, /Один отчёт DOCX/);
  assert.match(batchReports, /Собрать отчёты/);
  assert.doesNotMatch(batchReports, /Форматы сохранения/);
  assert.doesNotMatch(batchReports, /<option[^>]+value="(?:fio|date_of_birth)"/);
  console.log(
    'UI smoke passed: catalog pagination, result ranges, escaping, status/errors, suggestions, dynamic records, attachment permissions and report collection.',
  );
} finally {
  await vite.close();
}
