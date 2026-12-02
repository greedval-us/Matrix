import { reportIdentifierKey } from '../../../shared/utils/reportIdentifiers.js';
import { getReportSearchValues } from '../../utils/reportSearchSummary.js';

const MAX_PAIRWISE_RECORD_VALUES = 24;
const MAX_PAIRWISE_GRAPH_ASSOCIATIONS = 50_000;

export function createReportGraph(seedQuery) {
  const nodes = new Map();
  const edges = new Map();
  const sourceNames = new Map();
  const usedSources = new Set();
  const recordValues = new WeakMap();
  let associationCount = 0;
  let compact = false;
  let snapshot;

  function addNode(field, value, seed = false) {
    const key = reportIdentifierKey(field, value);
    if (!nodes.has(key)) {
      nodes.set(key, { id: nodes.size + 1, field, value, seed });
      snapshot = undefined;
    }
    return nodes.get(key).id;
  }

  function addEdge(from, to, sourceId) {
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
    addRecord(record, sourceId) {
      let entry = recordValues.get(record);
      if (!entry) {
        const nodeIds = new Set();
        for (const [key, rawValue] of record.fields) {
          for (const { field, value } of getReportSearchValues(key, rawValue)) nodeIds.add(addNode(field, value));
        }
        entry = { ids: [...nodeIds].sort((left, right) => left - right), sources: new Set() };
        recordValues.set(record, entry);
      }
      const { ids, sources } = entry;
      if (!sourceId || !ids.length || sources.has(sourceId)) return;
      sources.add(sourceId);

      // A single searchable value still has a known database when the row supplies one.
      if (ids.length === 1) {
        addEdge(ids[0], ids[0], sourceId);
        return;
      }
      // Keep every value and its source without expanding large lists into a quadratic number of edges.
      const pairCount = ids.length * (ids.length - 1) / 2;
      if (ids.length > MAX_PAIRWISE_RECORD_VALUES || associationCount + pairCount > MAX_PAIRWISE_GRAPH_ASSOCIATIONS) {
        if (!compact) snapshot = undefined;
        compact = true;
        for (const id of ids.slice(1)) addEdge(ids[0], id, sourceId);
        return;
      }
      for (let left = 0; left < ids.length - 1; left++) {
        for (let right = left + 1; right < ids.length; right++) addEdge(ids[left], ids[right], sourceId);
      }
    },
    setSourceName(id, name) {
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
