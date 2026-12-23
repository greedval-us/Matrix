import type { Schema } from 'electron-store';
import Store from "electron-store";
import { randomUUID } from "node:crypto";
import { RENDERER_COLLECTION_KEYS } from "./rendererStorePolicy.ts";
import { readCollection, readItem, type Collections } from "./storedCollections.ts";

type Key = keyof Collections;

const COLLECTION_SCHEMA = Object.fromEntries(RENDERER_COLLECTION_KEYS.map((key) => [key, { type: "array", default: [] }]));
const timestamp = () => new Date().toISOString();

interface Storage {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  delete(key: string): void;
  has(key: string): boolean;
  clear(): void;
}

export class StoreService {
  private readonly store: Storage;

  constructor(schema: Schema<Record<string, unknown>> = {}, { store }: { store?: Storage } = {}) {
    this.store = store || new Store({ schema: { ...COLLECTION_SCHEMA, ...schema } });
  }

  get(key: string) { return this.store.get(key); }
  set(key: string, value: unknown) { this.store.set(key, value); }
  delete(key: string) { this.store.delete(key); }
  has(key: string) { return this.store.has(key); }
  clear() { this.store.clear(); }

  collection<K extends Key>(key: K) { return readCollection(key, this.store.get(key)); }

  updateCollection<K extends Key>(key: K, transform: (items: Collections[K][]) => Collections[K][]): true {
    this.store.set(key, transform(this.collection(key)));
    return true;
  }

  addCollectionItem<K extends Key>(key: K, data: Omit<Collections[K], 'id' | 'createdAt'>, { prepend = false } = {}) {
    const item = readItem(key, { ...data, id: randomUUID(), createdAt: timestamp() });
    this.updateCollection(key, (items) => prepend ? [item, ...items] : [...items, item]);
    return item;
  }

  updateCollectionItem<K extends Key>(key: K, id: string, transform: (item: Collections[K]) => Collections[K]) {
    return this.updateCollection(key, (items) => items.map((item) =>
      item.id === id ? { ...transform(item), updatedAt: timestamp() } : item));
  }

  deleteCollectionItem(key: Key, id: string) {
    return this.updateCollection(key, (items) => items.filter((item) => item.id !== id));
  }

  getNotes() { return this.collection("notes"); }
  addNote(text: string) { return this.addCollectionItem("notes", { text }); }
  updateNote(id: string, text: string) { return this.updateCollectionItem("notes", id, (note) => ({ ...note, text })); }
  deleteNote(id: string) { return this.deleteCollectionItem("notes", id); }

  getTasks() { return this.collection("tasks"); }
  addTask(title: string, text = "") { return this.addCollectionItem("tasks", { title, text, done: false }); }
  updateTask(id: string, title: string, text?: string) {
    return this.updateCollectionItem("tasks", id, (task) => ({ ...task, title: title ?? task.title, text: text ?? task.text }));
  }
  toggleTaskDone(id: string) { return this.updateCollectionItem("tasks", id, (task) => ({ ...task, done: !task.done })); }
  deleteTask(id: string) { return this.deleteCollectionItem("tasks", id); }

  getHistory() { return this.collection("history"); }
  addHistoryItem(key: string, value: string) { return this.addCollectionItem("history", { key, value }, { prepend: true }); }
  deleteHistoryItem(id: string) { return this.deleteCollectionItem("history", id); }
  clearHistory() { return this.updateCollection("history", () => []); }
}
