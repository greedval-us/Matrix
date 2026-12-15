// @ts-check
import { SEARCH_FIELD_IDS as SEARCH_FIELDS } from "../../../shared/constants/searchItems.js";
import { SERVER_CONFIG_LIMITS } from "../../../shared/constants/serverConfig.js";

/** @param {number | undefined} value @param {number} fallback */
function requestLimit(value, fallback) {
  if (value === undefined) return fallback;
  const { min, max } = SERVER_CONFIG_LIMITS.pageSize;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Лимит поиска должен быть целым числом от ${min} до ${max}.`);
  }
  return value;
}

export { SEARCH_FIELDS };

/**
 * @param {import('../../../shared/ipc/search').SearchQuery} payload
 * @param {number} pageSize
 * @param {boolean} supportsLargeResults
 * @returns {import('../../../../.cache/proto/base_search/SearchRequest').SearchRequest}
 */
export function createSearchRequest(payload, pageSize, supportsLargeResults) {
  const fields = Object.fromEntries(SEARCH_FIELDS.map(field => [field, String(payload?.[field] || "").trim()]));
  const limit = requestLimit(payload?.limit, pageSize);
  if (!Object.values(fields).some(Boolean)) throw new Error("Заполните хотя бы одно поле поиска");
  return { ...fields, limit, ...(supportsLargeResults ? { supports_large_results: true } : {}) };
}
