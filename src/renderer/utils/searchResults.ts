import type { ParsedResult } from '../../shared/utils/ResultParser.ts';
import type { SearchField } from '../../shared/ipc/search';

type Metadata = Extract<ParsedResult, { type: 'object_data_base' }>;
export type GroupableResult<T> =
  | Exclude<ParsedResult, { type: 'object_data' | 'object_data_base' }>
  | (Pick<Metadata, 'type' | 'source' | 'name'> & Partial<Metadata>)
  | { type: 'object_data'; source: string; fields: [string, T][] };

export type SearchSource<T = string> = Pick<Metadata, 'source' | 'name'> & Partial<Metadata> & {
  data: [string, T][][];
};

export type SearchPreload = Record<string, { key: SearchField; value: string }>;
export interface Suggestion {
  fieldKey: SearchField;
  fieldValue: string;
  preload: SearchPreload;
}

export function groupSearchResults<T = string>(results: GroupableResult<T>[]) {
  const sources = new Map<string, SearchSource<T>>();
  for (const item of results) {
    if (item.type !== 'object_data' && item.type !== 'object_data_base') continue;
    const source = String(item.source || 'unknown');
    let group = sources.get(source);
    if (!group) {
      group = { source, name: source, info: '', data: [] };
      sources.set(source, group);
    }
    if (item.type === 'object_data_base') Object.assign(group, item, { source, data: group.data });
    else group.data.push(item.fields);
  }
  return [...sources.values()];
}

export const SEARCH_SUGGESTION_LIMIT = 24;

export function getSearchSuggestions(
  results: (ParsedResult | { type: 'object_add_search'; fields: { key: string; value: string }[] })[],
  selectedFields: Partial<Record<SearchField, { value: string }>>,
  searchableFields: ReadonlySet<SearchField>, limit = SEARCH_SUGGESTION_LIMIT,
) {
  const seen = new Set(
    Object.entries(selectedFields).map(
      ([key, field]) => key + ':' + String(field?.value || '').trim(),
    ),
  );
  const keys: ReadonlySet<string> = searchableFields;
  const isSearchable = (key: string): key is SearchField => keys.has(key);
  const suggestions: Suggestion[] = [];
  for (const item of results) {
    const fields: [string, string][] =
      item.type === 'object_data'
        ? item.fields
        : item.type === 'object_add_search'
          ? Object.values(item.fields || {}).map((field) => [field.key, field.value])
          : [];
    for (const [key, rawValue] of fields) {
      const value = String(rawValue ?? '').trim();
      const fingerprint = key + ':' + value;
      if (!isSearchable(key) || !value || seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      suggestions.push({ fieldKey: key, fieldValue: value, preload: { [key]: { key, value } } });
      if (suggestions.length >= limit) return suggestions;
    }
  }
  return suggestions;
}

export function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function buildResultNote(base: SearchSource, fieldLabel: (field: string) => string) {
  const records = base.data
    .map(
      (record) =>
        '<dl>' +
        record
          .map(
            ([key, value]) =>
              '<dt>' + escapeHtml(fieldLabel(key)) + '</dt><dd>' + escapeHtml(value) + '</dd>',
          )
          .join('') +
        '</dl>',
    )
    .join('<hr>');
  return (
    '<article><h2>' +
    escapeHtml(base.name) +
    '</h2><p>' +
    escapeHtml(base.info) +
    '</p>' +
    records +
    '</article>'
  );
}

export function groupExportRecords(results: ParsedResult[]) {
  return groupSearchResults(results).map((base) => ({
    ...base,
    records: base.data.map((fields) => ({ fields })),
  }));
}
export function groupExportFieldArrays(results: ParsedResult[]) {
  return groupSearchResults(results).map((base) => ({ ...base, records: base.data }));
}
