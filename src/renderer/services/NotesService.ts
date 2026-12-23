import { getStoreApi } from '../infrastructure/desktopApi.ts';

type NotesStore = Pick<
  ReturnType<typeof getStoreApi>,
  'getNotes' | 'addNote' | 'updateNote' | 'deleteNote'
>;

// Persistence adapter. Reactive collections belong to the Pinia store.
export class NotesService {
  private readonly storeAPI: NotesStore;

  constructor(storeAPI: NotesStore = getStoreApi()) {
    this.storeAPI = storeAPI;
  }
  loadNotes() {
    return this.storeAPI.getNotes();
  }
  addNote(text: string) {
    return this.storeAPI.addNote(text);
  }
  updateNote(id: string, text: string) {
    return this.storeAPI.updateNote(id, text);
  }
  deleteNote(id: string) {
    return this.storeAPI.deleteNote(id);
  }
}
