import type { Filters, PageRequest, RecordsGateway, RecordsState } from './recordsTypes';
import { RECORDS_PAGE_SIZES, RECORDS_SEARCH_DELAY_MS, RECORDS_QUERY_MAX_LENGTH } from '../../../shared/constants/records.js';
import { normalizeControlFilters } from '../../../shared/constants/controlRecord.js';
import { recordsErrorMessage } from './recordsOperationContext.ts';

export const getLastRecordsPage = (total: number, pageSize: number) => Math.max(1, Math.ceil(total / pageSize));

export interface ListTimers {
  setTimer(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimer(timer: ReturnType<typeof setTimeout> | undefined): void;
}

interface Dependencies extends ListTimers {
  state: RecordsState;
  service: Pick<RecordsGateway, 'readPage'>;
  isActive(): boolean;
  isAvailable(): boolean;
}

export function createRecordsListWorkflow({ state, service, isActive, isAvailable, setTimer, clearTimer }: Dependencies) {
  let requestVersion = 0;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  function invalidate() { ++requestVersion; }
  function clearSearchTimer() { clearTimer(searchTimer); searchTimer = undefined; }

  async function load(): Promise<boolean> {
    clearSearchTimer();
    if (!isActive()) return false;
    const version = ++requestVersion;
    const request: PageRequest = { query: state.query.trim(), sort: state.sort ? { ...state.sort } : null, page: state.page, pageSize: state.pageSize };
    if (state.capabilities.columnFilters && Object.keys(state.filters).length) request.filters = { ...state.filters };
    state.loading = true;
    state.connecting = !isAvailable();
    state.error = '';
    try {
      const { capabilities, page, error } = await service.readPage(request);
      if (!isActive() || version !== requestVersion) return false;
      state.capabilities = capabilities;
      if (!capabilities.columnFilters && Object.keys(state.filters).length) state.filters = {};
      if (!isAvailable()) {
        Object.assign(state, { rows: [], columns: [], total: 0 });
        return false;
      }
      if (!page) { state.error = error || 'Сервер вернул некорректную страницу записей.'; return false; }
      const lastPage = getLastRecordsPage(page.total, state.pageSize);
      if (state.page > lastPage) { state.page = lastPage; return await load(); }
      Object.assign(state, page);
      // A changed schema must not leave an invisible sort applied to subsequent requests.
      const { sort } = state;
      if (sort && !page.columns.some(column => column.key === sort.key && column.sortable)) {
        state.sort = null;
        return await load();
      }
      return true;
    } catch (error) {
      if (isActive() && version === requestVersion) state.error = recordsErrorMessage(error);
      return false;
    } finally {
      if (isActive() && version === requestVersion) {
        state.loading = false;
        state.connecting = false;
      }
    }
  }

  function setQuery(value: string) {
    state.query = String(value).slice(0, RECORDS_QUERY_MAX_LENGTH);
    state.page = 1;
    invalidate();
    clearSearchTimer();
    if (isActive() && (isAvailable() || state.connecting)) { state.loading = true; searchTimer = setTimer(load, RECORDS_SEARCH_DELAY_MS); }
  }
  function setSort(key: string) {
    if (!state.columns.some(column => column.key === key && column.sortable)) return;
    state.sort = { key, direction: state.sort?.key === key && state.sort.direction === 'asc' ? 'desc' : 'asc' };
    state.page = 1;
    return load();
  }
  function setFilters(filters: Filters) {
    if (!isActive() || !isAvailable() || !state.capabilities.columnFilters) return;
    try { state.filters = normalizeControlFilters(filters); }
    catch (error) {
      state.error = recordsErrorMessage(error);
      return;
    }
    state.page = 1;
    return load();
  }
  function setPage(page: number) {
    if (!Number.isSafeInteger(page)) return;
    state.page = Math.max(1, Math.min(page, getLastRecordsPage(state.total, state.pageSize)));
    return load();
  }
  function setPageSize(size: number) {
    const pageSize = RECORDS_PAGE_SIZES.find(option => option === size);
    if (!pageSize) return;
    state.pageSize = pageSize;
    state.page = 1;
    return load();
  }
  function dispose() {
    invalidate();
    clearSearchTimer();
  }
  return { initialize: load, refresh: load, setQuery, setFilters, setSort, setPage, setPageSize, load, invalidate, dispose };
}
