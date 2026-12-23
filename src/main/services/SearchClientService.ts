import { createSearchRequest, SEARCH_FIELDS, type SearchInput } from './search/searchRequest.ts';
import { grpcError } from './search/searchErrors.ts';
import { streamToDisk, streamToRenderer } from './search/searchStreams.ts';
import { SearchConnection, type ConnectionOptions } from './search/SearchConnection.ts';
import type { Call, Delivery } from './search/searchStreams.ts';
import type { SearchMeta, CatalogRow } from '../../shared/ipc/search';
import type { SearchRequestDA } from '../../../.cache/proto/database_all/SearchRequestDA';

type SearchOptions = Pick<Delivery, 'onChunk'> & { supportsLargeResults?: boolean };

export class SearchClientService {
  private readonly connection: SearchConnection;
  activeCall: Call | null = null;
  private cancelled = false;
  searchPending = false;

  constructor(options: ConnectionOptions) {
    this.connection = new SearchConnection(options);
  }

  get searchClient() { return this.connection.searchClient; }
  connect() { return this.connection.connect(); }
  getIndexStatus() { return this.connection.getIndexStatus(); }

  async search(payload: SearchInput, { onChunk, supportsLargeResults = false }: SearchOptions = {}): Promise<SearchMeta> {
    if (this.searchPending) throw new Error("Поиск в этой вкладке уже выполняется");
    this.searchPending = true;
    this.cancelled = false;
    try {
      if (!this.connection.ready) await this.connect();
      // Cancellation can arrive while TLS/status is still connecting, before a stream exists.
      if (this.cancelled) return { cancelled: true };
      const { search, config } = this.connection.current;
      const request = createSearchRequest(payload, config.pageSize, supportsLargeResults);
      const call = search.streamSearch(request, this.connection.createMetadata(search.streamSearch));
      this.activeCall = call;
      const deliver = supportsLargeResults ? streamToDisk : streamToRenderer;
      return await deliver(call, {
        ...(onChunk && { onChunk }), isCancelled: () => this.cancelled, cancelledCode: this.connection.cancelledCode,
      });
    } finally {
      this.activeCall = null;
      this.searchPending = false;
    }
  }

  async listDatabases(payload: SearchRequestDA = {}): Promise<CatalogRow[]> {
    await this.connect();
    const { database } = this.connection.current;
    return new Promise((resolve, reject) => {
      const rows: CatalogRow[] = [];
      const call = database.streamDatabaseAll({ request: String(payload.request || "") },
        this.connection.createMetadata(database.streamDatabaseAll));
      call.on("data", (row) => rows.push(row));
      call.on("end", () => resolve(rows));
      call.on("error", (error) => reject(grpcError(error)));
    });
  }

  cancel() {
    if (!this.searchPending) return;
    this.cancelled = true;
    this.activeCall?.cancel();
  }

  async dispose() {
    let failure;
    try { this.cancel(); } catch (error) { failure = error; }
    try { this.connection.close(); } catch (error) { failure ||= error; }
    this.activeCall = null;
    if (failure) throw failure;
  }
}

export { SEARCH_FIELDS, grpcError };
