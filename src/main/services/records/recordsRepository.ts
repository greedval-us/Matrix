import type { DesktopApi } from '../../../shared/ipc/desktop';
import type { Attachment, FileRef, ListQuery, RowRef } from '../../../shared/ipc/records';
import type { Download, SaveOptions } from '../files/transfer';
import type * as fs from 'node:fs/promises';

type RecordsApi = DesktopApi['recordsAPI'];
export type LocalFile = { path: string; name: string; size: number };
export type ListRequest = Required<Omit<ListQuery, 'filters'>> & Pick<ListQuery, 'filters'>;

export interface RecordsRepository extends Pick<RecordsApi, 'listFiles' | 'createRecord' | 'updateRecord'> {
  getCapabilities(): unknown;
  deleteRecord(reference: RowRef): Promise<{ deleted: boolean }>;
  readPage(request: ListRequest): ReturnType<RecordsApi['readPage']> | Awaited<ReturnType<RecordsApi['readPage']>>;
  list(request: ListRequest): ReturnType<RecordsApi['list']>;
  uploadFiles(request: RowRef & { files: LocalFile[] }): Promise<{ files: Attachment[] }>;
  downloadFile(request: FileRef): Promise<Download>;
  removeFile(request: FileRef): Promise<{ removed: boolean } | void>;
  shutdown?(): void | Promise<void>;
}

export interface UploadSelection {
  dialog: {
    showOpenDialog(options: Electron.OpenDialogOptions): Promise<{ canceled: boolean; filePaths: string[] }>;
  };
  fileSystem: Pick<typeof fs, 'stat'>;
}

export interface RecordsOptions {
  repository?: RecordsRepository;
  dialog?: SaveOptions['dialog'] & UploadSelection['dialog'];
  fileSystem?: SaveOptions['fileSystem'] & UploadSelection['fileSystem'];
  createId?: SaveOptions['createId'];
}
