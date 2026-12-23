import { defineStore } from 'pinia';
import { onScopeDispose, reactive, shallowReactive, shallowRef } from 'vue';
import { defaultPatterns, defaultPlaceholders } from '../../../shared/constants/searchItems.ts';
import { iconsSerchs } from '../../constants/searchFields.ts';
import { buildSearchQuery, createSearchField } from '../../utils/searchQuery.ts';
import { createSearchResultState, type createSearchState } from '../../utils/searchState.ts';
import { createResultAccumulator } from '../../services/search/resultAccumulator.ts';
import { createSearchTabWorkflow } from '../../services/search/searchTabWorkflow.ts';
import { key as translateKey } from '../../../shared/constants/translateKey.ts';
import { help } from '../../../shared/constants/help.ts';
import { useSearchStore } from '../searchStore.ts';
import { useTabStore } from '../tabStore.ts';
import { useHistoryStore } from '../historyStore.ts';
import { ReportService, saveReport } from '../../services/report/ReportService.ts';
import { createReportTabState, createReportTabWorkflow } from '../../services/report/reportTabWorkflow.ts';

import type { SearchField, SearchItem, SearchMeta } from '../../../shared/ipc/search';
import type { SearchService } from '../../services/SearchService.ts';

const labels: Readonly<Record<string, string>> = translateKey;
const hints: Readonly<Record<string, string>> = help;
type TabState = ReturnType<typeof createSearchState>;

