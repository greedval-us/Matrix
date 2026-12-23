import { defineStore } from 'pinia';
import { reactive } from 'vue';
import { SearchService, type SearchOptions } from '../services/SearchService.ts';
import type { ConnectionDraft, IndexStatus, SearchQuery, TabId } from '../../shared/ipc/search';
import { usePendingOperations } from './usePendingOperations.ts';

export const useSearchStore = defineStore('search', () => {
  const searchService = reactive(new SearchService());
  const {
    state,
    publicState,
    run: withLoading,
  } = usePendingOperations<{
    clients: typeof searchService.clients;
    isSearching: typeof searchService.isSearching;
    indexStatus: IndexStatus | null;
    connectionRevision: number;
  }>({
    clients: searchService.clients,
    isSearching: searchService.isSearching,
    indexStatus: null,
    connectionRevision: 0,
  });
  const createClient = (tabId: TabId) =>
    withLoading(async () => {
      const status = await searchService.createClient(tabId);
      state.indexStatus = status;
      return status;
    });
  const destroyClient = (tabId: TabId) => withLoading(() => searchService.destroyClient(tabId));
  const search = (tabId: TabId, payload: SearchQuery, options?: SearchOptions) =>
    searchService.search(tabId, payload, options);
  const cancelSearch = (tabId: TabId) => searchService.cancelSearch(tabId);
  const listDatabases = (payload?: Parameters<SearchService['listDatabases']>[0]) =>
    withLoading(() => searchService.listDatabases(payload));
  const getConfig = () => searchService.getConfig();
  async function setConfig(config: ConnectionDraft) {
    const saved = await searchService.setConfig(config);
    state.connectionRevision++;
    return saved;
  }
  const testConnection = (config: ConnectionDraft) => searchService.testConnection(config);
  async function getIndexStatus() {
    state.indexStatus = await searchService.getIndexStatus();
    return state.indexStatus;
  }
  return {
    state: publicState,
    searchService,
    createClient,
    destroyClient,
    search,
    baseSearch: search,
    cancelSearch,
    listDatabases,
    databaseAll: listDatabases,
    getConfig,
    setConfig,
    testConnection,
    getIndexStatus,
  };
});
