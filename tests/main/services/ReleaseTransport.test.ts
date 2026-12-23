import { grpc } from '../../../src/main/utils/grpcLoader.ts';
import { required } from './RendererFixtures.ts';
import { fixtureConnection } from './GrpcFixtures.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { GrpcReleaseRepository } from '../../../src/main/services/updates/GrpcReleaseRepository.ts';
import { preloadFixture } from './PreloadFixtures.ts';
import { IPC_CHANNELS } from '../../../src/shared/constants/ipcChannels.ts';
import { validateRelease } from '../../../src/main/services/updates/releasePolicy.ts';

const data = Buffer.from('test release');
const target = { platform: 'win32', arch: 'x64', kind: 'portable' };
const raw = { ...target, version: '1.1.0', name: 'Matrix.exe', size: String(data.length), sha256: createHash('sha256').update(data).digest('hex'), published_at: '', notes: '' };
function fixture(frames = [{ release: raw }, { data }]) {
  const config = { endpoint: 'localhost:50051', apiKey: 'test-key', caCertificate: Buffer.from('test cert'), connectionTimeoutMs: 2000 };
  type Metadata = grpc.Metadata;
  const credentials = grpc.credentials.createInsecure();
  type Request = typeof target & { sha256?: string };
  const calls: { request: Request; metadata: Metadata; options: unknown }[] = []; let closed = 0;
  class Client {
    constructor(endpoint: string, certificate: grpc.ChannelCredentials) { assert.equal(endpoint, config.endpoint); assert.equal(certificate, credentials); }
    getLatest(request: Request, metadata: Metadata, options: unknown, callback: grpc.requestCallback<typeof raw>) { calls.push({ request, metadata, options }); queueMicrotask(() => callback(null, raw)); return { cancel() {} }; }
    download(request: Request, metadata: Metadata, options: unknown) { calls.push({ request, metadata, options }); const stream = Readable.from(frames); return Object.assign(stream, { cancel: () => stream.destroy() }); }
    close() { closed++; }
  }
  Object.assign(Client.prototype.getLatest, { path: '/matrix.releases.v1.Releases/GetLatest' });
  Object.assign(Client.prototype.download, { path: '/matrix.releases.v1.Releases/Download' });
  const signed: string[] = [];
  const signDeviceRequest = (method: string) => { signed.push(method); return { 'device-proof': method }; };
  const dependencies = {
    grpc: { ...grpc, credentials: { ...grpc.credentials, createSsl(value?: Buffer | null) {
      assert.deepEqual(value, config.caCertificate);
      return credentials;
    } } },
    loadProto: () => ({ matrix: { releases: { v1: { Releases: Client } } } }),
  };
  const repository = new GrpcReleaseRepository({
    connectionService: fixtureConnection({ getResolvedConfig: async () => ({ ...config, signDeviceRequest }) }),
    dependencies,
  });
  return { repository, config, calls, signed, closed: () => closed };
}
test('release transport authenticates exact methods and validates header before yielding bytes', async () => {
  const f = fixture();
  const release = validateRelease(await f.repository.getLatest(target), target);
  const chunks = [];
  for await (const chunk of f.repository.download(release, { signal: new AbortController().signal })) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), data);
  assert.deepEqual(f.signed, ['/matrix.releases.v1.Releases/GetLatest', '/matrix.releases.v1.Releases/Download']);
  assert.equal(required(f.calls[1]).metadata.get('x-api-key')[0], 'test-key');
  assert.equal(required(f.calls[1]).request.sha256, raw.sha256);
  assert.equal(f.closed(), 2);
});
test('changed server settings or mismatched metadata cannot supply a previously advertised update', async () => {
  const f = fixture();
  const release = validateRelease(await f.repository.getLatest(target), target);
  f.config.endpoint = 'changed.invalid:50051';
  await assert.rejects(async () => { for await (const _ of f.repository.download(release, { signal: new AbortController().signal })) {} });
  for (const frames of [[{ data }], [{ release: { ...raw, version: '2.0.0' } }, { data }], [{ release: raw }, { release: raw }]]) {
    const broken = fixture(frames);
    await broken.repository.getLatest(target);
    await assert.rejects(async () => { for await (const _ of broken.repository.download(release, { signal: new AbortController().signal })) {} });
    assert.equal(broken.closed(), 2);
  }
});
test('update preload exposes no paths or arbitrary channels and strips Electron events', async () => {
  type Listener = (event: unknown, payload: {status: string}) => void;
  let request; let listener: Listener | undefined; let removed;
  const { updateAPI } = preloadFixture({ invoke: async (...args: unknown[]) => { request = args; }, on: (_: string, fn: Listener) => { listener = fn; }, removeListener: (_: string, fn: Listener) => { removed = fn; } });
  await Reflect.apply(updateAPI.install, null, ['malicious.exe']);
  assert.deepEqual(request, [IPC_CHANNELS.update.install]);
  let received;
  const stop = updateAPI.onState((...args) => { received = args; });
  required(listener)({ sender: 'secret' }, { status: 'ready' });
  assert.deepEqual(received, [{ status: 'ready' }]);
  stop(); assert.equal(removed, listener);
  assert.equal(Reflect.get(updateAPI, 'invoke'), undefined);
});
