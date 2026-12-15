import type { Attachment, FileTarget, RecordsGateway, RecordsState, Row } from './recordsTypes';
import type { RecordsOperations } from './recordsOperationContext';
import { recordsErrorMessage } from './recordsOperationContext.ts';

interface Dependencies {
  state: RecordsState;
  service: Pick<RecordsGateway, 'listFiles' | 'uploadFiles' | 'downloadFile' | 'removeFile'>;
  operations: RecordsOperations;
  load(): Promise<boolean>;
}

export function createRecordAttachmentActions({ state, service, operations, load }: Dependencies) {
  const { isActive, canOpenDialog, isRowPending, begin, finish } = operations;
  // A refresh can replace a row with another object carrying the same ID.
  const loading = new WeakSet<Row>();
  async function loadFiles(row: Row) {
    const current = () => isActive() && state.rows.includes(row);
    if (!current() || !row.fileCount || loading.has(row)) return;
    loading.add(row);
    delete row.filesError;
    try {
      const files = await service.listFiles({ rowId: row.id });
      if (!current()) return;
      row.files = files;
      delete row.fileCount;
    } catch (error) {
      if (current()) row.filesError = recordsErrorMessage(error);
    } finally { loading.delete(row); }
  }

  function updateFiles(rowId: string, update: (files: Attachment[]) => Attachment[]) {
    state.rows = state.rows.map(row => row.id === rowId ? { ...row, files: update(row.files) } : row);
  }

  async function upload(row: Row) {
    if (!begin(row.id, 'upload')) return;
    state.error = '';
    try {
      const result = await service.uploadFiles({ rowId: row.id });
      if (!isActive() || result.cancelled) return;
      updateFiles(row.id, files => [...new Map([...files, ...result.files].map(file => [file.id, file])).values()]);
      state.notice = 'Файлы добавлены.';
      await load();
    } catch (error) { if (isActive()) state.error = recordsErrorMessage(error); }
    finally { finish(row.id); }
  }
  async function download({ row, file }: FileTarget) {
    if (!begin(row.id, 'download', file.id)) return;
    state.error = '';
    try {
      const result = await service.downloadFile({ rowId: row.id, fileId: file.id });
      if (isActive() && !result.cancelled) state.notice = 'Файл сохранён.';
    } catch (error) { if (isActive()) state.error = recordsErrorMessage(error); }
    finally { finish(row.id, file.id); }
  }
  function requestRemove(target: FileTarget) {
    if (!canOpenDialog() || state.deleteBusy || !state.capabilities.remove || isRowPending(target.row.id)) return;
    state.deleteTarget = target;
    state.deleteError = '';
  }
  function closeRemove() { if (!state.deleteBusy) { state.deleteTarget = null; state.deleteError = ''; } }
  async function confirmRemove() {
    const target = state.deleteTarget;
    if (!target || !begin(target.row.id, 'remove', target.file.id)) return;
    state.deleteBusy = true;
    state.deleteError = '';
    try {
      await service.removeFile({ rowId: target.row.id, fileId: target.file.id });
      if (!isActive()) return;
      updateFiles(target.row.id, files => files.filter(file => file.id !== target.file.id));
      state.notice = 'Файл удалён.';
      state.deleteTarget = null;
      await load();
    } catch (error) { if (isActive()) state.deleteError = recordsErrorMessage(error); }
    finally { if (isActive()) state.deleteBusy = false; finish(target.row.id, target.file.id); }
  }

  return { loadFiles, upload, download, requestRemove, closeRemove, confirmRemove };
}
