import electron from "electron";
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import { IPC_CHANNELS as channels } from "../../shared/constants/ipcChannels.js";
import { isDiskSearchQuery } from '../../shared/constants/searchItems.js';
import { wrapHandler } from "../utils/ipcWrapper.js";
import { registerIpcHandlers } from "./registerIpcHandlers.js";
import { SearchClientService } from "../services/SearchClientService.js";
import { ServerConnectionService } from "../services/ServerConnectionService.js";
import { SearchSessionRegistry } from "../services/SearchSessionRegistry.js";
import { DiskSearchResults } from '../services/DiskSearchResults.js';
import { saveRecordDownload } from '../services/records/recordsLocalFiles.js';
import log from "../utils/logger.js";

export class SearchHandler {
  constructor(storeService, { ipc = electron.ipcMain, wrap = wrapHandler, connectionService, createClient } = {}) {
    this.ipc = ipc;
    this.wrap = wrap;
    this.connectionService = connectionService || new ServerConnectionService(storeService);
    this.sessions = new SearchSessionRegistry({
      createClient: createClient || ((configOverride) => this.createService(configOverride)),
      onCleanupError: (error) => log.error("Failed to dispose search client:", error),
    });
    this.diskResults = new DiskSearchResults({
      sessions: this.sessions,
      sendProgress: (owner, payload) => this.sendProgress(owner, payload),
    });
  }

  createService(configOverride) {
    return new SearchClientService({ connectionService: this.connectionService, configOverride });
  }

  sendProgress(owner, payload) {
    if (!owner.isDestroyed()) owner.send(channels.search.progress, payload);
  }

  async run(owner, tabId, payload, largeResults) {
    const client = this.sessions.get(tabId, owner);
    if (!client) throw new Error(`Клиент поиска не найден для вкладки ${tabId}`);
    if (largeResults === true && isDiskSearchQuery(payload)) {
      return this.diskResults.run(owner, tabId, payload, client);
    }
    let received = 0;
    this.sendProgress(owner, { tabId, type: "started", received });
    const result = await client.search(payload, {
      onChunk: (items) => {
        if (this.sessions.get(tabId, owner) !== client) return;
        received += items.filter((item) => item.object_data).length;
        this.sendProgress(owner, { tabId, type: "chunk", items, received });
      },
    });
    if (this.sessions.get(tabId, owner) !== client) return { cancelled: true };
    this.sendProgress(owner, { tabId, type: result.cancelled ? "cancelled" : "completed", meta: result, received });
    return { meta: result, streamed: true };
  }

  cancel(owner, tabId) {
    this.diskResults.cancel(owner, tabId);
    this.sessions.get(tabId, owner)?.cancel();
  }

  async exportResults(owner, tabId, token, format) {
    if (format !== 'csv' && format !== 'txt') throw new Error('Недопустимый формат экспорта');
    const spool = await this.diskResults.get(owner, tabId, token);
    return saveRecordDownload({
      name: `matrix-results.${format}`,
      stream: Readable.from(spool.export(format)),
    }, { dialog: electron.dialog, fileSystem: fs, createId: randomUUID });
  }

  register() {
    this.unregister?.();
    const temporary = (event, operation, config) => this.sessions.withTemporary(event.sender, operation, config);
    this.unregister = registerIpcHandlers(this.ipc, {
      [channels.search.createClient]: (event, tabId) => this.sessions.create(tabId, event.sender),
      [channels.search.run]: (event, tabId, payload, largeResults) => this.run(event.sender, tabId, payload, largeResults),
      [channels.search.readResults]: async (event, tabId, token, source, start, limit) => (
        await this.diskResults.get(event.sender, tabId, token)).read(source, start, limit),
      [channels.search.clearResults]: (event, tabId) => this.diskResults.clear(event.sender, tabId),
      [channels.search.exportResults]: (event, tabId, token, format) => this.exportResults(event.sender, tabId, token, format),
      [channels.search.destroyClient]: async (event, tabId) => { await this.sessions.destroy(tabId, event.sender); return true; },
      [channels.search.listDatabases]: (event, payload) => temporary(event, (client) => client.listDatabases(payload)),
      [channels.search.getConfig]: () => this.connectionService.getPublicConfig(),
      [channels.search.setConfig]: async (_event, config) => {
        const result = await this.connectionService.updateConfig(config);
        try { await this.sessions.reset(); }
        catch { log.warn("Search configuration saved, but a previous transport failed to close"); }
        return result;
      },
      [channels.search.testConnection]: (event, config) => temporary(event, (client) => client.connect(), config),
      [channels.search.getIndexStatus]: (event) => temporary(event, (client) => client.connect()),
    }, {
      [channels.search.cancel]: (event, tabId) => this.cancel(event.sender, tabId),
    }, this.wrap);
  }

  async shutdown() {
    this.unregister?.();
    const results = await Promise.allSettled([this.sessions.reset(), this.diskResults.shutdown()]);
    for (const result of results) if (result.status === 'rejected') log.error(result.reason);
  }
}
