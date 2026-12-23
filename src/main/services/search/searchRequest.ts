import type { SearchQuery } from '../../../shared/ipc/search';
import type { SearchRequest } from '../../../../.cache/proto/base_search/SearchRequest';
import { SEARCH_FIELD_IDS as SEARCH_FIELDS } from "../../../shared/constants/searchItems.ts";
import { SERVER_CONFIG_LIMITS } from "../../../shared/constants/serverConfig.ts";

export type SearchInput = Omit<SearchQuery, 'limit'> & { limit?: unknown };

function requestLimit(value: unknown, fallback: number) {
  if (value === undefined) return fallback;
  const { min, max } = SERVER_CONFIG_LIMITS.pageSize;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`Лимит поиска должен быть целым числом от ${min} до ${max}.`);
  }
  return value;
}

export { SEARCH_FIELDS };

export function createSearchRequest(payload: SearchInput, pageSize: number, supportsLargeResults: boolean): SearchRequest {
  const fields = Object.fromEntries(SEARCH_FIELDS.map(field => [field, String(payload?.[field] || "").trim()]));
  const limit = requestLimit(payload?.limit, pageSize);
  if (!Object.values(fields).some(Boolean)) throw new Error("Заполните хотя бы одно поле поиска");
  return { ...fields, limit, ...(supportsLargeResults ? { supports_large_results: true } : {}) };
}
