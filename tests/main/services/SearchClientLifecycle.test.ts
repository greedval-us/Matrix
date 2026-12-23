import { Readable } from 'node:stream';
import { grpc } from '../../../src/main/utils/grpcLoader.ts';
import { indexStatus } from './RendererFixtures.ts';
import type { Call } from '../../../src/main/services/search/searchStreams';
import { required } from './RendererFixtures.ts';
import { fixtureConnection } from './GrpcFixtures.ts';
import type { SearchItem, SearchQuery } from '../../../src/shared/ipc/search';
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { SearchClientService } from "../../../src/main/services/SearchClientService.ts";

type StatusCallback = grpc.requestCallback<ReturnType<typeof indexStatus>>;
class MockCall extends Readable {
  override _read() {}
  cancelled = false;
  cancel() { this.cancelled = true; this.emit('error', { code: 1 }); }
}

function fixture({ failDatabase = false } = {}) {
  const clients: (SearchClient | DatabaseClient)[] = [];
  const calls: MockCall[] = [];
  const config = Promise.withResolvers<{ endpoint: string; apiKey: string; pageSize: number; connectionTimeoutMs: number }>();
  class SearchClient {
    closed = 0;
    failStatus = false;
    constructor() { this.closed = 0; clients.push(this); }
    waitForReady(_deadline: Date, callback: () => void) { callback(); }
    getIndexStatus(_request: unknown, _metadata: unknown, _options: unknown, callback: StatusCallback) {
      if (this.failStatus) callback(Object.assign(new Error('status unavailable'), { details: 'status unavailable', metadata: new grpc.Metadata(), code: grpc.status.UNAVAILABLE }));
      else callback(null, indexStatus({ status: "running" }));
    }
    streamSearch(_request: SearchQuery & { supports_large_results?: boolean }): Call {
      const call = new MockCall();
      calls.push(call);
      return call;
    }
    close() { this.closed += 1; }
  }
  class DatabaseClient {
    streamDatabaseAll(): never { throw new Error('Unexpected catalog query'); }
    closed = 0;
    constructor() { if (failDatabase) throw new Error("constructor failure"); this.closed = 0; clients.push(this); }
    close() { this.closed += 1; }
  }
  const service = new SearchClientService({
    connectionService: fixtureConnection({ getResolvedConfig: () => config.promise }),
    dependencies: {
      grpc: { ...grpc, credentials: { ...grpc.credentials, createSsl: () => grpc.credentials.createInsecure() } },
      loadProto: (name: string) => name === "base_search.proto"
        ? { base_search: { BaseSearches: SearchClient } }
        : { database_all: { DatabaseAll: DatabaseClient } },
    },
  });
  return { service, clients: Object.assign(clients, {
    getSearch() {
      const client = clients[0];
      assert.ok(client instanceof SearchClient);
      return client;
    },
  }), calls, ready() { config.resolve({ endpoint: "host:50051", apiKey: "secret", pageSize: 1000, connectionTimeoutMs: 1000 }); } };
}

test("simultaneous connects share one pair of transports", async () => {
  const { service, clients, ready } = fixture();
  const first = service.connect();
  const second = service.connect();
  ready();
  assert.deepEqual(await Promise.all([first, second]), [indexStatus({ status: "running" }), indexStatus({ status: "running" })]);
  assert.equal(clients.length, 2);
  await service.dispose();
  assert.deepEqual(clients.map((client) => client.closed), [1, 1]);
});

test("a failed status refresh keeps an established transport available for retry", async () => {
  const { service, clients, ready } = fixture();
  ready();
  await service.connect();
  clients.getSearch().failStatus = true;
  await assert.rejects(service.connect(), /status unavailable/);
  assert.equal(service.searchClient, clients[0]);
  assert.deepEqual(clients.map((client) => client.closed), [0, 0]);
  clients.getSearch().failStatus = false;
  assert.deepEqual(await service.connect(), indexStatus({ status: "running" }));
  await service.dispose();
});

