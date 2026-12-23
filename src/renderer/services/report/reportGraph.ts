import { reportIdentifierKey } from '../../../shared/utils/reportIdentifiers.ts';
import { getReportSearchValues } from '../../utils/reportSearchSummary.ts';

import type { Report, ReportGraph, ReportSeed } from './reportTypes';

type Edge = ReportGraph['edges'][number];
type PendingEdge = Pick<Edge, 'from' | 'to'> & { sources: Set<string>; snapshot: Edge | undefined };
type Row = Report['records'][number];

const MAX_PAIRWISE_RECORD_VALUES = 24;
const MAX_PAIRWISE_GRAPH_ASSOCIATIONS = 50_000;

export function createReportGraph(seedQuery: ReportSeed) {
  const nodes = new Map<string, ReportGraph['nodes'][number]>();
  const edges = new Map<string, PendingEdge>();
  const sourceNames = new Map<string, string>();
  const usedSources = new Set<string>();
  const recordValues = new WeakMap<Row, { ids: number[]; sources: Set<string> }>();
  let associationCount = 0;
  let compact = false;
  let snapshot: ReportGraph | undefined;

  function addNode(field: string, value: string, seed = false) {
    const key = reportIdentifierKey(field, value);
    const existing = nodes.get(key);
    if (existing) return existing.id;
    const id = nodes.size + 1;
    nodes.set(key, { id, field, value, seed });
    snapshot = undefined;
    return id;
  }

  function addEdge(from: number, to: number, sourceId: string) {
    const key = JSON.stringify([from, to]);
    let edge = edges.get(key);
    if (!edge) {
      edge = { from, to, sources: new Set(), snapshot: undefined };
      edges.set(key, edge);
    }
    if (edge.sources.has(sourceId)) return;
    edge.sources.add(sourceId);
    edge.snapshot = undefined;
    associationCount += 1;
    usedSources.add(sourceId);
    snapshot = undefined;
  }

  for (const [field, value] of Object.entries(seedQuery)) addNode(field, value, true);

  return {
    addRecord(record: Row, sourceId: string | null) {
      let entry = recordValues.get(record);
      if (!entry) {
        const nodeIds = new Set<number>();
        for (const [key, rawValue] of record.fields) {
          for (const { field, value } of getReportSearchValues(key, rawValue)) nodeIds.add(addNode(field, value));
        }
        entry = { ids: [...nodeIds].sort((left, right) => left - right), sources: new Set() };
        recordValues.set(record, entry);
      }
      const { ids, sources } = entry;
      const first = ids[0];
      if (!sourceId || first === undefined || sources.has(sourceId)) return;
      sources.add(sourceId);

      // A single searchable value still has a known database when the row supplies one.
      if (ids.length === 1) {
        addEdge(first, first, sourceId);
        return;
      }
      // Keep every value and its source without expanding large lists into a quadratic number of edges.
      const pairCount = ids.length * (ids.length - 1) / 2;
      if (ids.length > MAX_PAIRWISE_RECORD_VALUES || associationCount + pairCount > MAX_PAIRWISE_GRAPH_ASSOCIATIONS) {
        if (!compact) snapshot = undefined;
        compact = true;
        for (const id of ids.slice(1)) addEdge(first, id, sourceId);
        return;
      }
      for (const [index, left] of ids.entries()) {
        for (const right of ids.slice(index + 1)) addEdge(left, right, sourceId);
      }
    },
    setSourceName(id: string, name: string) {
      if (sourceNames.get(id) === name) return;
      sourceNames.set(id, name);
      if (usedSources.has(id)) snapshot = undefined;
    },
    getSnapshot() {
      snapshot ??= {
        nodes: [...nodes.values()],
        edges: Array.from(edges.values(), (edge) => edge.snapshot ??= {
          from: edge.from, to: edge.to, sourceIds: [...edge.sources],
        }),
        sources: [...usedSources].map((id) => ({ id, name: sourceNames.get(id) || id })),
        compact,
      };
      return snapshot;
    },
  };
}
