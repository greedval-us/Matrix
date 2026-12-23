import type { RecordsBridge } from '../../../src/renderer/services/RecordsService';
import type { Capabilities } from '../../../src/shared/ipc/records';
import type { RecordsGateway, RecordsPage, PageRequest } from '../../../src/renderer/services/records/recordsTypes';
import { createRecordsState, createRecordsWorkflow } from '../../../src/renderer/services/records/recordsWorkflow.ts';
import { UNAVAILABLE_RECORDS_CAPABILITIES } from '../../../src/shared/constants/records.ts';
import { RecordsService } from '../../../src/renderer/services/RecordsService.ts';

export function rendererWithApi(overrides: Partial<RecordsBridge>) {
  const api: RecordsBridge = {
    getCapabilities: unexpected, readPage: unexpected, list: unexpected, listFiles: unexpected,
    uploadFiles: unexpected, downloadFile: unexpected, removeFile: unexpected,
    createRecord: unexpected, updateRecord: unexpected, deleteRecord: unexpected,
    ...overrides,
  };
  return new RecordsService({ getApi: () => api });
}

export type Upload = Awaited<ReturnType<RecordsGateway['uploadFiles']>>;
export type Overrides = Partial<Omit<RecordsGateway, 'readPage'>> & {
  list?(request: PageRequest): RecordsPage | Promise<RecordsPage>;
  getCapabilities?(): Promise<Partial<Capabilities>>;
};
type Dependencies = Omit<Parameters<typeof createRecordsWorkflow>[0], 'service' | 'state'>;

function unexpected(): never {
  throw new Error('Unexpected records operation');
}

export function workflowFixture(
  initialPage: RecordsPage, permissions: Partial<Capabilities>,
  overrides: Overrides, dependencies: Dependencies = {},
) {
  const state = createRecordsState();
  const service: RecordsGateway & Required<Pick<Overrides, 'getCapabilities' | 'list'>> = {
    getCapabilities: async () => permissions,
    list: () => initialPage,
    async readPage(request) {
      const capabilities = { ...UNAVAILABLE_RECORDS_CAPABILITIES, message: '', ...await service.getCapabilities() };
      if (!capabilities.list) return { capabilities };
      return { capabilities, page: await service.list(request) };
    },
    listFiles: unexpected,
    uploadFiles: unexpected,
    downloadFile: unexpected,
    removeFile: unexpected,
    createRecord: unexpected,
    updateRecord: unexpected,
    deleteRecord: unexpected,
    ...overrides,
  };
  const actions = createRecordsWorkflow({ state, service, ...dependencies });
  return { state, service, actions };
}
