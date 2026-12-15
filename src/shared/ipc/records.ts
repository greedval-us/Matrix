import type { Capabilities__Output } from '../../../.cache/proto/matrix/records/v1/Capabilities';
import type { Column__Output } from '../../../.cache/proto/matrix/records/v1/Column';
import type { IPC_CHANNELS as channels } from '../constants/ipcChannels.js';
import type { RecordUpdate } from '../recordUpdate.js';
import type { SaveResult } from './files';

export type Capabilities = Omit<Capabilities__Output, 'column_filters'> & { columnFilters: boolean };
export type RowRef = { rowId: string };
export type FileRef = RowRef & { fileId: string };
export type Attachment = { id: string; name: string; size?: number; mimeType?: string };
export type RecordRow = { id: string; values: RecordUpdate['values']; files: Attachment[]; fileCount?: number };
export type Page = { rows: RecordRow[]; columns: Column__Output[]; total: number };
type PageResult = { capabilities: Capabilities } & ({ page: Page | null } | { error: string });

export interface ListQuery {
  query?: string;
  page?: number;
  pageSize?: 25 | 50 | 100;
  sort?: { key: string; direction: 'asc' | 'desc' } | null;
  filters?: Record<string, string>;
}

export interface RecordRequests {
  [channels.records.getCapabilities](): Capabilities;
  [channels.records.list](query: ListQuery): Page;
  [channels.records.readPage](query: ListQuery): PageResult;
  [channels.records.listFiles](row: RowRef): Attachment[];
  [channels.records.createRecord](payload: Pick<RecordUpdate, 'values'>): RecordRow;
  [channels.records.updateRecord](payload: RecordUpdate): RecordRow;
  [channels.records.deleteRecord](row: RowRef): { deleted: true };
  [channels.records.uploadFiles](row: RowRef): { cancelled: boolean; files: Attachment[] };
  [channels.records.downloadFile](file: FileRef): SaveResult;
  [channels.records.removeFile](file: FileRef): { removed: true };
}
