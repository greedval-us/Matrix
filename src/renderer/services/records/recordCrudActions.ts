import { CONTROL_RECORD_FIELDS, DEFAULT_CONTROL_LOCATION } from '../../../shared/constants/controlRecord.js';
import { getLastRecordsPage } from './recordsListWorkflow.ts';
import { recordsErrorMessage } from './recordsOperationContext.ts';
import { prepareSave, startEdit, type Values } from './recordEdit.ts';
import type { RecordsGateway, RecordsState, Row } from './recordsTypes';
import type { RecordsOperations } from './recordsOperationContext';
import { attachmentCount } from '../../utils/records.js';

const ATTACHED_RECORD_DELETE_MESSAGE = 'Сначала удалите прикреплённые файлы, затем удалите запись.';

interface Dependencies {
  state: RecordsState;
  service: Pick<RecordsGateway, 'createRecord' | 'updateRecord' | 'deleteRecord'>;
  operations: RecordsOperations;
  load(): Promise<boolean>;
  invalidateList(): void;
  now(): Date;
}

export function createRecordCrudActions({ state, service, operations, load, invalidateList, now }: Dependencies) {
  const { isActive, canOpenDialog, isRowPending, begin, finish } = operations;
  let createPending = false;
  const editableFields = () => CONTROL_RECORD_FIELDS.filter(({ key }) =>
    key !== 'location' || state.columns.some(column => column.key === key));

  function requestCreate() {
    if (!canOpenDialog() || !state.capabilities.create || createPending) return;
    const today = now();
    const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const defaults: Values = { date, location: DEFAULT_CONTROL_LOCATION };
    state.editor = { mode: 'create', rowId: null,
      values: Object.fromEntries(editableFields().map(({ key }) => [key, defaults[key] ?? ''])) };
    state.editorError = '';
  }
  function requestEdit(row: Row) {
    if (!canOpenDialog() || !state.capabilities.update || isRowPending(row.id)) return;
    const values = Object.fromEntries(editableFields().map(({ key }) =>
      [key, String(row.values[key] ?? (key === 'location' ? DEFAULT_CONTROL_LOCATION : ''))]));
    state.editor = startEdit(row.id, values);
    state.editorError = '';
  }
  function setEditorValue(key: string, value: string) {
    if (!isActive() || !state.editor || state.editorBusy || !Object.hasOwn(state.editor.values, key)) return;
    state.editor.values[key] = value;
  }
  function closeEditor() {
    if (isActive() && !state.editorBusy) { state.editor = null; state.editorError = ''; }
  }
  async function saveRecord() {
    const editor = state.editor;
    if (!isActive() || !editor || state.editorBusy) return;
    const create = editor.mode === 'create';
    if (!state.capabilities[create ? 'create' : 'update']) return;
    let command;
    try { command = prepareSave(editor); }
    catch (error) { state.editorError = recordsErrorMessage(error); return; }
    if (!command) return closeEditor();
    if (create ? createPending : !begin(editor.rowId, 'update')) return;
    if (create) createPending = true;
    state.editorBusy = true;
    state.editorError = '';
    state.notice = '';
    try {
      const row = command.mode === 'edit'
        ? await service.updateRecord(command.request)
        : await service.createRecord(command.request);
      if (!isActive() || state.editor !== editor) return;
      invalidateList();
      if (create) { state.rows = [row, ...state.rows].slice(0, state.pageSize); state.total++; }
      else state.rows = state.rows.map(existing => existing.id === row.id ? row : existing);
      state.notice = create ? 'Запись создана.' : 'Запись сохранена.';
      state.editor = null;
      state.editorBusy = false;
      await load();
    } catch (error) { if (isActive() && state.editor === editor) state.editorError = recordsErrorMessage(error); }
    finally {
      if (create) createPending = false;
      else finish(editor.rowId);
      if (isActive() && state.editor === editor) state.editorBusy = false;
    }
  }
  function requestDelete(row: Row) {
    if (!canOpenDialog() || !state.capabilities.delete || isRowPending(row.id)) return;
    state.rowDeleteTarget = row;
    state.rowDeleteError = attachmentCount(row) ? ATTACHED_RECORD_DELETE_MESSAGE : '';
  }
  function closeDelete() {
    if (isActive() && !state.rowDeleteBusy) { state.rowDeleteTarget = null; state.rowDeleteError = ''; }
  }
  async function confirmDelete() {
    const target = state.rowDeleteTarget;
    if (!isActive() || !target || state.rowDeleteBusy) return;
    const current = state.rows.find(row => row.id === target.id) ?? target;
    if (attachmentCount(current) || attachmentCount(target)) { state.rowDeleteError = ATTACHED_RECORD_DELETE_MESSAGE; return; }
    if (!begin(target.id, 'delete')) return;
    state.rowDeleteBusy = true;
    state.rowDeleteError = '';
    try {
      await service.deleteRecord({ rowId: target.id });
      if (!isActive() || state.rowDeleteTarget !== target) return;
      invalidateList();
      state.rows = state.rows.filter(row => row.id !== target.id);
      state.total = Math.max(0, state.total - 1);
      state.page = Math.min(state.page, getLastRecordsPage(state.total, state.pageSize));
      state.notice = 'Запись удалена.';
      state.rowDeleteTarget = null;
      state.rowDeleteBusy = false;
      await load();
    } catch (error) { if (isActive() && state.rowDeleteTarget === target) state.rowDeleteError = recordsErrorMessage(error); }
    finally { if (isActive() && state.rowDeleteTarget === target) state.rowDeleteBusy = false; finish(target.id); }
  }

  return { requestCreate, requestEdit, setEditorValue, closeEditor, saveRecord, requestDelete, closeDelete, confirmDelete };
}
