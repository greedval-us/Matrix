// @ts-check
/** @typedef {import('../../../../.cache/proto/matrix/records/v1/File').File__Output} WireFile */
/** @typedef {import('../../../../.cache/proto/matrix/records/v1/Record').Record__Output} WireRecord */
/** @typedef {import('../../../../.cache/proto/matrix/records/v1/RecordPage').RecordPage__Output} WirePage */
/** @typedef {import('../../../../.cache/proto/matrix/records/v1/Capabilities').Capabilities__Output} WireCapabilities */
import { RECORDS_IDENTIFIER_MAX_LENGTH } from '../../../shared/constants/records.js';
import { normalizeRecordsCapabilities } from '../../../shared/recordsCapabilities.js';
import { RecordsError } from './recordsErrors.js';
import { RECORDS_TRANSFER_LIMITS } from './recordsTransferPolicy.js';

export const RECORDS_SERVER_UNAVAILABLE_MESSAGE = 'Раздел «Контроль» недоступен. Проверьте подключение и поддержку этого раздела сервером.';

/** @param {unknown} value */
export function identifier(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > RECORDS_IDENTIFIER_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new RecordsError('Сервер вернул некорректный идентификатор записи или файла.');
  }
  return value;
}

/** @param {unknown} value */
export function safeInteger(value) {
  if (!(typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value))) throw new RecordsError('Сервер вернул некорректное число в ответе.');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new RecordsError('Сервер вернул некорректное число в ответе.');
  return number;
}

/** @param {WireFile} file */
export function fileMetadata(file) {
  if (!file || typeof file.name !== 'string' || !file.name.trim() || /[\u0000-\u001f\u007f]/.test(file.name)) throw new RecordsError('Сервер вернул некорректные метаданные файла.');
  const size = safeInteger(file.size);
  if (size > RECORDS_TRANSFER_LIMITS.maxFileBytes) throw new RecordsError('Сервер вернул недопустимый размер файла.');
  return { id: identifier(file.id), name: file.name, size, mimeType: typeof file.mime_type === 'string' ? file.mime_type : '' };
}

/** @param {WireFile[]} files */
export function filesMetadata(files) {
  if (!Array.isArray(files)) throw new RecordsError('Сервер вернул некорректный ответ о файлах.');
  const result = files.map(fileMetadata);
  if (new Set(result.map(file => file.id)).size !== result.length) throw new RecordsError('Сервер вернул повторяющиеся идентификаторы файлов.');
  return result;
}

/** @param {WireRecord} row */
export function recordMetadata(row) {
  if (!row?.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new RecordsError('Сервер вернул некорректную запись.');
  return { id: identifier(row.id), values: { ...row.values }, files: filesMetadata(row.files ?? []) };
}

/** @param {import('../../../shared/ipc/records').FileRef} payload */
export function fileReference({ rowId, fileId }) {
  return { row_id: identifier(rowId), file_id: identifier(fileId) };
}

/** @param {WireCapabilities} [value] */
export function capabilitiesMetadata(value) {
  return normalizeRecordsCapabilities({
    ...value,
    columnFilters: value?.column_filters === true,
    message: value?.available === true ? '' : RECORDS_SERVER_UNAVAILABLE_MESSAGE,
  });
}

/** @param {WirePage} result @returns {import('../../../shared/ipc/records').Page} */
export function listMetadata(result) {
  if (!Array.isArray(result?.columns) || !Array.isArray(result?.rows)) throw new RecordsError('Сервер вернул некорректный ответ таблицы.');
  return { columns: result.columns.map(column => ({ key: identifier(column.key), label: column.label, type: column.type, sortable: column.sortable === true })),
    rows: result.rows.map(row => {
      const record = recordMetadata(row);
      const count = safeInteger(row.file_count ?? 0);
      return count && !record.files.length ? { ...record, fileCount: count } : record;
    }), total: safeInteger(result.total) };
}
