// @ts-check
import { ResultParser, createRecordFingerprint } from '../../../shared/utils/ResultParser.js';
/** @typedef {import('../../../shared/utils/ResultParser.js').ParsedResult} ParsedResult */
/** @param {Extract<ParsedResult, {type:'object_data'}>} item */
const fingerprintOf = item => JSON.stringify([item.source, createRecordFingerprint(item.fields)]);

/** @param {{deduplicate?: boolean, existingResults?: ParsedResult[]}} [options] */
export function createResultAccumulator({ deduplicate = true, existingResults = [] } = {}) {
  const parser = new ResultParser();
  const fingerprints = new Set();
  for (const item of existingResults) {
    if (item.type === 'object_data') fingerprints.add(fingerprintOf(item));
  }
  return {
    /** @param {import('../../../shared/ipc/search').SearchItem[]} items */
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
