import assert from 'node:assert/strict';
import test from 'node:test';
import { FileService } from '../../../src/main/services/FileService.ts';
import { registerIpcHandlers, type RegistrationTarget } from '../../../src/main/ipc/registerIpcHandlers.ts';

test('empty native selections return null for both files and folders', async () => {
  const dialog = { showSaveDialog: () => assert.fail('Unexpected save dialog'), showOpenDialog: async () => ({ canceled: false, filePaths: [] }) };
  const service = new FileService({ dialog });
  assert.equal(await service.openFile(), null);
  assert.equal(await service.openFolder(), null);
});

test('save dialog preserves requested format filters and cancellation', async () => {
  let options: Electron.SaveDialogOptions | undefined;
  const service = new FileService({ dialog: { showOpenDialog: () => assert.fail('Unexpected open dialog'), showSaveDialog: async (value: Electron.SaveDialogOptions) => {
    options = value;
    return { canceled: true, filePath: '' };
  } } });
  assert.equal(await service.saveFile('results.csv', [{ name: 'CSV', extensions: ['csv'] }]), null);
  assert.deepEqual(options, { defaultPath: 'results.csv', filters: [{ name: 'CSV', extensions: ['csv'] }] });
});

test('partial IPC registration failure removes only handlers registered by that attempt', () => {
  const original = () => 'other';
  const requests = new Map<string, Parameters<RegistrationTarget['handle']>[1]>([['occupied', original]]);
  const ipc: RegistrationTarget = {
    on: assert.fail,
    handle(channel, handler) { if (requests.has(channel)) throw new Error('duplicate channel'); requests.set(channel, handler); },
    removeHandler(channel: string) { requests.delete(channel); },
    removeListener() {},
  };
  assert.throws(() => registerIpcHandlers(ipc, { first: () => true, occupied: () => false }), /duplicate channel/);
  assert.equal(requests.has('first'), false);
  assert.equal(requests.get('occupied'), original);
});

test('IPC registrations remove handlers and cancellation listeners when disposed', () => {
  const handles = new Map<string, Parameters<RegistrationTarget['handle']>[1]>();
  const events = new Map<string, Parameters<RegistrationTarget['on']>[1]>();
  const ipc: RegistrationTarget = {
    handle: (channel, handler) => handles.set(channel, handler),
    on: (channel, handler) => events.set(channel, handler),
    removeHandler: (channel: string) => handles.delete(channel),
    removeListener: (channel, handler) => { if (events.get(channel) === handler) events.delete(channel); },
  };
  const request = () => 42;
  const cancel = () => {};
  const dispose = registerIpcHandlers(ipc, { request }, { cancel });
  assert.equal(handles.get('request'), request);
  assert.equal(events.get('cancel'), cancel);
  assert.equal(request(), 42);
  dispose();
  dispose();
  assert.equal(handles.size, 0);
  assert.equal(events.size, 0);
});
