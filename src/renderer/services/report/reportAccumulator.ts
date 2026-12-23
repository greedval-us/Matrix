import type { SearchItem } from '../../../shared/ipc/search';
import type { Report, ReportSeed, ReportSearchItem } from './reportTypes';
import { createReportGraph } from './reportGraph.ts';
import { ReportIdentifiers } from './reportIdentifiers.ts';

type Source = Report['sources'][number];
type Row = Report['records'][number];
type Aggregate = Report['aggregates'][number];
type Query = Report['queries'][number];

const sourceKey = (value: string) => String(value || 'unknown');
const addUnique = (values: string[], value: string) => {
  if (!values.includes(value)) values.push(value);
};

export function createReportAccumulator(seed: ReportSeed, maxRecords: number) {
  const graph = createReportGraph(seed);
  const identifiers = new ReportIdentifiers(seed);
  const sources = new Map<string, Source>();
  const records = new Map<string, Row>();
  const aggregates = new Map<string, Aggregate>();
  let duplicates = 0;
  let aggregateDuplicates = 0;
  let recordLimitReached = false;

  function ensureSource(id: string) {
    let source = sources.get(id);
    if (!source) {
      source = { id, name: id, info: '' };
      sources.set(id, source);
    }
    return source;
  }

  function appendRecord(data: NonNullable<SearchItem['object_data']>, queryId: string) {
    const sourceId = String(data.source_name ?? '');
    const source = sourceKey(sourceId);
    ensureSource(source);
    const rawFields: [string, string][] = Object.entries(data.fields || {}).map(([key, value]) => [
      key,
      String(value ?? ''),
    ]);
    const technicalIds = rawFields
      .filter(([key]) => key.toLowerCase() === 'id')
      .map(([, value]) => value);
    const fields = rawFields.filter(([key]) => key.toLowerCase() !== 'id');
    const sorted = [...fields].sort(([left], [right]) =>
      left < right ? -1 : left > right ? 1 : 0,
    );
    // Rows containing only a technical id still retain their distinct source record identity.
    const fingerprint = JSON.stringify(fields.length ? sorted : [source, technicalIds]);
    let record = records.get(fingerprint);
    if (!record) {
      if (records.size >= maxRecords) {
        recordLimitReached = true;
        return;
      }
      record = {
        id: `record-${records.size + 1}`,
        fields,
        sources: [],
        queryIds: [],
        sourceRecordIds: [],
      };
      records.set(fingerprint, record);
    } else duplicates += 1;
    graph.addRecord(record, sourceId.trim() ? sourceId : null);
    addUnique(record.sources, source);
    addUnique(record.queryIds, queryId);
    for (const id of technicalIds) {
      if (!record.sourceRecordIds.some((item) => item.source === source && item.id === id)) {
        record.sourceRecordIds.push({ source, id });
      }
    }
    for (const [key, value] of fields) identifiers.discover(key, value, source);
  }

  function appendAggregate(data: NonNullable<SearchItem['object_grouped']>, queryId: string) {
    const key = String(data.key ?? '');
    const items = (data.item || []).map((item) => ({
      value: String(item.value ?? ''),
      count: item.count ?? 0,
    }));
    // Counts describe this server response, so they must never be added across queries.
    const fingerprint = JSON.stringify([
      key,
      items.map(({ value, count }) => JSON.stringify([value, count])).sort(),
    ]);
    let aggregate = aggregates.get(fingerprint);
    if (!aggregate) {
      // ObjectGrouped has no source field in the current proto. A neighbouring
      // DataBase message cannot establish ownership of a request-wide aggregate.
      aggregate = { id: `aggregate-${aggregates.size + 1}`, key, items, sources: [], queryIds: [] };
      aggregates.set(fingerprint, aggregate);
    } else aggregateDuplicates += 1;
    addUnique(aggregate.queryIds, queryId);
  }

  function append(item: ReportSearchItem, query: Query) {
    if (item.object_data) appendRecord(item.object_data, query.id);
    else if (item.object_grouped) appendAggregate(item.object_grouped, query.id);
    else if (item.object_data_base) {
      const { name_table, name, info, ...metadata } = item.object_data_base;
      const id = sourceKey(name_table);
      Object.assign(ensureSource(id), metadata, { id, name: name || id, info: info || '' });
      if (String(name_table ?? '').trim()) graph.setSourceName(id, name || id);
    } else if (item.object_add_search) {
      for (const field of item.object_add_search.item || []) {
        identifiers.discover(field.key, field.value);
      }
    } else if (item.meta) Object.assign(query.meta, item.meta);
  }

  return {
    append,
    get full() {
      return records.size >= maxRecords;
    },
    get overflowed() {
      return recordLimitReached;
    },
    get pending() {
      return identifiers.pending;
    },
    nextQuery: () => identifiers.next(),
    graph: graph.getSnapshot,
    stats: () => ({
      records: records.size,
      duplicates,
      aggregates: aggregates.size,
      aggregateDuplicates,
      sources: sources.size,
      identifiers: identifiers.size,
      pendingQueries: identifiers.pending,
    }),
    data: () => ({
      records: [...records.values()],
      aggregates: [...aggregates.values()],
      identifiers: identifiers.snapshot(),
      sources: [...sources.values()],
    }),
  };
}
