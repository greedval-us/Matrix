import { reportList, type ReportRow } from '../services/report/reportData.ts';
import type { FieldPair } from '../services/report/reportTypes';
import { nonEmptyResultFields } from '../../shared/utils/resultFields.ts';

type RecordGroup = { fields: FieldPair[]; sources: string[] };

function canonicalValue(value: unknown): unknown[] {
  if (value === null) return ['null'];
  if (Array.isArray(value)) return ['array', value.map(canonicalValue)];
  if (typeof value === 'object') {
    return [
      'object',
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, child]) => [key, canonicalValue(child)]),
    ];
  }
  if (typeof value === 'number' && Object.is(value, -0)) return ['number', '-0'];
  return [typeof value, String(value)];
}

/** Group only identical complete field bundles, preserving each record's relationships. */
export function groupReportRecords(
  records: readonly (ReportRow | null)[] | null = [],
): RecordGroup[] {
  const groups = new Map<string, { group: RecordGroup; sourceIds: Set<string> }>();

  for (const record of reportList(records)) {
    const rawFields: FieldPair[] = [];
    for (const pair of reportList(record?.fields)) {
      if (Array.isArray(pair) && typeof pair[0] === 'string') rawFields.push([pair[0], pair[1]]);
    }
    const fields: FieldPair[] = [];
    const pairIds = new Set<string>();

    for (const [key, value] of nonEmptyResultFields(rawFields)) {
      const pairId = JSON.stringify([canonicalValue(key), canonicalValue(value)]);
      if (pairIds.has(pairId)) continue;
      pairIds.add(pairId);
      fields.push([key, value]);
    }
    if (fields.length === 0) continue;

    const fingerprint = JSON.stringify([...pairIds].sort());
    let entry = groups.get(fingerprint);
    if (!entry) {
      entry = { group: { fields, sources: [] }, sourceIds: new Set() };
      groups.set(fingerprint, entry);
    }
    const { group, sourceIds } = entry;

    for (const rawSource of reportList(record?.sources)) {
      if (rawSource == null) continue;
      const source = String(rawSource);
      if (source.trim() === '' || sourceIds.has(source)) continue;
      sourceIds.add(source);
      group.sources.push(source);
    }
  }

  return [...groups.values()].map(({ group }) => group);
}
