import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import { RENDERER_COLLECTION_KEYS } from '../src/main/services/rendererStorePolicy.ts';
import { IPC_CHANNELS as channels } from '../src/shared/constants/ipcChannels.ts';
import { DEFAULT_SERVER_CONFIG } from '../src/shared/constants/serverConfig.ts';
import { CONTROL_FILTER_FIELDS, CONTROL_LOCATIONS, CONTROL_RECORD_FIELDS } from '../src/shared/constants/controlRecord.ts';
import { checkRendererMemory, checkReloadCleanup, type MemorySample } from './checkRendererMemory.mts';

import type { Note, Task, HistoryItem, Requests, UpdateState } from '../src/shared/ipc/desktop';
import type { ListQuery, Attachment } from '../src/shared/ipc/records';
import type { SearchQuery, TabId } from '../src/shared/ipc/search';
import type { SearchResult } from '../.cache/proto/base_search/SearchResult';

declare global {
  interface Window { reportGraphInlineViewport?: SVGSVGElement }
}

type Viewport = { width: number; height: number };
type SearchLog = { tabId: TabId; query: SearchQuery };
type ListRequest = ListQuery & { page: number; pageSize: number };
type FixtureRow = { id: string; values: Record<string, string | number>; files: Attachment[]; fileCount?: number };
type CollectionItem = Pick<Note, 'id' | 'createdAt'> & Partial<Task & HistoryItem>;

type FileOutcome = 'success' | 'cancelled' | 'error';
interface RecordsFixture {
  mode: 'available' | 'empty' | 'unavailable';
  columnFilters: boolean;
  compact: boolean;
  nextFileOutcome: FileOutcome;
  nextRecordOutcome: 'success' | 'error';
  nextRecordId: number;
  requests: ListRequest[];
  fileActions: { operation: string; rowId: string; fileId?: string }[];
  recordActions: { operation: string; rowId?: string; expectedValues?: Record<string, string>; values?: Record<string, string> }[];
  rows: FixtureRow[];
}
interface ReportFixture {
  mode: 'complete' | 'dense' | 'slow' | 'partial';
  saveOutcome: FileOutcome;
  folderOutcome: FileOutcome;
  requests: SearchLog[];
  saved: { filePath: string; size: number }[];
  pending: Map<TabId, () => void>;
}

// This harness renders fixture data only. It never opens the application's store or server.
const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const memoryOnly = process.argv.includes('--memory');
const outputDirectory = path.join(projectDirectory, 'output', memoryOnly ? 'memory' : 'visuals');
mkdirSync(outputDirectory, { recursive: true });
const progressPath = path.join(outputDirectory, 'harness.progress.log');
writeFileSync(progressPath, '');
function progress(message: string) {
  appendFileSync(progressPath, `${new Date().toISOString()} ${message}\n`);
}
progress(`bootstrap pid=${process.pid}`);
writeFileSync(path.join(outputDirectory, 'report.json'), JSON.stringify({ passed: null, status: 'running', fixtureData: true }));
const temporaryUserData = mkdtempSync(path.join(os.tmpdir(), 'matrix-visual-check-'));
app.setPath('userData', temporaryUserData);
app.commandLine.appendSwitch('disable-background-networking');
app.disableHardwareAcceleration();

const VIEWPORT = { width: 1200, height: 760 };
const MINIMUM_WINDOW = { width: 820, height: 560 };
const LARGE_SEARCH_NUMBER = '79000009999';
const LARGE_SOURCE_NAME = 'Длинный тестовый источник';
const LARGE_SOURCE_SIZE = 2000;
const DISK_SEARCH_NUMBER = '7978%';
const DISK_SOURCE_SIZE = 500000;
const diskSearchReads: number[] = [];
const WAIT_TIMEOUT_MS = 8000;
const TRANSITION_SETTLE_MS = 420;
const fixtureStatus = { status: 'ready', indexed_shards: 12, total_shards: 12, progress_percent: 100 };
const collections: Record<'notes' | 'tasks' | 'history', CollectionItem[]> = { notes: [], tasks: [], history: [] };
let fixtureConfig: { endpoint: string; tlsServerName: string; pageSize: number; connectionTimeoutMs: number; hasApiKey: boolean; apiKey?: string } = { ...DEFAULT_SERVER_CONFIG, endpoint: 'preview.invalid:50051', hasApiKey: true };
const sessions = new Set<TabId>();
const handledChannels: string[] = [];
const rendererErrors: string[] = [];
const screenshots: Array<{ filename: string; fixtureData: boolean; viewport: Viewport }> = [];
const checks: string[] = [];
const updateRelease = { version: '1.0.28', name: 'Matrix.exe', size: 104857600, notes: 'Обновлён интерфейс.\nУлучшена стабильность приложения.', platform: 'win32', arch: 'x64', kind: 'portable', sha256: 'a'.repeat(64), publishedAt: '2026-11-16T10:00:00Z' };
let updateState: UpdateState = { status: 'idle', currentVersion: '1.0.27', release: null, canInstall: true, progress: 0, error: '', checkedAt: null };
const updateActions: string[] = [];
function emitUpdate(values: Partial<UpdateState>) {
  updateState = { ...updateState, ...values };
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channels.update.state, updateState);
  return updateState;
}
const primaryAccents: Record<string, { background: string; foreground: string }> = {};
const reportFixture: ReportFixture = {
  mode: 'complete', saveOutcome: 'cancelled', folderOutcome: 'cancelled',
  requests: [], saved: [], pending: new Map(),
};
const denseReportPhones = Array.from({ length: 5 }, (_, index) => String(70000000100 + index));
const denseReportNames = ['Альфа', 'Бета', 'Гамма', 'Дельта', 'Эхо'].map(group =>
  Array.from({ length: 4 }, (_, index) => `Узел ${group}-${index + 1} — искусственное значение для проверки`));
const ordinarySearchRequests: SearchLog[] = [];
const recordsColumns = [
  { key: 'title', label: 'Название', type: 'string', sortable: true },
  { key: 'score', label: 'Рейтинг', type: 'number', sortable: true },
  { key: 'team', label: 'Группа', type: 'string', sortable: true },
];
const recordsFixture: RecordsFixture = {
  mode: 'available', columnFilters: false, compact: false, nextRecordId: 1000,
  nextFileOutcome: 'success', nextRecordOutcome: 'success',
  requests: [], fileActions: [], recordActions: [],
  rows: Array.from({ length: 55 }, (_, index): FixtureRow => ({
    id: `record-${index + 1}`,
    values: { title: index === 54 ? 'Дальний результат' : `Тестовая запись ${index + 1}`,
      score: [2, 10, 100][index] ?? index - 2, team: index % 2 ? 'Архив' : 'Основная' },
    files: index === 0 ? [{ id: 'file-original', name: 'Пояснение.pdf', size: 12288, mimeType: 'application/pdf' }] : [],
  })),
};
const logoSource = readFileSync(path.join(projectDirectory, 'src', 'public', 'matrix.png'));
const expectedLogoSize = { width: logoSource.readUInt32BE(16), height: logoSource.readUInt32BE(20) };
let sidebarLogo: Viewport;
let splashDetails: { title: string; logoLoaded: boolean; logoSize: object; canvasPresent: boolean; greenPixels: number; consoleErrors?: string[] };
let mainWindow: BrowserWindow;
let failure: { message: string; stack: string | undefined } | undefined;
let measuredMinimumViewport: Viewport;
const memorySamples: MemorySample[] = [];

function handle<K extends keyof Requests>(channel: K, callback: (event: Electron.IpcMainInvokeEvent, ...args: Parameters<Requests[K]>) => unknown) {
  ipcMain.handle(channel, callback);
  handledChannels.push(channel);
}

function fixtureItem<T extends object>(data: T) {
  return { id: randomUUID(), ...data, createdAt: '2026-10-09T09:00:00.000Z' };
}

function registerFixtureApis() {
  handle(channels.update.getState, () => updateState);
  handle(channels.update.check, () => { updateActions.push('check'); return emitUpdate({ status: 'available', release: updateRelease, checkedAt: Date.now(), error: '' }); });
  handle(channels.update.download, () => { updateActions.push('download'); return emitUpdate({ status: 'downloading', progress: 37 }); });
  handle(channels.update.cancel, () => { updateActions.push('cancel'); return emitUpdate({ status: 'available', progress: 0 }); });
  handle(channels.update.install, () => { updateActions.push('install'); return emitUpdate({ status: 'installing' }); });
  handle(channels.update.saveCopy, () => { updateActions.push('saveCopy'); return { saved: true }; });
  for (const key of RENDERER_COLLECTION_KEYS) {
    const collectionChannels = channels.store[key];
    handle(collectionChannels.get, () => collections[key]);
    handle(collectionChannels.delete, (_event, id) => {
      collections[key] = collections[key].filter(item => item.id !== id);
      return true;
    });
  }
  handle(channels.store.notes.add, (_event, text) => {
    const note = fixtureItem({ text });
    collections.notes.push(note);
    return note;
  });
  handle(channels.store.notes.update, (_event, { id, text }) => {
    const note = collections.notes.find(item => item.id === id);
    if (note) note.text = text;
    return true;
  });
  handle(channels.store.tasks.add, (_event, data) => {
    const task = fixtureItem({ ...data, text: data.text ?? '', done: false });
    collections.tasks.push(task);
    return task;
  });
  handle(channels.store.tasks.update, (_event, { id, ...data }) => {
    Object.assign(collections.tasks.find(item => item.id === id) || {}, data);
    return true;
  });
  handle(channels.store.tasks.toggle, (_event, id) => {
    const task = collections.tasks.find(item => item.id === id);
    if (task) task.done = !task.done;
    return true;
  });
  handle(channels.store.history.add, (_event, data) => {
    const item = fixtureItem(data);
    collections.history.unshift(item);
    return item;
  });
  handle(channels.store.history.clear, () => { collections.history = []; return true; });
  handle(channels.store.get, (_event, key) => collections[key]);
  handle(channels.store.has, (_event, key) => Object.hasOwn(collections, key));
  handle(channels.store.set, (_event, { key, value }) => {
    assert.ok(Object.hasOwn(collections, key));
    assert.ok(Array.isArray(value));
    collections[key] = value;
  });
  handle(channels.store.delete, (_event, key) => {
    assert.ok(Object.hasOwn(collections, key));
    collections[key] = [];
  });
  handle(channels.store.clear, () => { for (const key of RENDERER_COLLECTION_KEYS) collections[key] = []; });
  handle(channels.search.getConfig, () => fixtureConfig);
  handle(channels.search.setConfig, (_event, config) => {
    fixtureConfig = { ...fixtureConfig, ...config, apiKey: '', hasApiKey: true };
    return fixtureConfig;
  });
  handle(channels.search.testConnection, () => fixtureStatus);
  handle(channels.search.getIndexStatus, () => fixtureStatus);
  handle(channels.search.createClient, (_event, tabId) => { sessions.add(tabId); return fixtureStatus; });
  handle(channels.search.destroyClient, (_event, tabId) => { sessions.delete(tabId); return true; });
  handle(channels.search.listDatabases, () => fixtureConfig.endpoint === 'alternate.invalid:50051'
    ? [{ name_table: 'alternate', name: 'Каталог второго подключения', count: '1' }] : [
    { name_table: 'visual_fixture', name: 'Демонстрационный каталог', type: 'Контакты',
      info: 'Искусственные записи для проверки интерфейса.', relevance_date: '2026', count: '24000', trust: '1',
      country: 'Тестовые данные', search_number: '1', search_mail: '1', search_inn: '0' },
    { name_table: 'visual_archive', name: 'Тестовый архив', type: 'Архив',
      info: 'Пример недоступного источника.', relevance_date: '2025', count: '1800', trust: '0' },
  ]);
  handle(channels.search.clearResults, () => {});
  handle(channels.search.readResults, (_event, tabId, token, source, start, limit) => {
    assert.equal(token, `disk-${tabId}`);
    assert.equal(source, 'disk-fixture');
    assert.ok(limit <= 36);
    diskSearchReads.push(start);
    return Array.from({ length: Math.min(limit, DISK_SOURCE_SIZE - start) }, (_, index) => [
      ['number', String(79780000000 + start + index)], ['info', `Тестовая строка ${start + index + 1}`],
    ]);
  });
  handle(channels.search.run, async (event, tabId, query, largeResults) => {
    assert.ok(sessions.has(tabId), 'Search must create its session before running');
    if (String(tabId).startsWith('report-')) return runReportFixture(event, tabId, query);
    ordinarySearchRequests.push({ tabId, query: structuredClone(query) });
    assert.ok(query.number, 'The fixture search must contain its phone field');
    if (query.number === DISK_SEARCH_NUMBER) {
      assert.equal(largeResults, true);
      const meta = { total_hits: String(DISK_SOURCE_SIZE), returned_hits: String(DISK_SOURCE_SIZE) };
      event.sender.send(channels.search.progress, { tabId, type: 'completed', meta, received: DISK_SOURCE_SIZE,
        largeResults: { token: `disk-${tabId}`, recordCount: DISK_SOURCE_SIZE, suggestions: [], fieldLabels: {},
          sources: [{ source: 'disk-fixture', name: 'Результаты с диска', recordCount: DISK_SOURCE_SIZE }] } });
      return { meta, streamed: true };
    }
    if (query.number === LARGE_SEARCH_NUMBER) {
      const sources = Array.from({ length: 41 }, (_, index) => `virtual_${index}`);
      const items = sources.flatMap((source, index) => {
        const isLast = index === sources.length - 1;
        return [
          { object_data_base: { name_table: source, name: isLast ? LARGE_SOURCE_NAME : `Источник ${index + 1}`,
            info: 'Описание тестового источника' } },
          ...Array.from({ length: isLast ? LARGE_SOURCE_SIZE : 12 }, (_, record) => ({ object_data: {
            source_name: source, fields: { number: query.number,
              info: `Запись ${record + 1}. ${'Тестовое значение '.repeat(record % 5 + 1)}` },
          } })),
        ];
      });
      let received = 0;
      for (let offset = 0; offset < items.length; offset += 100) {
        const chunk = items.slice(offset, offset + 100);
        received += chunk.filter(item => 'object_data' in item).length;
        event.sender.send(channels.search.progress, { tabId, type: 'chunk', items: chunk, received });
        if (offset + chunk.length < items.length) await pause(5);
      }
      const meta = { took_ms: 124, received, total_hits: String(received), returned_hits: String(received), partial: false, ...fixtureStatus };
      event.sender.send(channels.search.progress, { tabId, type: 'completed', meta, received });
      return { meta, streamed: true };
    }
    const source = 'visual_fixture';
    const items = [
      { object_data_base: { name_table: source, name: 'Демонстрационный каталог', type: 'Контакты',
        country: 'Тестовые данные', relevance_date: '2026', trust: '1', count: '24000',
        info: 'Искусственные записи для проверки интерфейса. Реальный сервер не используется.' } },
      { object_data: { source_name: source, fields: {
        id: 'fixture-1', fio: 'Пример Алексей Сергеевич', number: query.number,
        mail: 'alexey@example.test', date_of_birth: '14.06.1992',
      } } },
      { object_data: { source_name: source, fields: {
        id: 'fixture-2', fio: 'Пример Мария Андреевна', number: query.number, mail: 'maria@example.test',
      } } },
    ];
    event.sender.send(channels.search.progress, { tabId, type: 'chunk', items, received: items.length });
    // Keep the fixture stream asynchronous so its progress reaches the bridge before completion.
    await pause(30);
    const count = items.filter(item => item.object_data).length;
    return { took_ms: 124, received: count, total_hits: String(count), returned_hits: String(count), partial: false, ...fixtureStatus };
  });
  ipcMain.on(channels.search.cancel, cancelFixtureSearch);
  for (const channel of Object.values(channels.dialog)) handle(channel, (_event, ...[payload]) => {
    if (channel === channels.dialog.openFolder && reportFixture.folderOutcome === 'success')
      return path.join(outputDirectory, 'reports-native');
    if (payload && channel === channels.dialog.saveFile && reportFixture.saveOutcome === 'success')
      return path.join(outputDirectory, 'reports-native', path.basename(payload.defaultName));
    return null;
  });
  handle(channels.file.read, () => '');
  handle(channels.file.write, (_event, { filePath, data, isBinary }) => {
    const relative = path.relative(outputDirectory, path.resolve(filePath));
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative), 'Fixture writes must stay inside their output folder');
    if (filePath.endsWith('.txt')) {
      assert.equal(isBinary, false);
      assert.ok(typeof data === 'string' && data.includes('Источник: Демонстрационный каталог'));
      return true;
    }
    assert.equal(isBinary, true);
    assert.ok(typeof data !== 'string');
    const bytes = Buffer.from(data instanceof ArrayBuffer ? new Uint8Array(data) : data);
    assert.equal(bytes.subarray(0, 2).toString(), 'PK', 'Word report must be a real ZIP-based DOCX');
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, bytes);
    reportFixture.saved.push({ filePath, size: bytes.length });
    return true;
  });
  registerRecordsFixtures();
}

