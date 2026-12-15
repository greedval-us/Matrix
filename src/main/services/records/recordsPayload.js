// @ts-check
import { normalizeControlFilters } from '../../../shared/constants/controlRecord.js';
import {
  RECORDS_PAGE_SIZES, DEFAULT_RECORDS_PAGE_SIZE,
  RECORDS_QUERY_MAX_LENGTH, RECORDS_IDENTIFIER_MAX_LENGTH,
} from '../../../shared/constants/records.js';

/** @param {unknown} value @param {string} label */
function identifier(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.length > RECORDS_IDENTIFIER_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`Некорректный идентификатор ${label}`);
  }
  return value;
}

/** @param {import('../../../shared/ipc/records').RowRef} payload */
export function rowReference(payload) {
  return { rowId: identifier(payload?.rowId, 'строки') };
}

/** @param {import('../../../shared/ipc/records').FileRef} payload */
export function fileReference(payload) {
  return { ...rowReference(payload), fileId: identifier(payload?.fileId, 'файла') };
}

/**
 * @param {import('../../../shared/ipc/records').ListQuery} [payload]
 * @returns {import('./recordsRepository').ListRequest}
 */
export function listRequest(payload = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Некорректный запрос таблицы');
  const { query = '', page = 1, pageSize = DEFAULT_RECORDS_PAGE_SIZE, sort = null } = payload;
  if (typeof query !== 'string' || query.length > RECORDS_QUERY_MAX_LENGTH) throw new Error('Некорректная строка поиска');
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('Некорректная страница');
  if (!RECORDS_PAGE_SIZES.includes(pageSize)) throw new Error('Некорректное количество строк на странице');
  let sorting = null;
  if (sort !== null) {
    if (!sort || typeof sort !== 'object' || !['asc', 'desc'].includes(sort.direction)) throw new Error('Некорректная сортировка');
    sorting = { key: identifier(sort.key, 'столбца'), direction: sort.direction };
  }
  const filters = normalizeControlFilters(payload.filters);
  return { query, page, pageSize, sort: sorting, ...(Object.keys(filters).length ? { filters } : {}) };
}

/**
 * @param {import('../../../shared/ipc/records').Attachment} file
 * @returns {import('../../../shared/ipc/records').Attachment}
 */
export function fileMetadata(file) {
  /** @type {import('../../../shared/ipc/records').Attachment} */
  const metadata = { id: identifier(file?.id, 'файла'), name: String(file?.name || 'Файл') };
  if (typeof file.size === 'number' && Number.isSafeInteger(file.size) && file.size >= 0) metadata.size = file.size;
  if (typeof file?.mimeType === 'string') metadata.mimeType = file.mimeType;
  return metadata;
}

/** @param {import('../../../shared/ipc/records').RecordRow} row */
export function recordMetadata(row) {
  if (!row?.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new Error('Сервер вернул некорректную запись');
  return { id: identifier(row.id, 'строки'), values: Object.fromEntries(Object.entries(row.values)), files: (row.files ?? []).map(fileMetadata) };
}
