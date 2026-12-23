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
    lastCheck: number | null;
    connectionRevision: number;
  }>({
    clients: searchService.clients,
    isSearching: searchService.isSearching,
    indexStatus: null,
    lastCheck: null,
    connectionRevision: 0,
  });
  let checkVersion = 0;
  async function trackStatus(request: () => Promise<IndexStatus>) {
    const version = ++checkVersion;
    try {
      const status = await request();
      if (version === checkVersion) state.indexStatus = status;
      return status;
    } catch (error) {
      if (version === checkVersion) state.indexStatus = null;
      throw error;
    } finally {
      if (version === checkVersion) state.lastCheck = Date.now();
    }
  }
  const createClient = (tabId: TabId) =>
    withLoading(() => trackStatus(() => searchService.createClient(tabId)));
  const destroyClient = (tabId: TabId) => withLoading(() => searchService.destroyClient(tabId));
  const search = (tabId: TabId, payload: SearchQuery, options?: SearchOptions) =>
    searchService.search(tabId, payload, options);
  const cancelSearch = (tabId: TabId) => searchService.cancelSearch(tabId);
  const listDatabases = (payload?: Parameters<SearchService['listDatabases']>[0]) =>
    withLoading(() => searchService.listDatabases(payload));
  const getConfig = () => searchService.getConfig();
  async function setConfig(config: ConnectionDraft) {
    const saved = await searchService.setConfig(config);
    checkVersion++;
    state.indexStatus = null;
    state.lastCheck = null;
    state.connectionRevision++;
    return saved;
  }
  const testConnection = (config: ConnectionDraft) => searchService.testConnection(config);
  const getIndexStatus = () => trackStatus(() => searchService.getIndexStatus());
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
