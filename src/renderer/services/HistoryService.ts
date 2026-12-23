import { getStoreApi } from '../infrastructure/desktopApi.ts';

type HistoryStore = Pick<
  ReturnType<typeof getStoreApi>,
  'getHistory' | 'addHistoryItem' | 'deleteHistoryItem' | 'clearHistory'
>;

export class HistoryService {
  private readonly storeAPI: HistoryStore;

  constructor(storeAPI: HistoryStore = getStoreApi()) {
    this.storeAPI = storeAPI;
  }
  loadHistory() {
    return this.storeAPI.getHistory();
  }
  addHistoryItem(key: string, value: string) {
    return this.storeAPI.addHistoryItem(key, value);
  }
  deleteHistoryItem(id: string) {
    return this.storeAPI.deleteHistoryItem(id);
  }
  clearHistory() {
    return this.storeAPI.clearHistory();
  }
}
