import type { Attachment, RecordRow } from '../../../shared/ipc/records';
import type { ListRequest } from './recordsRepository';
import { normalizeControlFilters } from '../../../shared/constants/controlRecord.ts';
import {
  RECORDS_PAGE_SIZES, DEFAULT_RECORDS_PAGE_SIZE,
  RECORDS_QUERY_MAX_LENGTH, RECORDS_IDENTIFIER_MAX_LENGTH,
} from '../../../shared/constants/records.ts';

function identifier(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > RECORDS_IDENTIFIER_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(`Некорректный идентификатор ${label}`);
  }
  return value;
}

export function rowReference(payload: { rowId: unknown }) {
  return { rowId: identifier(payload?.rowId, 'строки') };
}

export function fileReference(payload: { rowId: unknown; fileId: unknown }) {
  return { ...rowReference(payload), fileId: identifier(payload?.fileId, 'файла') };
}

export function listRequest(payload: unknown = {}): ListRequest {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Некорректный запрос таблицы');
  const fields: Partial<Record<keyof ListRequest, unknown>> = payload;
  const { query = '', page = 1, pageSize = DEFAULT_RECORDS_PAGE_SIZE, sort = null } = fields;
  if (typeof query !== 'string' || query.length > RECORDS_QUERY_MAX_LENGTH) throw new Error('Некорректная строка поиска');
  if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1) throw new Error('Некорректная страница');
  const size = RECORDS_PAGE_SIZES.find(size => size === pageSize);
  if (size === undefined) throw new Error('Некорректное количество строк на странице');
  let sorting: ListRequest['sort'] = null;
  if (sort !== null) {
    if (!sort || typeof sort !== 'object' || !('key' in sort) || !('direction' in sort) || (sort.direction !== 'asc' && sort.direction !== 'desc')) throw new Error('Некорректная сортировка');
    sorting = { key: identifier(sort.key, 'столбца'), direction: sort.direction };
  }
  const filters = normalizeControlFilters(fields.filters);
  return { query, page, pageSize: size, sort: sorting, ...(Object.keys(filters).length ? { filters } : {}) };
}

export function fileMetadata(file: Attachment): Attachment {
  const metadata: Attachment = { id: identifier(file?.id, 'файла'), name: String(file?.name || 'Файл') };
  if (typeof file.size === 'number' && Number.isSafeInteger(file.size) && file.size >= 0) metadata.size = file.size;
  if (typeof file?.mimeType === 'string') metadata.mimeType = file.mimeType;
  return metadata;
}

export function recordMetadata(row: RecordRow) {
  if (!row?.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new Error('Сервер вернул некорректную запись');
  return { id: identifier(row.id, 'строки'), values: Object.fromEntries(Object.entries(row.values)), files: (row.files ?? []).map(fileMetadata) };
}
