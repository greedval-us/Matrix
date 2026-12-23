import { withCleanup } from './search/withCleanup.ts';
import { getSearchApi } from '../infrastructure/desktopApi.ts';
import type { DesktopApi } from '../../shared/ipc/desktop';
import type { ConnectionDraft, IndexStatus, SearchItem, SearchProgress, SearchQuery, TabId } from '../../shared/ipc/search';

type SearchApi = DesktopApi['searchAPI'];
export interface SearchOptions {
  largeResults?: boolean;
  onProgress?(event: SearchProgress): void;
  onChunk?(items: SearchItem[], received: number): void;
}

export type SearchClient = Pick<SearchService, 'createClient' | 'destroyClient' | 'search' | 'cancelSearch'>;

export class SearchService {
  readonly searchAPI: SearchApi;
  readonly clients = new Map<TabId, { isConnected: true; status: IndexStatus }>();
  readonly isSearching = new Set<TabId>();

  constructor(searchAPI: SearchApi = getSearchApi()) {
    this.searchAPI = searchAPI;
  }

  async createClient(tabId: TabId) {
    const status = await this.searchAPI.createClient(tabId);
    this.clients.set(tabId, { isConnected: true, status });
    this.isSearching.delete(tabId);
    return status;
  }

  async destroyClient(tabId: TabId) {
    this.clients.delete(tabId);
    this.isSearching.delete(tabId);
    await this.searchAPI.destroyClient(tabId);
  }

  async search(tabId: TabId, payload: SearchQuery, options: SearchOptions = {}) {
    const client = this.clients.get(tabId);
    if (!client) throw new Error(`Client not found for tab ${tabId}`);
    if (this.isSearching.has(tabId)) throw new Error('Поиск в этой вкладке уже выполняется');
    const isCurrent = () => this.clients.get(tabId) === client;
    this.isSearching.add(tabId);

    let removeProgressListener: (() => void) | undefined;
    return withCleanup(async () => {
      const { promise: progressFinished, resolve: finishProgress } = Promise.withResolvers<void>();
      removeProgressListener = this.searchAPI.onProgress((eventPayload) => {
        if (!eventPayload || eventPayload.tabId !== tabId) return;
        if (eventPayload.type === 'completed' || eventPayload.type === 'cancelled') finishProgress();
        if (!isCurrent()) return;
        options.onProgress?.(eventPayload);
        if (eventPayload.type === 'chunk' && Array.isArray(eventPayload.items)) {
          options.onChunk?.(eventPayload.items, eventPayload.received);
        }
      });
      const response = options.largeResults
        ? await this.searchAPI.run(tabId, payload, true)
        : await this.searchAPI.run(tabId, payload);
      if (!isCurrent()) return { meta: { cancelled: true } };
      if (response?.streamed !== true) return { meta: response };
      // The invoke reply can arrive before the final progress events.
      await progressFinished;
      return { meta: response.meta };
    }, () => {
      try { removeProgressListener?.(); }
      finally {
        if (isCurrent()) this.isSearching.delete(tabId);
      }
    });
  }

  cancelSearch(tabId: TabId) {
    if (this.isSearching.has(tabId)) {
      this.searchAPI.cancel(tabId);
    }
  }

  readResults(...args: Parameters<SearchApi['readResults']>) {
    return this.searchAPI.readResults(...args);
  }

  clearResults(tabId: number) {
    return this.searchAPI.clearResults(tabId);
  }

  exportResults(...args: Parameters<SearchApi['exportResults']>) {
    return this.searchAPI.exportResults(...args);
  }

  async listDatabases(payload?: Parameters<SearchApi['listDatabases']>[0]) {
    return await this.searchAPI.listDatabases(payload);
  }

  async getConfig() {
    return await this.searchAPI.getConfig();
  }

  async setConfig(config: ConnectionDraft) {
    return await this.searchAPI.setConfig(config);
  }

  async testConnection(config: ConnectionDraft) {
    return await this.searchAPI.testConnection(config);
  }

  async getIndexStatus() {
    return await this.searchAPI.getIndexStatus();
  }
}
