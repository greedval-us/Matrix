import type { Attachment as WireAttachment, FileRef, RowRef } from '../../shared/ipc/records';
import type { RecordUpdate } from '../../shared/recordUpdate.ts';
import type { Attachment, Column, PageRequest, RecordsGateway, RecordsPage, Row } from './records/recordsTypes';
import { getRecordsApi } from '../infrastructure/desktopApi.ts';
import { RECORDS_IDENTIFIER_MAX_LENGTH } from '../../shared/constants/records.ts';
import { normalizeControlValues } from '../../shared/constants/controlRecord.ts';
import { normalizeRecordsCapabilities } from '../../shared/recordsCapabilities.ts';
import { normalizeRecordUpdate } from '../../shared/recordUpdate.ts';

// Older bridges may omit fields or return numeric identifiers. Only normalized rows reach the UI.
type AttachmentInput = WireAttachment | Attachment;
type RowInput = { id?: unknown; values: Record<string, unknown>; files?: AttachmentInput[]; fileCount?: number };
type PageInput = { total: number; rows: RowInput[]; columns?: Partial<Column>[] };
type Api = ReturnType<typeof getRecordsApi>;
type Response<K extends keyof Api, T> = (...args: Parameters<Api[K]>) => Promise<T>;
export interface RecordsBridge extends Pick<Api, 'readPage' | 'listFiles'> {
  getCapabilities(): Promise<unknown>;
  list: Response<'list', PageInput>;
  createRecord: Response<'createRecord', RowInput>;
  updateRecord: Response<'updateRecord', RowInput>;
  deleteRecord: Response<'deleteRecord', { deleted: boolean }>;
  removeFile: Response<'removeFile', { removed: boolean }>;
  downloadFile: Response<'downloadFile', { cancelled: boolean; saved?: boolean }>;
  uploadFiles: Response<'uploadFiles', { cancelled: boolean; files?: AttachmentInput[] }>;
}

function identifier(value: unknown, label: string) {
  const id = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof id !== 'string' || !id.trim() || id.length > RECORDS_IDENTIFIER_MAX_LENGTH || /[\u0000-\u001f\u007f]/.test(id)) {
    throw new Error(`Некорректный идентификатор ${label}.`);
  }
  return id;
}

function unique<T>(items: T[], key: keyof T, label: string) {
  if (new Set(items.map(item => item[key])).size !== items.length) throw new Error(`Повторяющиеся ${label} в ответе сервера.`);
  return items;
}

export function normalizeAttachments(files: AttachmentInput[] | undefined): Attachment[] {
  if (!Array.isArray(files)) throw new Error('Некорректный список файлов в ответе сервера.');
  return unique(files.map(file => {
    if (!file || typeof file.name !== 'string' || !file.name.trim()) throw new Error('В ответе сервера отсутствует имя файла.');
    return { id: identifier(file.id, 'файла'), name: file.name,
      size: typeof file.size === 'number' && Number.isFinite(file.size) && file.size >= 0 ? file.size : null,
      mimeType: typeof file.mimeType === 'string' ? file.mimeType : '' };
  }), 'id', 'идентификаторы файлов');
}

export function normalizeRecordsPage(result: PageInput | null,
  { pageSize }: { pageSize: number }): RecordsPage {
  if (!result || !Array.isArray(result.rows) || !Number.isSafeInteger(result.total) || result.total < 0) {
    throw new Error('Сервер вернул некорректную страницу записей.');
  }
  if (result.rows.length > pageSize || result.rows.length > result.total) throw new Error('Некорректное количество записей в ответе сервера.');
  const rows = unique(result.rows.map(row => {
    if (!row?.values || typeof row.values !== 'object' || Array.isArray(row.values)) throw new Error('В записи отсутствуют значения столбцов.');
    const files = normalizeAttachments(row.files ?? []);
    const count = row.fileCount ?? 0;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Некорректное количество файлов записи.');
    return { id: identifier(row.id, 'строки'), values: Object.fromEntries(Object.entries(row.values)),
      files, ...(count && !files.length ? { fileCount: count } : {}) };
  }), 'id', 'идентификаторы строк');
  const schema: Partial<Column>[] = result.columns ?? [...new Set(rows.flatMap(row => Object.keys(row.values)))].map(key => ({ key }));
  if (!Array.isArray(schema)) throw new Error('Некорректное описание столбцов.');
  const columns = unique(schema.map(column => ({ key: identifier(column?.key, 'столбца'),
    label: typeof column.label === 'string' && column.label.trim() ? column.label : String(column.key),
    type: typeof column.type === 'string' ? column.type : 'text', sortable: column.sortable !== false,
  })), 'key', 'ключи столбцов');
  return { rows, columns, total: result.total };
}

function normalizeMutationRow(row: RowInput): Row {
  const [saved] = normalizeRecordsPage({ rows: [row], total: 1 }, { pageSize: 1 }).rows;
  if (!saved) throw new Error('Сервер не вернул сохранённую запись.');
  return saved;
}

// The main-process repository maps these client DTOs to protobuf.
export class RecordsService implements RecordsGateway {
  private readonly getApi: () => RecordsBridge;

  constructor({ getApi = getRecordsApi }: { getApi?: () => RecordsBridge } = {}) { this.getApi = getApi; }

  async getCapabilities() {
    return normalizeRecordsCapabilities(await this.getApi().getCapabilities());
  }

  async list(request: PageRequest) { return normalizeRecordsPage(await this.getApi().list(request), request); }

  async readPage(request: PageRequest) {
    const result = await this.getApi().readPage(request);
    const capabilities = normalizeRecordsCapabilities(result.capabilities);
    if ('error' in result) return { capabilities, error: result.error };
    if (!capabilities.list) return { capabilities };
    return { capabilities, page: normalizeRecordsPage(result.page, request) };
  }

  async listFiles({ rowId }: RowRef) {
    return normalizeAttachments(await this.getApi().listFiles({ rowId: identifier(rowId, 'строки') }));
  }

  async createRecord({ values }: Pick<RecordUpdate, 'values'>) {
    return normalizeMutationRow(await this.getApi().createRecord({ values: normalizeControlValues(values, { create: true }) }));
  }

  async updateRecord({ rowId, ...changes }: RecordUpdate) {
    const request = normalizeRecordUpdate({ rowId: identifier(rowId, 'строки'), ...changes });
    return normalizeMutationRow(await this.getApi().updateRecord(request));
  }

  async deleteRecord({ rowId }: RowRef): ReturnType<Api['deleteRecord']> {
    const result = await this.getApi().deleteRecord({ rowId: identifier(rowId, 'строки') });
    if (result?.deleted !== true) throw new Error('Сервер не подтвердил удаление записи.');
    return { deleted: true };
  }

  async uploadFiles(request: RowRef) {
    const result = await this.getApi().uploadFiles(request);
    if (result?.cancelled === true) return { cancelled: true, files: [] };
    return { cancelled: false, files: normalizeAttachments(result?.files) };
  }

  async downloadFile(request: FileRef): ReturnType<Api['downloadFile']> {
    const result = await this.getApi().downloadFile(request);
    if (result?.cancelled === true) return { cancelled: true, saved: false };
    if (result?.saved !== true) throw new Error('Не удалось сохранить файл.');
    return { cancelled: false, saved: true };
  }

  async removeFile(request: FileRef): ReturnType<Api['removeFile']> {
    const result = await this.getApi().removeFile(request);
    if (result?.removed !== true) throw new Error('Сервер не подтвердил удаление файла.');
    return { removed: result.removed };
  }
}
