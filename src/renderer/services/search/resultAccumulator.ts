import type { ParsedResult } from '../../../shared/utils/ResultParser.ts';
import type { SearchItem } from '../../../shared/ipc/search';
import { ResultParser, createRecordFingerprint } from '../../../shared/utils/ResultParser.ts';

export type { ParsedResult };
const fingerprintOf = (item: Extract<ParsedResult, { type: 'object_data' }>) =>
  JSON.stringify([item.source, createRecordFingerprint(item.fields)]);

export function createResultAccumulator({
  deduplicate = true,
  existingResults = [],
}: { deduplicate?: boolean; existingResults?: ParsedResult[] } = {}) {
  const parser = new ResultParser();
  const fingerprints = new Set<string>();
  for (const item of existingResults) {
    if (item.type === 'object_data') fingerprints.add(fingerprintOf(item));
  }
  return {
    append(items: SearchItem[]) {
      if (!Array.isArray(items)) return [];
      const normalized = [];
      for (const raw of items) {
        const item = parser.parse(raw);
        if (deduplicate && item.type === 'object_data') {
          const fingerprint = fingerprintOf(item);
          if (fingerprints.has(fingerprint)) continue;
          fingerprints.add(fingerprint);
        }
        normalized.push(item);
      }
      return normalized;
    },
  };
}
