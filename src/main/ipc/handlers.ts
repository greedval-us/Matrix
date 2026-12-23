import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';
import type { DesktopApi, Requests } from '../../shared/ipc/desktop';
import type { TabId } from '../../shared/ipc/search';
import type { IPC_CHANNELS } from '../../shared/constants/ipcChannels.ts';

type Reply<K extends keyof Requests> = ReturnType<Requests[K]>;
type Group = 'store' | 'notes' | 'tasks' | 'history' | 'dialog' | 'file' | 'records' | 'update' | 'search';

export type Handlers<G extends Group> = {
  [K in Extract<keyof Requests, `${G}:${string}`>]: (
    event: IpcMainInvokeEvent, ...args: Parameters<Requests[K]>
  ) => Reply<K> | Promise<Reply<K>>;
};

export type SearchEvents = {
  [IPC_CHANNELS.search.cancel]: (event: IpcMainEvent, id: TabId) => void;
};

export type RecordOperations = DesktopApi['recordsAPI'] & { shutdown?(): Promise<void> };

type Store = DesktopApi['storeAPI'];
export type StoreOperations = {
  [K in keyof Store]: (...args: Parameters<Store[K]>) => Awaited<ReturnType<Store[K]>>;
};

export interface ConnectionStore {
  get(key: 'searchServer'): unknown;
  set(key: 'searchServer', value: unknown): void;
}

type UpdateState = Reply<typeof IPC_CHANNELS.update.getState>;
type StateListener = (state: UpdateState) => void;

export interface UpdateOperations {
  on(event: 'state', listener: StateListener): void;
  off(event: 'state', listener: StateListener): void;
  start(): void;
  shutdown(): Promise<void>;
  getState(): UpdateState;
  check(options: { force: boolean }): Promise<UpdateState>;
  cancel(): Promise<UpdateState>;
  download(): Promise<UpdateState>;
  install(): Promise<UpdateState>;
  saveCopy(select: (name: string) => Promise<string | null>): Promise<{ saved: boolean }>;
}
