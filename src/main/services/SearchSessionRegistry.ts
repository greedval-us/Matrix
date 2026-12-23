import { onRendererDocumentEnd } from '../windowLifecycle.ts';
import type { SearchClientService } from './SearchClientService.ts';
import type { ConnectionDraft, TabId } from '../../shared/ipc/search';

export interface SessionOwner extends NodeJS.EventEmitter {
  readonly id: number;
  isDestroyed(): boolean;
}
type Owner = SessionOwner;
export type SearchClient = Pick<SearchClientService, 'connect' | 'search' | 'listDatabases' | 'cancel' | 'dispose'>;
type Factory = (config?: ConnectionDraft) => SearchClient;
interface OwnerRecord {
  owner: Owner;
  entries: Map<TabId | symbol, Entry>;
  unsubscribe: () => void;
}
interface Entry {
  key: TabId | symbol;
  record: OwnerRecord;
  client: SearchClient;
  closed: boolean;
  ready?: boolean;
  disposal?: Promise<void>;
}

const closedSessionError = () => new Error("Клиент поиска закрыт");

export async function withTemporaryClient<T>(createClient: Factory, operation: (client: SearchClient) => Promise<T>, dispose = (client: SearchClient) => client.dispose()) {
  const client = createClient();
  let operationFailed = false;
  try {
    return await operation(client);
  } catch (error) {
    operationFailed = true;
    throw error;
  } finally {
    try { await dispose(client); } catch (error) { if (!operationFailed) throw error; }
  }
}

export class SearchSessionRegistry {
  private readonly owners = new Map<number, OwnerRecord>();
  private readonly createClient: Factory;
  private readonly onCleanupError: (error: unknown) => void;

  constructor({ createClient, onCleanupError = () => {} }: { createClient: Factory; onCleanupError?: (error: unknown) => void }) {
    this.createClient = createClient;
    this.onCleanupError = onCleanupError;
  }

  private ownerRecord(owner: Owner) {
    let record = this.owners.get(owner.id);
    if (!record) {
      const unsubscribe = onRendererDocumentEnd(owner, () => {
        void this.destroyOwner(owner).catch(this.onCleanupError);
      });
      record = { owner, entries: new Map(), unsubscribe };
      this.owners.set(owner.id, record);
    }
    return record;
  }

  private release(entry: Entry) {
    if (entry.disposal) return entry.disposal;
    entry.closed = true;
    if (entry.record.entries.get(entry.key) === entry) entry.record.entries.delete(entry.key);
    if (entry.record.entries.size === 0) {
      entry.record.unsubscribe();
      if (this.owners.get(entry.record.owner.id) === entry.record) this.owners.delete(entry.record.owner.id);
    }
    try { entry.disposal = Promise.resolve(entry.client.dispose()); }
    catch (error) { entry.disposal = Promise.reject(error); }
    return entry.disposal;
  }

  async create(tabId: TabId, owner: Owner) {
    if (owner.isDestroyed?.()) throw closedSessionError();
    const client = this.createClient();
    const previous = this.owners.get(owner.id)?.entries.get(tabId);
    const previousDisposal = previous ? this.release(previous) : Promise.resolve();
    const record = this.ownerRecord(owner);
    const entry: Entry = { key: tabId, record, client, closed: false };
    record.entries.set(tabId, entry);
    try {
      await previousDisposal;
      if (entry.closed) throw closedSessionError();
      const status = await entry.client.connect();
      if (entry.closed || owner.isDestroyed?.()) throw closedSessionError();
      entry.ready = true;
      return status;
    } catch (error) {
      const invalidated = entry.closed;
      await this.release(entry).catch(this.onCleanupError);
      throw invalidated ? closedSessionError() : error;
    }
  }

  get(tabId: TabId, owner: Owner) {
    const entry = this.owners.get(owner.id)?.entries.get(tabId);
    return entry?.ready && !entry.closed ? entry.client : undefined;
  }

  async destroy(tabId: TabId, owner: Owner) {
    const entry = this.owners.get(owner.id)?.entries.get(tabId);
    if (entry) await this.release(entry);
  }

  async destroyOwner(owner: Owner) {
    const entries = [...(this.owners.get(owner.id)?.entries.values() || [])];
    await Promise.all(entries.map((entry) => this.release(entry)));
  }

  async reset() {
    const entries = [...this.owners.values()].flatMap((record) => [...record.entries.values()]);
    await Promise.all(entries.map((entry) => this.release(entry)));
  }

  async withTemporary<T>(owner: Owner, operation: (client: SearchClient) => Promise<T>, configOverride?: ConnectionDraft) {
    if (owner.isDestroyed?.()) throw closedSessionError();
    const key = Symbol("temporary client");
    const client = this.createClient(configOverride);
    const record = this.ownerRecord(owner);
    const entry: Entry = { key, record, client, closed: false };
    record.entries.set(key, entry);
    return await withTemporaryClient(() => client, async (service) => {
      const result = await operation(service);
      if (entry.closed || owner.isDestroyed?.()) throw closedSessionError();
      return result;
    }, () => this.release(entry));
  }
}
