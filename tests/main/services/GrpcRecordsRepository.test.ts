import { required } from './RendererFixtures.ts';
import { fixtureConnection, type FixtureConfig } from './GrpcFixtures.ts';
import type { RecordsHandlers } from '../../../.cache/proto/matrix/records/v1/Records';
import type { UploadChunk__Output } from '../../../.cache/proto/matrix/records/v1/UploadChunk';
import type { TransportOptions } from '../../../src/main/services/records/recordsGrpc';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { grpc, loadProto } from '../../../src/main/utils/grpcLoader.ts';
import { GrpcRecordsRepository } from '../../../src/main/services/records/GrpcRecordsRepository.ts';
import { RecordsService } from '../../../src/main/services/RecordsService.ts';
import { RecordsHandler } from '../../../src/main/ipc/RecordsHandler.ts';
import { RecordsService as RendererRecordsService } from '../../../src/renderer/services/RecordsService.ts';
import { createRecordsState, createRecordsWorkflow } from '../../../src/renderer/services/records/recordsWorkflow.ts';

type Methods = 'GetCapabilities' | 'ListRecords' | 'ListFiles' | 'UploadFiles' | 'DownloadFile'
  | 'RemoveFile' | 'CreateRecord' | 'UpdateRecord' | 'DeleteRecord';
type Handlers = { [K in Methods as Uncapitalize<K>]?: RecordsHandlers[K] };
type ServerCall = Parameters<Required<Handlers>[keyof Handlers]>[0];
type Captured = {
  name: string;
  request: Record<string, unknown>;
  key: grpc.MetadataValue | undefined;
  deviceNonce: grpc.MetadataValue | undefined;
  deadline: number;
};
type TransportStubs = NonNullable<TransportOptions['dependencies']>;
type Reply<M extends import('../../../src/main/services/records/recordsGrpc').UnaryMethod> = grpc.requestCallback<import('../../../src/main/services/records/recordsGrpc').ReplyFor<M>>;

type ClientPort = import('../../../src/main/services/records/recordsGrpc').RecordsOperation['client'];
function unexpected(): never { throw new Error('Unexpected records RPC'); }
class RecordStub {
  getCapabilities(..._args: Parameters<ClientPort['getCapabilities']>): ReturnType<ClientPort['getCapabilities']> { return unexpected(); }
  listRecords(..._args: Parameters<ClientPort['listRecords']>): ReturnType<ClientPort['listRecords']> { return unexpected(); }
  listFiles(..._args: Parameters<ClientPort['listFiles']>): ReturnType<ClientPort['listFiles']> { return unexpected(); }
  uploadFiles(..._args: Parameters<ClientPort['uploadFiles']>): ReturnType<ClientPort['uploadFiles']> { return unexpected(); }
  downloadFile(..._args: Parameters<ClientPort['downloadFile']>): ReturnType<ClientPort['downloadFile']> { return unexpected(); }
  removeFile(..._args: Parameters<ClientPort['removeFile']>): ReturnType<ClientPort['removeFile']> { return unexpected(); }
  createRecord(..._args: Parameters<ClientPort['createRecord']>): ReturnType<ClientPort['createRecord']> { return unexpected(); }
  updateRecord(..._args: Parameters<ClientPort['updateRecord']>): ReturnType<ClientPort['updateRecord']> { return unexpected(); }
  deleteRecord(..._args: Parameters<ClientPort['deleteRecord']>): ReturnType<ClientPort['deleteRecord']> { return unexpected(); }
}

const permissions = { available: true, list: true, upload: true, download: true, remove: true, create: true, update: true, delete: true, message: '' };
const capabilities = { ...permissions, column_filters: false };
const fileId = 'dd23bb90-0c56-42b4-8d81-b35c2455ed66';
const metadata = { id: fileId, name: 'отчёт.bin', size: '3', mime_type: 'application/octet-stream' };
const config = (endpoint: string) => ({ endpoint, caCertificate: Buffer.from('test CA'), tlsServerName: 'matrix.test', apiKey: 'client-secret', connectionTimeoutMs: 1000 });
// Production still calls createSsl. Only loopback tests replace the credentials.
const testGrpc = { ...grpc, credentials: { ...grpc.credentials, createSsl: () => grpc.credentials.createInsecure() } };

