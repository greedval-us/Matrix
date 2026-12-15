// @ts-check
import { getStoreApi } from '../infrastructure/desktopApi.js';

export class TasksService {
  constructor(storeAPI = getStoreApi()) { this.storeAPI = storeAPI; }
  loadTasks() { return this.storeAPI.getTasks(); }
  /** @param {string} title @param {string} [text] */
  addTask(title, text) { return this.storeAPI.addTask(title, text); }
  /** @param {string} id @param {string} title @param {string} text */
  updateTask(id, title, text) { return this.storeAPI.updateTask(id, title, text); }
  /** @param {string} id */
  toggleTaskDone(id) { return this.storeAPI.toggleTaskDone(id); }
  /** @param {string} id */
  deleteTask(id) { return this.storeAPI.deleteTask(id); }
}