function lastRecordRequest() {
  const request = recordsFixture.requests.at(-1);
  assert.ok(request);
  return request;
}

function registerRecordsFixtures() {
  function getCapabilities() {
    const available = recordsFixture.mode !== 'unavailable';
    return { available, list: available, upload: available, download: available, remove: available, create: available, update: available, delete: available,
      columnFilters: available && recordsFixture.columnFilters,
      message: available ? '' : 'Тестовый сервер записей недоступен' };
  }
  async function list(request: ListQuery) {
    assert.ok(request.page && request.pageSize);
    recordsFixture.requests.push({ ...structuredClone(request), page: request.page, pageSize: request.pageSize });
    if (request.query === 'ошибка сервера') throw new Error('Тестовая ошибка загрузки записей');
    let rows = recordsFixture.mode === 'empty' ? [] : [...recordsFixture.rows];
    if (request.query === 'медленный' || request.query === 'быстрый') {
      rows = [{ id: request.query, values: { title: request.query === 'медленный' ? 'Запоздавший результат' : 'Актуальный результат',
        score: 1, team: 'Тест' }, files: [] }];
    } else if (request.query) {
      const query = request.query.toLocaleLowerCase('ru');
      rows = rows.filter(row => Object.values(row.values).some(value => String(value).toLocaleLowerCase('ru').includes(query)) ||
        row.files.some(file => file.name.toLocaleLowerCase('ru').includes(query)));
    }
    const filters = Object.entries(request.filters || {});
    rows = rows.filter(row => filters.every(([key, value]) => {
      const field = String(row.values[key] ?? '');
      if (['date', 'id', 'location'].includes(key)) return field === value;
      return field.toLocaleLowerCase('ru').includes(value.toLocaleLowerCase('ru'));
    }));
    if (request.sort) {
      const { key, direction } = request.sort;
      rows.sort((left, right) => {
        const a = left.values[key];
        const b = right.values[key];
        const comparison = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ru');
        return direction === 'desc' ? -comparison : comparison;
      });
    }
    const total = rows.length;
    const start = (request.page - 1) * request.pageSize;
    const response = structuredClone({ columns: recordsColumns, rows: rows.slice(start, start + request.pageSize), total });
    if (request.query === 'медленный') await pause(700);
    return response;
  }
  handle(channels.records.getCapabilities, getCapabilities);
  handle(channels.records.list, (_event, request) => list(request));
  handle(channels.records.readPage, async (_event, request) => {
    const capabilities = getCapabilities();
    if (!capabilities.list) return { capabilities, page: null };
    try {
      const page = await list(request);
      if (recordsFixture.compact) {
        for (const row of page.rows) {
          if (row.files.length) row.fileCount = row.files.length;
          row.files = [];
        }
      }
      return { capabilities, page };
    }
    catch (error) { return { capabilities, error: error instanceof Error ? error.message : String(error) }; }
  });
  handle(channels.records.listFiles, (_event, payload) => {
    assert.deepEqual(Object.keys(payload), ['rowId']);
    const row = recordsFixture.rows.find(item => item.id === payload.rowId);
    recordsFixture.fileActions.push({ operation: 'listFiles', ...payload });
    assert.ok(row);
    return structuredClone(row.files);
  });
  for (const operation of ['createRecord', 'updateRecord', 'deleteRecord'] as const) {
    handle(channels.records[operation], (_event, payload) => {
      const expectedKeys = operation === 'createRecord' ? ['values'] : operation === 'updateRecord' ? ['expectedValues', 'rowId', 'values'] : ['rowId'];
      assert.deepEqual(Object.keys(payload).sort(), expectedKeys);
      recordsFixture.recordActions.push({ operation, ...structuredClone(payload) });
      const outcome = recordsFixture.nextRecordOutcome;
      recordsFixture.nextRecordOutcome = 'success';
      if (outcome === 'error') throw new Error('Тестовая ошибка сохранения записи');
      if (operation === 'createRecord') {
        const id = String(recordsFixture.nextRecordId++);
        assert.ok('values' in payload);
        const row = { id, values: { id, ...payload.values }, files: [] };
        recordsFixture.rows.unshift(row);
        return structuredClone(row);
      }
      assert.ok('rowId' in payload);
      const row = recordsFixture.rows.find(item => item.id === payload.rowId);
      assert.ok(row, 'CRUD must address an existing record');
      if (operation === 'updateRecord') {
        assert.ok('values' in payload && 'expectedValues' in payload);
        const original = Object.fromEntries(Object.keys(payload.values).map(key => [key, row.values[key] ?? '']));
        assert.deepEqual(payload.expectedValues, original);
        Object.assign(row.values, payload.values);
        return structuredClone(row);
      }
      assert.equal(row.files.length, 0, 'Attached records require explicit attachment removal');
      recordsFixture.rows = recordsFixture.rows.filter(item => item.id !== row.id);
      return { deleted: true };
    });
  }
  for (const operation of ['uploadFiles', 'downloadFile', 'removeFile'] as const) {
    handle(channels.records[operation], (_event, payload) => {
      const expectedKeys = operation === 'uploadFiles' ? ['rowId'] : ['fileId', 'rowId'];
      assert.deepEqual(Object.keys(payload).sort(), expectedKeys, 'File bridge must send IDs only');
      const row = recordsFixture.rows.find(item => item.id === payload.rowId);
      assert.ok(row, 'File operation must address an existing fixture row');
      recordsFixture.fileActions.push({ operation, ...payload });
      const outcome = recordsFixture.nextFileOutcome;
      recordsFixture.nextFileOutcome = 'success';
      if (outcome === 'error') throw new Error('Тестовая ошибка операции с файлом');
      if (outcome === 'cancelled') return operation === 'uploadFiles'
        ? { cancelled: true, files: [] } : { cancelled: true, saved: false };
      if (operation === 'uploadFiles') {
        const file = { id: 'file-uploaded', name: 'Приложение.txt', size: 2048, mimeType: 'text/plain' };
        row.files.push(file);
        return { cancelled: false, files: [file] };
      }
      assert.ok('fileId' in payload);
      assert.ok(row.files.some(file => file.id === payload.fileId));
      if (operation === 'downloadFile') return { cancelled: false, saved: true };
      row.files = row.files.filter(file => file.id !== payload.fileId);
      return { removed: true };
    });
  }
}

function denseReportItems(phone: string, metadata: (id: string, name: string) => SearchResult): SearchResult[] {
  const groups = denseReportPhones.map((number, index) => ({ numbers: [number], names: present(denseReportNames[index], 'report group') }));
  const links = [
    { numbers: [denseReportPhones[0], denseReportPhones[1], denseReportPhones[2]], names: [present(denseReportNames[3]?.[0], 'fourth report group')] },
    { numbers: [denseReportPhones[1], denseReportPhones[3], denseReportPhones[4]], names: [present(denseReportNames[2]?.[0], 'third report group')] },
  ];
  const records = [...groups, ...links];
  // Five disjoint five-vertex cliques and two cross-group four-vertex records provide 62 unique edges.
  return Array.from({ length: 20 }, (_, index) => {
    const record = present(records[index % records.length], 'dense report record');
    const source = `dense-test-catalog-${index + 1}`;
    return record.numbers.includes(phone) ? [
      { object_data: { source_name: source, fields: {
        id: `dense-test-record-${index + 1}`, number: record.numbers.join('; '), fio: record.names.join('; '),
      } } },
      metadata(source, `Учебный каталог №${index + 1}`),
    ] : [];
  }).flat();
}

async function runReportFixture(event: Electron.IpcMainInvokeEvent, tabId: TabId, query: SearchQuery) {
  assert.equal(Object.hasOwn(query, 'fio'), false, 'Reports must never search by name');
  assert.equal(Object.hasOwn(query, 'date_of_birth'), false, 'Reports must never search by birth date');
  assert.equal(query.limit, 10000, 'Reports request the existing maximum result limit');
  reportFixture.requests.push({ tabId, query: structuredClone(query) });
  const fields = { fio: 'Пример Алексей Сергеевич', number: '79000000000', passport: '1234567890', date_of_birth: '14.06.1992' };
  const metadata = (id: string, name: string) => ({ object_data_base: { name_table: id, name, trust: '1', info: 'Искусственный источник для проверки отчёта' } });
  const aggregate = { object_grouped: { key: 'country', item: [{ value: 'RU', count: 3 }] } };
  let items: SearchResult[];
  if (reportFixture.mode === 'dense') items = denseReportItems(present(query.number, 'report phone'), metadata);
  else if (query.number) items = [
    { object_data: { source_name: 'report-contact', fields: { ...fields, id: 'contact-1' } } },
    { object_data: { source_name: 'report-archive', fields: { ...fields, id: 'archive-1' } } },
    metadata('report-contact', 'Тестовые контакты'), metadata('report-archive', 'Тестовый архив'),
    aggregate,
  ];
  else if (query.passport) items = [
    metadata('report-archive', 'Тестовый архив'),
    { object_data: { source_name: 'report-archive', fields: { id: 'archive-2', passport: query.passport, snils: '12345678901', address: 'Условный адрес & <1>' } } },
    aggregate,
  ];
  else if (query.snils) items = [
    metadata('report-document', 'Тестовые документы'),
    { object_data: { source_name: 'report-document', fields: { id: 'document-1', snils: query.snils, registration: 'Условная регистрация', unknown_field: 'Дополнительное значение' } } },
  ];
  else throw new Error('Unexpected report fixture query: ' + JSON.stringify(query));
  let cancelled = false;
  const completion = reportFixture.mode === 'slow' ? new Promise<void>(resolve => {
    const timer = setTimeout(() => { reportFixture.pending.delete(tabId); resolve(); }, WAIT_TIMEOUT_MS * 2);
    reportFixture.pending.set(tabId, () => { clearTimeout(timer); cancelled = true; reportFixture.pending.delete(tabId); resolve(); });
  }) : pause(30);
  event.sender.send(channels.search.progress, { tabId, type: 'chunk', items, received: items.length });
  await completion;
  const returned = items.filter(item => item.object_data).length;
  const partial = reportFixture.mode === 'partial' && Boolean(query.snils);
  return { ...fixtureStatus, returned_hits: returned, total_hits: returned + (partial ? 10 : 0), partial, cancelled };
}

function cancelFixtureSearch(_event: Electron.IpcMainEvent, tabId: TabId) { reportFixture.pending.get(tabId)?.(); }

const pause = (duration: number) => new Promise<void>(resolve => setTimeout(resolve, duration));
// Both helpers are serialized with each callback and run inside the renderer.
function present<T>(value: T | null | undefined, description: string): T {
  if (value == null) throw new Error('Missing ' + description);
  return value;
}

function required<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error('Missing element: ' + selector);
  return element;
}

const evaluateIn = <A extends unknown[], R>(contents: Electron.WebContents, callback: (...args: A) => R, ...args: A): Promise<Awaited<R>> => contents.executeJavaScript(
  `((required, present) => (${callback.toString()})(...${JSON.stringify(args)}))(${required.toString()}, ${present.toString()})`, true,
);
const evaluate = <A extends unknown[], R>(callback: (...args: A) => R, ...args: A) => evaluateIn(mainWindow.webContents, callback, ...args);

function waitFor<A extends unknown[], R>(callback: (...args: A) => R, ...args: A): Promise<Exclude<Awaited<R>, false | null | undefined>>;
async function waitFor<A extends unknown[], R>(callback: (...args: A) => R, ...args: A) {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await evaluate(callback, ...args);
    if (value) return value;
    await pause(50);
  }
  throw new Error(`Timed out waiting for renderer condition: ${callback.toString()}`);
}

async function click(selector: string) {
  await waitFor(selector => Boolean(document.querySelector(selector)), selector);
  await evaluate(selector => {
    const element = required<HTMLButtonElement>(selector);
    if (element.disabled) throw new Error(`Control disabled: ${selector}`);
    element.focus();
    element.click();
  }, selector);
  await pause(TRANSITION_SETTLE_MS);
}

async function navigate(route: string) {
  await evaluate(route => { location.hash = route; }, route);
  await waitFor(() => (document.querySelector('#main-content')?.children.length ?? 0) > 0);
  await pause(TRANSITION_SETTLE_MS);
}

async function setInput(selector: string, value: string) {
  await evaluate((selector, value) => {
    const input = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector);
    if (!input || input.disabled) throw new Error(`Input unavailable: ${selector}`);
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }, selector, value);
}

async function clickText(text: string, selector = 'button') {
  await waitFor((text, selector) => [...document.querySelectorAll<HTMLButtonElement>(selector)]
    .some(button => button.textContent.trim() === text && !button.disabled), text, selector);
  await evaluate((text, selector) => {
    const button = [...document.querySelectorAll<HTMLButtonElement>(selector)].find(button => button.textContent.trim() === text);
    if (!button) throw new Error('Missing button: ' + text);
    button.focus();
    button.click();
  }, text, selector);
  await pause(TRANSITION_SETTLE_MS);
}

async function waitForFixture(predicate: () => unknown) {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Timed out waiting for fixture IPC request');
    await pause(25);
  }
}

async function assertNoHorizontalOverflow(label: string) {
  const geometry = await evaluate(() => ['html', 'body', '#main-content'].map(selector => {
    const element = required<HTMLElement>(selector);
    return { selector, width: element.clientWidth, contentWidth: element.scrollWidth };
  }));
  for (const { selector, width, contentWidth } of geometry) {
    assert.ok(contentWidth <= width + 1, `${label}: ${selector} overflows by ${contentWidth - width}px`);
  }
  checks.push(`${label}: no horizontal overflow`);
}