test('opening the table checks capabilities once on the list transport and refresh observes revoked access', async () => {
  const calls: [string, string][] = [];
  let canRead = true;
  class Transport extends RecordStub {
    readonly endpoint: string;
    constructor(endpoint: string) { super(); this.endpoint = endpoint; }
    override getCapabilities(_request: unknown, _metadata: grpc.Metadata, _options: unknown, callback: Reply<'getCapabilities'>) {
      calls.push([this.endpoint, 'capabilities']);
      callback(null, { ...capabilities, list: canRead });
      return { cancel() {} };
    }
    override listRecords(_request: unknown, _metadata: grpc.Metadata, _options: unknown, callback: Reply<'listRecords'>) {
      calls.push([this.endpoint, 'list']);
      callback(null, { columns: [], rows: [{ id: 'row-1', values: {}, files: [], file_count: 0 }], total: '1' });
      return { cancel() {} };
    }
    close() { calls.push([this.endpoint, 'close']); }
  }
  let connection = 0;
  const repo = new GrpcRecordsRepository({
    connectionService: fixtureConnection({ getResolvedConfig: async () => config(String(++connection)) }),
    dependencies: { grpc: testGrpc, loadProto: () => ({ matrix: { records: { v1: { Records: Transport } } } }) },
  });
  const main = new RecordsService({ repository: repo });
  const state = createRecordsState();
  const workflow = createRecordsWorkflow({ state, service: new RendererRecordsService({ getApi: () => main }) });
  try {
    await workflow.initialize();
    assert.deepEqual(calls, [['1', 'capabilities'], ['1', 'list'], ['1', 'close']]);
    assert.equal(state.error, '');
    assert.equal(state.capabilities.list, true);
    assert.deepEqual(state.rows.map(row => row.id), ['row-1']);
    canRead = false;
    await workflow.refresh();
    assert.deepEqual(calls.slice(3), [['2', 'capabilities'], ['2', 'close']]);
    assert.equal(state.capabilities.list, false);
    assert.deepEqual(state.rows, []);
    canRead = true;
    await workflow.refresh();
    assert.deepEqual(calls.slice(5), [['3', 'capabilities'], ['3', 'list'], ['3', 'close']]);
    assert.equal(state.capabilities.list, true);
    const unsupported = await main.readPage({ filters: { location: 'В РФ' } });
    assert.ok('error' in unsupported);
    assert.match(unsupported.error, /не поддерживает фильтры/);
    assert.deepEqual(calls.slice(8), [['4', 'capabilities'], ['4', 'close']]);
  } finally { workflow.dispose(); await main.shutdown(); }
});

async function loopback(t: test.TestContext, handlers: Handlers = {}) {
  const requests: Captured[] = [];
  const server = new grpc.Server();
  function capture<C extends ServerCall, Args extends unknown[]>(
    name: keyof Handlers,
    handle: (call: C, ...args: Args) => void,
  ) {
    return (call: C, ...args: Args) => {
      requests.push({
        name,
        request: 'request' in call ? { ...call.request } : {},
        key: call.metadata.get('x-api-key')[0],
        deviceNonce: call.metadata.get('x-matrix-device-nonce')[0],
        deadline: Number(call.getDeadline()),
      });
      handle(call, ...args);
    };
  }
  const methods: Required<Handlers> = {
    createRecord: unexpected,
    updateRecord: unexpected,
    deleteRecord: unexpected,
    listFiles: unexpected,
    getCapabilities: (_call, callback) => callback(null, capabilities),
    listRecords: (_call, callback) => callback(null, { columns: [{ key: 'number', label: 'Номер', type: 'text', sortable: true }], rows: [{ id: '9007199254740993', values: { number: '+001' }, files: [metadata] }], total: '1' }),
    uploadFiles: (call, callback) => { call.resume(); call.on('end', () => callback(null, { files: [metadata] })); },
    downloadFile: call => { call.write({ file: metadata }); call.write({ data: Buffer.from([0, 255, 7]) }); call.end(); },
    removeFile: (_call, callback) => callback(null, { deleted: true }),
    ...handlers,
  };
  const implementation = {
    getCapabilities: capture('getCapabilities', methods.getCapabilities),
    listRecords: capture('listRecords', methods.listRecords),
    listFiles: capture('listFiles', methods.listFiles),
    uploadFiles: capture('uploadFiles', methods.uploadFiles),
    downloadFile: capture('downloadFile', methods.downloadFile),
    removeFile: capture('removeFile', methods.removeFile),
    createRecord: capture('createRecord', methods.createRecord),
    updateRecord: capture('updateRecord', methods.updateRecord),
    deleteRecord: capture('deleteRecord', methods.deleteRecord),
  } satisfies Required<Handlers>;
  server.addService(loadProto('records.proto').matrix.records.v1.Records.service, implementation);
  const port = await new Promise((resolve, reject) => server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (error, value) => error ? reject(error) : resolve(value)));
  t.after(() => server.forceShutdown());
  return { endpoint: `127.0.0.1:${port}`, requests };
}

