import { ResultParser, createRecordFingerprint } from '../../../shared/utils/ResultParser.js';
const fingerprintOf = item => JSON.stringify([item.source, createRecordFingerprint(item.fields)]);

export function createResultAccumulator({ deduplicate = true, existingResults = [] } = {}) {
  const parser = new ResultParser();
  const fingerprints = new Set();
  for (const item of existingResults) {
    if (item.type === 'object_data') fingerprints.add(fingerprintOf(item));
  }
  return {
    append(items) {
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
