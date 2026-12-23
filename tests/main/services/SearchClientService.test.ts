import { indexStatus, required } from './RendererFixtures.ts';
import { Readable } from 'node:stream';
import type { SearchRequest } from '../../../.cache/proto/base_search/SearchRequest';
import { fixtureConnection } from './GrpcFixtures.ts';
import assert from "node:assert/strict";
import test from "node:test";
import { grpc, loadProto as loadRealProto } from "../../../src/main/utils/grpcLoader.ts";

import {
  grpcError,
  SearchClientService,
} from "../../../src/main/services/SearchClientService.ts";

type StatusCallback = grpc.requestCallback<ReturnType<typeof indexStatus>>;
function methodPath(method: object) {
  assert.ok('path' in method && typeof method.path === 'string');
  return method.path;
}

class SearchCall extends Readable {
  override _read() {}
  cancel() {
    this.emit("error", { code: 1, details: "Cancelled" });
  }
}

test("search client streams every server item in bounded renderer chunks", async () => {
  let capturedRequest: SearchRequest | undefined;
  let capturedEndpoint;
  let capturedOptions: grpc.ChannelOptions | undefined;
  let capturedApiKey;
  class BaseSearchClient {
    constructor(endpoint: string, _credentials: unknown, options: grpc.ChannelOptions) {
      capturedEndpoint = endpoint;
      capturedOptions = options;
    }
    waitForReady(_deadline: Date, callback: () => void) { callback(); }
    getIndexStatus(_request: unknown, _metadata: unknown, _options: unknown, callback: StatusCallback) {
      callback(null, indexStatus({ status: "running", indexed_shards: 10, total_shards: 128 }));
    }
    streamSearch(request: SearchRequest, metadata: grpc.Metadata) {
      capturedApiKey = metadata.get('x-api-key')[0];
      capturedRequest = request;
      const call = new SearchCall();
      queueMicrotask(() => {
        for (let index = 0; index < 205; index += 1) {
          call.emit("data", { object_data: { source_name: "number_mail", fields: {} } });
        }
        call.emit("data", { meta: { total_hits: "205", returned_hits: "205" } });
        call.emit("end");
      });
      return call;
    }
    close() {}
  }
  class DatabaseClient { close() {} streamDatabaseAll(): never { throw new Error('Unexpected catalog query'); } }
  const fakeGrpc = { ...grpc, credentials: { ...grpc.credentials, createSsl: () => grpc.credentials.createInsecure() } };
  const loadProto = (name: string) => name === "base_search.proto"
    ? { base_search: { BaseSearches: BaseSearchClient } }
    : { database_all: { DatabaseAll: DatabaseClient } };
  const connectionService = {
    getResolvedConfig: async () => ({
      endpoint: "matrix.local:50051",
      tlsServerName: "server.example.test",
      apiKey: "secret",
      caCertificate: Buffer.from("certificate"),
      pageSize: 1000,
      connectionTimeoutMs: 1000,
    }),
  };
  const service = new SearchClientService({
    connectionService: fixtureConnection(connectionService),
    dependencies: { grpc: fakeGrpc, loadProto },
  });
  const chunks: number[] = [];

  const meta = await service.search(
    { number: "70000000000" },
    { onChunk: (items) => { chunks.push(items.length); } }
  );

  assert.equal(required(capturedRequest).limit, 1000);
  assert.equal(capturedEndpoint, "matrix.local:50051");
  assert.equal(required(capturedOptions)["grpc.ssl_target_name_override"], "server.example.test");
  assert.equal(required(capturedOptions)["grpc.default_authority"], "server.example.test");
  assert.equal(required(capturedOptions)["grpc.keepalive_time_ms"], 60000);
  assert.equal(required(capturedOptions)["grpc.keepalive_timeout_ms"], 10000);
  assert.equal(required(capturedOptions)["grpc.max_receive_message_length"], 33554432);
  assert.equal(capturedApiKey, "secret");
  assert.equal(required(capturedRequest).number, "70000000000");
  assert.deepEqual(chunks, [100, 100, 5]);
  assert.equal(meta.returned_hits, "205");

  await service.search({ number: "70000000000", limit: 10000 });
  assert.equal(required(capturedRequest).limit, 10000);
  await service.search({ number: "70000000000", limit: 50 });
  assert.equal(required(capturedRequest).limit, 50);
  for (const limit of [0, 49, 10001, 1000.5, "10000", null, NaN, Infinity]) {
    await assert.rejects(service.search({ number: "70000000000", limit }), /Лимит поиска/);
    assert.equal(required(capturedRequest).limit, 50, "invalid limits never reach streamSearch");
  }
  await service.search({ number: "70000000000" });
  assert.equal(required(capturedRequest).limit, 1000, "a report request does not change the configured default");
  await service.dispose();
});

