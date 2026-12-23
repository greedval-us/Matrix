import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import type { DesktopApi, UpdateState } from '../src/shared/ipc/desktop';
import type { SearchProgress } from '../src/shared/ipc/search';
import { IPC_CHANNELS } from '../src/shared/constants/ipcChannels.ts';

const source = await readFile(new URL('../build/main/preload.cjs', import.meta.url), 'utf8');
type Listener = (event: unknown, payload: unknown) => void;
const apis: Partial<DesktopApi> = {};
const calls: { channel: string; args: unknown[] }[] = [];
const listeners = new Map<string, Listener>();

function lastCall(channel: string) {
  const call = calls.at(-1);
  assert.ok(call, 'Expected an IPC call');
  assert.equal(call.channel, channel);
  return call.args;
}

function dispatch(channel: string, event: unknown, payload: unknown) {
  const listener = listeners.get(channel);
  assert.ok(listener, 'Expected an IPC listener');
  listener(event, payload);
}

const electron = {
  contextBridge: {
    exposeInMainWorld<K extends keyof DesktopApi>(name: K, api: DesktopApi[K]) {
      apis[name] = api;
    },
  },
  ipcRenderer: {
    invoke: async (channel: string, ...args: unknown[]) => {
      calls.push({ channel, args });
    },
    send: (channel: string, ...args: unknown[]) => {
      calls.push({ channel, args });
    },
    on: (channel: string, listener: Listener) => {
      listeners.set(channel, listener);
    },
    removeListener: (channel: string, listener: Listener) => {
      assert.equal(listeners.get(channel), listener);
      listeners.delete(channel);
    },
  },
};

vm.runInNewContext(
  source,
  {
    require(name: string) {
      assert.equal(
        name,
        'electron',
        'Sandboxed preload must not require runtime filesystem modules',
      );
      return electron;
    },
  },
  { filename: 'preload.cjs' },
);
assert.deepEqual(Object.keys(apis).sort(), [
  'fileAPI',
  'fileDialog',
  'recordsAPI',
  'searchAPI',
  'storeAPI',
  'updateAPI',
]);
assert.ok(apis.updateAPI && apis.recordsAPI && apis.searchAPI && apis.fileAPI);
await apis.updateAPI.check();
lastCall(IPC_CHANNELS.update.check);
let updateState: UpdateState | undefined;
const stopUpdates = apis.updateAPI.onState((value) => {
  updateState = value;
});
const state = { status: 'available' };
dispatch(IPC_CHANNELS.update.state, { privileged: true }, state);
assert.equal(updateState, state);
stopUpdates();
await apis.recordsAPI.downloadFile({ rowId: 'row-1', fileId: 'file-1' });
const [file] = lastCall(IPC_CHANNELS.records.downloadFile);
assert.ok(file && typeof file === 'object' && 'rowId' in file && 'fileId' in file);
assert.equal(file.rowId, 'row-1');
assert.equal(file.fileId, 'file-1');
await apis.searchAPI.run(12, { number: '123' });
const [tabId, query] = lastCall(IPC_CHANNELS.search.run);
assert.equal(tabId, 12);
assert.ok(query && typeof query === 'object' && 'number' in query);
assert.equal(query.number, '123');
apis.searchAPI.cancel(12);
lastCall(IPC_CHANNELS.search.cancel);
await apis.fileAPI.write('result.txt', 'value');
const [write] = lastCall(IPC_CHANNELS.file.write);
assert.ok(write && typeof write === 'object' && 'isBinary' in write);
assert.equal(write.isBinary, false);
let delivered: SearchProgress | undefined;
const unsubscribe = apis.searchAPI.onProgress((payload) => {
  delivered = payload;
});
const payload = { tabId: 12, type: 'chunk' };
dispatch(IPC_CHANNELS.search.progress, { secretEvent: true }, payload);
assert.equal(delivered, payload);
unsubscribe();
assert.equal(listeners.size, 0);
console.log('Preload smoke passed: isolated bundle, public APIs, IPC payloads, listener cleanup.');
