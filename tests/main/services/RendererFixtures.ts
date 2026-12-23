import assert from 'node:assert/strict';
import type { DesktopApi } from '../../../src/shared/ipc/desktop';
import type {
  IndexStatus,
  PublicConfig,
  CatalogRow,
  SearchProgress,
  TabId,
} from '../../../src/shared/ipc/search';
import type { ParsedResult } from '../../../src/shared/utils/ResultParser.ts';
import { FileService } from '../../../src/renderer/services/FileService.ts';
import { SearchService } from '../../../src/renderer/services/SearchService.ts';

export function required<T>(value: T | null | undefined): T {
  assert.ok(value != null, 'Expected a fixture value');
  return value;
}

export function objectData(item: ParsedResult) {
  assert.equal(item.type, 'object_data');
  return item;
}

export const indexStatus = (overrides: Partial<IndexStatus> = {}): IndexStatus => ({
  status: 'ready',
  indexed_shards: 0,
  total_shards: 0,
  current_shard: 0,
  progress_percent: 0,
  updated_at: '',
  ...overrides,
});
export const config = (overrides: Partial<PublicConfig> = {}): PublicConfig => ({
  endpoint: 'server:50051',
  pageSize: 1000,
  connectionTimeoutMs: 30000,
  hasBundledCertificate: false,
  hasApiKey: false,
  ...overrides,
});

export type ProgressListener = (event: SearchProgress) => void;
export type SearchApi = DesktopApi['searchAPI'];
export type SearchMock = Partial<
  Omit<SearchApi, 'listDatabases' | 'createClient' | 'destroyClient'>
> & {
  listDatabases?: () => Promise<Partial<CatalogRow>[]>;
  createClient?: (id: TabId) => Promise<Partial<IndexStatus>>;
  destroyClient?: (id: TabId) => Promise<true | void>;
};

type DesktopMock = {
  searchAPI?: SearchMock;
  fileDialog?: Partial<DesktopApi['fileDialog']>;
  fileAPI?: Partial<DesktopApi['fileAPI']>;
  storeAPI?: Partial<DesktopApi['storeAPI']>;
};

// Each test installs only the preload methods its workflow may call.
export function installDesktop(apis: DesktopMock) {
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: apis });
}

function unexpected(): never {
  assert.fail('Unexpected preload call. Configure this method in the test fixture.');
}

export function fileService(
  dialog: Partial<DesktopApi['fileDialog']>,
  files: Partial<DesktopApi['fileAPI']>,
) {
  return new FileService(
    { openFile: unexpected, openFolder: unexpected, ...dialog },
    { read: unexpected, write: unexpected, saveDialog: unexpected, ...files },
  );
}

export function searchService(api: Partial<SearchApi>) {
  return new SearchService({
    createClient: unexpected,
    destroyClient: unexpected,
    onProgress: unexpected,
    run: unexpected,
    cancel: unexpected,
    clearResults: unexpected,
    readResults: unexpected,
    exportResults: unexpected,
    listDatabases: unexpected,
    getConfig: unexpected,
    setConfig: unexpected,
    testConnection: unexpected,
    getIndexStatus: unexpected,
    ...api,
  });
}