test("connection deadline errors are explained to the user", () => {
  assert.match(grpcError({ code: 4 }).message, /Не удалось подключиться/);
});

test("device proofs use the generated method path for status, search, and catalog", async () => {
  const paths: string[] = [];
  const received: (grpc.MetadataValue | undefined)[] = [];
  const apiKey = `mxk_${"A".repeat(43)}`;
  class BaseSearchClient {
    waitForReady(_deadline: Date, callback: () => void) { callback(); }
    getIndexStatus(_request: unknown, metadata: grpc.Metadata, _options: unknown, callback: StatusCallback) {
      received.push(metadata.get("x-api-key")[0]);
      callback(null, indexStatus({ status: "completed" }));
    }
    streamSearch(_request: unknown, metadata: grpc.Metadata) {
      received.push(metadata.get("x-api-key")[0]);
      const call = new SearchCall();
      queueMicrotask(() => call.emit("end"));
      return call;
    }
    close() {}
  }
  class DatabaseClient {
    streamDatabaseAll(_request: unknown, metadata: grpc.Metadata) {
      received.push(metadata.get("x-api-key")[0]);
      const call = new SearchCall();
      queueMicrotask(() => call.emit("end"));
      return call;
    }
    close() {}
  }
  const Search = loadRealProto("base_search.proto").base_search.BaseSearches;
  const Database = loadRealProto("database_all.proto").database_all.DatabaseAll;
  const methods: ("getIndexStatus" | "streamSearch")[] = ["getIndexStatus", "streamSearch"];
  for (const method of methods) Object.assign(BaseSearchClient.prototype[method], { path: methodPath(Search.prototype[method]) });
  Object.assign(DatabaseClient.prototype.streamDatabaseAll, { path: methodPath(Database.prototype.streamDatabaseAll) });
  const service = new SearchClientService({
    connectionService: fixtureConnection({
      getResolvedConfig: async () => ({
        apiKey, endpoint: "matrix.local:50051", pageSize: 1000, connectionTimeoutMs: 1000,
        signDeviceRequest(methodPath: string) { paths.push(methodPath); return { "x-matrix-device-nonce": `proof-${paths.length}` }; },
      }),
    }),
    dependencies: {
      grpc: { ...grpc, credentials: { ...grpc.credentials, createSsl: () => grpc.credentials.createInsecure() } },
      loadProto: (name: string) => name === "base_search.proto"
        ? { base_search: { BaseSearches: BaseSearchClient } }
        : { database_all: { DatabaseAll: DatabaseClient } },
    },
  });
  try {
    await service.search({ number: "70000000000" });
    await service.listDatabases();
    await service.getIndexStatus();
  } finally { await service.dispose(); }
  assert.deepEqual(paths, [
    methodPath(Search.prototype.getIndexStatus), methodPath(Search.prototype.streamSearch),
    methodPath(Search.prototype.getIndexStatus), methodPath(Database.prototype.streamDatabaseAll),
    methodPath(Search.prototype.getIndexStatus),
  ]);
  assert.deepEqual(received, Array(5).fill(apiKey));
});

test("an already activated device key has a distinct connection error", () => {
  assert.match(grpcError({ code: grpc.status.PERMISSION_DENIED, details: "API key is already bound to another device" }).message,
    /ключ.*привязан.*другому компьютеру/i);
  assert.doesNotMatch(grpcError({ code: grpc.status.PERMISSION_DENIED, details: "Other issue" }).message, /другому компьютеру/i);
});