function repository(t: test.TestContext, connectionService: { getResolvedConfig(): Promise<FixtureConfig> }, dependencies: TransportStubs = {}) {
  const repo = new GrpcRecordsRepository({ connectionService: fixtureConnection(connectionService), dependencies: { grpc: testGrpc, ...dependencies } });
  t.after(() => repo.shutdown());
  return repo;
}

async function localFiles(t: test.TestContext, contents = [Buffer.from([0, 255, 7])]) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'matrix-records-grpc-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return Promise.all(contents.map(async (bytes, index) => {
    const name = index === 0 ? 'отчёт.bin' : `файл-${index}.dat`;
    const filePath = path.join(directory, name);
    await writeFile(filePath, bytes);
    return { path: filePath, name, size: bytes.length };
  }));
}

test('records use the current connection and client key for every operation and preserve bigint IDs', async t => {
  const first = await loopback(t);
  const second = await loopback(t);
  let current = config(first.endpoint);
  const repo = repository(t, { getResolvedConfig: async () => current });
  assert.deepEqual(await repo.getCapabilities(), { ...permissions, columnFilters: false });
  current = { ...config(second.endpoint), apiKey: 'changed-client-key' };
  const result = await repo.list({ query: 'Иван', sort: { key: 'date', direction: 'desc' }, page: 2, pageSize: 50 });
  assert.deepEqual(result, { columns: [{ key: 'number', label: 'Номер', type: 'text', sortable: true }], rows: [{ id: '9007199254740993', values: { number: '+001' }, files: [{ id: fileId, name: 'отчёт.bin', size: 3, mimeType: 'application/octet-stream' }] }], total: 1 });
  assert.deepEqual(required(second.requests[0]).request, { query: 'Иван', sort_key: 'date', sort_direction: 'desc', page: 2, page_size: 50, filters: {}, omit_files: false });
  assert.equal(required(second.requests[0]).key, 'changed-client-key');
  assert.ok(required(second.requests[0]).deadline <= Date.now() + 1100);
  assert.equal(first.requests.length, 1);
});

test('table requests compact rows and resolves files only for the expanded row', async t => {
  const remote = await loopback(t, {
    listRecords: (_call, callback) => callback(null, { columns: [], rows: [{ id: '7', values: {}, file_count: 1 }], total: '1' }),
    listFiles: (_call, callback) => callback(null, { files: [metadata] }),
  });
  const main = new RecordsService({ repository: repository(t, { getResolvedConfig: async () => config(remote.endpoint) }) });
  const state = createRecordsState();
  const workflow = createRecordsWorkflow({ state, service: new RendererRecordsService({ getApi: () => main }) });
  await workflow.initialize();
  assert.equal(required(remote.requests.at(-1)).request.omit_files, true);
  assert.equal(required(state.rows[0]).fileCount, 1);
  assert.deepEqual([...required(state.rows[0]).files], []);
  await Promise.all([workflow.loadFiles(required(state.rows[0])), workflow.loadFiles(required(state.rows[0]))]);
  assert.equal(remote.requests.filter(request => request.name === 'listFiles').length, 1);
  assert.deepEqual(required(remote.requests.at(-1)).request, { id: '7' });
  assert.equal(required(required(state.rows[0]).files[0]).name, metadata.name);
  assert.equal(required(state.rows[0]).fileCount, undefined);
});

test('record filter capability and column filters cross the protobuf boundary', async t => {
  const remote = await loopback(t, {
    getCapabilities: (_call, callback) => callback(null, { ...capabilities, column_filters: true }),
  });
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  assert.equal((await repo.getCapabilities()).columnFilters, true);
  const filters = { location: 'Выехал из РФ', initiator: 'Инициатор' };
  await repo.list({ query: 'пример', sort: null, page: 1, pageSize: 25, filters });
  assert.deepEqual(required(remote.requests[1]).request.filters, filters);
});

