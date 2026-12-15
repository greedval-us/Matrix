import { grpc, loadProto } from "../utils/grpcLoader.js";
import { createApiKeyMetadata, createGrpcChannelOptions, deadlineAfter } from "../utils/grpcConnection.js";
import { createSearchRequest, SEARCH_FIELDS } from './search/searchRequest.js';
import { grpcError } from './search/searchErrors.js';
import { streamToDisk, streamToRenderer } from './search/searchStreams.js';

const SEARCH_KEEPALIVE_OPTIONS = Object.freeze({
  "grpc.keepalive_time_ms": 60000,
  "grpc.keepalive_timeout_ms": 10000,
});

const closedClientError = () => new Error("Клиент поиска закрыт");

export class SearchClientService {
  constructor({ connectionService, configOverride = {}, dependencies = {} }) {
    this.connectionService = connectionService;
    this.configOverride = configOverride;
    this.grpc = dependencies.grpc || grpc;
    this.loadProto = dependencies.loadProto || loadProto;
    this.searchClient = null;
    this.databaseClient = null;
    this.config = null;
    this.activeCall = null;
    this.cancelled = false;
    this.searchPending = false;
    this.connectionPromise = null;
    this.generation = 0;
    this.closedTransports = new WeakSet();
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

  async openConnection(generation) {
    let searchClient = this.searchClient;
    let databaseClient = this.databaseClient;
    const openingTransport = !searchClient || !databaseClient;
    try {
      let config = this.config;
      if (openingTransport) {
        config = await this.connectionService.getResolvedConfig(this.configOverride);
        if (generation !== this.generation) throw closedClientError();
        const credentials = this.grpc.credentials.createSsl(config.caCertificate);
        const options = createGrpcChannelOptions(config, SEARCH_KEEPALIVE_OPTIONS);
        const baseSearch = this.loadProto("base_search.proto").base_search;
        const databaseAll = this.loadProto("database_all.proto").database_all;
        searchClient = new baseSearch.BaseSearches(config.endpoint, credentials, options);
        databaseClient = new databaseAll.DatabaseAll(config.endpoint, credentials, options);
        this.config = config;
        this.searchClient = searchClient;
        this.databaseClient = databaseClient;
        await new Promise((resolve, reject) => {
          searchClient.waitForReady(deadlineAfter(config.connectionTimeoutMs), (error) => error ? reject(error) : resolve());
        });
      }
      if (generation !== this.generation) throw closedClientError();
      const status = await this.fetchIndexStatus(searchClient, config);
      if (generation !== this.generation) throw closedClientError();
      return status;
    } catch (error) {
      // A late completion owns only its original transports, never a replacement.
      if (openingTransport) {
        try { this.closeTransports(searchClient, databaseClient); } catch {}
        if (this.searchClient === searchClient) this.searchClient = null;
        if (this.databaseClient === databaseClient) this.databaseClient = null;
      }
      throw generation !== this.generation ? closedClientError() : grpcError(error);
    }
  }

  createMetadata(method, config = this.config) {
    return createApiKeyMetadata(this.grpc, config, method.path);
  }

  async search(payload, { onChunk, supportsLargeResults = false } = {}) {
    if (this.searchPending) throw new Error("Поиск в этой вкладке уже выполняется");
    this.searchPending = true;
    this.cancelled = false;
    try {
      if (!this.searchClient || this.connectionPromise) await this.connect();
      // Cancellation can arrive while TLS/status is still connecting, before a stream exists.
      if (this.cancelled) return { cancelled: true };
      const request = createSearchRequest(payload, this.config.pageSize, supportsLargeResults);
      const call = this.searchClient.streamSearch(request, this.createMetadata(this.searchClient.streamSearch));
      this.activeCall = call;
      const deliver = supportsLargeResults ? streamToDisk : streamToRenderer;
      return await deliver(call, {
        onChunk, isCancelled: () => this.cancelled, cancelledCode: this.grpc.status.CANCELLED,
      });
    } finally {
      this.activeCall = null;
      this.searchPending = false;
    }
  }

  async listDatabases(payload = {}) {
    await this.connect();
    return await new Promise((resolve, reject) => {
      const rows = [];
      const call = this.databaseClient.streamDatabaseAll({ request: String(payload.request || "") },
        this.createMetadata(this.databaseClient.streamDatabaseAll));
      call.on("data", (row) => rows.push(row));
      call.on("end", () => resolve(rows));
      call.on("error", (error) => reject(grpcError(error)));
    });
  }

  fetchIndexStatus(client, config) {
    return new Promise((resolve, reject) => {
      client.getIndexStatus({}, this.createMetadata(client.getIndexStatus, config), { deadline: deadlineAfter(config.connectionTimeoutMs) },
        (error, response) => error ? reject(grpcError(error)) : resolve(response));
    });
  }

  async getIndexStatus() {
    if (!this.searchClient) throw new Error("Соединение с сервером не установлено");
    return await this.fetchIndexStatus(this.searchClient, this.config);
  }

  cancel() {
    if (!this.searchPending) return;
    this.cancelled = true;
    this.activeCall?.cancel();
  }

  closeTransports(...clients) {
    let failure;
    for (const client of clients) {
      if (!client || this.closedTransports.has(client)) continue;
      this.closedTransports.add(client);
      try { client.close(); } catch (error) { failure ||= error; }
    }
    if (failure) throw failure;
  }

  async dispose() {
    this.generation += 1;
    this.connectionPromise = null;
    let failure;
    try { this.cancel(); } catch (error) { failure = error; }
    try { this.closeTransports(this.searchClient, this.databaseClient); } catch (error) { failure ||= error; }
    this.searchClient = null;
    this.databaseClient = null;
    this.activeCall = null;
    if (failure) throw failure;
  }
}

export { SEARCH_FIELDS, grpcError };
