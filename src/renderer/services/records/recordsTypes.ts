import type { Attachment as WireAttachment, Capabilities, ListQuery, Page, RecordRow, RowRef } from '../../../shared/ipc/records';
import type { DesktopApi } from '../../../shared/ipc/desktop';
import type { RecordUpdate } from '../../../shared/recordUpdate.js';
import type { Editor } from './recordEdit';

// Legacy schemas may carry non-string cell values and omit attachment sizes.
export type Attachment = Omit<WireAttachment, 'size' | 'mimeType'> & { size: number | null; mimeType: string };
export type Row = Omit<RecordRow, 'values' | 'files'> & {
  values: Record<string, unknown>;
  files: Attachment[];
  filesError?: string;
};
export type FileTarget = { row: Row; file: Attachment };
export type Column = Page['columns'][number];
export type PageRequest = Required<Omit<ListQuery, 'filters'>> & Pick<ListQuery, 'filters'>;
export type Filters = NonNullable<ListQuery['filters']>;
export type RecordsPage = Omit<Page, 'rows'> & { rows: Row[] };

export interface RecordsGateway extends Pick<DesktopApi['recordsAPI'], 'deleteRecord' | 'removeFile' | 'downloadFile'> {
  readPage(request: PageRequest): Promise<{ capabilities: Capabilities; page?: RecordsPage; error?: string }>;
  listFiles(request: RowRef): Promise<Attachment[]>;
  uploadFiles(request: RowRef): Promise<{ cancelled: boolean; files: Attachment[] }>;
  createRecord(request: Pick<RecordUpdate, 'values'>): Promise<Row>;
  updateRecord(request: Required<RecordUpdate>): Promise<Row>;
}

export interface RecordsState extends RecordsPage, PageRequest {
  capabilities: Capabilities;
  filters: Filters;
  loading: boolean;
  connecting: boolean;
  error: string;
  notice: string;
  pendingRows: string[];
  pendingFiles: string[];
  deleteTarget: FileTarget | null;
  deleteBusy: boolean;
  deleteError: string;
  editor: Editor | null;
  editorBusy: boolean;
  editorError: string;
  rowDeleteTarget: Row | null;
  rowDeleteBusy: boolean;
  rowDeleteError: string;
}
