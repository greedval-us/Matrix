import { getSearchApi, getRecordsApi } from '../../src/renderer/infrastructure/desktopApi.js';
import { useSearchStore } from '../../src/renderer/stores/searchStore.ts';
import { createPreloadApis } from '../../src/shared/createPreloadApis.js';
import type { IpcRenderer } from 'electron';

declare const ipc: IpcRenderer;
const desktop = createPreloadApis(ipc);
const search = getSearchApi();
const store = useSearchStore();
void search.run('report-1', { mail: 'user@example.org' });
void desktop.searchAPI.run(1, { number: '7978%' }, true);
void window.recordsAPI.updateRecord({ rowId: '1', values: { note: 'new' }, expectedValues: { note: '' } });
// @ts-expect-error Wire-only flags are set in Main.
void search.run(1, { supports_large_results: true });
// @ts-expect-error Record identifiers keep their full precision across IPC.
void getRecordsApi().deleteRecord({ rowId: 1 });
// @ts-expect-error The bridge restricts generic storage to renderer collections.
void desktop.storeAPI.get('searchServer');
// @ts-expect-error Only binary or text payloads may cross this bridge.
void desktop.fileAPI.write('file.txt', { arbitrary: true });
// @ts-expect-error Search limits are numeric.
void store.search(1, { limit: '100' });
// @ts-expect-error Public connection settings never include the stored key.
void store.getConfig().then(config => config.apiKey);
// @ts-expect-error Streaming disk exports have a narrower format set.
void window.searchAPI.exportResults(1, 'token', 'xlsx');
search.onProgress(event => {
  if (event.type === 'chunk') event.items.forEach(item => void item.object_data);
  // @ts-expect-error Other progress events do not contain a chunk.
  else void event.items;
});
