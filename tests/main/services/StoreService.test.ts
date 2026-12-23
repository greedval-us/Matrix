import { ipcFixture } from './PreloadFixtures.ts';
import { required } from './RendererFixtures.ts';
import assert from "node:assert/strict";
import test from "node:test";
import { StoreService } from "../../../src/main/services/StoreService.ts";
import { StoreHandler } from "../../../src/main/ipc/StoreHandler.ts";
import { IPC_CHANNELS } from "../../../src/shared/constants/ipcChannels.ts";

function memoryStore() {
  const values = new Map<string, unknown>([["notes", []], ["tasks", []], ["history", []], ["searchServer", { apiKey: "private" }]]);
  const store = {
    get: (key: string) => values.get(key),
    set: (key: string, value: unknown) => values.set(key, value),
    delete: (key: string) => values.delete(key),
    has: (key: string) => values.has(key),
    clear: () => values.clear(),
  };
  return new StoreService({}, { store });
}

test("collection updates preserve task state, note timestamps and newest-first history", () => {
  const service = memoryStore();
  const note = service.addNote("first");
  const task = service.addTask("title", "details");
  service.updateNote(note.id, "updated");
  service.toggleTaskDone(task.id);
  service.updateTask(task.id, "changed");
  service.addHistoryItem("number", "123");
  const latest = service.addHistoryItem("mail", "a@b.c");
  assert.equal(required(service.getNotes()[0]).text, "updated");
  assert.ok(required(service.getNotes()[0]).updatedAt);
  assert.equal(required(service.getTasks()[0]).done, true);
  assert.equal(required(service.getTasks()[0]).title, "changed");
  assert.equal(required(service.getTasks()[0]).text, "details");
  assert.equal(required(service.getHistory()[0]).id, latest.id);
  service.deleteNote(note.id);
  service.deleteTask(task.id);
  service.deleteHistoryItem(latest.id);
  assert.deepEqual(service.getNotes(), []);
  assert.deepEqual(service.getTasks(), []);
  assert.equal(service.getHistory().length, 1);
});

test("renderer store handlers reject protected keys and clear only user collections", () => {
  const store = memoryStore();
  store.set("theme", "dark");
  const { ipc, requests: handlers, wrap } = ipcFixture();
  const handler = new StoreHandler(store, { ipc, wrap });
  handler.register();
  assert.throws(() => required(handlers.get(IPC_CHANNELS.store.get))({}, "searchServer.apiKey"), /недоступ/);
  assert.throws(() => required(handlers.get(IPC_CHANNELS.store.set))({}, { key: "searchServer", value: {} }), /недоступ/);
  assert.throws(() => required(handlers.get(IPC_CHANNELS.store.delete))({}, "searchServer"), /недоступ/);
  required(handlers.get(IPC_CHANNELS.store.clear))({});
  assert.deepEqual(store.get("searchServer"), { apiKey: "private" });
  assert.equal(store.get("theme"), "dark");
  assert.deepEqual(store.get("notes"), []);
  handler.shutdown();
  assert.equal(handlers.size, 0);
});

test('invalid stored items fail without replacing the damaged collection', () => {
  const store = memoryStore();
  const broken = [{ ...store.addTask('task'), done: 'false' }];
  store.set('tasks', broken);
  assert.throws(() => store.addTask('new'), /tasks/);
  assert.deepEqual(store.get('tasks'), broken);
  store.set('notes', [null]);
  assert.throws(() => store.getNotes(), /notes/);
  store.set('history', {});
  assert.throws(() => store.getHistory(), /history/);
  store.delete('notes');
  assert.deepEqual(store.getNotes(), []);
});