test("a connected search session streams each batch query without an extra status RPC", async () => {
  const { service, clients, calls, ready } = fixture();
  ready();
  await service.connect();
  let extraStatusCalls = 0;
  const originalStatus = clients.getSearch().getIndexStatus.bind(clients[0]);
  clients.getSearch().getIndexStatus = (...args) => { extraStatusCalls++; originalStatus(...args); };
  for (const number of ["70000000000", "71111111111"]) {
    const pending = service.search({ number });
    await new Promise(resolve => setImmediate(resolve));
    required(calls.at(-1)).emit("end");
    await pending;
  }
  assert.equal(extraStatusCalls, 0);
  await service.getIndexStatus();
  assert.equal(extraStatusCalls, 1);
  await service.dispose();
});

test("dispose invalidates a connection still resolving configuration", async () => {
  const { service, clients, ready } = fixture();
  const pending = service.connect();
  const rejected = assert.rejects(pending, /закрыт/);
  await service.dispose();
  ready();
  await rejected;
  assert.equal(service.searchClient, null);
  assert.ok(clients.every((client) => client.closed === 1));
});

test("partial transport construction is cleaned when the second constructor fails", async () => {
  const { service, clients, ready } = fixture({ failDatabase: true });
  const pending = service.connect();
  ready();
  await assert.rejects(pending, /constructor failure/);
  assert.deepEqual(clients.map((client) => client.closed), [1]);
  assert.equal(service.searchClient, null);
});

test("chunk callback failure rejects search, cancels its stream and permits another search", async () => {
  const { service, calls, ready } = fixture();
  ready();
  const pending = service.search({ number: "123" }, { onChunk() { throw new Error("renderer gone"); } });
  const rejected = assert.rejects(pending, /renderer gone/);
  await new Promise((resolve) => setImmediate(resolve));
  for (let index = 0; index < 100; index += 1) required(calls[0]).emit("data", { object_data: {} });
  await rejected;
  assert.equal(required(calls[0]).cancelled, true);
  assert.equal(service.activeCall, null);
  const next = service.search({ number: "456" });
  await new Promise((resolve) => setImmediate(resolve));
  required(calls[1]).emit("end");
  assert.deepEqual(await next, {});
  await service.dispose();
});

test("callback failure during final partial batch also settles and clears the active stream", async () => {
  const { service, calls, ready } = fixture();
  ready();
  const pending = service.search({ number: "123" }, { onChunk() { throw new Error("final batch failure"); } });
  const rejected = assert.rejects(pending, /final batch failure/);
  await new Promise((resolve) => setImmediate(resolve));
  required(calls[0]).emit("data", { object_data: {} });
  required(calls[0]).emit("end");
  await rejected;
  assert.equal(service.activeCall, null);
  await service.dispose();
});

test("stream failure remains the primary error if delivering buffered results also fails", async () => {
  const { service, calls, ready } = fixture();
  ready();
  const pending = service.search({ number: "123" }, { onChunk() { throw new Error("renderer gone"); } });
  const rejected = assert.rejects(pending, /transport failed/);
  await new Promise((resolve) => setImmediate(resolve));
  required(calls[0]).emit("data", { object_data: {} });
  required(calls[0]).emit("error", { details: "transport failed" });
  await rejected;
  assert.equal(service.activeCall, null);
  await service.dispose();
});

