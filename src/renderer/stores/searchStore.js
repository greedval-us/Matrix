import { defineStore } from 'pinia';
import { reactive } from 'vue';
import { SearchService } from '../services/SearchService.js';
import { usePendingOperations } from './usePendingOperations.js';

export const useSearchStore = defineStore('search', () => {
  const searchService = reactive(new SearchService());
  const { state, publicState, run: withLoading } = usePendingOperations({
    clients: searchService.clients, isSearching: searchService.isSearching, indexStatus: null, connectionRevision: 0,
  });
  const createClient = (tabId) => withLoading(async () => {
    const status = await searchService.createClient(tabId);
    state.indexStatus = status;
    return status;
  });
  const destroyClient = (tabId) => withLoading(() => searchService.destroyClient(tabId));
  const search = (tabId, payload, options) => searchService.search(tabId, payload, options);
  const cancelSearch = (tabId) => searchService.cancelSearch(tabId);
  const listDatabases = (payload) => withLoading(() => searchService.listDatabases(payload));
  const getConfig = () => searchService.getConfig();
  async function setConfig(config) {
    const saved = await searchService.setConfig(config);
    state.connectionRevision++;
    return saved;
  }
  const testConnection = (config) => searchService.testConnection(config);
  async function getIndexStatus() {
    state.indexStatus = await searchService.getIndexStatus();
    return state.indexStatus;
  }
  return {
    state: publicState, searchService, createClient, destroyClient, search, baseSearch: search,
    cancelSearch, listDatabases, databaseAll: listDatabases, getConfig, setConfig, testConnection, getIndexStatus,
  };
});
