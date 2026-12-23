import { randomUUID } from 'node:crypto';
import { SearchResultSpool } from './SearchResultSpool.ts';
import { onRendererDocumentEnd } from '../windowLifecycle.ts';
import log from '../utils/logger.ts';
import type { SearchMeta, SearchProgress, SearchQuery, SearchResponse, TabId } from '../../shared/ipc/search';
import type { SearchClient, SearchSessionRegistry } from './SearchSessionRegistry.ts';
import type { SpoolSummary } from './search/spoolProtocol';

import type { SessionOwner } from './SearchSessionRegistry';
export interface SearchOwner extends SessionOwner {
  send(channel: string, payload: SearchProgress): void;
}
type Owner = SearchOwner;
interface Options {
  sessions: Pick<SearchSessionRegistry, 'get'>;
  sendProgress: (owner: Owner, progress: SearchProgress) => void;
}
interface Entry {
  token: string;
  spool: Promise<SearchResultSpool>;
  cancelled: boolean;
  closed: boolean;
}

const PROGRESS_INTERVAL_MS = 250;

// A completed spool stays readable until the tab clears it or its document goes away.
export class DiskSearchResults {
  readonly owners = new Map<Owner, { tabs: Map<TabId, Entry>; unsubscribe: () => void }>();
  readonly cleanups = new Set<Promise<void>>();
  private readonly sessions: Options['sessions'];
  private readonly sendProgress: Options['sendProgress'];

  constructor({ sessions, sendProgress }: Options) {
    this.sessions = sessions;
    this.sendProgress = sendProgress;
  }

  private open(owner: Owner, tabId: TabId) {
    if (!Number.isSafeInteger(tabId) || owner.isDestroyed()) throw new Error('Вкладка поиска закрыта');
    let record = this.owners.get(owner);
    if (record?.tabs.has(tabId)) throw new Error('В этой вкладке уже есть результаты поиска');
    const entry = { token: randomUUID(), spool: SearchResultSpool.create(), cancelled: false, closed: false };
    if (!record) {
      const tabs = new Map<TabId, Entry>();
      const unsubscribe = onRendererDocumentEnd(owner, () => {
        for (const id of tabs.keys()) void this.clear(owner, id).catch(error => log.error(error));
      });
      record = { tabs, unsubscribe };
      this.owners.set(owner, record);
    }
    record.tabs.set(tabId, entry);
    return entry;
  }

  async run(owner: Owner, tabId: TabId, payload: SearchQuery, client: SearchClient): Promise<SearchResponse> {
    const entry = this.open(owner, tabId);
    let spool: SearchResultSpool;
    let received = 0;
    let lastProgressAt = 0;
    const publish = (type: Exclude<SearchProgress['type'], 'chunk'>, summary: SpoolSummary, meta?: SearchMeta) => {
      if (entry.closed) throw new Error('Вкладка поиска закрыта');
      const largeResults = { ...summary, token: entry.token };
      if (type === 'started' || type === 'progress') this.sendProgress(owner, { tabId, type, received, largeResults });
      else this.sendProgress(owner, { tabId, type, received, meta: meta ?? {}, largeResults });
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
      const result: SearchMeta = entry.cancelled ? { cancelled: true } : await client.search(payload, {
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

  async get(owner: Owner, tabId: TabId, token: string) {
    const entry = this.owners.get(owner)?.tabs.get(tabId);
    if (!entry || entry.token !== token) throw new Error('Результаты поиска недоступны');
    return entry.spool;
  }

  cancel(owner: Owner, tabId: TabId) {
    const entry = this.owners.get(owner)?.tabs.get(tabId);
    if (entry) entry.cancelled = true;
  }

  async clear(owner: Owner, tabId: TabId) {
    const record = this.owners.get(owner);
    const entry = record?.tabs.get(tabId);
    if (!record || !entry) return;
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