test("cancelling while configuration connects prevents a stream and the client remains reusable", async () => {
  const { service, calls, ready } = fixture();
  const pending = service.search({ number: "70000000000" });
  service.cancel();
  ready();
  assert.deepEqual(await pending, { cancelled: true });
  assert.equal(calls.length, 0);
  assert.equal(service.searchPending, false);
  const retry = service.search({ number: "71111111111" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 1);
  required(calls[0]).emit("end");
  assert.deepEqual(await retry, {});
  await service.dispose();
});

test("cancelling during a status refresh prevents sending a new search request", async () => {
  const { service, clients, calls, ready } = fixture();
  ready();
  await service.connect();
  let finishStatus: StatusCallback | undefined;
  clients.getSearch().getIndexStatus = (_request, _metadata, _options, callback) => { finishStatus = callback; };
  const refreshing = service.connect();
  const pending = service.search({ number: "70000000000" });
  service.cancel();
  required(finishStatus)(null, indexStatus({ status: "running" }));
  await refreshing;
  assert.deepEqual(await pending, { cancelled: true });
  assert.equal(calls.length, 0);
  await service.dispose();
});

test("a pending connection already owns the search slot and rejects duplicate requests", async () => {
  const { service, calls, ready } = fixture();
  const first = service.search({ number: "70000000000" });
  await assert.rejects(service.search({ number: "71111111111" }), /уже выполняется/);
  service.cancel();
  ready();
  assert.deepEqual(await first, { cancelled: true });
  assert.equal(calls.length, 0);
  await service.dispose();
});

test('disk write failure survives a throwing stream cancellation and releases the search slot', async () => {
  const { service, clients, ready } = fixture();
  ready();
  await service.connect();
  let cancelled = 0;
  clients.getSearch().streamSearch = () => Object.assign(new EventEmitter(), {
    async *[Symbol.asyncIterator]() {
      for (let i = 0; i < 100; i++) yield { field_labels: {}, object_data: { source_name: '', fields: {} } };
    },
    cancel() { cancelled++; throw new Error('cleanup error'); },
  });
  const failure = new Error('disk full');
  await assert.rejects(service.search({ number: '7978%' }, {
    supportsLargeResults: true,
    async onChunk() { throw failure; },
  }), error => error === failure);
  assert.equal(cancelled, 1);
  assert.equal(service.activeCall, null);
  assert.equal(service.searchPending, false);
  await service.dispose();
});

test('late stream events cannot deliver another batch after completion', async () => {
  const { service, calls, ready } = fixture();
  ready();
  const batches: SearchItem[][] = [];
  const search = service.search({ mail: 'test@example.org' }, { onChunk: items => { batches.push(items); } });
  await new Promise(resolve => setImmediate(resolve));
  const [call] = calls;
  assert.ok(call);
  call.emit('data', { object_data: {} });
  call.emit('data', { meta: { returned_hits: '1' } });
  call.emit('end');
  call.emit('data', { object_data: {} });
  call.emit('error', new Error('late error'));
  assert.deepEqual(await search, { returned_hits: '1' });
  assert.deepEqual(batches, [[{ object_data: {} }]]);
  await service.dispose();
});

test('large-result search advertises support and waits for each batch to reach disk', async () => {
  const { service, clients, ready } = fixture();
  ready();
  await service.connect();
  let produced = 0;
  const release = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const batches: number[] = [];
  clients.getSearch().streamSearch = request => {
    assert.equal(request.supports_large_results, true);
    const call = Object.assign(new EventEmitter(), {
      readableEnded: false,
      cancel() {},
      async *[Symbol.asyncIterator]() {
        while (produced < 130) {
          produced += 1;
          yield { field_labels: {}, object_data: { source_name: '', fields: { id: String(produced) } } };
        }
        yield { field_labels: {}, meta: { total_hits: '130', returned_hits: '130', indexed_shards: 0, total_shards: 0, partial: false, took_ms: 0 } };
        this.readableEnded = true;
      },
    });
    return call;
  };
  const search = service.search({ number: '7978%' }, {
    supportsLargeResults: true,
    async onChunk(items) {
      batches.push(items.length);
      if (batches.length === 1) {
        started.resolve(); await release.promise;
      }
    },
  });
  await started.promise;
  assert.equal(produced, 100);
  release.resolve();
  assert.deepEqual(await search, { total_hits: '130', returned_hits: '130', indexed_shards: 0, total_shards: 0, partial: false, took_ms: 0 });
  assert.deepEqual(batches, [100, 30]);
  await service.dispose();
});
