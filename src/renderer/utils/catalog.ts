import type { CatalogRow } from '../../shared/ipc/search';
import { SOURCE_AVAILABLE_TRUST } from '../constants/resultPresentation.ts';

export const ALL_SOURCE_TYPES = 'Все';
export const UNKNOWN_SOURCE_TYPE = 'Неизвестно';
export const SORT_ASCENDING = 'asc';
export const SORT_DESCENDING = 'desc';
export const CATALOG_PAGE_SIZE = 50;
export const CATALOG_COLUMNS = Object.freeze([
  { key: 'name', label: 'Источник' },
  { key: 'info', label: 'Описание' },
  { key: 'relevance_date', label: 'Актуальность' },
  { key: 'type', label: 'Тип' },
  { key: 'count', label: 'Записей' },
  { key: 'trust', label: 'Достоверность' },
] as const);
export const getCatalogCount = (value: string) => parseInt(value) || 0;
export function getCatalogTypes(rows: CatalogRow[]) {
  return [
    ALL_SOURCE_TYPES,
    ...Array.from(new Set(rows.map((row) => row.type || UNKNOWN_SOURCE_TYPE))).sort(),
  ];
}
export function selectCatalogRows(
  rows: CatalogRow[],
  {
    selectedType,
    verifiedOnly,
    query = '',
    sortKey,
    sortDirection,
  }: {
    selectedType: string;
    verifiedOnly?: boolean;
    query?: string;
    sortKey: (typeof CATALOG_COLUMNS)[number]['key'] | null;
    sortDirection: 'asc' | 'desc';
  },
) {
  const term = query.trim().toLowerCase();
  const selected = rows.filter(row => {
    if (verifiedOnly && row.trust !== SOURCE_AVAILABLE_TRUST) return false;
    if (selectedType !== ALL_SOURCE_TYPES && (row.type || UNKNOWN_SOURCE_TYPE) !== selectedType) return false;
    return !term || row.name?.toLowerCase().includes(term) || row.info?.toLowerCase().includes(term);
  });
  if (!sortKey) return selected;
  const direction = sortDirection === SORT_ASCENDING ? 1 : -1;
  return selected.sort(
    (left, right) =>
      direction *
      (sortKey === 'count'
        ? getCatalogCount(left.count) - getCatalogCount(right.count)
        : String(left[sortKey] ?? '').localeCompare(String(right[sortKey] ?? ''))),
  );
}
export const sumCatalogCounts = (rows: CatalogRow[]) =>
  rows.reduce((sum, row) => sum + getCatalogCount(row.count), 0);
