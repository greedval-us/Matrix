import type { SearchRequest } from '../../../.cache/proto/base_search/SearchRequest';
import type { SearchResult__Output } from '../../../.cache/proto/base_search/SearchResult';
import type { SearchMeta__Output } from '../../../.cache/proto/base_search/SearchMeta';
import type { IndexStatusResponse__Output } from '../../../.cache/proto/base_search/IndexStatusResponse';
import type { DataBaseDA__Output } from '../../../.cache/proto/database_all/DataBaseDA';
import type { SearchRequestDA } from '../../../.cache/proto/database_all/SearchRequestDA';
import type { IPC_CHANNELS as channels } from '../constants/ipcChannels.ts';
import type { SaveResult } from './files';

// Report and batch sessions use string IDs. Only numeric tabs own disk results.
export type TabId = string | number;
export type IndexStatus = IndexStatusResponse__Output;
export type SearchQuery = Omit<SearchRequest, 'supports_large_results'>;
export type SearchField = Exclude<keyof SearchQuery, 'limit'>;
export type CatalogRow = DataBaseDA__Output;
export type SearchItem = SearchResult__Output;
export type SearchMeta = Partial<SearchMeta__Output> & { cancelled?: boolean };
export type SearchResponse = { streamed: true; meta: SearchMeta } | (SearchMeta & { streamed?: false });

export interface PublicConfig {
  endpoint: string;
  hasBundledCertificate: boolean;
  pageSize: number;
  connectionTimeoutMs: number;
  hasApiKey: boolean;
}

export interface ConnectionDraft {
  endpoint?: string;
  tlsServerName?: string;
  apiKey?: string;
  clearApiKey?: boolean;
}

export interface DiskSummary {
  token: string;
  recordCount: number;
  sources: { source: string; name: string; recordCount: number }[];
  fieldLabels: Record<string, string>;
  suggestions: { key: string; value: string }[];
}

export type SearchProgress = { tabId: TabId; received: number } & (
  | { type: 'started'; largeResults?: DiskSummary }
  | { type: 'chunk'; items: SearchItem[] }
  | { type: 'progress'; largeResults: DiskSummary }
  | { type: 'completed' | 'cancelled'; meta: SearchMeta; largeResults?: DiskSummary }
);

export interface SearchRequests {
  [channels.search.createClient](id: TabId): IndexStatus;
  [channels.search.destroyClient](id: TabId): true;
  [channels.search.run](id: TabId, query: SearchQuery, largeResults?: boolean): SearchResponse;
  [channels.search.readResults](id: number, token: string, source: string, start: number, limit: number): [string, string][][];
  [channels.search.clearResults](id: number): void;
  [channels.search.exportResults](id: number, token: string, format: 'csv' | 'txt'): SaveResult;
  [channels.search.listDatabases](query?: SearchRequestDA): DataBaseDA__Output[];
  [channels.search.getConfig](): PublicConfig;
  [channels.search.setConfig](draft: ConnectionDraft): PublicConfig;
  [channels.search.testConnection](draft: ConnectionDraft): IndexStatus;
  [channels.search.getIndexStatus](): IndexStatus;
}
