// @ts-check
import { getStoreApi } from '../infrastructure/desktopApi.js';

export class HistoryService {
  constructor(storeAPI = getStoreApi()) { this.storeAPI = storeAPI; }
  loadHistory() { return this.storeAPI.getHistory(); }
  /** @param {string} key @param {string} value */
  addHistoryItem(key, value) { return this.storeAPI.addHistoryItem(key, value); }
  /** @param {string} id */
  deleteHistoryItem(id) { return this.storeAPI.deleteHistoryItem(id); }
  clearHistory() { return this.storeAPI.clearHistory(); }
}