test('record queries and both file streams attach a new method-specific device proof', async t => {
  const remote = await loopback(t);
  const apiKey = `mxk_${'A'.repeat(43)}`;
  const signed: string[] = [];
  const repo = repository(t, { getResolvedConfig: async () => ({
    ...config(remote.endpoint), apiKey,
    signDeviceRequest(method: string) { signed.push(method); return { 'x-matrix-device-nonce': `proof-${signed.length}` }; },
  }) });

  await repo.list({ query: '', sort: null, page: 1, pageSize: 50 });
  await repo.uploadFiles({ rowId: '7', files: await localFiles(t) });
  const download = await repo.downloadFile({ rowId: '7', fileId });
  for await (const _chunk of download.stream) { /* consume and release the transport */ }

  const client = loadProto('records.proto').matrix.records.v1.Records;
  assert.deepEqual(signed, ['listRecords', 'uploadFiles', 'downloadFile'].map(method => client.prototype[method].path));
  assert.deepEqual(remote.requests.map(request => request.deviceNonce), ['proof-1', 'proof-2', 'proof-3']);
  assert.deepEqual(remote.requests.map(request => request.key), Array(3).fill(apiKey));
});

test('records transports use current TLS identity and credentials without search keepalive settings', async t => {
  const connections: { endpoint: string; credentials: unknown; options: grpc.ChannelOptions }[] = [];
  const requests: grpc.MetadataValue[][] = [];
  const certificates: Buffer[] = [];
  let current: FixtureConfig = { ...config('first.test:50051'), tlsServerName: undefined };
  class Client extends RecordStub {
    constructor(endpoint: string, credentials: unknown, options: grpc.ChannelOptions) { super(); connections.push({ endpoint, credentials, options }); }
    override getCapabilities(_request: unknown, metadata: grpc.Metadata, _options: unknown, callback: Reply<'getCapabilities'>) {
      requests.push(metadata.get('x-api-key'));
      callback(null, capabilities);
      return { cancel() {} };
    }
    close() {}
  }
  const repo = repository(t, { getResolvedConfig: async () => current }, {
    grpc: { ...grpc, credentials: { ...grpc.credentials, createSsl(certificate) { assert.ok(certificate); certificates.push(certificate); return grpc.credentials.createInsecure(); } } },
    loadProto: () => ({ matrix: { records: { v1: { Records: Client } } } }),
  });
  await repo.getCapabilities();
  current = { ...config('second.test:50051'), apiKey: 'next-key' };
  await repo.getCapabilities();

  assert.deepEqual(connections.map(connection => connection.endpoint), ['first.test:50051', 'second.test:50051']);
  assert.deepEqual(required(connections[0]).options, { 'grpc.max_receive_message_length': 33554432 });
  assert.deepEqual(required(connections[1]).options, {
    'grpc.max_receive_message_length': 33554432,
    'grpc.ssl_target_name_override': 'matrix.test',
    'grpc.default_authority': 'matrix.test',
  });
  assert.deepEqual(certificates, [Buffer.from('test CA'), Buffer.from('test CA')]);
  assert.deepEqual(requests, [['client-secret'], ['next-key']]);
});

test('unconfigured, unavailable and older servers honestly disable records without hiding authentication errors', async t => {
  const absent = repository(t, { getResolvedConfig: async () => { throw new Error('secret config path'); } });
  assert.equal((await absent.getCapabilities()).available, false);
  assert.doesNotMatch((await absent.getCapabilities()).message, /secret/);
  for (const code of [grpc.status.UNIMPLEMENTED, grpc.status.UNAVAILABLE]) {
    const remote = await loopback(t, { getCapabilities: (_call, callback) => callback({ code, details: 'private server details' }) });
    const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
    assert.deepEqual(Object.values(await repo.getCapabilities()).slice(0, 5), [false, false, false, false, false]);
  }
  const remote = await loopback(t, { getCapabilities: (_call, callback) => callback({ code: grpc.status.UNAUTHENTICATED, details: 'client-secret' }) });
  await assert.rejects(repository(t, { getResolvedConfig: async () => config(remote.endpoint) }).getCapabilities(), error => error instanceof Error && /API-ключ/.test(error.message) && !error.message.includes('client-secret'));
});