async function checkPrimaryAccent(appearance: string) {
  const colors = await evaluate(() => {
    const button = document.querySelector('.mx-button-primary');
    if (!button) throw new Error('Primary action must be present to inspect the accent');
    const style = getComputedStyle(button);
    return { background: style.backgroundColor, foreground: style.color };
  });
  const [red = 0, green = 0, blue = 0] = (colors.background.match(/[\d.]+/g) ?? []).map(Number);
  assert.ok(green > red && green > blue, `${appearance}: primary action must retain the green Matrix accent`);
  primaryAccents[appearance] = colors;
  checks.push(`${appearance}: green primary accent ${colors.background}`);
}

async function capture(name: string) {
  progress(`capture ${name}`);
  await pause(TRANSITION_SETTLE_MS);
  await assertNoHorizontalOverflow(name);
  await captureSurface(mainWindow.webContents, name);
}

async function captureSurface(contents: Electron.WebContents, name: string) {
  // Offscreen rendering keeps frame production active. Two animation frames flush Vue/CSS changes
  // before Chromium captures the current surface, even though no native window is visible.
  await evaluateIn(contents, async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const { data } = await contents.debugger.sendCommand('Page.captureScreenshot', {
    format: 'png', fromSurface: true, captureBeyondViewport: false,
  });
  assert.ok(data.length > 0, `Screenshot ${name} must have pixels`);
  const filename = `${name}.png`;
  await writeFile(path.join(outputDirectory, filename), Buffer.from(data, 'base64'));
  screenshots.push({ filename, fixtureData: true,
    viewport: await evaluateIn(contents, () => ({ width: innerWidth, height: innerHeight })) });
}

async function checkCinematicSplash() {
  const splashErrors: string[] = [];
  const splash = new BrowserWindow({
    width: 400, height: 300, useContentSize: true, transparent: true, frame: false, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: false, offscreen: true },
  });
  try {
    progress('loading-cinematic-splash');
    splash.webContents.on('console-message', details => {
      if (details.level === 'error') splashErrors.push(details.message);
    });
    splash.webContents.debugger.attach('1.3');
    splash.webContents.setFrameRate(30);
    await splash.loadFile(path.join(projectDirectory, 'build', 'public', 'splash.html'));
    await splash.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width: 400, height: 300, deviceScaleFactor: await evaluateIn(splash.webContents, () => devicePixelRatio), mobile: false,
    });
    // Give the falling glyphs and logo entrance enough time to produce a representative frame.
    await pause(1200);
    splashDetails = await evaluateIn(splash.webContents, () => {
      const logo = document.querySelector('img');
      const canvas = document.querySelector('canvas');
      let greenPixels = 0;
      if (canvas) {
        const pixels = present(canvas.getContext('2d'), 'canvas context').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let offset = 0; offset < pixels.length; offset += 4) {
          const [red = 0, green = 0, blue = 0, alpha = 0] = pixels.subarray(offset, offset + 4);
          if (alpha > 0 && green > 40 && green > red * 1.3 && green > blue * 1.3) greenPixels++;
        }
      }
      return { title: document.title, logoLoaded: Boolean(logo?.complete && logo.naturalWidth),
        logoSize: { width: logo?.naturalWidth, height: logo?.naturalHeight },
        canvasPresent: Boolean(canvas), greenPixels };
    });
    assert.equal(splashDetails.title, 'Загрузка model 404');
    assert.ok(splashDetails.logoLoaded, 'Cinematic splash must load the actual Matrix logo');
    assert.deepEqual(splashDetails.logoSize, expectedLogoSize, 'Splash must use the project Matrix PNG');
    assert.ok(splashDetails.canvasPresent && splashDetails.greenPixels > 100,
      'Cinematic splash canvas must render green Matrix rain glyphs');
    assert.deepEqual(splashErrors, [], 'Splash must not log runtime errors');
    splashDetails.consoleErrors = splashErrors;
    await captureSurface(splash.webContents, 'splash-matrix-rain');
    checks.push('Cinematic splash: model 404 title, actual logo loaded, green rain canvas, no runtime errors');
  } finally {
    if (splash.webContents.debugger.isAttached()) splash.webContents.debugger.detach();
    splash.webContents.removeAllListeners('console-message');
    splash.destroy();
  }
}

