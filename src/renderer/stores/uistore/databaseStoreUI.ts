import { errorMessage } from '../../utils/errorMessage.ts';
import { defineStore } from 'pinia';
import { reactive, computed, watch } from 'vue';
import { useSearchStore } from '../searchStore.ts';
import { ALL_SOURCE_TYPES, SORT_ASCENDING, SORT_DESCENDING, CATALOG_PAGE_SIZE, getCatalogTypes, selectCatalogRows, sumCatalogCounts } from '../../utils/catalog.ts';

import type { CatalogRow } from '../../../shared/ipc/search';
import type { CATALOG_COLUMNS } from '../../utils/catalog.ts';

type SortKey = typeof CATALOG_COLUMNS[number]['key'];
interface CatalogState {
  rows: CatalogRow[];
  selectedType: string;
  verifiedOnly: boolean;
  query: string;
  sortKey: SortKey | null;
  sortDirection: typeof SORT_ASCENDING | typeof SORT_DESCENDING;
  page: number;
  loading: boolean;
  error: string | null;
}

function initialState(): CatalogState {
  return {
    rows: [], query: '', selectedType: ALL_SOURCE_TYPES, verifiedOnly: false, sortKey: null, sortDirection: SORT_ASCENDING,
    page: 1, loading: false, error: null,
  };
}

export const useDatabaseStore = defineStore('database', () => {
  const searchStore = useSearchStore();
  const connectionRevision = computed(() => searchStore.state.connectionRevision);
  let requestVersion = 0;
  const state = reactive(initialState());
  const types = computed(() => getCatalogTypes(state.rows));
  const filtered = computed(() => Boolean(state.query.trim()) || state.selectedType !== ALL_SOURCE_TYPES || state.verifiedOnly);
  const filteredRows = computed(() => selectCatalogRows(state.rows, state));
  const filteredCountSum = computed(() => sumCatalogCounts(filteredRows.value));
  const filteredRowCount = computed(() => filteredRows.value.length);
  const pageCount = computed(() => Math.max(1, Math.ceil(filteredRowCount.value / CATALOG_PAGE_SIZE)));
  const pagedRows = computed(() => filteredRows.value.slice((state.page - 1) * CATALOG_PAGE_SIZE, state.page * CATALOG_PAGE_SIZE));
  async function fetchAll() {
    const version = ++requestVersion;
    state.loading = true;
    state.error = null;
    try {
      const rows = await searchStore.listDatabases({ request: 'catalog' });
      if (version !== requestVersion) return;
      state.rows = rows;
      if (!types.value.includes(state.selectedType)) setFilter(ALL_SOURCE_TYPES);
      setPage(state.page);
    } catch (error) {
      if (version === requestVersion) state.error = errorMessage(error);
    } finally {
      if (version === requestVersion) state.loading = false;
    }
  }
  function setSort(key: SortKey) {
    state.sortDirection = state.sortKey === key && state.sortDirection === SORT_ASCENDING ? SORT_DESCENDING : SORT_ASCENDING;
    state.sortKey = key;
    state.page = 1;
  }
  const setQuery = (value: string) => { state.query = value; state.page = 1; };
  const setFilter = (type: string) => { state.selectedType = type; state.page = 1; };
  function toggleVerified() {
    state.verifiedOnly = !state.verifiedOnly;
    state.page = 1;
  }
  function clearFilters() {
    state.query = '';
    state.selectedType = ALL_SOURCE_TYPES;
    state.verifiedOnly = false;
    state.page = 1;
  }
  function setPage(page: number) {
    state.page = Math.min(pageCount.value, Math.max(1, Number.isSafeInteger(page) ? page : 1));
  }
  function reset() {
    requestVersion++;
    Object.assign(state, initialState());
  }
  watch(connectionRevision, reset, { flush: 'sync' });
  return { state, connectionRevision, types, filtered, toggleVerified, clearFilters, filteredRows, filteredCountSum, filteredRowCount, pagedRows, pageCount, fetchAll, setSort, setFilter, setQuery, setPage, reset };
});