test('invalid totals and unconfirmed removals cannot report success', async t => {
  const remote = await loopback(t, {
    listRecords: (_call, callback) => callback(null, { columns: [], rows: [], total: '9007199254740992' }),
    removeFile: (_call, callback) => callback(null, { deleted: false }),
  });
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  await assert.rejects(repo.list({ query: '', sort: null, page: 1, pageSize: 25 }), /ответ|количество|число/i);
  await assert.rejects(repo.removeFile({ rowId: '7', fileId }), /подтвердил/);
  assert.deepEqual(required(remote.requests[1]).request, { row_id: '7', file_id: fileId });
});

test('CRUD uses the ordinary key, preserves stable IDs and requires deletion confirmation', async t => {
  const row = { id: '9007199254740993', values: { fio: 'Запись', initiator: 'Инициатор' }, files: [] };
  const remote = await loopback(t, {
    createRecord: (_call, callback) => callback(null, row),
    updateRecord: (_call, callback) => callback(null, row),
    deleteRecord: (_call, callback) => callback(null, { deleted: false }),
  });
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  assert.deepEqual(await repo.createRecord({ values: { fio: 'Запись', initiator: 'Инициатор' } }), row);
  assert.equal((await repo.updateRecord({ rowId: row.id, values: { initiator: '', note: '' } })).id, row.id);
  await assert.rejects(repo.deleteRecord({ rowId: row.id }), /подтвердил/);
  assert.deepEqual(remote.requests.map(call => call.key), ['client-secret', 'client-secret', 'client-secret']);
  assert.deepEqual(required(remote.requests[0]).request, { values: { fio: 'Запись', initiator: 'Инициатор' } });
  assert.deepEqual(required(remote.requests[1]).request, { id: row.id, values: { initiator: '', note: '' }, expected_values: {} });
});

test('a conflicting edit carries the original value over gRPC and keeps the local draft', async t => {
  const remote = await loopback(t, {
    updateRecord: (_call, callback) => callback({ code: grpc.status.ABORTED, message: 'internal detail' }),
  });
  const main = new RecordsService({ repository: repository(t, { getResolvedConfig: async () => config(remote.endpoint) }) });
  const state = createRecordsState();
  const workflow = createRecordsWorkflow({ state, service: new RendererRecordsService({ getApi: () => main }) });
  await workflow.initialize();
  workflow.requestEdit(required(state.rows[0]));
  workflow.setEditorValue('number', '+002');
  await workflow.saveRecord();
  assert.deepEqual(required(remote.requests.at(-1)).request.expected_values, { number: '+001' });
  assert.match(state.editorError, /обновите/i);
  assert.doesNotMatch(state.editorError, /internal detail/);
  assert.equal(required(state.editor).values.number, '+002');
  assert.equal(state.editorBusy, false);
  assert.deepEqual(state.pendingRows, []);
});

test('servers without CRUD capability fields keep editing disabled', async t => {
  const remote = await loopback(t, { getCapabilities: (_call, callback) => callback(null, { available: true, list: true }) });
  const result = await repository(t, { getResolvedConfig: async () => config(remote.endpoint) }).getCapabilities();
  assert.equal(result.list, true);
  assert.equal(result.create, false);
  assert.equal(result.update, false);
  assert.equal(result.delete, false);
});

test('uploads stream an atomic batch with one header per file, exact binary bytes and file deadlines', async t => {
  const frames: UploadChunk__Output[] = [];
  const bytes = Buffer.alloc(130000, 171);
  const remote = await loopback(t, { uploadFiles: (call, callback) => {
    call.on('data', (frame: UploadChunk__Output) => frames.push(frame));
    call.on('end', () => callback(null, { files: [{ ...metadata, size: String(bytes.length) }, { id: 'b', name: 'файл-1.dat', size: '0', mime_type: '' }] }));
  } });
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  const before = Date.now();
  const result = await repo.uploadFiles({ rowId: '7', files: await localFiles(t, [bytes, Buffer.alloc(0)]) });
  assert.equal(result.files.length, 2);
  assert.deepEqual(frames.filter(frame => frame.chunk === 'header').map(frame => frame.header), [
    { row_id: '7', name: 'отчёт.bin', size: '130000', mime_type: '' },
    { row_id: '7', name: 'файл-1.dat', size: '0', mime_type: '' },
  ]);
  assert.deepEqual(Buffer.concat(frames.filter(frame => frame.chunk === 'data').map(frame => required(frame.data))), bytes);
  assert.ok(frames.filter(frame => frame.chunk === 'data').every(frame => required(frame.data).length <= 65536));
  assert.ok(required(remote.requests[0]).deadline >= before + 119000);
  assert.equal(required(remote.requests[0]).key, 'client-secret');
});

