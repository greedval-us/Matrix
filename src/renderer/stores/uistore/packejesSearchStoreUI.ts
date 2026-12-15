import { defineStore } from 'pinia';
import { ref } from 'vue';
import { FileService } from '../../services/FileService.js';
import { SearchService } from '../../services/SearchService.ts';
import { getFileApi, getFileDialogApi } from '../../infrastructure/desktopApi.js';
import { DEFAULT_SEARCH_FIELD } from '../../../shared/constants/searchItems.js';
import { EXPORT_FORMATS, exportSearchResults } from '../../services/export/exportFormats.js';
import { parseBatchQueries } from '../../utils/searchQuery.js';
import { createMonotonicIdGenerator } from '../../utils/monotonicId.js';
import { runBatchSearch } from '../../services/search/batchSearchRunner.js';
import { prepareBatchReportSeeds, runBatchReports } from '../../services/report/batchReportRunner.js';
import { ReportService } from '../../services/report/ReportService.js';
export { safeFileName } from '../../utils/searchQuery.js';

import type { SearchField } from '../../../shared/ipc/search';
import type { ReportCollector } from '../../services/report/reportTypes';

type Format = typeof EXPORT_FORMATS[number]['id'];
const DEFAULT_EXPORT_FORMAT = 'txt';
const createFormatSelection = () => Object.fromEntries(EXPORT_FORMATS.map(({ id }) => [id, id === DEFAULT_EXPORT_FORMAT]));
const nextBatchId = createMonotonicIdGenerator();

export const usePackagesSearchStoreUI = defineStore('packagesSearchUI', () => {
  const searchService = new SearchService();
  const fileService = new FileService(getFileDialogApi(), getFileApi());
  const queryText = ref('');
  const searchField = ref<SearchField>(DEFAULT_SEARCH_FIELD);
  const formats = ref(createFormatSelection());
  const mode = ref<'search' | 'report'>('search');
  const logs = ref<string[]>([]);
  const isRunning = ref(false);
  let cancelled = false;
  let activeTabId: string | null = null;
  let activeReport: Pick<ReportCollector, 'cancel'> | null = null;
  const addLog = (message: string) => logs.value.push(message);
  const setQuery = (value: string) => { queryText.value = value; };
  function toggleFormat(key: Format) {
    if (Object.hasOwn(formats.value, key)) formats.value[key] = !formats.value[key];
  }
  async function openFile() {
    try {
      const result = await fileService.openFile();
      if (result && result.data !== null) {
        queryText.value = result.data;
        addLog('Файл загружен: ' + result.filePath);
      }
    } catch (error) { addLog('Не удалось открыть файл: ' + (error instanceof Error ? error.message : String(error))); }
  }
  function cancelSearch() {
    cancelled = true;
    if (activeTabId) searchService.cancelSearch(activeTabId);
    activeReport?.cancel();
    addLog(mode.value === 'report' ? 'Останавливаем сбор и сохраняем найденное…' : 'Останавливаем поиск…');
  }
  async function runSearch() {
    if (isRunning.value) return;
    const queries = parseBatchQueries(queryText.value);
    const selectedFormats = Object.keys(formats.value).filter((key) => formats.value[key]);
    if (!queries.length) { addLog('Введите хотя бы одно значение для поиска.'); return; }
    const collectingReports = mode.value === 'report';
    if (!collectingReports && !selectedFormats.length) { addLog('Выберите хотя бы один формат для экспорта.'); return; }
    const field = searchField.value;
    const prepared = collectingReports ? prepareBatchReportSeeds(field, queries) : null;
    if (prepared?.invalid) addLog(`Пропущено значений без точного идентификатора: ${prepared.invalid}. ФИО, даты рождения и маски в сборе не используются.`);
    if (prepared?.duplicates) addLog(`Повторяющихся значений объединено: ${prepared.duplicates}.`);
    if (prepared && !prepared.seeds.length) { addLog('Для отчётов укажите хотя бы один точный идентификатор.'); return; }
    isRunning.value = true;
    cancelled = false;
    activeTabId = 'package-' + nextBatchId();
    try {
      const folder = await fileService.openFolder();
      if (!folder || cancelled) { addLog('Пакетный поиск отменён.'); return; }
      addLog('Результаты будут сохранены: ' + folder);
      if (prepared) {
        await runBatchReports({ seeds: prepared.seeds, folder, fileService,
          createService: () => new ReportService(),
          isCancelled: () => cancelled, onLog: addLog, onActiveService: service => { activeReport = service; } });
        return;
      }
      await runBatchSearch({
        id: activeTabId, queries, field, formats: selectedFormats, folder, searchService, fileService,
        exportResults: exportSearchResults,
        isCancelled: () => cancelled, onLog: addLog,
      });
    } catch (error) { addLog('Не удалось выполнить поиск: ' + (error instanceof Error ? error.message : String(error))); }
    finally { activeTabId = null; activeReport = null; isRunning.value = false; }
  }
  function resetState() {
    if (isRunning.value) return;
    queryText.value = '';
    searchField.value = DEFAULT_SEARCH_FIELD;
    formats.value = createFormatSelection();
    mode.value = 'search';
    logs.value = [];
    fileService.clear();
  }
  return { queryText, searchField, formats, mode, logs, isRunning, setQuery, addLog, toggleFormat, openFile, runSearch, cancelSearch, resetState };
});
