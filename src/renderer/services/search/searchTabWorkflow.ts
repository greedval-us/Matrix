import { isDiskSearchQuery } from '../../../shared/constants/searchItems.js';
import type { DiskSummary, SearchItem, SearchMeta, SearchQuery } from '../../../shared/ipc/search';
import { getQueryTitle, hasSearchValues } from '../../utils/searchQuery.js';
import type { SearchService } from '../SearchService.ts';
import { withSearchClient } from './searchSession.js';

type SearchClient = Pick<SearchService, 'createClient' | 'destroyClient' | 'search' | 'cancelSearch'>;
export interface SearchTab {
  loading: boolean;
  error: string;
  received: number;
  meta: SearchMeta | null;
  largeResults: DiskSummary | null;
  hasSearched: boolean;
}

interface Dependencies {
  getTab(id: number): SearchTab | undefined;
  getQuery(id: number): Omit<SearchQuery, 'limit'>;
  getClient(): SearchClient;
  clearDisk(id: number): Promise<void>;
  isReportRunning(id: number): boolean;
  prepareTab(id: number, title: string): void;
  appendResults(id: number, items: SearchItem[]): void;
  releaseAccumulator(id: number): void;
  saveHistory(key: string, value: string): Promise<unknown>;
}

export function createSearchTabWorkflow(deps: Dependencies) {
  const pending = new Map<number, { cancelled: boolean; client: SearchClient }>();

  function cancelSearch(id: number) {
    const operation = pending.get(id);
    if (!operation || operation.cancelled) return;
    operation.cancelled = true;
    operation.client.cancelSearch(id);
  }

  async function search(id: number) {
    const tab = deps.getTab(id);
    if (!tab || pending.has(id) || deps.isReportRunning(id)) return;
    const query = deps.getQuery(id);
    if (!hasSearchValues(query)) return;

    const client = deps.getClient();
    const operation = { cancelled: false, client };
    const hadDiskResults = Boolean(tab.largeResults);
    const largeResults = isDiskSearchQuery(query);
    const current = () => deps.getTab(id) === tab;
    const stopped = () => operation.cancelled || !current();
    pending.set(id, operation);
    try {
      deps.prepareTab(id, getQueryTitle(query));
      tab.hasSearched = true;
      tab.loading = true;
      if (hadDiskResults) await deps.clearDisk(id);
      if (stopped()) {
        tab.meta = { cancelled: true };
        return;
      }
      await withSearchClient(client, id, async () => {
        if (stopped()) {
          tab.meta = { cancelled: true };
          return;
        }
        const response = await client.search(id, query, {
          largeResults,
          onProgress(event) {
            // A final disk summary also describes the accessible part of a cancelled search.
            if (current() && 'largeResults' in event && event.largeResults) {
              tab.largeResults = event.largeResults;
              tab.received = event.received;
            }
          },
          onChunk(items, received) {
            if (stopped()) return;
            deps.appendResults(id, items);
            tab.received = received;
          },
        });
        tab.meta = response?.meta ?? null;
        await Promise.allSettled(Object.entries(query)
          .filter(([, value]) => value)
          .map(([key, value]) => deps.saveHistory(key, value)));
      }, {
        onCleanupError(error: unknown) {
          tab.error ||= error instanceof Error ? error.message : 'Не удалось закрыть подключение';
        },
      });
    } catch (error) {
      if (operation.cancelled) tab.meta = { cancelled: true };
      else tab.error = error instanceof Error ? error.message : String(error);
    } finally {
      deps.releaseAccumulator(id);
      if (!current() && largeResults) await deps.clearDisk(id).catch(() => {});
      pending.delete(id);
      tab.loading = false;
    }
  }

  return { search, cancelSearch };
}
