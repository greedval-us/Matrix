import { randomUUID } from 'node:crypto';
import { SearchResultSpool } from './SearchResultSpool.js';
import { onRendererDocumentEnd } from '../windowLifecycle.js';
import log from '../utils/logger.js';

const PROGRESS_INTERVAL_MS = 250;

// A completed spool stays readable until the tab clears it or its document goes away.
export class DiskSearchResults {
  constructor({ sessions, sendProgress }) {
    this.sessions = sessions;
    this.sendProgress = sendProgress;
    this.owners = new Map();
    this.cleanups = new Set();
  }

  open(owner, tabId) {
    if (!Number.isSafeInteger(tabId) || owner.isDestroyed()) throw new Error('Вкладка поиска закрыта');
    let record = this.owners.get(owner);
    if (record?.tabs.has(tabId)) throw new Error('В этой вкладке уже есть результаты поиска');
    const entry = { token: randomUUID(), spool: SearchResultSpool.create(), cancelled: false, closed: false };
    if (!record) {
      const tabs = new Map();
      const unsubscribe = onRendererDocumentEnd(owner, () => {
        for (const id of tabs.keys()) void this.clear(owner, id).catch(error => log.error(error));
      });
      record = { tabs, unsubscribe };
      this.owners.set(owner, record);
    }
    record.tabs.set(tabId, entry);
    return entry;
  }

  async run(owner, tabId, payload, client) {
    const entry = this.open(owner, tabId);
    let spool;
    let received = 0;
    let lastProgressAt = 0;
    const publish = (type, summary, meta) => {
      if (entry.closed) throw new Error('Вкладка поиска закрыта');
      this.sendProgress(owner, { tabId, type, received, meta, largeResults: { ...summary, token: entry.token } });
    };
    try {
      spool = await entry.spool;
      const summary = await spool.summary();
      if (this.sessions.get(tabId, owner) !== client) {
        if (!entry.closed) await this.clear(owner, tabId);
        return { cancelled: true };
      }
      publish('started', summary);
    } catch (error) {
      if (!entry.closed) await this.clear(owner, tabId).catch(() => {});
      throw error;
    }
    try {
      const result = entry.cancelled ? { cancelled: true } : await client.search(payload, {
        supportsLargeResults: true,
        onChunk: async items => {
          await spool.append(items);
          received += items.filter(item => item.object_data).length;
          const now = Date.now();
          if (now - lastProgressAt >= PROGRESS_INTERVAL_MS) {
            lastProgressAt = now;
            publish('progress', await spool.summary());
          }
        },
      });
      const summary = await spool.summary();
      if (!result.cancelled && (!Number.isSafeInteger(Number(result.returned_hits)) ||
          Number(result.returned_hits) !== received || Number(result.total_hits) !== received ||
          received !== summary.recordCount)) {
        throw new Error('Поток результатов завершился до получения всех записей');
      }
      publish(result.cancelled ? 'cancelled' : 'completed', summary, result);
      return { meta: result, streamed: true };
    } catch (error) {
      // Keep a published, partially populated spool available after a stream failure.
      if (!entry.closed) {
        try { publish('progress', await spool.summary()); } catch {}
      }
      throw error;
    }
  }

  async get(owner, tabId, token) {
    const entry = this.owners.get(owner)?.tabs.get(tabId);
    if (!entry || entry.token !== token) throw new Error('Результаты поиска недоступны');
    return entry.spool;
  }

  cancel(owner, tabId) {
    const entry = this.owners.get(owner)?.tabs.get(tabId);
    if (entry) entry.cancelled = true;
  }

  async clear(owner, tabId) {
    const record = this.owners.get(owner);
    const entry = record?.tabs.get(tabId);
    if (!entry) return;
    entry.closed = true;
    record.tabs.delete(tabId);
    if (!record.tabs.size) {
      this.owners.delete(owner);
      record.unsubscribe();
    }
    const cleanup = entry.spool.then(spool => spool.close());
    this.cleanups.add(cleanup);
    try { await cleanup; }
    finally { this.cleanups.delete(cleanup); }
  }

  async shutdown() {
    const pending = [...this.cleanups];
    for (const [owner, record] of this.owners) {
      for (const id of record.tabs.keys()) pending.push(this.clear(owner, id));
    }
    for (const result of await Promise.allSettled(pending)) {
      if (result.status === 'rejected') log.error(result.reason);
    }
  }
}
