import type { RecordsGateway, RecordsState } from './recordsTypes';
import type { ListTimers } from './recordsListWorkflow';
import { DEFAULT_RECORDS_PAGE_SIZE, UNAVAILABLE_RECORDS_CAPABILITIES } from '../../../shared/constants/records.js';
import { createRecordsOperationContext } from './recordsOperationContext.ts';
import { createRecordsListWorkflow } from './recordsListWorkflow.ts';
import { createRecordAttachmentActions } from './recordAttachmentActions.ts';
import { createRecordCrudActions } from './recordCrudActions.ts';

export function createRecordsState(): RecordsState {
  return { capabilities: { ...UNAVAILABLE_RECORDS_CAPABILITIES }, columns: [], rows: [], total: 0,
    query: '', filters: {}, sort: null, page: 1, pageSize: DEFAULT_RECORDS_PAGE_SIZE,
    loading: false, connecting: false, error: '', notice: '', pendingRows: [], pendingFiles: [],
    deleteTarget: null, deleteBusy: false, deleteError: '',
    editor: null, editorBusy: false, editorError: '', rowDeleteTarget: null, rowDeleteBusy: false, rowDeleteError: '' };
}

interface Dependencies extends Partial<ListTimers> {
  state: RecordsState;
  service: RecordsGateway;
  now?(): Date;
}

export function createRecordsWorkflow({ state, service, setTimer = setTimeout, clearTimer = clearTimeout, now = () => new Date() }: Dependencies) {
  const operations = createRecordsOperationContext(state);
  const list = createRecordsListWorkflow({ state, service,
    isActive: operations.isActive, isAvailable: operations.isAvailable, setTimer, clearTimer });
  const attachments = createRecordAttachmentActions({ state, service, operations, load: list.load });
  const records = createRecordCrudActions({ state, service, operations, load: list.load, invalidateList: list.invalidate, now });

  function dispose() {
    operations.dispose();
    list.dispose();
  }

  return {
    initialize: list.initialize, refresh: list.refresh, setQuery: list.setQuery,
    setFilters: list.setFilters, setSort: list.setSort, setPage: list.setPage, setPageSize: list.setPageSize,
    ...attachments, ...records, dispose,
  };
}
