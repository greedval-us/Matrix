import { grpc, loadProto } from '../../utils/grpcLoader.ts';
import { createApiKeyMetadata, createGrpcChannelOptions, deadlineAfter, rpcPath } from '../../utils/grpcConnection.ts';
import { grpcError } from './searchErrors.ts';
import type { GrpcConfig, GrpcConnection, ClientConstructor } from '../../utils/grpcConnection';
import type { Call, EventStream } from './searchStreams';
import type { ConnectionDraft, IndexStatus, CatalogRow } from '../../../shared/ipc/search';
import type { SearchRequest } from '../../../../.cache/proto/base_search/SearchRequest';
import type { DatabaseAllClient } from '../../../../.cache/proto/database_all/DatabaseAll';

interface BaseSearchesClient {
  close(): void;
  waitForReady(deadline: Date, ready: (error?: Error) => void): void;
  getIndexStatus(request: object, metadata: grpc.Metadata, options: grpc.CallOptions, callback: grpc.requestCallback<IndexStatus>): void;
  streamSearch(request: SearchRequest, metadata: grpc.Metadata): Call;
}

interface DatabaseClient {
  close(): void;
  streamDatabaseAll(request: Parameters<DatabaseAllClient['streamDatabaseAll']>[0], metadata: grpc.Metadata):
    EventStream<CatalogRow>;
}

type SearchLoader = (name: 'base_search.proto' | 'database_all.proto') =>
  { base_search: { BaseSearches: ClientConstructor<BaseSearchesClient> } }
  | { database_all: { DatabaseAll: ClientConstructor<DatabaseClient> } };

interface Clients {
  config: GrpcConfig;
  search: BaseSearchesClient;
  database: DatabaseClient;
}

export interface ConnectionOptions {
  connectionService: GrpcConnection;
  configOverride?: ConnectionDraft | undefined;
  dependencies?: { grpc?: typeof grpc; loadProto?: SearchLoader };
}

const SEARCH_KEEPALIVE_OPTIONS = Object.freeze({
  "grpc.keepalive_time_ms": 60000,
  "grpc.keepalive_timeout_ms": 10000,
});

const closedClientError = () => new Error("Клиент поиска закрыт");

export class SearchConnection {
  private readonly connectionService: ConnectionOptions['connectionService'];
  private readonly configOverride: ConnectionDraft;
  private readonly grpc: typeof grpc;
  private readonly loadProto: SearchLoader;
  private readonly closedTransports = new WeakSet<{ close(): void }>();
  private generation = 0;
  private connectionPromise: Promise<IndexStatus> | null = null;
  private clients: Clients | null = null;

  constructor({ connectionService, configOverride = {}, dependencies = {} }: ConnectionOptions) {
    this.connectionService = connectionService;
    this.configOverride = configOverride;
    this.grpc = dependencies.grpc || grpc;
    this.loadProto = dependencies.loadProto || loadProto;
  }

  get ready() { return this.clients !== null && !this.connectionPromise; }
  get searchClient() { return this.clients?.search ?? null; }
  get cancelledCode() { return this.grpc.status.CANCELLED; }

  get current() {
    if (!this.clients) throw new Error("Соединение с сервером не установлено");
    return this.clients;
  }

  connect() {
    if (this.connectionPromise) return this.connectionPromise;
    const generation = this.generation;
    const connecting = this.openConnection(generation);
    const pending = connecting.finally(() => {
      if (this.connectionPromise === pending) this.connectionPromise = null;
    });
    this.connectionPromise = pending;
    return pending;
  }

  private async openConnection(generation: number) {
    let clients = this.clients;
    let opening: BaseSearchesClient | undefined;
    try {
      if (!clients) {
        const config = await this.connectionService.getResolvedConfig(this.configOverride);
        if (generation !== this.generation) throw closedClientError();
        const credentials = this.grpc.credentials.createSsl(config.caCertificate);
        const options = createGrpcChannelOptions(config, SEARCH_KEEPALIVE_OPTIONS);
        const base = this.loadProto("base_search.proto");
        const catalog = this.loadProto("database_all.proto");
        if (!('base_search' in base) || !('database_all' in catalog)) throw new Error('Invalid gRPC search descriptors');
        opening = new base.base_search.BaseSearches(config.endpoint, credentials, options);
        const database = new catalog.database_all.DatabaseAll(config.endpoint, credentials, options);
        clients = { config, search: opening, database };
        this.clients = clients;
        const search = opening;
        await new Promise<void>((resolve, reject) => {
          search.waitForReady(deadlineAfter(config.connectionTimeoutMs), error => error ? reject(error) : resolve());
        });
      }
      if (generation !== this.generation) throw closedClientError();
      const status = await this.getIndexStatus();
      if (generation !== this.generation) throw closedClientError();
      return status;
    } catch (error) {
      // Failed refreshes leave existing clients intact. A stale connection owns only its original transports.
      if (opening) {
        try { this.closeTransports(opening, clients?.database); } catch {}
        if (this.clients === clients) this.clients = null;
      }
      throw generation !== this.generation ? closedClientError() : grpcError(error);
    }
  }

  createMetadata(method: object) {
    // grpc-js adds path to the generated method at runtime.
    return createApiKeyMetadata(this.grpc, this.current.config, rpcPath(method));
  }

  async getIndexStatus(): Promise<IndexStatus> {
    const { search, config } = this.current;
    return new Promise((resolve, reject) => {
      search.getIndexStatus({}, this.createMetadata(search.getIndexStatus), { deadline: deadlineAfter(config.connectionTimeoutMs) },
        (error, response) => {
          if (error) reject(grpcError(error));
          else if (response) resolve(response);
          else reject(new Error("Сервер не вернул статус индекса"));
        });
    });
  }

  private closeTransports(...clients: ({ close(): void } | undefined)[]) {
    let failure;
    for (const client of clients) {
      if (!client || this.closedTransports.has(client)) continue;
      this.closedTransports.add(client);
      try { client.close(); } catch (error) { failure ||= error; }
    }
    if (failure) throw failure;
  }

  close() {
    this.generation += 1;
    this.connectionPromise = null;
    const clients = this.clients;
    this.clients = null;
    if (clients) this.closeTransports(clients.search, clients.database);
  }
}