export const useSearchUIStore = defineStore('searchUI', () => {
  const tabStore = useTabStore();
  const historyStore = useHistoryStore();
  const icons = shallowRef(iconsSerchs);
  const resultsByTab = new Map<number, ReturnType<typeof createResultAccumulator>>();
  const activeBases = reactive<Record<number, string>>({});
  const reportByTab = shallowReactive<Record<number, ReturnType<typeof createReportTabState>>>({});

  const getTab = (id: number) => tabStore.getSearchState(id);
  const getSelectedFields = (id: number) => getTab(id)?.selectedFields || {};
  const getResults = (id: number) => getTab(id)?.results || [];
  const getLargeResults = (id: number) => getTab(id)?.largeResults || null;
  const getLoading = (id: number) => getTab(id)?.loading || false;
  const getError = (id: number) => getTab(id)?.error || '';
  const getMeta = (id: number) => getTab(id)?.meta || null;
  const getReceived = (id: number) => getTab(id)?.received || 0;
  const getFieldValue = (id: number, type: SearchField) => getTab(id)?.selectedFields[type]?.value || '';
  const getFieldLabel = (type: string) => Object.hasOwn(labels, type) ? labels[type] ?? type : type;
  const getPlaceholder = (type: string) => defaultPlaceholders[type] || '';
  const getPattern = (type: string) => defaultPatterns[type] || '.*';
  const getHelp = (type: string) => [hints[type], help.wildcards].filter(Boolean).join('\n\n');
  const reports = createReportTabWorkflow({
    states: reportByTab,
    createState: () => shallowReactive(createReportTabState()),
    getTab, getQuery: getFullQuery, isSearchLoading: getLoading,
    createService: () => new ReportService(), saveReport,
  });
  onScopeDispose(tabStore.onBeforeTabClose(clearTab));

  function updateState<K extends keyof TabState>(id: number, key: K, value: TabState[K]) {
    const tab = getTab(id);
    if (tab) tab[key] = value;
  }
  const setLoading = (id: number, value: boolean) => updateState(id, 'loading', value);
  const setError = (id: number, value: string) => updateState(id, 'error', value || '');
  const setMeta = (id: number, value: SearchMeta | null) => updateState(id, 'meta', value || null);
  const setReceived = (id: number, value: number) => updateState(id, 'received', Number(value) || 0);

  function getFullQuery(id: number) {
    const fields = getSelectedFields(id);
    return buildSearchQuery(fields);
  }
  function setFieldValue(id: number, type: SearchField, value: string) {
    getTab(id)?.selectedFields[type]?.setValue(value);
  }
  function toggleField(id: number, type: SearchField) {
    const tab = getTab(id);
    const newField = createSearchField(type);
    if (!tab || !newField) return;
    if (type in tab.selectedFields) {
      delete tab.selectedFields[type];
      delete tab.collapsedFields[type];
    } else {
      tab.selectedFields[type] = reactive(newField);
      tab.collapsedFields[type] = false;
    }
  }
  function toggleCollapse(id: number, type: SearchField) {
    const tab = getTab(id);
    if (tab) tab.collapsedFields[type] = !tab.collapsedFields[type];
  }
  function appendResults(id: number, data: SearchItem[]) {
    const tab = getTab(id);
    if (!tab || !Array.isArray(data)) return;
    let accumulator = resultsByTab.get(id);
    if (!accumulator) {
      accumulator = createResultAccumulator({ existingResults: tab.results });
      resultsByTab.set(id, accumulator);
    }
    tab.results.push(...accumulator.append(data));
  }
  function clearResults(id: number) {
    resultsByTab.delete(id);
    delete activeBases[id];
    const tab = getTab(id);
    if (tab) Object.assign(tab, createSearchResultState());
  }
  function resetAllFields(id: number) {
    const tab = getTab(id);
    if (tab) Object.assign(tab, { selectedFields: {}, collapsedFields: {} });
  }
  function clearTab(id: number) {
    cancelSearch(id);
    reports.clear(id);
    delete activeBases[id];
    resultsByTab.delete(id);
    if (getLargeResults(id)) void useSearchStore().searchService.clearResults(id).catch(() => {});
  }

  const { search, cancelSearch } = createSearchTabWorkflow({
    getTab, getQuery: getFullQuery, getClient: useSearchStore,
    clearDisk: id => useSearchStore().searchService.clearResults(id),
    isReportRunning: reports.isRunning,
    prepareTab(id, title) {
      reports.collapse(id);
      clearResults(id);
      tabStore.updateTabTitleBySearch(id, title);
    },
    appendResults,
    releaseAccumulator: id => resultsByTab.delete(id),
    saveHistory: historyStore.addHistoryItem,
  });

  function quickSearch(id: number, updates: Record<string, { key: SearchField; value: string }>) {
    resetAllFields(id);
    for (const { key, value } of Object.values(updates)) {
      toggleField(id, key);
      setFieldValue(id, key, value);
    }
    return search(id);
  }
  function setActiveBase(name: string, id = tabStore.state.activeTabId) {
    if (id !== null && getTab(id)) activeBases[id] = name;
  }
  const getActiveBase = (id = tabStore.state.activeTabId) => id === null ? null : activeBases[id] || null;

  return {
    icons,
    activeBases,
    reportByTab,
    getReportState: reports.getState,
    canCollectReport: reports.canCollect,
    collectReport: reports.collect,
    cancelReport: reports.cancel,
    expandReport: reports.expand,
    collapseReport: reports.collapse,
    saveCollectedReport: reports.save,
    setActiveBase,
    getActiveBase,
    getSelectedFields,
    getResults,
    getLargeResults,
    readLargeResults: (...args: Parameters<SearchService['readResults']>) => useSearchStore().searchService.readResults(...args),
    exportLargeResults: (...args: Parameters<SearchService['exportResults']>) => useSearchStore().searchService.exportResults(...args),
    getLoading,
    getError,
    getMeta,
    getReceived,
    getFieldValue,
    getFieldLabel,
    getPlaceholder,
    getPattern,
    getHelp,
    getFullQuery,
    setFieldValue,
    toggleField,
    toggleCollapse,
    appendResults,
    setLoading,
    setError,
    setMeta,
    setReceived,
    clearTab,
    search,
    cancelSearch,
    quickSearch,
    clearResults,
    resetAllFields,
  };
});
