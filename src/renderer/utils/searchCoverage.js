// @ts-check
/** @param {unknown} value */
function count(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

/** @param {Partial<import('../../../.cache/proto/base_search/SearchMeta.ts').SearchMeta__Output> | null | undefined} meta */
export function getSearchCoverage(meta) {
  const total = count(meta?.total_hits);
  const returned = count(meta?.returned_hits);
  const indexed = count(meta?.indexed_shards);
  const shards = count(meta?.total_shards);
  let hitStatus = 'complete';
  if (total === null || returned === null) hitStatus = 'unknown';
  else if (returned < total) hitStatus = 'limited';
  else if (returned > total) hitStatus = 'inconsistent';

  return {
    hitStatus, returned, total, indexed, shards,
    incompleteIndex: indexed !== null && shards !== null && indexed < shards,
    reportedPartial: meta?.partial === true,
  };
}

/** @param {ReturnType<typeof getSearchCoverage>} coverage */
export function describeSearchCoverage(coverage) {
  const messages = [];
  if (coverage.hitStatus === 'limited') messages.push(`Получено ${coverage.returned} из ${coverage.total} записей.`);
  if (coverage.hitStatus === 'inconsistent') messages.push('Счётчики результатов на сервере расходятся.');
  if (coverage.hitStatus === 'unknown') messages.push('Сервер не подтвердил полноту выдачи.');
  if (coverage.incompleteIndex) messages.push(`Учтено частей индекса: ${coverage.indexed} из ${coverage.shards}.`);
  else if (coverage.reportedPartial) messages.push('По данным сервера выдача частичная.');
  return messages.join(' ');
}
