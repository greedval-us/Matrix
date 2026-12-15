// @ts-check
import { SEARCH_FIELD_IDS, getSearchField } from '../../shared/constants/searchItems.js';
import { Field } from './Field.js';
/** @typedef {import('../../shared/ipc/search').SearchField} SearchField */
/** @param {SearchField} type */
export function createSearchField(type) {
  const definition = getSearchField(type);
  if (!definition) return null;
  const field = new Field(type, '', definition.pattern);
  field.placeholder = definition.placeholder;
  return field;
}
/**
 * @param {Partial<Record<SearchField, Field>>} [selectedFields]
 * @returns {Partial<Record<SearchField, string>>}
 */
export function buildSearchQuery(selectedFields = {}) {
  return Object.fromEntries(SEARCH_FIELD_IDS.map((type) => [type, selectedFields[type]?.value ?? '']));
}
/** @param {object} query */
export const hasSearchValues = (query) => Object.values(query).some((value) => String(value).trim());
/** @param {object} query */
export const getQueryTitle = (query) => Object.values(query).filter(Boolean).join(', ');
// Preserve whitespace and duplicate rows: each nonempty row is a separate request.
/** @param {string} value */
export function parseBatchQueries(value) {
  return String(value ?? '').split(/\r?\n/).filter((line) => line.trim());
}
export const MAX_EXPORT_FILENAME_LENGTH = 120;
/** @param {string} value @param {string} fallback */
export function safeFileName(value, fallback) {
  const name = String(value || '').replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').replace(/[. ]+$/g, '').slice(0, MAX_EXPORT_FILENAME_LENGTH);
  return name || fallback;
}