async function checkPdfDownload() {
  const { session } = mainWindow.webContents;
  const target = path.join(temporaryUserData, 'fixture.pdf');
  const download = Promise.withResolvers<string>();
  const save = (_event: Electron.Event, item: Electron.DownloadItem) => {
    item.setSavePath(target);
    item.once('done', (_event, state) => download.resolve(state));
  };
  session.once('will-download', save);
  const timeout = setTimeout(() => download.resolve('timeout'), WAIT_TIMEOUT_MS);
  try {
    await evaluate(() => {
      const select = required<HTMLSelectElement>('.search-export-controls select');
      select.value = 'pdf';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click('.search-export-controls button');
    assert.equal(await download.promise, 'completed', 'PDF export did not complete');
    const bytes = readFileSync(target);
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.includes('Roboto-Regular'));
    checks.push('PDF export from the built renderer embeds Roboto and saves a local file');
  } finally {
    clearTimeout(timeout);
    session.removeListener('will-download', save);
    await evaluate(() => {
      const select = required<HTMLSelectElement>('.search-export-controls select');
      select.value = 'csv';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
}

async function runVisualChecks() {
  await navigate('/');
  await waitFor(() => document.querySelector('h1')?.textContent.includes('Рабочее пространство'));
  await waitFor(() => !document.body.textContent.includes('Загружаем рабочее пространство'));
  sidebarLogo = await waitFor(() => {
    const logo = document.querySelector<HTMLImageElement>('.sidebar-brand img');
    return logo?.complete && logo.naturalWidth
      ? { width: logo.naturalWidth, height: logo.naturalHeight, source: logo.currentSrc } : false;
  });
  assert.deepEqual({ width: sidebarLogo.width, height: sidebarLogo.height }, expectedLogoSize,
    'Sidebar must load the actual Matrix PNG instead of a generated icon');
  checks.push('Sidebar: actual Matrix PNG loaded with expected natural dimensions');
  assert.equal(await evaluate(() => document.documentElement.dataset.appearance), 'light');
  await checkPrimaryAccent('light');
  await capture('home-light');
  await evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', ctrlKey: true })));
  assert.ok(await evaluate(() => document.activeElement?.matches('.quick-search input')));
  await evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', ctrlKey: true })));
  await waitFor(() => document.activeElement?.matches('.quick-navigation [role="combobox"]'));
  await capture('quick-navigation-light');
  await setInput('.quick-navigation input', 'раздел каталог');
  await waitFor(() => document.querySelectorAll('.quick-navigation [role="option"]').length === 1);
  await evaluate(() => required<HTMLElement>('.quick-navigation input').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
  await waitFor(() => location.hash === '#/database' && !document.querySelector('dialog'));
  await navigate('/');
  checks.push('Ctrl+F focuses the page search and Ctrl+K finds sections by multiple words');

  const sidebarWidth = () => required<HTMLElement>('.app-sidebar').getBoundingClientRect().width;
  const expandedWidth = await evaluate(sidebarWidth);
  progress(`sidebar expanded width=${expandedWidth}`);
  await click('button[aria-label="Свернуть меню"]');
  const collapsedWidth = await evaluate(sidebarWidth);
  progress(`sidebar collapsed width=${collapsedWidth}`);
  assert.ok(collapsedWidth < expandedWidth / 2, 'Sidebar collapse must release content space');
  await assertNoHorizontalOverflow('sidebar-collapsed');
  for (const viewport of [MINIMUM_WINDOW, VIEWPORT]) {
    await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      ...viewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
    });
    await waitFor(width => innerWidth === width, viewport.width);
    await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  assert.ok(await evaluate(() => required<HTMLElement>('.sidebar-toggle').getAttribute('aria-expanded') === 'false'),
    'Returning to a wide window must preserve a manually collapsed sidebar');
  await click('button[aria-label="Развернуть меню"]');
  await waitFor(expected => Math.abs(required<HTMLElement>('.app-sidebar').getBoundingClientRect().width - expected) <= 1,
    expandedWidth);
  checks.push(`Sidebar: ${Math.round(expandedWidth)}px expanded / ${Math.round(collapsedWidth)}px collapsed`);

  const modalButton = 'button[aria-label="Добавить заметку"]';
  assert.equal(await evaluate(selector => document.querySelectorAll(selector).length, modalButton), 1);
  await click(modalButton);
  await waitFor(() => document.querySelector('dialog')?.open);
  assert.equal(await evaluate(() => document.activeElement?.tagName), 'TEXTAREA');
  await evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', ctrlKey: true })));
  assert.equal(await evaluate(() => document.querySelectorAll('dialog[open]').length), 1);
  await capture('note-dialog-light');
  await mainWindow.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {
    type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27,
  });
  const dialogLeave = await waitFor(() => {
    const dialog = document.querySelector('dialog');
    return dialog?.classList.contains('dialog-leave-active') ? { open: dialog.open } : false;
  });
  assert.equal(dialogLeave.open, true, 'Native dialog must remain open during its leave transition');
  await mainWindow.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {
    type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27,
  });
  await waitFor(() => !document.querySelector('dialog'));
  assert.equal(await evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Добавить заметку');
  checks.push('Note dialog: autofocus, native Escape, open throughout leave transition, focus restored');

  await navigate('/search');
  await waitFor(() => document.querySelectorAll<HTMLButtonElement>('.search-field-option').length >= 4);
  assert.ok(await evaluate(selector => Boolean(document.querySelector('.app-sidebar')?.querySelector(selector)), modalButton));
  await evaluate(() => {
    const phoneButton = [...document.querySelectorAll<HTMLButtonElement>('.search-field-option')]
      .find(button => button.textContent.trim() === 'Телефон');
    if (!phoneButton) throw new Error('Primary field selector must expose phone');
    phoneButton.click();
  });
  await waitFor(() => Boolean(document.querySelector('input[id$="-number"]')));
  await waitFor(() => document.activeElement?.matches('input[id$="-number"]'));
  await click('button[aria-label="Подсказка по формату"]');
  assert.ok(await evaluate(() => document.querySelector('[role="tooltip"]')?.textContent.includes('кодом страны')));
  await evaluate(() => present(document.activeElement, 'focused element').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await waitFor(() => !document.querySelector('[role="tooltip"]'));
  await click('.search-fields-disclosure');
  assert.equal(await evaluate(() => required<HTMLElement>('.search-fields-disclosure').getAttribute('aria-expanded')), 'true');
  await evaluate(() => {
    const passportButton = [...document.querySelectorAll<HTMLButtonElement>('.search-field-option')]
      .find(button => button.textContent.trim() === 'Паспорт');
    if (!passportButton) throw new Error('Additional field selector must expose passport');
    passportButton.click();
  });
  await waitFor(() => Boolean(document.querySelector('input[id$="-passport"]')));
  await click('button[aria-label="Удалить поле Паспорт"]');
  await waitFor(() => !document.querySelector('input[id$="-passport"]'));
  await click('.search-fields-disclosure');
  checks.push('Query fields: progressive disclosure, add/remove additional field');
  await evaluate(() => {
    const input = required<HTMLInputElement>('input[id$="-number"]');
    input.value = '79000000000';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click('.search-primary-action');
  await waitFor(() => document.body.textContent.includes('Запрос завершён') &&
    document.querySelectorAll('article[data-base-name] .mx-record').length === 2);
  assert.equal(sessions.size, 0, 'Search session must be disposed after success');
  await checkPdfDownload();
  await capture('search-light');
  await click('.results-layout input[value="table"]');
  await waitFor(() => document.querySelectorAll('.result-grid tbody tr').length === 2);
  assert.equal(await evaluate(() => document.querySelectorAll('.result-grid tbody .search-copy-action').length), 7);
  assert.equal(await evaluate(() => required<HTMLElement>('.result-grid tbody tr:last-child td:last-child').textContent.trim()), '—');
  await capture('search-table-light');
  await click('.results-layout input[value="cards"]');
  await waitFor(() => document.querySelectorAll('article[data-base-name] .mx-record').length === 2);
  checks.push('Results: switching between cards and tables keeps both rows and copy actions');

  await click(modalButton);
  await setInput('dialog textarea', 'Для следующей проверки пригодится демонстрационный каталог.');
  await click('dialog button[type="submit"]');
  await waitFor(() => !document.querySelector('dialog'));
  await click('button[aria-label="Добавить задачу"]');
  await setInput('dialog input', 'Проверить каталог источников');
  await click('dialog button[type="submit"]');
  await waitFor(() => !document.querySelector('dialog'));
  await navigate('/');
  await waitFor(() => document.querySelector('.home-organizer')?.textContent.includes('Проверить каталог источников'));
  assert.ok(await evaluate(() => document.querySelector('.home-organizer')?.textContent.includes('демонстрационный каталог')));
  await capture('home-populated-light');
  await click('button[aria-label="Завершить задачу"]');
  await clickText('Скрыть готовые');
  await waitFor(() => document.body.textContent.includes('Все задачи выполнены'));
  await clickText('Показать все');
  await click('button[aria-label="Возобновить задачу"]');
  await setInput('input[aria-label="Поиск по истории"]', 'xyz');
  await waitFor(() => document.body.textContent.includes('В истории нет совпадений'));
  await click('button[aria-label="Очистить поиск по истории"]');
  await waitFor(() => Boolean(document.querySelector('.history-row')));
  await click('button[aria-label="Очистить историю"]');
  await clickText('Отмена', 'dialog button');
  assert.ok(await evaluate(() => Boolean(document.querySelector('.history-row'))));
  await setInput('.quick-search select', 'mail');
  await setInput('.quick-search input', 'draft@example.test');
  await clickText('Расширенный поиск');
  await waitFor(() => document.querySelector<HTMLInputElement>('input[id$="-mail"]')?.value === 'draft@example.test');
  assert.ok(await evaluate(() => Boolean(document.querySelector('.search-results-empty'))));
  await click('.search-tab-active .search-tab-close');
  await navigate('/');
  await setInput('.quick-search input', '79000000000');
  await click('.quick-search button[type="submit"]');
  await waitFor(() => document.body.textContent.includes('Запрос завершён'));
  assert.equal(await evaluate(() => document.querySelectorAll('.search-tab').length), 2);
  await evaluate(() => required<HTMLElement>('.search-tab-active [aria-current]').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'F2', bubbles: true })));
  await setInput('input[aria-label="Название вкладки"]', 'Новое название');
  await evaluate(() => required<HTMLElement>('.search-tab-active input').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  await waitFor(() => document.activeElement?.matches('.search-tab-active [aria-current]'));
  assert.equal(await evaluate(() => document.activeElement?.textContent.trim()), '79000000000');
  await click('.search-tab-active .search-tab-close');
  checks.push('Home: task filters, history filtering and clear cancellation, quick search, draft transfer and keyboard rename cancellation');
  checks.push('Home: one local add action per list, global shortcuts from search, saved note and task visible');

  await navigate('/settings');
  await waitFor(() => Boolean([...document.querySelectorAll('input')].find(input => input.value === 'preview.invalid:50051')));
  await capture('settings-light');
  await setInput('.connection-settings input', 'draft.invalid:50051');
  await waitFor(() => Boolean(document.querySelector('.draft-indicator')));
  await click('input[name="settings-section"][value="appearance"]');
  await capture('settings-appearance-light');
  await click('input[value="dark"]');
  await waitFor(() => document.documentElement.dataset.appearance === 'dark');
  await capture('settings-appearance-dark');
  await click('input[value="light"]');
  await click('input[value="comfortable"]');
  assert.equal(await evaluate(() => document.documentElement.dataset.density), 'comfortable');
  assert.equal(await evaluate(() => localStorage.getItem('matrix:density')), 'comfortable');
  await capture('settings-comfortable-light');
  await click('input[value="compact"]');
  assert.equal(await evaluate(() => document.documentElement.dataset.density), 'compact');
  await click('input[name="settings-section"][value="connection"]');
  assert.equal(await evaluate(() => required<HTMLInputElement>('.connection-settings input').value), 'draft.invalid:50051');
  await clickText('Отменить правки');
  assert.equal(await evaluate(() => required<HTMLInputElement>('.connection-settings input').value), 'preview.invalid:50051');
  assert.equal(await evaluate(() => required<HTMLButtonElement>('.connection-settings button[type="submit"]').disabled), true);
  checks.push('Settings: drafts survive theme switches and can be discarded without saving');
  checks.push('Appearance: both densities apply immediately and the selection is persisted');
  await navigate('/database');
  await waitFor(() => document.querySelectorAll('tbody tr').length === 2);
  await capture('catalogue-light');
  await click('.verified-toggle');
  await waitFor(() => document.querySelectorAll('tbody tr').length === 1);
  await click('.source-open');
  await waitFor(() => Boolean(document.querySelector('dialog.source-dialog[open]')));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.source-dialog li')].map(item => item.textContent)), ['Телефон', 'Email']);
  await capture('catalogue-details-light');
  await click('.source-dialog button[aria-label="Закрыть окно"]');
  await waitFor(() => !document.querySelector('dialog'));
  assert.ok(await evaluate(() => document.activeElement?.matches('.source-open')));
  await click('button[aria-label="Сбросить фильтры"]');
  await waitFor(() => document.querySelectorAll('tbody tr').length === 2);
  checks.push('Catalogue: verified filter, source metadata, keyboard focus restoration and reset');
  await setInput('.mx-page input[type="search"]', 'архив');
  await waitFor(() => document.querySelectorAll('tbody tr').length === 1);
  await click('button[aria-label="Очистить поиск по названию или описанию"]');
  await waitFor(() => document.querySelectorAll('tbody tr').length === 2);
  await navigate('/package-search');
  await waitFor(() => document.querySelector('textarea')?.placeholder === 'Каждое значение — с новой строки');
  await evaluate(() => {
    const input = required<HTMLTextAreaElement>('textarea');
    input.value = '79000000000\n79000000001';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await waitFor(() => document.body.textContent.includes('Запросов: 2'));
  await capture('batch-light');
  await navigate('/info');
  await waitFor(() => document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow') === '100');
  await capture('info-light');
  await click('button[aria-label="Включить тёмную тему"]');
  assert.equal(await evaluate(() => document.documentElement.dataset.appearance), 'dark');
  assert.equal(await evaluate(() => localStorage.getItem('matrix:appearance')), 'dark');
  checks.push('Appearance toggle: dark theme applied and persisted in isolated profile');
  await navigate('/');
  await waitFor(() => !document.body.textContent.includes('Загружаем рабочее пространство'));
  await checkPrimaryAccent('dark');
  await capture('home-dark');
  await click('.quick-trigger');
  await setInput('.quick-navigation input', '79000000000');
  await waitFor(() => document.querySelector('.quick-navigation [aria-selected="true"]')?.textContent.includes('Вкладка'));
  await capture('quick-navigation-tab-dark');
  await click('.quick-navigation [aria-selected="true"]');
  await waitFor(() => document.querySelector('.search-tab-active')?.textContent.includes('79000000000'));
  await navigate('/search');
  await capture('search-dark');
  await navigate('/database');
  await capture('catalogue-dark');
  await navigate('/package-search');
  await capture('batch-dark');
  await navigate('/info');
  await capture('info-dark');
  await click('button[aria-label="Включить светлую тему"]');
  // Offscreen BrowserWindow has no system frame. Measure the real framed client size
  // without loading or showing the measuring window, then emulate that exact viewport.
  const measuringWindow = new BrowserWindow({
    ...MINIMUM_WINDOW, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const [width, height] = measuringWindow.getContentSize();
  measuringWindow.destroy();
  assert.ok(width && height);
  measuredMinimumViewport = { width, height };
  progress(`minimum native window=${MINIMUM_WINDOW.width}x${MINIMUM_WINDOW.height} viewport=${width}x${height}`);
  mainWindow.setContentSize(width, height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await navigate('/search');
  await capture('search-minimum-light');
  await clickText('К результатам');
  await waitFor(() => document.activeElement?.matches('section[aria-label="Результаты поиска"]'));
  await navigate('/');
  await capture('home-minimum-light');
  await click('.quick-trigger');
  await capture('quick-navigation-minimum-light');
  await evaluate(() => required<HTMLElement>('.quick-navigation input').dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
  await waitFor(() => document.querySelector('.quick-navigation [role="option"]:last-child')?.getAttribute('aria-selected') === 'true');
  await click('dialog button[aria-label="Закрыть окно"]');
  assert.ok(await evaluate(() => document.activeElement?.matches('.quick-trigger')));
  assert.ok(await evaluate(() => {
    const menu = required<HTMLElement>('#sidebar-navigation');
    return menu.scrollHeight <= menu.clientHeight + 1;
  }), 'All home navigation links must fit in the minimum desktop window');
  await navigate('/database');
  await capture('catalogue-minimum-light');
  await navigate('/package-search');
  await capture('batch-minimum-light');
  assert.ok(await evaluate(() => required<HTMLElement>('.package-form button[type="submit"]')
    .getBoundingClientRect().bottom <= innerHeight), 'Batch submit should fit the minimum window');
  await navigate('/settings');
  await capture('settings-minimum-light');
  await navigate('/info');
  await capture('info-minimum-light');

  await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  const reducedMotion = await evaluate(() => ({
    matched: matchMedia('(prefers-reduced-motion: reduce)').matches,
    durations: [...document.querySelectorAll('*')].flatMap(element =>
      getComputedStyle(element).transitionDuration.split(',').map(value => Number.parseFloat(value))),
  }));
  assert.ok(reducedMotion.matched, 'Reduced motion media preference must be emulated');
  assert.ok(reducedMotion.durations.every(duration => duration <= 0.0001), 'Reduced motion must disable visible transitions');
  checks.push('Reduced motion: all computed transition durations <= 0.1ms');
  assert.deepEqual(rendererErrors, [], 'Renderer must not log runtime errors');
}

async function assertRecordsViewport(label: string) {
  const layout = await evaluate(() => {
    const main = required<HTMLElement>('#main-content');
    const table = required<HTMLElement>('.records-table-viewport');
    const footer = required<HTMLElement>('.records-pagination').getBoundingClientRect();
    table.scrollTop = table.scrollHeight;
    const head = present(table.querySelector('th'), 'table heading').getBoundingClientRect();
    const pane = table.getBoundingClientRect();
    const layout = {
      footerVisible: footer.bottom <= main.getBoundingClientRect().bottom + 1,
      pageFits: main.scrollHeight <= main.clientHeight + 1,
      tableFits: table.scrollWidth <= table.clientWidth + 1,
      onlyTableScrolls: table.scrollTop > 0 && table.tabIndex === 0 && Math.abs(head.top - pane.top) <= 1,
    };
    table.scrollTop = 0;
    return layout;
  });
  assert.deepEqual(layout, { footerVisible: true, pageFits: true, tableFits: true, onlyTableScrolls: true }, label);
  checks.push(`${label}: visible pagination, sticky header and confined row scrolling`);
}

async function runRecordsChecks() {
  progress('records-checks');
  const recordsViewport = { width: 1280, height: 720 };
  mainWindow.setContentSize(recordsViewport.width, recordsViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...recordsViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  await navigate('/records');
  await waitFor(() => document.querySelectorAll('.records-row').length > 0 &&
    !document.querySelector('.records-table-viewport')?.matches('[aria-busy="true"]'));
  const rowValues = () => [...document.querySelectorAll('.records-row')].map(row =>
    [...row.querySelectorAll('.records-value')].map(cell => cell.textContent.trim()));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.records-heading-label')].map(label => label.textContent)),
    recordsColumns.map(column => column.label));
  assert.equal((await evaluate(rowValues)).length, lastRecordRequest().pageSize);
  assert.deepEqual(recordsFixture.requests.at(-1), { query: '', sort: null, page: 1, pageSize: 25 });
  assert.equal(await evaluate(() => required<HTMLElement>('.records-table').textContent.includes('Дальний результат')), false);
  checks.push('Records: dynamic server columns and page DTO render through the real preload');
  await assertRecordsViewport('Records at 1280×720');
  await capture('records-light');

  await click('button[aria-label="Открыть запись record-1"]');
  assert.equal(await evaluate(() => document.querySelectorAll('.record-details').length), 1);
  assert.equal(await evaluate(() => required<HTMLElement>('.record-details .record-file-name').textContent), 'Пояснение.pdf');
  await click('button[aria-label="Открыть запись record-2"]');
  assert.equal(await evaluate(() => required<HTMLElement>('.record-details').getAttribute('aria-label')), 'Подробности записи record-2');
  assert.equal(await evaluate(() => document.querySelectorAll('.record-details').length), 1);
  checks.push('Records: only the selected row opens and exposes its fields and files');

  await click('button[aria-label="Сортировать «Рейтинг» по возрастанию"]');
  await waitFor(() => document.querySelector('.records-row .records-value:nth-child(1)') &&
    [...required<HTMLElement>('.records-row').querySelectorAll('.records-value')][1]?.textContent === '1');
  assert.deepEqual(lastRecordRequest().sort, { key: 'score', direction: 'asc' });
  assert.equal(await evaluate(() => required<HTMLElement>('th[aria-sort="ascending"] .records-heading-label').textContent), 'Рейтинг');
  await click('button[aria-label="Сортировать «Рейтинг» по убыванию"]');
  await waitFor(() => [...required<HTMLElement>('.records-row').querySelectorAll('.records-value')][1]?.textContent === '100');
  assert.deepEqual(lastRecordRequest().sort, { key: 'score', direction: 'desc' });
  checks.push('Records: numeric ascending/descending order and accessible sort state');

  const firstPage = await evaluate(rowValues);
  await click('button[aria-label="Следующая страница"]');
  assert.equal(lastRecordRequest().page, 2);
  assert.notDeepEqual(await evaluate(rowValues), firstPage);
  await click('button[aria-label="Предыдущая страница"]');
  assert.deepEqual(await evaluate(rowValues), firstPage);
  await click('button[aria-label="Последняя страница"]');
  assert.equal(lastRecordRequest().page, 3);
  assert.equal(await evaluate(() => document.querySelectorAll('.records-row').length), 5);
  await click('button[aria-label="Первая страница"]');
  assert.deepEqual(await evaluate(rowValues), firstPage);
  await evaluate(() => {
    const select = required<HTMLSelectElement>('.records-page-select');
    select.value = '50';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitFor(() => document.querySelectorAll('.records-row').length === 50);
  assert.equal(lastRecordRequest().pageSize, 50);
  assert.equal(lastRecordRequest().page, 1);
  checks.push('Records: server pagination and page-size changes reset the requested page');

  await setInput('.records-search-input', 'Дальний результат');
  await waitFor(() => document.querySelectorAll('.records-row').length === 1 &&
    required<HTMLElement>('.records-row').textContent.includes('Дальний результат'));
  assert.equal(lastRecordRequest().query, 'Дальний результат');
  assert.equal(lastRecordRequest().page, 1);
  checks.push('Records: global search finds a server row outside the original first page');
  await capture('records-filtered-light');

  await setInput('.records-search-input', 'медленный');
  await waitForFixture(() => recordsFixture.requests.at(-1)?.query === 'медленный');
  await setInput('.records-search-input', 'быстрый');
  await waitFor(() => document.querySelector('.records-row')?.textContent.includes('Актуальный результат'));
  await pause(750);
  assert.equal(await evaluate(() => document.querySelector('.records-row')?.textContent.includes('Запоздавший результат')), false);
  checks.push('Records: a delayed older request cannot replace the current query result');

  const beforeError = await evaluate(rowValues);
  await setInput('.records-search-input', 'ошибка сервера');
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent.includes('Тестовая ошибка загрузки записей'));
  assert.deepEqual(await evaluate(rowValues), beforeError);
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  checks.push('Records: list errors preserve visible rows and do not report success');
  await capture('records-error-light');

  await setInput('.records-search-input', 'Пояснение.pdf');
  await waitFor(() => document.querySelectorAll('.records-row').length === 1 &&
    Boolean(document.querySelector('button[aria-label="Открыть запись record-1"]')));
  await click('button[aria-label="Открыть запись record-1"]');
  const fileSelector = (action: string, name: string) => `button[aria-label="${action} файл «${name}» из записи record-1"]`;
  const uploadSelector = 'button[aria-label="Добавить файлы к записи record-1"]';
  const originalFiles = await evaluate(() => [...document.querySelectorAll('.record-file-name')].map(file => file.textContent));
  recordsFixture.nextFileOutcome = 'cancelled';
  await click(uploadSelector);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.record-file-name')].map(file => file.textContent)), originalFiles);
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  recordsFixture.nextFileOutcome = 'error';
  await click(uploadSelector);
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent.includes('Тестовая ошибка операции с файлом'));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.record-file-name')].map(file => file.textContent)), originalFiles);
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  await click(uploadSelector);
  await waitFor(() => document.querySelector('.records-page .mx-success')?.textContent === 'Файлы добавлены.' &&
    document.body.textContent.includes('Приложение.txt'));
  checks.push('Records attachments: upload cancellation/error preserve files; confirmed upload updates the row');

  recordsFixture.nextFileOutcome = 'cancelled';
  await click(fileSelector('Скачать', 'Приложение.txt'));
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  recordsFixture.nextFileOutcome = 'error';
  await click(fileSelector('Скачать', 'Приложение.txt'));
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent.includes('Тестовая ошибка операции с файлом'));
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  await click(fileSelector('Скачать', 'Приложение.txt'));
  await waitFor(() => document.querySelector('.records-page .mx-success')?.textContent === 'Файл сохранён.');
  checks.push('Records attachments: download cancellation/error do not claim a saved file; success requires confirmation');

  const removesBeforeCancel = recordsFixture.fileActions.filter(action => action.operation === 'removeFile').length;
  await click(fileSelector('Удалить', 'Приложение.txt'));
  await waitFor(() => document.querySelector('dialog')?.open);
  await capture('records-remove-dialog-light');
  await clickText('Отмена', 'dialog button');
  await waitFor(() => !document.querySelector('dialog'));
  assert.equal(recordsFixture.fileActions.filter(action => action.operation === 'removeFile').length, removesBeforeCancel);
  assert.ok(await evaluate(() => document.body.textContent.includes('Приложение.txt')));
  await click(fileSelector('Удалить', 'Приложение.txt'));
  recordsFixture.nextFileOutcome = 'error';
  await clickText('Удалить файл', 'dialog button');
  await waitFor(() => document.querySelector('dialog [role="alert"]')?.textContent.includes('Тестовая ошибка операции с файлом'));
  assert.ok(await evaluate(() => required<HTMLDialogElement>('dialog').open &&
    [...document.querySelectorAll('.record-file-name')].some(file => file.textContent === 'Приложение.txt')));
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-page .mx-success'))), false);
  await clickText('Удалить файл', 'dialog button');
  await waitFor(() => !document.querySelector('dialog') &&
    ![...document.querySelectorAll('.record-file-name')].some(file => file.textContent === 'Приложение.txt'));
  assert.equal(await evaluate(() => document.querySelector('.records-page .mx-success')?.textContent), 'Файл удалён.');
  checks.push('Records attachments: delete confirmation/cancellation, recoverable failure and confirmed removal');

  await setInput('.records-search-input', '');
  await waitFor(() => document.querySelectorAll('.records-row').length === 50);
  await click('button[aria-label="Включить тёмную тему"]');
  await capture('records-dark');
  await click('button[aria-label="Включить светлую тему"]');
  mainWindow.setContentSize(measuredMinimumViewport.width, measuredMinimumViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...measuredMinimumViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await capture('records-minimum-light');
  await assertRecordsViewport('Records at the native minimum window size');

  recordsFixture.mode = 'empty';
  await clickText('Обновить', '.records-refresh');
  await waitFor(() => document.body.textContent.includes('В таблице пока нет записей'));
  await capture('records-empty-light');
  recordsFixture.mode = 'unavailable';
  const requestsBeforeUnavailable = recordsFixture.requests.length;
  await navigate('/info');
  await navigate('/records');
  await waitFor(() => document.body.textContent.includes('Тестовый сервер записей недоступен'));
  assert.equal(await evaluate(() => required<HTMLInputElement>('.records-search-input').disabled), true);
  assert.equal(await evaluate(() => document.querySelectorAll('.records-row').length), 0);
  assert.equal(recordsFixture.requests.length, requestsBeforeUnavailable);
  checks.push('Records: empty and unavailable states are honest and unavailable API disables operations');
  await capture('records-unavailable-light');
  assert.deepEqual(rendererErrors, [], 'Records page must not log runtime errors');
}

async function runRecordsCrudChecks() {
  progress('records-crud-checks');
  recordsFixture.mode = 'available';
  recordsFixture.columnFilters = true;
  recordsFixture.compact = true;
  recordsColumns.splice(0, recordsColumns.length,
    ...[present(CONTROL_RECORD_FIELDS[0], 'first column'), { key: 'id', label: 'ID', type: 'text' }, ...CONTROL_RECORD_FIELDS.slice(1)]
      .map(field => ({ key: field.key, label: field.label, type: field.type === 'date' ? 'date' : 'text', sortable: true })));
  for (const [index, row] of recordsFixture.rows.entries()) row.values = {
    date: '2026-11-05', id: row.id, source_id: '00001234', number: row.id, fio: present(row.values.title, 'record title'),
    date_of_birth: '1988\nДата уточняется', initiator: index % 2 ? 'Петров' : 'Иванов',
    executor: index === 2 ? '  ' : present(row.values.team, 'record team'),
    location: index % 3 ? 'Неизвестно' : 'В РФ', note: '',
    realization: index === 1 ? 'Выполнено' : '  ', intersections: '',
  };
  const recordsViewport = { width: 1320, height: 800 };
  mainWindow.setContentSize(recordsViewport.width, recordsViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...recordsViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await navigate('/info');
  await navigate('/records');
  await waitFor(() => document.querySelectorAll('.records-row').length > 0);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.records-heading-label')].map(label => label.textContent)),
    ['Дата', 'Telegram ID', 'Номер', 'ФИО', 'Инициатор', 'Исполнитель', 'Находится']);
  assert.equal(await evaluate(() => Boolean(document.querySelector('th[data-field="date_of_birth"]'))), false);
  assert.equal(await evaluate(() => Boolean(document.querySelector('.records-table [data-field="id"]'))), false);
  const rowAppearance = () => ['record-1', 'record-2', 'record-3'].map(id => {
    const row = present(required<HTMLElement>(`button[aria-label="Редактировать запись ${id}"]`).closest('tr'), 'record row');
    return {
      assigned: row.classList.contains('records-row-assigned'),
      realized: row.classList.contains('records-row-realized'),
      background: getComputedStyle(row).backgroundColor,
    };
  });
  const lightRows = await evaluate(rowAppearance);
  assert.deepEqual(lightRows.map(({ assigned, realized }) => [assigned, realized]), [[true, false], [false, true], [false, false]]);
  assert.equal(new Set(lightRows.map(({ background }) => background)).size, 3);
  await click('button[aria-label="Включить тёмную тему"]');
  const darkRows = await evaluate(rowAppearance);
  assert.deepEqual(darkRows.map(({ assigned, realized }) => [assigned, realized]), [[true, false], [false, true], [false, false]]);
  assert.equal(new Set(darkRows.map(({ background }) => background)).size, 3);
  assert.notEqual(present(darkRows[0], 'darkRows[0]').background, present(lightRows[0], 'lightRows[0]').background);
  assert.notEqual(present(darkRows[1], 'darkRows[1]').background, present(lightRows[1], 'lightRows[1]').background);
  await capture('records-control-status-dark');
  await click('button[aria-label="Включить светлую тему"]');
  checks.push('Records: ID hidden in the table, executor and realization colors in both themes, realization precedence, whitespace ignored');
  const fileReads = () => recordsFixture.fileActions.filter(action => action.operation === 'listFiles');
  assert.equal(fileReads().length, 0);
  await click('button[aria-label="Открыть запись record-1"]');
  await waitFor(() => Boolean(document.querySelector('.record-details .record-file-name')));
  assert.deepEqual(fileReads(), [{ operation: 'listFiles', rowId: 'record-1' }]);
  checks.push('Records: compact pages request file metadata only for the expanded row');
  assert.ok(await evaluate(() => required<HTMLElement>('.record-details').textContent.includes('1988\nДата уточняется')));
  await click('button[aria-label="Свернуть запись record-1"]');
  await evaluate(() => {
    const select = required<HTMLSelectElement>('.records-sort-select');
    select.value = 'date_of_birth';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitForFixture(() => lastRecordRequest().sort?.key === 'date_of_birth');
  assert.equal(lastRecordRequest().sort?.direction, 'asc');
  await click('button[aria-label="Изменить направление сортировки"]');
  assert.equal(lastRecordRequest().sort?.direction, 'desc');
  checks.push('Records: compact columns, multiline birth date in details and sorting on a secondary field');
  await capture('records-control-light');
  await click('button[aria-label="Следующая страница"]');
  assert.equal(lastRecordRequest().page, 2);
  await click('.records-filters-toggle');
  await waitFor(() => Boolean(document.querySelector('.records-filter-form')));
  assert.deepEqual((await evaluate(() => [...document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('.records-filter-form input, .records-filter-form select')]
    .map(field => field.name))).sort(), [...CONTROL_FILTER_FIELDS].sort());
  await setInput('.records-filter-form [name="initiator"]', 'Иванов');
  await setInput('.records-filter-form [name="location"]', 'В РФ');
  await capture('records-column-filters-light');
  await evaluate(() => required<HTMLInputElement>('.records-filter-form [name="initiator"]')
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })));
  await waitFor(() => !document.querySelector('.records-filter-form') &&
    document.querySelectorAll('.records-row').length === 10);
  assert.deepEqual(lastRecordRequest().filters, { initiator: 'Иванов', location: 'В РФ' });
  assert.equal(lastRecordRequest().page, 1);
  await setInput('.records-search-input', 'record-1');
  await waitForFixture(() => lastRecordRequest().query === 'record-1');
  assert.deepEqual(lastRecordRequest().filters, { initiator: 'Иванов', location: 'В РФ' });
  await capture('records-active-filters-light');
  await click('.filter-chip[data-field="initiator"]');
  await waitForFixture(() => !lastRecordRequest().filters?.initiator);
  assert.deepEqual(lastRecordRequest().filters, { location: 'В РФ' });
  assert.equal(lastRecordRequest().query, 'record-1');
  await click('.records-filters-toggle');
  assert.equal(await evaluate(() => required<HTMLSelectElement>('.records-filter-form [name="location"]').value), 'В РФ');
  await clickText('Сбросить фильтры', '.records-filter-form button');
  await waitForFixture(() => !lastRecordRequest().filters);
  await waitFor(() => !document.querySelector('.records-filter-form'));
  assert.equal(lastRecordRequest().query, 'record-1');
  await setInput('.records-search-input', '');
  await waitForFixture(() => lastRecordRequest().query === '');
  checks.push('Records: per-column filters combine with quick search, reset pagination and clear separately');
  await clickText('Новая запись');
  await waitFor(() => Boolean(document.querySelector('.record-editor-form')));
  assert.equal(await evaluate(() => document.querySelectorAll('.record-editor-form input, .record-editor-form textarea, .record-editor-form select').length), CONTROL_RECORD_FIELDS.length);
  assert.deepEqual(await evaluate(() => [...required<HTMLSelectElement>('.record-editor-form select[name="location"]').options]
    .map(option => option.value)), CONTROL_LOCATIONS);
  assert.equal(await evaluate(() => required<HTMLSelectElement>('.record-editor-form [name="location"]').value), 'Неизвестно');
  assert.equal(await evaluate(() => Boolean(document.querySelector('.record-editor-form [name="id"]'))), false);
  await setInput('.record-editor-form [name="number"]', '00123');
  await setInput('.record-editor-form [name="fio"]', 'Проверка формы');
  await setInput('.record-editor-form [name="date_of_birth"]', '1988\nДата уточняется');
  await setInput('.record-editor-form [name="location"]', 'Выехал из РФ');
  await setInput('.record-editor-form [name="note"]', '<b>Примечание</b>');
  recordsFixture.nextRecordOutcome = 'error';
  await clickText('Сохранить', 'dialog button');
  await waitFor(() => document.querySelector('dialog [role="alert"]')?.textContent.includes('Тестовая ошибка сохранения'));
  assert.equal(await evaluate(() => required<HTMLInputElement>('.record-editor-form [name="number"]').value), '00123');
  await capture('records-create-error-light');
  await clickText('Сохранить', 'dialog button');
  await waitFor(() => !document.querySelector('dialog') && document.querySelector('.records-page .mx-success')?.textContent === 'Запись создана.');
  const created = recordsFixture.rows.find(row => row.values.fio === 'Проверка формы');
  assert.ok(created);
  assert.equal(created.values.location, 'Выехал из РФ');
  await setInput('.records-search-input', 'Проверка формы');
  await waitFor(() => document.querySelectorAll('.records-row').length === 1);
  await click(`button[aria-label="Открыть запись ${created.id}"]`);
  assert.ok(await evaluate(() => required<HTMLElement>('.record-details').textContent.includes('<b>Примечание</b>')));
  assert.equal(await evaluate(() => Boolean(document.querySelector('.record-details b'))), false);
  await click(`button[aria-label="Редактировать запись ${created.id}"]`);
  await waitFor(() => document.querySelector<HTMLInputElement>('.record-editor-form [name="number"]')?.value === '00123');
  await setInput('.record-editor-form [name="realization"]', 'Выполнено');
  await clickText('Сохранить', 'dialog button');
  await waitFor(() => !document.querySelector('dialog') && document.querySelector('.record-details')?.textContent.includes('Выполнено'));
  assert.equal(recordsFixture.rows.find(row => row.id === created.id)?.values.realization, 'Выполнено');
  assert.deepEqual(recordsFixture.recordActions.at(-1)?.expectedValues, { realization: '' });
  checks.push('Records CRUD: all configured fields, retained draft on failure, confirmed create/edit, literal rendered text and stable ID');

  await click(`button[aria-label="Удалить запись ${created.id}"]`);
  await waitFor(() => document.querySelector('dialog')?.open);
  assert.equal(await evaluate(() => document.activeElement?.textContent), 'Отмена');
  await clickText('Отмена', 'dialog button');
  await waitFor(() => !document.querySelector('dialog'));
  assert.ok(recordsFixture.rows.some(row => row.id === created.id));
  await click(`button[aria-label="Удалить запись ${created.id}"]`);
  recordsFixture.nextRecordOutcome = 'error';
  await clickText('Удалить запись', 'dialog button');
  await waitFor(() => Boolean(document.querySelector('dialog [role="alert"]')));
  assert.ok(recordsFixture.rows.some(row => row.id === created.id));
  await capture('records-delete-error-light');
  await clickText('Удалить запись', 'dialog button');
  await waitFor(() => !document.querySelector('dialog') && document.querySelector('.records-page .mx-success')?.textContent === 'Запись удалена.');
  assert.equal(recordsFixture.rows.some(row => row.id === created.id), false);
  checks.push('Records CRUD: focused cancel, recoverable delete failure and confirmed removal');

  await setInput('.records-search-input', 'record-1');
  await waitFor(() => Boolean(document.querySelector('button[aria-label="Удалить запись record-1"]')));
  await click('button[aria-label="Удалить запись record-1"]');
  await waitFor(() => document.querySelector('dialog [role="alert"]')?.textContent.includes('файлы'));
  assert.equal(await evaluate(() => required<HTMLButtonElement>('dialog button[type="submit"]').disabled), true);
  await clickText('Отмена', 'dialog button');
  await waitFor(() => !document.querySelector('dialog'));
  checks.push('Records CRUD: attached rows cannot be deleted before removing their files');

  await clickText('Новая запись');
  await waitFor(() => Boolean(document.querySelector('.record-editor-form')));
  await capture('records-editor-light');
  await clickText('Отмена', 'dialog button');
  await waitFor(() => !document.querySelector('dialog'));
  assert.equal(await evaluate(() => document.activeElement?.textContent.trim()), 'Новая запись');
  await click('button[aria-label="Включить тёмную тему"]');
  await clickText('Новая запись');
  await capture('records-editor-dark');
  mainWindow.setContentSize(measuredMinimumViewport.width, measuredMinimumViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...measuredMinimumViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await capture('records-editor-minimum-dark');
  assert.equal(await evaluate(() => {
    const dialog = required<HTMLDialogElement>('dialog');
    const body = required<HTMLElement>('.record-editor-form .dialog-body');
    const save = required<HTMLElement>('.record-editor-form [type="submit"]');
    const top = save.getBoundingClientRect().top;
    body.scrollTop = body.scrollHeight;
    return body.scrollTop > 0 && save.getBoundingClientRect().top === top &&
      save.getBoundingClientRect().bottom <= dialog.getBoundingClientRect().bottom &&
      dialog.scrollHeight === dialog.clientHeight && dialog.getBoundingClientRect().width <= innerWidth;
  }), true);
  await clickText('Отмена', 'dialog button');
  await click('button[aria-label="Включить светлую тему"]');
  checks.push('Records CRUD: dialog focus restoration, both themes and scrollable editor at minimum window size');
  assert.deepEqual(rendererErrors, []);
}

function readPhonePassportEdges(phoneSelector: string, passportSelector: string) {
  const phoneId = document.querySelector<SVGGElement>(phoneSelector)?.dataset.nodeId;
  const passportId = document.querySelector<SVGGElement>(passportSelector)?.dataset.nodeId;
  if (!phoneId || !passportId) return [];
  return [...document.querySelectorAll<SVGGElement>('.report-graph-edge-group')].filter(({ dataset: { from, to } }) =>
    (from === phoneId && to === passportId) || (from === passportId && to === phoneId),
  ).map(edge => ({
    pathCount: edge.querySelectorAll('.report-graph-edge').length,
    sourceCount: Number(edge.dataset.sourceCount),
    description: edge.querySelector('desc')?.textContent ?? '',
  }));
}

function assertSharedPhonePassportEdge(edges: ReturnType<typeof readPhonePassportEdges>) {
  assert.equal(edges.length, 1, 'The phone and passport must share one edge');
  const [edge] = edges;
  assert.ok(edge);
  assert.equal(edge.pathCount, 1, 'The shared edge must draw a single line');
  assert.equal(edge.sourceCount, 2, 'The shared edge must retain both databases');
  assert.match(edge.description, /Тестовые контакты/);
  assert.match(edge.description, /Тестовый архив/);
}

async function checkReportEdgeCaptions(dense: boolean) {
  const { captions, obstacles, viewport } = await evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const viewport = required<SVGSVGElement>('.report-graph-viewport');
    const edges = [...viewport.querySelectorAll<SVGGElement>('.report-graph-edge-group')];
    const captions = [...viewport.querySelectorAll('.report-graph-edge-badge')].map(badge => {
      const group = badge.closest<SVGGElement>('[data-from][data-to]');
      const edge = edges.find(edge => group && edge.dataset.from === group.dataset.from && edge.dataset.to === group.dataset.to);
      const label = present(badge.parentElement?.querySelector<SVGTextElement>('.report-graph-edge-label'), 'edge label');
      const text = label.querySelector('tspan') || label;
      const matrix = present(text.getScreenCTM(), 'text transform');
      return {
        box: badge.getBoundingClientRect().toJSON(), textBox: label.getBoundingClientRect().toJSON(),
        name: label.textContent.trim(), source: edge?.dataset.sourceCount === '1' ? present(edge.querySelector('desc'), 'edge description').textContent.trim() : '',
        font: parseFloat(getComputedStyle(text).fontSize) * Math.hypot(matrix.c, matrix.d),
        horizontal: matrix.a > 0 && Math.abs(matrix.b) < 0.001 && Math.abs(matrix.c) < 0.001,
      };
    }).filter(({ box }) => box.width && box.height);
    const obstacles = [...viewport.querySelectorAll('.report-graph-node-dot, .report-graph-node-label')]
      .map(element => ({
        name: present(element.closest('.report-graph-node'), 'graph node').getAttribute('aria-label'),
        box: element.getBoundingClientRect().toJSON(),
      })).filter(({ box }) => box.width && box.height);
    return { captions, obstacles, viewport: viewport.getBoundingClientRect().toJSON() };
  });

  if (dense) {
    assert.ok(captions.some(({ name }) => /Учебн/iu.test(name)), 'Dense overview should identify a database on the graph itself');
  } else {
    assert.equal(captions.length, 8, 'All eight small-graph edges have captions');
    const singleSource = captions.filter(({ source }) => source);
    assert.ok(singleSource.length, 'The preview includes at least one single-source edge');
    for (const { name, source } of singleSource) {
      assert.ok(name.includes(source.slice(0, 5)), `Show the source name directly on its edge: ${name} / ${source}`);
    }
  }
  for (const [index, caption] of captions.entries()) {
    const { box, textBox, name } = caption;
    assert.ok(caption.horizontal && caption.font >= 11.9, `Horizontal 12px caption expected: ${name} (${caption.font.toFixed(1)}px)`);
    assert.ok(box.left >= viewport.left - 1 && box.right <= viewport.right + 1 &&
      box.top >= viewport.top - 1 && box.bottom <= viewport.bottom + 1, `Caption clipped by viewport: ${name}`);
    assert.ok(box.left <= textBox.left + 1 && box.right >= textBox.right - 1 &&
      box.top <= textBox.top + 1 && box.bottom >= textBox.bottom - 1, `Text exceeds its badge: ${name}`);
    for (const other of [...obstacles, ...captions.slice(index + 1)]) {
      const xOverlap = Math.min(box.right, other.box.right) - Math.max(box.left, other.box.left);
      const yOverlap = Math.min(box.bottom, other.box.bottom) - Math.max(box.top, other.box.top);
      assert.ok(xOverlap <= 1 || yOverlap <= 1, `Caption overlaps another graph element: ${name} / ${other.name}`);
    }
  }
  checks.push(`Report graph: ${captions.length} readable edge captions on the ${dense ? 'dense' : 'small'} overview`);
}

async function checkReportGraphHover(phoneSelector: string, passportSelector: string) {
  const tooltip = '.report-graph-tooltip[role="tooltip"]';
  const hover = (selector: string) => evaluate(selector => {
    const element = required<SVGGElement>(selector);
    const { left, top, width, height } = element.getBoundingClientRect();
    element.dispatchEvent(new PointerEvent('pointerenter', {
      pointerType: 'mouse', clientX: left + width / 2, clientY: top + height / 2,
    }));
  }, selector);
  const waitForTooltip = (expectedText: string[]) => waitFor((selector, expectedText) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element || !element.getBoundingClientRect().width) return false;
    return expectedText.every(text => element.innerText.includes(text));
  }, tooltip, expectedText);

  await hover(phoneSelector);
  await waitForTooltip(['79000000000', 'Номер телефона']);
  await evaluate(selector => {
    required<SVGGElement>(selector).dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
  }, phoneSelector);
  await waitFor(selector => !document.querySelector(selector)?.getBoundingClientRect().width, tooltip);

  const edge = await evaluate((phone, passport) => {
    const phoneId = required<SVGGElement>(phone).dataset.nodeId;
    const passportId = required<SVGGElement>(passport).dataset.nodeId;
    return `.report-graph-edge-group[data-from="${phoneId}"][data-to="${passportId}"], ` +
      `.report-graph-edge-group[data-from="${passportId}"][data-to="${phoneId}"]`;
  }, phoneSelector, passportSelector);
  await hover(edge);
  await waitForTooltip(['Тестовые контакты', 'Тестовый архив']);
  await evaluate(selector => {
    required<SVGGElement>(selector).dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
  }, edge);
  await waitFor(selector => !document.querySelector(selector), tooltip);
  const badgeCenter = await evaluate(selector => {
    const { from, to } = required<SVGGElement>(selector).dataset;
    const badge = [...document.querySelectorAll('.report-graph-edge-badge')].find(element => {
      const group = element.closest<SVGGElement>('[data-from][data-to]');
      return group && group.dataset.from === from && group.dataset.to === to;
    });
    if (!badge) return null;
    const { left, top, width, height } = badge.getBoundingClientRect();
    return { x: left + width / 2, y: top + height / 2 };
  }, edge);
  assert.ok(badgeCenter, 'The shared edge has a visible caption');
  await mainWindow.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...badgeCenter });
  await waitForTooltip(['Тестовые контакты', 'Тестовый архив']);
  await capture('search-report-graph-tooltip-light');
  await waitForTooltip(['Тестовые контакты', 'Тестовый архив']);
  await evaluate(() => {
    const viewport = required<SVGSVGElement>('.report-graph-viewport');
    viewport.focus({ preventScroll: true });
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await waitFor(selector => !document.querySelector(selector)?.getBoundingClientRect().width, tooltip);
  checks.push('Report graph: node and multi-source edge tooltips show complete data and dismiss with Escape');
}

async function checkFullPageReportGraph(phoneSelector: string) {
  const expand = '.report-graph-expand[aria-expanded="false"]';
  const modal = 'dialog.report-graph-fullscreen[open]';
  const collapse = `${modal} .report-graph-expand[aria-expanded="true"]`;
  const readView = (expanded: boolean, phoneSelector: string) => {
    const viewport = document.querySelector<SVGSVGElement>('.report-graph-viewport');
    const dialog = viewport?.closest('dialog.report-graph-fullscreen[open]');
    if (!viewport || Boolean(dialog) !== expanded) return false;
    const { left, top, right, bottom, width, height } = viewport.getBoundingClientRect();
    const viewBox = viewport.viewBox.baseVal;
    if (!width || !height || Math.abs(width - viewBox.width) > 1 || Math.abs(height - viewBox.height) > 1) return false;
    const matrix = present(viewport.querySelector<SVGGElement>('.report-graph-world')?.getScreenCTM(), 'world transform');
    const center = new DOMPoint(left + width / 2, top + height / 2).matrixTransform(matrix.inverse());
    return {
      width, height, zoom: matrix.a, centerX: center.x, centerY: center.y,
      nativeModal: dialog?.matches(':modal') ?? false,
      inBounds: left >= -1 && top >= -1 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
      sameViewport: viewport === window.reportGraphInlineViewport,
      selected: viewport.querySelector<SVGGElement>(phoneSelector)?.getAttribute('aria-pressed') === 'true',
      selection: (dialog || document).querySelector('.report-graph-selection')?.textContent ?? '',
    };
  };

  await click('.report-graph-zoom-in');
  await evaluate(() => {
    const viewport = required<SVGSVGElement>('.report-graph-viewport');
    window.reportGraphInlineViewport = viewport;
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  });
  const inline = await waitFor(readView, false, phoneSelector);
  const assertState = (view: typeof inline) => {
    assert.equal(view.sameViewport, true, 'The same graph canvas must survive the view changes');
    assert.ok(Math.abs(view.zoom - inline.zoom) < 0.01, 'Manual zoom must survive the view changes');
    assert.ok(Math.hypot(view.centerX - inline.centerX, view.centerY - inline.centerY) < 2,
      'The manually panned world center must survive the view changes');
    assert.equal(view.selected, true, 'The selected node must survive the view changes');
    assert.match(view.selection, /Тестовые контакты/);
    assert.match(view.selection, /Тестовый архив/);
  };

  assert.equal(await evaluate(selector => document.querySelector(selector)?.textContent.trim(), expand), 'На всю страницу');
  await click(expand);
  const expanded = await waitFor(readView, true, phoneSelector);
  assert.equal(expanded.nativeModal, true, 'The expanded graph must open as a native modal');
  assert.ok(expanded.width > inline.width + 20 && expanded.height > inline.height + 80,
    `The graph canvas must grow from ${inline.width}×${inline.height} to a larger workspace`);
  assertState(expanded);
  await capture('search-report-graph-full-page-light');

  mainWindow.setContentSize(measuredMinimumViewport.width, measuredMinimumViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...measuredMinimumViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await waitFor(width => innerWidth === width, measuredMinimumViewport.width);
  const minimum = await waitFor(readView, true, phoneSelector);
  assert.equal(minimum.inBounds, true, 'The full-page canvas must fit inside the minimum viewport');
  assertState(minimum);
  await capture('search-report-graph-full-page-minimum-light');
  assert.equal(await evaluate(selector => document.querySelector(selector)?.textContent.trim(), collapse), 'Свернуть');
  await click(collapse);
  await waitFor((dialog, toggle) => !document.querySelector(dialog) && document.activeElement === document.querySelector(toggle), modal, expand);
  assertState(await waitFor(readView, false, phoneSelector));

  mainWindow.setContentSize(VIEWPORT.width, VIEWPORT.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await click(expand);
  await waitFor(readView, true, phoneSelector);
  for (const type of ['keyDown', 'keyUp']) {
    await mainWindow.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {
      type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27,
    });
  }
  await waitFor((dialog, toggle) => !document.querySelector(dialog) && document.activeElement === document.querySelector(toggle), modal, expand);
  assertState(await waitFor(readView, false, phoneSelector));
  await evaluate(() => { delete window.reportGraphInlineViewport; });
  checks.push('Report graph: expanded canvas fits at minimum size, button and Escape restore focus, and zoom, pan and selection survive');
}

async function checkDenseReportGraph() {
  const modal = 'dialog.report-graph-fullscreen[open]';
  const nodes = `${modal} .report-graph-node`;
  const legend = `${modal} .report-graph-sources-details`;
  const search = `${modal} .report-graph-search`;
  const tooltip = `${modal} .report-graph-tooltip[role="tooltip"]`;
  const seedPhone = present(denseReportPhones[0], 'seed phone');
  reportFixture.mode = 'dense';
  try {
    await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await setInput('.search-value-input', seedPhone);
    await click('.report-start-action');
    await waitFor(() => document.querySelector('.report-panel h3')?.textContent === 'Отчёт готов');
    await click('.report-graph-expand[aria-expanded="false"]');
    await click(`${modal} .report-graph-fit`);

    const geometry = await waitFor((modal, nodes, legend) => {
      const viewport = document.querySelector<SVGSVGElement>(`${modal} .report-graph-viewport`);
      if (!viewport) return false;
      const width = viewport.getBoundingClientRect().width;
      if (!width || Math.abs(width - viewport.viewBox.baseVal.width) > 1) return false;
      const graphNodes = [...document.querySelectorAll<SVGGElement>(nodes)];
      const centers = graphNodes.map(node => {
        const { left, width } = present(node.querySelector('.report-graph-node-dot'), 'node dot').getBoundingClientRect();
        return left + width / 2;
      });
      const labels = [];
      const unlabeled = [];
      for (const node of graphNodes) {
        const label = node.querySelector<SVGTextElement>('.report-graph-node-label');
        const value = label?.querySelector('tspan') || label;
        const box = value?.getBoundingClientRect();
        const name = node.getAttribute('aria-label') ?? '';
        if (!value || !box?.width || !box.height || getComputedStyle(value).visibility !== 'visible') {
          unlabeled.push(name);
          continue;
        }
        const matrix = present(value.getScreenCTM(), 'screen transform');
        labels.push({ name, x: box.x, y: box.y, right: box.right, bottom: box.bottom,
          font: parseFloat(getComputedStyle(value).fontSize) * Math.hypot(matrix.c, matrix.d) });
      }
      return {
        width, spread: Math.max(...centers) - Math.min(...centers), labels, unlabeled,
        accessible: graphNodes.filter(node => node.getAttribute('role') === 'button'
          && node.getAttribute('tabindex') === '0' && node.getAttribute('aria-label')).length,
        edges: viewport.querySelectorAll('.report-graph-edge').length,
        legendExpanded: document.querySelector<HTMLDetailsElement>(legend)?.open,
      };
    }, modal, nodes, legend);
    assert.equal(geometry.accessible, 25, 'Every vertex remains keyboard-addressable in the overview');
    assert.equal(geometry.edges, 62);
    assert.ok(geometry.spread >= geometry.width * 0.48,
      `Dense nodes span only ${Math.round(geometry.spread)}px on a ${Math.round(geometry.width)}px canvas`);
    assert.ok(geometry.labels.length >= 3, 'The overview keeps useful value labels visible without selection');
    for (const [index, label] of geometry.labels.entries()) {
      assert.ok(label.font >= 10.9, `Visible label is only ${label.font.toFixed(1)} CSS px: ${label.name}`);
      for (const other of geometry.labels.slice(index + 1)) {
        const xOverlap = Math.min(label.right, other.right) - Math.max(label.x, other.x);
        const yOverlap = Math.min(label.bottom, other.bottom) - Math.max(label.y, other.y);
        assert.ok(xOverlap <= 1 || yOverlap <= 1, `Overlapping labels: ${label.name} / ${other.name}`);
      }
    }
    assert.equal(geometry.legendExpanded, false, 'The long source legend is collapsed in the overview');
    await checkReportEdgeCaptions(true);
    await capture('search-report-graph-dense-full-page-light');
    await click(`${legend} summary`);
    await waitFor(selector => document.querySelector<HTMLDetailsElement>(selector)?.open &&
      required<HTMLElement>(selector).textContent.includes('Учебный каталог'), legend);
    await click(`${legend} summary`);

    const targetName = denseReportNames.flat().find(name => geometry.unlabeled.some(label => label.includes(name)))
      || present(denseReportNames.at(-1)?.at(-1), 'last report name');
    await evaluate((nodes, name) => {
      const node = [...document.querySelectorAll<SVGGElement>(nodes)].find(node => node.getAttribute('aria-label')?.includes(name));
      if (!node) throw new Error('Missing node: ' + name);
      const { left, top, width, height } = present(node.querySelector('.report-graph-node-dot'), 'node dot').getBoundingClientRect();
      node.dispatchEvent(new PointerEvent('pointerenter', {
        pointerType: 'mouse', clientX: left + width / 2, clientY: top + height / 2,
      }));
    }, nodes, targetName);
    await waitFor((selector, name) => document.querySelector<HTMLElement>(selector)?.innerText.includes(name), tooltip, targetName);
    await setInput(search, targetName);
    await waitFor((selector, name) => {
      const matches = document.querySelectorAll(selector);
      return matches.length === 1 && matches[0]?.getAttribute('aria-label')?.includes(name);
    }, nodes, targetName);
    await click(`${modal} .graph-explore`);
    await waitFor(selector => document.querySelectorAll(selector).length > 1, nodes);
    await clickText('Вернуться к обзору', `${modal} button`);
    await waitFor(selector => document.querySelectorAll(selector).length === 1, nodes);
    await setInput(search, '');
    await waitFor(selector => document.querySelectorAll(selector).length === 25, nodes);

    await evaluate((nodes, phone) => {
      const seed = [...document.querySelectorAll<SVGGElement>(nodes)].find(node => node.getAttribute('aria-label')?.includes(phone));
      if (!seed) throw new Error('Missing seed: ' + phone);
      seed.focus({ preventScroll: true });
      seed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }, nodes, seedPhone);
    const focusNeighbors = `${modal} .report-graph-focus-neighbors`;
    await waitFor(selector => document.querySelector(selector)?.textContent.includes('Показать соседей'), focusNeighbors);
    assert.equal(await evaluate(selector => document.querySelectorAll(selector).length, nodes), 25,
      'Selecting a seed must keep the overview until requesting its neighbors');
    await click(focusNeighbors);
    await waitFor(selector => document.querySelectorAll(selector).length === 8, nodes);
    await clickText('Вернуться к обзору', `${modal} button`);
    await waitFor(selector => document.querySelectorAll(selector).length === 25, nodes);
    await click(`${modal} .report-graph-expand[aria-expanded="true"]`);
    await waitFor(selector => !document.querySelector(selector), modal);
    assert.equal(sessions.size, 0);
    checks.push('Dense report graph: full-width layout, readable non-overlapping labels, collapsed legend, full hover/search values and opt-in neighbors');
  } finally {
    reportFixture.mode = 'complete';
    await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  }
}

async function runReportChecks() {
  progress('report-checks');
  mainWindow.setContentSize(VIEWPORT.width, VIEWPORT.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  await navigate('/search');
  const ordinaryCount = await evaluate(() => document.querySelectorAll('article[data-base-name] .mx-record').length);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await click('.report-start-action');
  await waitFor(() => document.querySelector('.report-panel h3')?.textContent === 'Отчёт готов');
  assert.equal(sessions.size, 0, 'Report must dispose its isolated session');
  assert.deepEqual(reportFixture.requests.map(({ query }) => Object.keys(query).filter(key => key !== 'limit')), [['number'], ['passport'], ['snils']]);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.report-statistics dd')].map(item => item.textContent.trim())), ['3', '3', '3', '1', '1']);
  assert.equal(await evaluate(() => document.querySelectorAll('article[data-base-name] .mx-record').length), ordinaryCount);
  assert.ok(await evaluate(() => required<HTMLElement>('.report-summary').textContent.includes('12345678901')));
  assert.ok(await evaluate(() => required<HTMLElement>('.report-panel').textContent.includes('Сводок сервера')));
  checks.push('Report: phone to passport to SNILS across sources, unique records with provenance, ordinary results preserved');
  const phoneNode = '.report-graph-node[aria-label*="Номер телефона"][aria-label*="79000000000"]';
  const passportNode = '.report-graph-node[aria-label*="Паспорт"][aria-label*="1234567890"]';
  await waitFor((phone, passport) => Boolean(document.querySelector(phone) && document.querySelector(passport)), phoneNode, passportNode);
  assertSharedPhonePassportEdge(await evaluate(readPhonePassportEdges, phoneNode, passportNode));
  await checkReportEdgeCaptions(false);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  const unselectedGraph = await evaluate(() => {
    const visibleLabels = (selector: string) => [...document.querySelectorAll(selector)].filter(label => {
      const style = getComputedStyle(label);
      return style.display !== 'none' && style.visibility === 'visible' && style.opacity !== '0' &&
        label.getBoundingClientRect().width > 0 && label.textContent.trim();
    }).map(label => label.textContent.trim());
    const edgeLabels = visibleLabels('.report-graph-edge-label');
    return {
      selected: Boolean(document.querySelector('.report-graph-selection')),
      edgeCount: document.querySelectorAll('.report-graph-edge').length,
      edgeLabels,
      nodeLabels: visibleLabels('.report-graph-node-label'),
      sourceNames: [document.querySelector<HTMLElement>('.report-graph-legend')?.innerText ?? '', ...edgeLabels].join(' '),
    };
  });
  assert.equal(unselectedGraph.selected, false);
  assert.equal(unselectedGraph.edgeCount, 8, 'One line per related pair or self-loop');
  assert.equal(unselectedGraph.edgeLabels.length, 8, 'All edges show a visible label without selection');
  for (const value of ['79000000000', '1234567890', '12345678901', '14.06.1992', 'Пример Алексей']) {
    assert.ok(unselectedGraph.nodeLabels.some(label => label.includes(value)), `Node label visible before selection: ${value}`);
  }
  for (const source of ['Тестовые контакты', 'Тестовый архив', 'Тестовые документы']) {
    assert.ok(unselectedGraph.sourceNames.includes(source), `Database name visible before selection: ${source}`);
  }
  checks.push('Report graph: one labeled edge per pair, full database names and all node values visible without selection');
  await capture('search-report-light');
  const scaleBeforeWheel = await evaluate(() => {
    const viewport = required<SVGSVGElement>('.report-graph-viewport');
    const scale = present(viewport.querySelector<SVGGElement>('.report-graph-world')?.getScreenCTM(), 'world transform').a;
    const bounds = viewport.getBoundingClientRect();
    viewport.dispatchEvent(new WheelEvent('wheel', {
      deltaY: -150, clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2,
      bubbles: true, cancelable: true,
    }));
    return scale;
  });
  await waitFor(scale => present(document.querySelector<SVGGElement>('.report-graph-world')?.getScreenCTM(), 'world transform').a > scale, scaleBeforeWheel);
  await click('.report-graph-fit');
  checks.push('Report graph: a wheel gesture increases the rendered graph scale');
  await evaluate(() => required<HTMLElement>('.report-graph').scrollIntoView({ block: 'center' }));
  await capture('search-report-graph-light');
  await checkReportGraphHover(phoneNode, passportNode);
  await evaluate(selector => {
    const node = required<SVGGElement>(selector);
    node.focus();
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }, phoneNode);
  await waitFor(selector => {
    const selection = document.querySelector('.report-graph-selection')?.textContent ?? '';
    return document.querySelector(selector)?.getAttribute('aria-pressed') === 'true' &&
      selection.includes('Тестовые контакты') && selection.includes('Тестовый архив');
  }, phoneNode);
  const highlight = await evaluate((phone, passport) => {
    const selected = required<SVGGElement>(phone);
    const related = required<SVGGElement>(passport);
    const unrelated = required<SVGGElement>('.report-graph-node[aria-label*="СНИЛС"]');
    const fill = (node: Element, selector: string) => getComputedStyle(present(node.querySelector(selector), selector)).fill;
    return {
      selected: selected.classList.contains('is-selected'),
      related: related.classList.contains('is-related'),
      unrelated: unrelated.classList.contains('is-muted'),
      accent: fill(selected, '.report-graph-node-dot'),
      relatedText: fill(related, '.report-graph-node-label'),
      unrelatedText: fill(unrelated, '.report-graph-node-label'),
    };
  }, phoneNode, passportNode);
  assert.equal(highlight.selected, true, 'The selected phone must remain marked');
  assert.equal(highlight.related, true, 'The directly related passport must be highlighted');
  assert.equal(highlight.unrelated, true, 'An indirect connection must remain visually muted');
  assert.equal(highlight.relatedText, highlight.accent, 'The related passport text must share the accent color');
  assert.notEqual(highlight.unrelatedText, highlight.accent, 'Unrelated text must retain a distinct color');
  checks.push('Report graph: keyboard selection highlights nearby nodes and their labels and keeps all database details');
  await capture('search-report-graph-selected-light');
  await checkFullPageReportGraph(phoneNode);

  const reportQuery = await evaluate(() => required<HTMLInputElement>('.search-value-input').value);
  const reportRequestsBeforeOrdinary = reportFixture.requests.length;
  const ordinaryRequestsBefore = ordinarySearchRequests.length;
  await setInput('.search-value-input', '79000000001');
  await click('.search-primary-action');
  await waitFor(() => !document.querySelector('.report-panel') && document.querySelector('.report-show-action') &&
    document.querySelector('.search-source-card')?.textContent.includes('79000000001') &&
    document.querySelector('.search-primary-action')?.textContent.includes('Найти совпадения'));
  assert.equal(ordinarySearchRequests.length, ordinaryRequestsBefore + 1);
  assert.equal(reportFixture.requests.length, reportRequestsBeforeOrdinary);
  assert.equal(sessions.size, 0);
  await capture('search-after-report-light');
  await click('.report-show-action');
  await waitFor(() => document.querySelector('.report-panel h3')?.textContent === 'Отчёт готов');
  assert.equal(reportFixture.requests.length, reportRequestsBeforeOrdinary, 'Reopening must retain the report without collecting again');
  assert.ok(await evaluate(() => document.querySelector('.report-summary')?.textContent.includes('12345678901')));
  await setInput('.search-value-input', reportQuery);
  checks.push('Report to ordinary search: new matches visible, old report collapsed and reopened without recollection');

  const beforeSave = reportFixture.saved.length;
  await click('.report-save-action');
  await waitFor(() => !document.querySelector<HTMLButtonElement>('.report-save-action')?.disabled);
  assert.equal(reportFixture.saved.length, beforeSave, 'Cancelled destination must not write a report');
  reportFixture.saveOutcome = 'success';
  await click('.report-save-action');
  await waitFor(() => required<HTMLElement>('.report-panel').textContent.includes('Отчёт DOCX сохранён.'));
  assert.equal(reportFixture.saved.length, beforeSave + 1);
  checks.push('Report: native save cancellation is normal and successful save writes a real DOCX');

  await click('button[aria-label="Включить тёмную тему"]');
  await capture('search-report-dark');
  await click('button[aria-label="Включить светлую тему"]');
  mainWindow.setContentSize(measuredMinimumViewport.width, measuredMinimumViewport.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...measuredMinimumViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await evaluate(() => required<HTMLElement>('.report-panel').scrollIntoView({ block: 'start' }));
  await capture('search-report-minimum-light');
  mainWindow.setContentSize(VIEWPORT.width, VIEWPORT.height);
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });

  reportFixture.mode = 'partial';
  await click('.report-start-action');
  await waitFor(() => document.querySelector('.report-panel h3')?.textContent === 'Отчёт собран частично');
  assert.ok(await evaluate(() => required<HTMLElement>('.report-warnings').textContent.includes('следующей страницы')));
  checks.push('Report: server truncation visibly marks incomplete coverage');
  await capture('search-report-partial-light');

  reportFixture.mode = 'slow';
  const beforeCancel = reportFixture.requests.length;
  await click('.report-start-action');
  await waitFor(passport => document.querySelector('.report-cancel-action') &&
    [...document.querySelectorAll('.report-statistics dd')][1]?.textContent === '1' &&
    Boolean(document.querySelector(passport)), passportNode);
  const streamedEdges = await evaluate(readPhonePassportEdges, phoneNode, passportNode);
  assertSharedPhonePassportEdge(streamedEdges);
  await capture('search-report-collecting-light');
  await click('.report-graph-expand[aria-expanded="false"]');
  await waitFor(() => Boolean(document.querySelector('dialog[open] .collection-status')));
  await click('dialog[open] .report-cancel-action');
  await waitFor(() => document.querySelector('.report-panel h3')?.textContent === 'Сбор отчёта остановлен');
  await click('dialog[open] .report-graph-expand');
  assert.deepEqual(await evaluate(readPhonePassportEdges, phoneNode, passportNode), streamedEdges,
    'Stopping a report must preserve the graph already shown during collection');
  assert.equal(reportFixture.requests.length, beforeCancel + 1, 'Cancellation must prevent the next identifier request');
  assert.equal(sessions.size, 0);
  checks.push('Report: the graph updates during collection, and stopping preserves the received graph and prevents further linked searches');
  await checkDenseReportGraph();

  await navigate('/package-search');
  await click('input[name="package-mode"][value="report"]');
  assert.equal(await evaluate(() => [...required<HTMLSelectElement>('select').options].some(option => ['fio', 'date_of_birth'].includes(option.value))), false);
  await setInput('textarea', '79000000000\n7 (900) 000-00-00\n79000000001\n790%');
  await capture('batch-report-light');
  assert.ok(await evaluate(() => required<HTMLElement>('.report-plan').textContent.includes('Повторов 1')));
  assert.ok(await evaluate(() => required<HTMLElement>('.package-form').textContent.includes('К сохранению · 2 файла')));
  await click('.find-invalid');
  assert.equal(await evaluate(() => {
    const input = required<HTMLTextAreaElement>('#package-query-values');
    return input.value.slice(input.selectionStart, input.selectionEnd);
  }), '790%');
  const beforeFolderCancel = reportFixture.requests.length;
  await clickText('Собрать отчёты');
  assert.equal(reportFixture.requests.length, beforeFolderCancel, 'Cancelled folder must not start report queries');
  reportFixture.folderOutcome = 'success';
  const beforeBatch = reportFixture.saved.length;
  await clickText('Собрать отчёты');
  await waitFor(() => document.body.textContent.includes('Сбор отчётов завершён.'));
  assert.equal(reportFixture.saved.length, beforeBatch + 2, 'Batch report writes one DOCX per distinct valid seed');
  assert.ok(await evaluate(() => document.body.textContent.includes('Повтор')));
  assert.equal(sessions.size, 0);
  checks.push('Batch report: DOCX mode, exact fields only, canonical seed deduplication, invalid input filtering, destination cancellation');
  await capture('batch-report-completed-light');
  assert.equal(await evaluate(() => required<HTMLProgressElement>('.batch-status progress').value), 2);
  assert.ok(await evaluate(() => required<HTMLElement>('.batch-status').textContent.includes('Сохранено · 2 файла')));
  assert.deepEqual(rendererErrors, [], 'Report UI must not log runtime errors');
}

async function runBatchLogChecks() {
  await navigate('/package-search');
  await click('input[name="package-mode"][value="search"]');
  await setInput('textarea', Array.from({ length: 75 }, (_, index) => String(79010000000 + index)).join('\n'));
  reportFixture.folderOutcome = 'success';
  await clickText('Начать поиск');
  await waitFor(() => document.querySelector('ol li:last-child')?.textContent.includes('Пакетный поиск завершён.'));
  await setInput('input[aria-label="Поиск по журналу"]', 'Запрос 24 из 75');
  await waitFor(() => document.querySelectorAll('ol li').length === 1);
  await click('button[aria-label="Очистить поиск по журналу"]');
  await waitFor(() => document.querySelectorAll('ol li').length === 100);
  checks.push('Batch: progress counts written documents and log search includes earlier pages');
  assert.equal(await evaluate(() => document.querySelectorAll('ol li').length), 100);
  assert.ok(await evaluate(() => required<HTMLElement>('ol').textContent.includes('Сохранено: 75-')));
  await click('button[aria-label="Предыдущие события"]');
  await click('button[aria-label="Предыдущие события"]');
  await waitFor(() => required<HTMLElement>('ol').textContent.includes('Запрос 1 из 75'));
  await clickText('К последним');
  await waitFor(() => document.querySelector('ol li:last-child')?.textContent.includes('Пакетный поиск завершён.'));
  reportFixture.folderOutcome = 'cancelled';
  checks.push('Batch log keeps 100 mounted events, browses older events and returns to the newest text export');
}

async function checkCatalogConnectionChange() {
  await navigate('/database');
  await waitFor(() => document.querySelector('tbody')?.textContent.includes('Демонстрационный каталог'));
  await navigate('/settings');
  await waitFor(() => document.querySelector<HTMLInputElement>('.connection-settings input')?.value === 'preview.invalid:50051');
  await setInput('form input', 'alternate.invalid:50051');
  await click('form button[type="submit"]');
  await waitFor(() => document.body.textContent.includes('Настройки подключения сохранены'));
  await navigate('/database');
  await waitFor(() => document.querySelector('tbody')?.textContent.includes('Каталог второго подключения'));
  assert.equal(await evaluate(() => document.querySelectorAll('tbody tr').length), 1);
  checks.push('Changing the saved connection replaces cached catalog sources on return');
}

async function runSearchScrollChecks() {
  await navigate('/search');
  if (!await evaluate(() => document.querySelector('input[id$="-number"]') !== null)) {
    await clickText('Телефон', '.search-field-option');
  }
  await setInput('input[id$="-number"]', LARGE_SEARCH_NUMBER);
  await click('.search-primary-action');
  await waitFor(() => document.body.textContent.includes('Запрос завершён') &&
    document.querySelectorAll('.search-source-link').length === 41);
  assert.equal(await evaluate(() => Number(required<HTMLElement>('.search-result-status .tabular-nums').textContent.replace(/\s/g, ''))), 2480);
  const renderedRecords = await evaluate(() => document.querySelectorAll('.search-results-page .mx-record').length);
  assert.ok(renderedRecords > 0 && renderedRecords < 100, `Too many rendered search results: ${renderedRecords}`);
  await setInput('input[aria-label="Найти источник"]', LARGE_SOURCE_NAME);
  await waitFor(() => document.querySelectorAll('.search-source-link').length === 1);
  await setInput('input[aria-label="Найти источник"]', '');
  await waitFor(() => document.querySelectorAll('.search-source-link').length === 41);
  assert.equal(await evaluate(() => required<HTMLElement>('.search-results-page').textContent.includes('Показать ещё')), false);

  const jumpToLargeSource = async () => {
    await clickText(LARGE_SOURCE_NAME, '.search-source-link span:first-child');
    await waitFor(name => [...document.querySelectorAll<HTMLElement>('article[data-base-name]')].some(article =>
      article.dataset.baseName === name && article.getBoundingClientRect().top >= 0 &&
      article.getBoundingClientRect().top < innerHeight - 70), LARGE_SOURCE_NAME);
  };
  await jumpToLargeSource();
  await evaluate(name => {
    const article = [...document.querySelectorAll<HTMLElement>('article[data-base-name]')]
      .find(element => element.dataset.baseName === name);
    if (!article) throw new Error('Missing article: ' + name);
    present(article.querySelector('summary'), 'article summary').click();
  }, LARGE_SOURCE_NAME);
  await waitFor(size => {
    const pane = required<HTMLElement>('section[aria-label="Результаты поиска"]');
    const viewport = pane.getBoundingClientRect();
    const visible = [...document.querySelectorAll('.search-source-card .mx-eyebrow')].some(label => {
      const rect = label.getBoundingClientRect();
      return label.textContent.trim() === `Запись ${size}` && rect.bottom > viewport.top && rect.top < viewport.bottom;
    });
    if (!visible) pane.scrollTop = pane.scrollHeight;
    return visible;
  }, LARGE_SOURCE_SIZE);
  assert.ok(await evaluate(() => document.querySelectorAll('.search-results-page .mx-record').length < 100));

  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...measuredMinimumViewport, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  // At this breakpoint the whole tab becomes the scroll container. Allow the
  // virtualizer's ResizeObserver to measure it before clicking the source.
  await waitFor(width => {
    const tab = document.querySelector('section[aria-label="Результаты поиска"]')?.parentElement;
    return innerWidth === width && tab && tab.scrollHeight > tab.clientHeight;
  }, measuredMinimumViewport.width);
  await evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await jumpToLargeSource();
  assert.ok(await evaluate(name => [...document.querySelectorAll<HTMLElement>('article[data-base-name]')]
    .find(article => article.dataset.baseName === name)?.querySelector('details')?.open, LARGE_SOURCE_NAME));
  await assertNoHorizontalOverflow('Large search at minimum width');
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  checks.push(`Search: ${renderedRecords} records mounted for 2480 matches, source jumps at both widths, final record visible`);

  await setInput('input[id$="-number"]', DISK_SEARCH_NUMBER);
  await click('.search-primary-action');
  await waitFor(() => document.body.textContent.includes('Тестовая строка 1'));
  await evaluate(() => {
    const pane = required<HTMLElement>('section[aria-label="Результаты поиска"]');
    pane.scrollTop = pane.scrollHeight;
  });
  await waitFor(() => document.body.textContent.includes('Тестовая строка 40'));
  assert.ok(diskSearchReads.includes(18));
  await evaluate(() => required<HTMLElement>('label[for^="search-row-"]').scrollIntoView());
  await setInput('input[id^="search-row-"]', String(DISK_SOURCE_SIZE));
  await clickText('Перейти');
  await waitFor(size => {
    const pane = required<HTMLElement>('section[aria-label="Результаты поиска"]').getBoundingClientRect();
    const row = document.querySelector(`.large-search-list [data-record-number="${size}"]`);
    if (!row?.textContent.includes(`Тестовая строка ${size}`)) return false;
    const rect = row.getBoundingClientRect();
    return rect.top >= pane.top - 1 && rect.top < pane.bottom;
  }, DISK_SOURCE_SIZE);
  assert.equal(diskSearchReads.at(-1), DISK_SOURCE_SIZE - 36);
  assert.ok(await evaluate(() => document.querySelectorAll('.search-results-page .mx-record').length <= 36));
  await click('.results-layout input[value="table"]');
  await waitFor(() => document.querySelectorAll('.large-search-list .result-grid tbody tr').length === 36);
  await setInput('input[id^="search-row-"]', String(DISK_SOURCE_SIZE));
  await clickText('Перейти');
  await waitFor(size => document.querySelector(`.result-grid [data-record-number="${size}"]`)?.textContent
    .includes(`Тестовая строка ${size}`), DISK_SOURCE_SIZE);
  await assertNoHorizontalOverflow('Disk search in table view');
  checks.push('Disk-backed search: table mode keeps global row numbers and bounds rendered rows');
  checks.push('Disk-backed search: automatic scroll, direct jump to row 500000, bounded result windows');
}

async function runUpdateChecks() {
  await navigate('/settings');
  assert.equal(await evaluate(() => Boolean(document.querySelector('.update-indicator'))), false);
  await clickText('Проверить обновления');
  await click('.update-indicator');
  await waitFor(() => document.querySelector('dialog[open]')?.textContent.includes('Версия 1.0.28'));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Загрузить обновление']);
  await capture('update-available-light');
  await clickText('Загрузить обновление');
  assert.equal(await evaluate(() => document.querySelector('progress')?.value), 37);
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Отменить загрузку']);
  await clickText('Отменить загрузку');
  assert.equal(updateState.status, 'available');
  emitUpdate({ status: 'error', error: 'Не удалось скачать обновление. Повторите попытку.' });
  await waitFor(() => document.querySelector('dialog[open] [role="alert"]'));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Проверить снова']);
  await clickText('Проверить снова');
  await clickText('Загрузить обновление');
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...MINIMUM_WINDOW, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  await evaluate(() => { document.documentElement.dataset.appearance = 'dark'; });
  await capture('update-progress-dark-minimum');
  emitUpdate({ status: 'ready', progress: 100, error: '' });
  await waitFor(() => [...document.querySelectorAll('button')].some(button => button.textContent.includes('Обновить и перезапустить')));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Обновить и перезапустить']);
  await capture('update-ready-dark-minimum');
  emitUpdate({ canInstall: false });
  await waitFor(() => ![...document.querySelectorAll('button')].some(button => button.textContent.includes('Обновить и перезапустить')));
  assert.ok(await evaluate(() => document.querySelector('dialog[open]')?.textContent.includes('вручную')));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Скачать файл']);
  await clickText('Скачать файл');
  await waitFor(() => document.querySelector('dialog[open]')?.textContent.includes('Файл обновления сохранён.'));
  emitUpdate({ canInstall: true });
  await clickText('Обновить и перезапустить');
  assert.equal(updateActions.at(-1), 'install');
  assert.ok(await evaluate(() => document.querySelector<HTMLButtonElement>('dialog[open] button[aria-label="Закрыть окно"]')?.disabled));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Обновляем…']);
  emitUpdate({ status: 'ready', error: 'Не удалось подготовить замену приложения. Можно сохранить файл обновления и запустить его вручную.' });
  await waitFor(() => document.querySelector('.update-actions button')?.textContent.includes('Скачать файл'));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Скачать файл']);
  assert.ok(await evaluate(() => document.querySelector('dialog[open]')?.textContent.includes('вручную')));
  await clickText('Скачать файл');
  await waitFor(() => document.querySelector('dialog[open]')?.textContent.includes('Файл обновления сохранён.'));
  assert.deepEqual(await evaluate(() => [...document.querySelectorAll('.update-actions button')].map(button => button.textContent.trim())), ['Скачать файл']);
  emitUpdate({ status: 'idle', release: null, error: '' });
  await waitFor(() => !document.querySelector('dialog[open]'));
  await evaluate(() => { document.documentElement.dataset.appearance = 'light'; });
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  assert.equal(rendererErrors.length, 0, rendererErrors.join('\n'));
  checks.push('Updates: one portable action per state, cancel/retry, progress, portable restart, manual save only for nonportable or failed installation, modal busy state, both themes/minimum viewport');
}

async function main() {
try {
  progress('waiting-ready');
  await app.whenReady();
  progress('ready');
  Menu.setApplicationMenu(null);
  registerFixtureApis();
  await mkdir(outputDirectory, { recursive: true });
  mainWindow = new BrowserWindow({
    ...VIEWPORT, useContentSize: true, show: false,
    webPreferences: {
      preload: path.join(projectDirectory, 'build', 'main', 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, offscreen: true,
    },
  });
  mainWindow.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (_details, callback) => callback({ cancel: true }));
  mainWindow.webContents.on('console-message', details => {
    if (details.level === 'error') rendererErrors.push(details.message);
  });
  mainWindow.webContents.debugger.attach('1.3');
  mainWindow.webContents.setFrameRate(30);
  progress('loading-renderer');
  await mainWindow.loadFile(path.join(projectDirectory, 'build', 'renderer', 'index.html'));
  progress('renderer-loaded');
  await mainWindow.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
    ...VIEWPORT, deviceScaleFactor: await evaluate(() => devicePixelRatio), mobile: false,
  });
  if (memoryOnly) {
    await checkRendererMemory({ debuggerClient: mainWindow.webContents.debugger, evaluate, navigate, waitFor, setInput,
      searchNumber: LARGE_SEARCH_NUMBER, sessions, samples: memorySamples, progress });
    await checkReloadCleanup(mainWindow.webContents, navigate);
    checks.push('Reload released the search session, SQLite worker and temporary directory');
    assert.deepEqual(rendererErrors, []);
    console.log('Renderer memory check passed:', path.join(outputDirectory, 'report.json'));
    return;
  }
  await runUpdateChecks();
  if (!process.argv.includes('--updates-only')) {
  await runVisualChecks();
  await runRecordsChecks();
  await runRecordsCrudChecks();
  await runReportChecks();
  await runSearchScrollChecks();
  await runBatchLogChecks();
  await checkCatalogConnectionChange();
  assert.deepEqual(rendererErrors, [], 'Resizing and scrolling search results must not log renderer errors');
  await checkCinematicSplash();
  }
  progress('checks-passed');
  console.log(`Visual check passed: ${checks.length} checks, ${screenshots.length} fixture screenshots in ${outputDirectory}`);
} catch (error) {
  const reason = error instanceof Error ? error : new Error(String(error));
  failure = { message: reason.message, stack: reason.stack };
  progress(`failed: ${reason.message}`);
  console.error(error);
  process.exitCode = 1;
} finally {
  await writeFile(path.join(outputDirectory, 'report.json'), JSON.stringify({
    passed: !failure, fixtureData: true, screenshots, checks, rendererErrors, error: failure,
    ...(memoryOnly && { memorySamples }),
    minimumWindow: MINIMUM_WINDOW, minimumViewport: measuredMinimumViewport,
    primaryAccents,
    sidebarLogo, splashDetails,
    records: { requests: recordsFixture.requests, fileActions: recordsFixture.fileActions, recordActions: recordsFixture.recordActions },
    reports: { requests: reportFixture.requests, saved: reportFixture.saved },
  }, null, 2));
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.webContents.debugger.isAttached()) mainWindow.webContents.debugger.detach();
    mainWindow.webContents.session.webRequest.onBeforeRequest(null);
    mainWindow.webContents.removeAllListeners('console-message');
    mainWindow.destroy();
  }
  for (const channel of handledChannels) ipcMain.removeHandler(channel);
  ipcMain.removeListener(channels.search.cancel, cancelFixtureSearch);
  app.exit(Number(process.exitCode || 0));
}
}

// Electron waits for ESM entry evaluation before ready. Do not await ready at module level.
void main();