test('oversize upload batches are rejected before opening a transport or reading contents', async t => {
  let connections = 0;
  const repo = repository(t, { getResolvedConfig: async () => { connections += 1; return config('unused:1'); } });
  const base = { path: 'never-read', name: 'large.bin', size: 26214401 };
  await assert.rejects(repo.uploadFiles({ rowId: '7', files: [base] }), /25|размер/);
  await assert.rejects(repo.uploadFiles({ rowId: '7', files: Array.from({ length: 21 }, () => ({ ...base, size: 1 })) }), /20|количество/);
  await assert.rejects(repo.uploadFiles({ rowId: '7', files: Array.from({ length: 5 }, () => ({ ...base, size: 26214400 })) }), /100|размер/);
  assert.equal(connections, 0);
});

test('upload backpressure prevents further file chunks until the transport drains', async t => {
  let maximumQueued = 0;
  let closed = 0;
  class Client extends RecordStub {
    override uploadFiles(_metadata: grpc.Metadata, _options: unknown, callback: grpc.requestCallback<import('../../../.cache/proto/matrix/records/v1/Files').Files__Output>) {
      const call = new Writable({ objectMode: true, highWaterMark: 1, write(_frame, _encoding, done) { setImmediate(done); }, final(done) { callback(null, { files: [{ ...metadata, size: '140000' }] }); done(); } });
      const write = call.write.bind(call);
      call.write = frame => { const result = write(frame); maximumQueued = Math.max(maximumQueued, call.writableLength); return result; };
      return Object.assign(call, { cancel: () => call.destroy() });
    }
    close() { closed += 1; }
  }
  const repo = repository(t, { getResolvedConfig: async () => config('unused:1') }, { loadProto: () => ({ matrix: { records: { v1: { Records: Client } } } }) });
  await repo.uploadFiles({ rowId: '7', files: await localFiles(t, [Buffer.alloc(140000, 3)]) });
  assert.equal(maximumQueued, 1);
  assert.equal(closed, 1);
});

test('upload preserves the remote denial when cancellation interrupts a local file read', async t => {
  class Client extends RecordStub {
    override uploadFiles(...[, , callback]: Parameters<ClientPort['uploadFiles']>) {
      const call = new Writable({ objectMode: true, write(_frame, _encoding, done) { done(); } });
      process.nextTick(() => callback(Object.assign(new Error('private path'), {
        code: grpc.status.PERMISSION_DENIED,
        details: 'private path',
        metadata: new grpc.Metadata(),
      })));
      return Object.assign(call, { cancel: () => call.destroy() });
    }
    close() {}
  }
  const repo = repository(t, { getResolvedConfig: async () => config('unused:1') }, { loadProto: () => ({ matrix: { records: { v1: { Records: Client } } } }) });
  const files = await localFiles(t);
  await assert.rejects(repo.uploadFiles({ rowId: '7', files }), { message: 'Недостаточно прав для операции с записями.' });
});

test('upload errors and mismatched confirmation metadata never report a partial batch as successful', async t => {
  const files = await localFiles(t);
  for (const response of [{ files: [] }, { files: [{ ...metadata, size: '2' }] }]) {
    const remote = await loopback(t, { uploadFiles: (call, callback) => { call.resume(); call.on('end', () => callback(null, response)); } });
    const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
    await assert.rejects(repo.uploadFiles({ rowId: '7', files }), /подтвердил|ответ/);
  }
  const remote = await loopback(t, { uploadFiles: (_call, callback) => callback({ code: grpc.status.PERMISSION_DENIED, details: 'private filesystem path' }) });
  await assert.rejects(repository(t, { getResolvedConfig: async () => config(remote.endpoint) }).uploadFiles({ rowId: '7', files }), error => error instanceof Error && /прав/.test(error.message) && !error.message.includes('private'));
});

