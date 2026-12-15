import type { RecordsState } from './recordsTypes';
import { attachmentOperationKey } from '../../utils/records.js';

export const recordsErrorMessage = (error: unknown) =>
  error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message
    ? error.message : 'Не удалось выполнить операцию. Попробуйте ещё раз.';

// Attachments and record mutations share one lock per row and one page lifetime.
export function createRecordsOperationContext(state: RecordsState) {
  let active = true;
  const pendingRows = new Set<string>();
  const pendingFiles = new Set<string>();
  const isActive = () => active;
  const isAvailable = () => state.capabilities.available && state.capabilities.list;
  const canOpenDialog = () => active && isAvailable() && !state.editor && !state.rowDeleteTarget && !state.deleteTarget;
  const isRowPending = (rowId: string) => pendingRows.has(rowId);
  function syncPending() { state.pendingRows = [...pendingRows]; state.pendingFiles = [...pendingFiles]; }
  function begin(rowId: string, capability: 'download' | 'upload' | 'remove' | 'update' | 'delete', fileId?: string) {
    if (!active || !state.capabilities[capability] || pendingRows.has(rowId)) return false;
    pendingRows.add(rowId);
    if (fileId !== undefined) pendingFiles.add(attachmentOperationKey(rowId, fileId));
    syncPending();
    state.notice = '';
    return true;
  }
  function finish(rowId: string, fileId?: string) {
    pendingRows.delete(rowId);
    if (fileId !== undefined) pendingFiles.delete(attachmentOperationKey(rowId, fileId));
    if (active) syncPending();
  }
  function dispose() { active = false; }
  return { isActive, isAvailable, canOpenDialog, isRowPending, begin, finish, dispose };
}

export type RecordsOperations = ReturnType<typeof createRecordsOperationContext>;
