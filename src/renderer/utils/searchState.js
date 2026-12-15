// @ts-check
import { shallowReactive } from 'vue';

/** @typedef {import('../../shared/ipc/search').SearchField} SearchField */
/** @typedef {import('../services/search/searchTabWorkflow').SearchTab} SearchTab */
/** @typedef {import('../../shared/utils/ResultParser.js').ParsedResult} ParsedResult */

/** @returns {Omit<SearchTab, 'loading'> & { results: ParsedResult[] }} */
export function createSearchResultState() {
  return { results: shallowReactive([]), largeResults: null, error: '', meta: null, received: 0, hasSearched: false };
}
/**
 * @returns {ReturnType<typeof createSearchResultState> & {
 *   selectedFields: Partial<Record<SearchField, import('./Field.js').Field>>,
 *   collapsedFields: Partial<Record<SearchField, boolean>>,
 *   loading: boolean, searchValue: string
 * }}
 */
export function createSearchState(searchValue = '') {
  return { selectedFields: {}, collapsedFields: {}, ...createSearchResultState(), loading: false, searchValue };
}
