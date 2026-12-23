import type { SearchItem, SearchMeta, SearchQuery } from '../../../shared/ipc/search';

export type ReportSeed = Omit<SearchQuery, 'limit'>;
export type FieldPair = [key: string, value: unknown];

// Source details can arrive incrementally, after the rows they describe.
type SourceDetails = NonNullable<SearchItem['object_data_base']>;
export type ReportSearchItem = Omit<SearchItem, 'object_data_base'> & {
  object_data_base?: (Pick<SourceDetails, 'name_table'> & Partial<SourceDetails>) | null;
};

export interface ReportGraph {
  nodes: { id: number; field: string; value: string; seed: boolean }[];
  edges: { from: number; to: number; sourceIds: string[] }[];
  sources: { id: string; name: string }[];
  compact: boolean;
}

interface Query {
  id: string;
  query: ReportSeed;
  status: 'running' | 'cancelled' | 'completed' | 'failed' | 'partial';
  meta: SearchMeta;
  error?: string;
}

interface Stats {
  queries: number;
  records: number;
  duplicates: number;
  aggregates: number;
  aggregateDuplicates: number;
  identifiers: number;
  sources: number;
  pendingQueries: number;
}

export interface ReportProgress {
  type: 'started' | 'query-started' | 'query-progress' | 'query-completed' | 'finished';
  query?: Query;
  graph: ReportGraph;
  stats: Stats;
  warnings: string[];
}

interface Sourced {
  id: string;
  sources: string[];
  queryIds: string[];
}

export interface Report {
  seedQuery: ReportSeed;
  createdAt: string;
  complete: boolean;
  cancelled: boolean;
  warnings: string[];
  queries: Query[];
  sources: { id: string; name: string; info: string }[];
  records: (Sourced & { fields: FieldPair[]; sourceRecordIds: { source: string; id: string }[] })[];
  aggregates: (Sourced & { key: string; items: { value: string; count: number | string }[] })[];
  identifiers: { field: string; value: string; sources: string[] }[];
  graph: ReportGraph;
  stats: Stats;
}

export interface CollectionOptions {
  seedQuery: ReportSeed;
  onProgress?: (progress: ReportProgress) => void;
  limits?: { maxQueries?: number; maxRecords?: number };
}

export interface ReportCollector {
  collect(options: CollectionOptions): Promise<Report>;
  cancel(): void;
}
