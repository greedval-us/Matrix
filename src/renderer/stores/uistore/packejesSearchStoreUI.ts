import { errorMessage } from '../../utils/errorMessage.ts';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { BatchProgress } from '../../services/BatchProgress.ts';
import { FileService } from '../../services/FileService.ts';
import { SearchService } from '../../services/SearchService.ts';
import { getFileApi, getFileDialogApi } from '../../infrastructure/desktopApi.ts';
import { DEFAULT_SEARCH_FIELD } from '../../../shared/constants/searchItems.ts';
import { EXPORT_FORMATS, exportSearchResults } from '../../services/export/exportFormats.ts';
import { parseBatchQueries } from '../../utils/searchQuery.ts';
import { createMonotonicIdGenerator } from '../../utils/monotonicId.ts';
import { runBatchSearch } from '../../services/search/batchSearchRunner.ts';
import { prepareBatchReportSeeds, runBatchReports } from '../../services/report/batchReportRunner.ts';
import { ReportService } from '../../services/report/ReportService.ts';
export { safeFileName } from '../../utils/searchQuery.ts';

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
  const progress = ref<BatchProgress | null>(null);
  const stopping = ref(false);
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
    } catch (error) { addLog('Не удалось открыть файл: ' + errorMessage(error)); }
  }
  function cancelSearch() {
    if (!isRunning.value || stopping.value) return;
    stopping.value = true;
    if (progress.value) progress.value.stopped = true;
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
    stopping.value = false;
    progress.value = null;
    activeTabId = 'package-' + nextBatchId();
    try {
      const folder = await fileService.openFolder();
      if (!folder || stopping.value) { addLog('Пакетный поиск отменён.'); return; }
      progress.value = new BatchProgress(prepared?.seeds.length ?? queries.length);
      addLog('Результаты будут сохранены: ' + folder);
      if (prepared) {
        await runBatchReports({ seeds: prepared.seeds, folder, fileService,
          createService: () => new ReportService(),
          progress: progress.value, isCancelled: () => stopping.value, onLog: addLog, onActiveService: service => { activeReport = service; } });
        return;
      }
      await runBatchSearch({
        id: activeTabId, queries, field, formats: selectedFormats, folder, searchService, fileService,
        exportResults: exportSearchResults,
        progress: progress.value, isCancelled: () => stopping.value, onLog: addLog,
      });
    } catch (error) {
      if (progress.value) progress.value.interrupted = true;
      addLog('Не удалось выполнить поиск: ' + errorMessage(error));
    } finally {
      const job = progress.value;
      if (job && !job.interrupted && job.processed < job.total) job.stopped = true;
      activeTabId = null;
      activeReport = null;
      isRunning.value = false;
      stopping.value = false;
    }
  }
  function resetState() {
    if (isRunning.value) return;
    queryText.value = '';
    searchField.value = DEFAULT_SEARCH_FIELD;
    formats.value = createFormatSelection();
    mode.value = 'search';
    logs.value = [];
    progress.value = null;
    fileService.clear();
  }
  return { queryText, searchField, formats, mode, logs, isRunning, stopping, progress, setQuery, addLog, toggleFormat, openFile, runSearch, cancelSearch, resetState };
});
