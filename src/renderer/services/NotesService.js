// @ts-check
import { getStoreApi } from '../infrastructure/desktopApi.js';

// Persistence adapter. Reactive collections belong to the Pinia store.
export class NotesService {
  constructor(storeAPI = getStoreApi()) { this.storeAPI = storeAPI; }
  loadNotes() { return this.storeAPI.getNotes(); }
  /** @param {string} text */
  addNote(text) { return this.storeAPI.addNote(text); }
  /** @param {string} id @param {string} text */
  updateNote(id, text) { return this.storeAPI.updateNote(id, text); }
  /** @param {string} id */
  deleteNote(id) { return this.storeAPI.deleteNote(id); }
}
