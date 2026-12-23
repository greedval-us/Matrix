import type { File__Output as WireFile } from '../../../../.cache/proto/matrix/records/v1/File';
import type { Record__Output as WireRecord } from '../../../../.cache/proto/matrix/records/v1/Record';
import type { RecordPage__Output as WirePage } from '../../../../.cache/proto/matrix/records/v1/RecordPage';
import type { Capabilities__Output as WireCapabilities } from '../../../../.cache/proto/matrix/records/v1/Capabilities';
import type { FileRef, Page } from '../../../shared/ipc/records';
import { RECORDS_IDENTIFIER_MAX_LENGTH } from '../../../shared/constants/records.ts';
import { normalizeRecordsCapabilities } from '../../../shared/recordsCapabilities.ts';
import { RecordsError } from './recordsErrors.ts';
import { RECORDS_TRANSFER_LIMITS } from './recordsTransferPolicy.ts';

export const RECORDS_SERVER_UNAVAILABLE_MESSAGE = 'Раздел «Контроль» недоступен. Проверьте подключение и поддержку этого раздела сервером.';

export function identifier(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.length > RECORDS_IDENTIFIER_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new RecordsError('Сервер вернул некорректный идентификатор записи или файла.');
  }
  return value;
}

export function safeInteger(value: unknown) {
  if (!(typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value))) throw new RecordsError('Сервер вернул некорректное число в ответе.');
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new RecordsError('Сервер вернул некорректное число в ответе.');
  return number;
}

export function fileMetadata(file: WireFile) {
  if (!file || typeof file.name !== 'string' || !file.name.trim() || /[\u0000-\u001f\u007f]/.test(file.name)) throw new RecordsError('Сервер вернул некорректные метаданные файла.');
  const size = safeInteger(file.size);
  if (size > RECORDS_TRANSFER_LIMITS.maxFileBytes) throw new RecordsError('Сервер вернул недопустимый размер файла.');
  return { id: identifier(file.id), name: file.name, size, mimeType: typeof file.mime_type === 'string' ? file.mime_type : '' };
}

export function filesMetadata(files: WireFile[]) {
  if (!Array.isArray(files)) throw new RecordsError('Сервер вернул некорректный ответ о файлах.');
  const result = files.map(fileMetadata);
  if (new Set(result.map(file => file.id)).size !== result.length) throw new RecordsError('Сервер вернул повторяющиеся идентификаторы файлов.');
  return result;
}

export function recordMetadata(row: WireRecord) {
  if (!row?.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new RecordsError('Сервер вернул некорректную запись.');
  return { id: identifier(row.id), values: { ...row.values }, files: filesMetadata(row.files ?? []) };
}

export function fileReference({ rowId, fileId }: FileRef) {
  return { row_id: identifier(rowId), file_id: identifier(fileId) };
}

export function capabilitiesMetadata(value?: WireCapabilities) {
  return normalizeRecordsCapabilities({
    ...value,
    columnFilters: value?.column_filters === true,
    message: value?.available === true ? '' : RECORDS_SERVER_UNAVAILABLE_MESSAGE,
  });
}

export function listMetadata(result: WirePage): Page {
  if (!Array.isArray(result?.columns) || !Array.isArray(result?.rows)) throw new RecordsError('Сервер вернул некорректный ответ таблицы.');
  return { columns: result.columns.map(column => ({ key: identifier(column.key), label: column.label, type: column.type, sortable: column.sortable === true })),
    rows: result.rows.map(row => {
      const record = recordMetadata(row);
      const count = safeInteger(row.file_count ?? 0);
      return count && !record.files.length ? { ...record, fileCount: count } : record;
    }), total: safeInteger(result.total) };
}
