import type { DiskSummary } from '../../../shared/ipc/search';
import type { ParsedResult } from '../../../shared/utils/ResultParser.ts';

export type SourceSummary = DiskSummary['sources'][number] & { info?: string };
export type SpoolSummary = Omit<DiskSummary, 'token' | 'sources'> & { sources: SourceSummary[] };
export type Rows = [string, string][][];

export interface SpoolOperations {
  append(entries: ParsedResult[]): void;
  summary(): SpoolSummary;
  columns(source: string): string[];
  read(source: string, start: number, limit: number): Rows;
}

export type Method = keyof SpoolOperations;
export type WorkerRequest = {
  [K in Method]: { id: number; method: K; args: Parameters<SpoolOperations[K]> }
}[Method];
export type WorkerResponse = { id: number; result?: unknown; error?: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCount(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isSummary(value: unknown): value is SpoolSummary {
  return isObject(value) && isCount(value.recordCount) &&
    Array.isArray(value.sources) && value.sources.every(source =>
      isObject(source) && typeof source.source === 'string' && typeof source.name === 'string' &&
      isCount(source.recordCount) && (source.info === undefined || typeof source.info === 'string')) &&
    isObject(value.fieldLabels) && Object.values(value.fieldLabels).every(label => typeof label === 'string') &&
    Array.isArray(value.suggestions) && value.suggestions.every(item =>
      isObject(item) && typeof item.key === 'string' && typeof item.value === 'string');
}

const checks: { [K in Method]: (value: unknown) => value is ReturnType<SpoolOperations[K]> } = {
  append: (value): value is void => value === undefined,
  columns: (value): value is string[] => Array.isArray(value) && value.every(key => typeof key === 'string'),
  summary: isSummary,
  read: (value): value is Rows => Array.isArray(value) && value.every(row =>
    Array.isArray(row) && row.every(field => Array.isArray(field) && field.length === 2 &&
      typeof field[0] === 'string' && typeof field[1] === 'string')),
};

export function decodeResult<K extends Method>(method: K, value: unknown): ReturnType<SpoolOperations[K]> {
  if (!checks[method](value)) throw new Error('Invalid search worker response for ' + method);
  return value;
}
