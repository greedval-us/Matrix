import type { IPC_CHANNELS as channels } from '../constants/ipcChannels.ts';
import type { RecordRequests } from './records';
import type { SearchProgress, SearchRequests, TabId } from './search';
import type { Filters, FileData } from './files';

type Collection = 'notes' | 'tasks' | 'history';
type Item = { id: string; createdAt: string; updatedAt?: string };
export type Note = Item & { text: string };
export type Task = Note & { title: string; done: boolean };
export type HistoryItem = Item & { key: string; value: string };

export interface UpdateState {
  status: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'installing' | 'error';
  currentVersion: string;
  canInstall: boolean;
  checkedAt: number | null;
  progress: number;
  error: string;
  release: {
    version: string; platform: string; arch: string; kind: string;
    name: string; size: number; sha256: string; notes: string; publishedAt: string;
  } | null;
}

export interface Requests extends SearchRequests, RecordRequests {
  [channels.update.getState](): UpdateState;
  [channels.update.check](): UpdateState;
  [channels.update.download](): UpdateState;
  [channels.update.cancel](): UpdateState;
  [channels.update.install](): UpdateState;
  [channels.update.saveCopy](): { saved: boolean };
  [channels.dialog.openFile](): string | null;
  [channels.dialog.openFolder](): string | null;
  [channels.dialog.saveFile](payload: { defaultName: string; filters: Filters }): string | null;
  [channels.file.read](path: string): string | null;
  [channels.file.write](payload: { filePath: string; data: FileData; isBinary: boolean }): boolean;
  [channels.store.get](key: Collection): unknown;
  [channels.store.set](payload: { key: Collection; value: unknown }): void;
  [channels.store.delete](key: Collection): void;
  [channels.store.has](key: Collection): boolean;
  [channels.store.clear](): void;
  [channels.store.notes.get](): Note[];
  [channels.store.notes.add](text: string): Note;
  [channels.store.notes.update](payload: { id: string; text: string }): true;
  [channels.store.notes.delete](id: string): true;
  [channels.store.tasks.get](): Task[];
  [channels.store.tasks.add](payload: { title: string; text?: string | undefined }): Task;
  [channels.store.tasks.update](payload: { id: string; title: string; text: string }): true;
  [channels.store.tasks.toggle](id: string): true;
  [channels.store.tasks.delete](id: string): true;
  [channels.store.history.get](): HistoryItem[];
  [channels.store.history.add](payload: { key: string; value: string }): HistoryItem;
  [channels.store.history.delete](id: string): true;
  [channels.store.history.clear](): true;
}

interface Events {
  [channels.search.progress]: SearchProgress;
  [channels.update.state]: UpdateState;
}

type Listener<T> = (event: unknown, payload: T) => void;
type Subscription<T> = (callback: (payload: T) => void) => () => void;

// The transport has no public counterpart on window.
export interface RendererPort {
  invoke<K extends keyof Requests>(channel: K, ...args: Parameters<Requests[K]>): Promise<ReturnType<Requests[K]>>;
  send(channel: typeof channels.search.cancel, tabId: TabId): void;
  on<K extends keyof Events>(channel: K, listener: Listener<Events[K]>): void;
  removeListener<K extends keyof Events>(channel: K, listener: Listener<Events[K]>): void;
}

type Action<K extends keyof Requests> = (...args: Parameters<Requests[K]>) => Promise<ReturnType<Requests[K]>>;
type Actions<Group> = {
  [K in keyof Group as Group[K] extends keyof Requests ? K : never]: Action<Group[K] & keyof Requests>;
};

export interface DesktopApi {
  searchAPI: Actions<typeof channels.search> & {
    cancel(tabId: TabId): void;
    onProgress: Subscription<SearchProgress>;
  };
  updateAPI: Actions<typeof channels.update> & { onState: Subscription<UpdateState> };
  recordsAPI: Actions<typeof channels.records>;
  fileDialog: Pick<Actions<typeof channels.dialog>, 'openFile' | 'openFolder'>;
  fileAPI: {
    saveDialog(defaultName: string, filters: Filters): Promise<string | null>;
    read: Action<typeof channels.file.read>;
    write(path: string, data: FileData, isBinary?: boolean): Promise<boolean>;
  };
  storeAPI: Omit<Actions<typeof channels.store>, 'set'> & {
    set(key: Collection, value: unknown): Promise<void>;
    getNotes: Action<typeof channels.store.notes.get>;
    addNote: Action<typeof channels.store.notes.add>;
    updateNote(id: string, text: string): Promise<true>;
    deleteNote: Action<typeof channels.store.notes.delete>;
    getTasks: Action<typeof channels.store.tasks.get>;
    addTask(title: string, text?: string): Promise<Task>;
    updateTask(id: string, title: string, text: string): Promise<true>;
    toggleTaskDone: Action<typeof channels.store.tasks.toggle>;
    deleteTask: Action<typeof channels.store.tasks.delete>;
    getHistory: Action<typeof channels.store.history.get>;
    addHistoryItem(key: string, value: string): Promise<HistoryItem>;
    deleteHistoryItem: Action<typeof channels.store.history.delete>;
    clearHistory: Action<typeof channels.store.history.clear>;
  };
}

declare global {
  interface Window extends DesktopApi {}
}