test('download returns bytes after metadata and validates the declared size', async t => {
  const remote = await loopback(t);
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  const download = await repo.downloadFile({ rowId: '7', fileId });
  assert.equal(download.name, 'отчёт.bin');
  const chunks = [];
  for await (const chunk of download.stream) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), Buffer.from([0, 255, 7]));
  assert.deepEqual(required(remote.requests[0]).request, { row_id: '7', file_id: fileId });
  for (const frames of [[{ data: Buffer.from([1]) }], [{ file: metadata }, { data: Buffer.from([1]) }], [{ file: metadata }, { data: Buffer.alloc(4) }], [{ file: metadata }, { file: metadata }]]) {
    const invalid = await loopback(t, { downloadFile: call => { for (const frame of frames) call.write(frame); call.end(); } });
    const adapter = repository(t, { getResolvedConfig: async () => config(invalid.endpoint) });
    await assert.rejects(async () => {
      const result = await adapter.downloadFile({ rowId: '7', fileId });
      for await (const _chunk of result.stream) { /* consume */ }
    }, /ответ|размер|метаданн/i);
  }
});

test('file operations preserve a configured timeout longer than the transfer minimum', async t => {
  const remote = await loopback(t);
  const repo = repository(t, { getResolvedConfig: async () => ({ ...config(remote.endpoint), connectionTimeoutMs: 180000 }) });
  const before = Date.now();
  const download = await repo.downloadFile({ rowId: '7', fileId });
  for await (const _chunk of download.stream) { /* consume and release the transport */ }
  assert.ok(required(remote.requests[0]).deadline >= before + 179000);
  assert.ok(required(remote.requests[0]).deadline <= Date.now() + 180000);
});

test('waiting for the save dialog keeps download buffering bounded and destroying the source cancels gRPC', async t => {
  let produced = 0;
  let cancelled = 0;
  let closed = 0;
  class Client extends RecordStub {
    override downloadFile() {
      const call = new Readable({ objectMode: true, highWaterMark: 1, read() {
        produced += 1;
        if (produced === 1) this.push({ file: { ...metadata, size: String(300 * 65536) } });
        else if (produced <= 301) this.push({ data: Buffer.alloc(65536) });
        else this.push(null);
      } });
      return Object.assign(call, { cancel: () => { cancelled += 1; call.destroy(); } });
    }
    close() { closed += 1; }
  }
  const repo = repository(t, { getResolvedConfig: async () => config('unused:1') }, { loadProto: () => ({ matrix: { records: { v1: { Records: Client } } } }) });
  const download = await repo.downloadFile({ rowId: '7', fileId });
  await nextTurn();
  assert.ok(produced < 10, `only bounded read-ahead is permitted, received ${produced} frames`);
  download.stream.destroy();
  await nextTurn();
  assert.equal(cancelled, 1);
  assert.equal(closed, 1);
});

test('destroying a partially consumed download immediately cancels a stalled next frame', async t => {
  let readCalls = 0;
  let cancelled = 0;
  let closed = 0;
  class Client extends RecordStub {
    override downloadFile() {
      const call = new Readable({ objectMode: true, highWaterMark: 1, read() {
        readCalls += 1;
        if (readCalls === 1) this.push({ file: metadata });
        else if (readCalls === 2) this.push({ data: Buffer.from([9]) });
        // The next read stalls until cancellation, as a disconnected server can.
      } });
      return Object.assign(call, { cancel: () => { cancelled += 1; call.destroy(); } });
    }
    close() { closed += 1; }
  }
  const repo = repository(t, { getResolvedConfig: async () => config('unused:1') }, { loadProto: () => ({ matrix: { records: { v1: { Records: Client } } } }) });
  const { stream } = await repo.downloadFile({ rowId: '7', fileId });
  stream.on('error', () => {});
  const firstChunk = await new Promise(resolve => stream.once('data', resolve));
  assert.deepEqual(firstChunk, Buffer.from([9]));
  await nextTurn();
  assert.equal(readCalls, 3);
  stream.destroy();
  assert.equal(cancelled, 1, 'destroy must cancel before waiting for the pending iterator');
  assert.equal(closed, 1, 'destroy must release the transport immediately');
});

test('handler shutdown cancels active repository RPCs and rejects new requests', async t => {
  const { promise: pending, resolve: started } = Promise.withResolvers<void>();
  const remote = await loopback(t, { listRecords: () => started() });
  const repo = repository(t, { getResolvedConfig: async () => config(remote.endpoint) });
  const handler = new RecordsHandler(new RecordsService({ repository: repo }), { assertSender: () => {} });
  const request = repo.list({ query: '', sort: null, page: 1, pageSize: 25 });
  const rejected = assert.rejects(request, /отмен|закрыт/);
  await pending;
  await handler.shutdown();
  await rejected;
  await assert.rejects(repo.list({ query: '', sort: null, page: 1, pageSize: 25 }), /закрыт/);
});
