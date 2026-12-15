import type { Note } from '../../shared/ipc/desktop';
import { defineStore } from 'pinia';
import { NotesService } from '../services/NotesService.js';
import { usePendingOperations } from './usePendingOperations.ts';

export const useNotesStore = defineStore('notes', () => {
  const service = new NotesService();
  const { state, publicState, run } = usePendingOperations<{ notes: Note[] }>({ notes: [] });

  const loadNotes = () => run(async () => { state.notes = await service.loadNotes(); });
  const addNote = (text: string) => run(async () => {
    const note = await service.addNote(text);
    state.notes.push(note);
    return note;
  });
  const updateNote = (id: string, text: string) => run(async () => {
    await service.updateNote(id, text);
    const note = state.notes.find(item => item.id === id);
    if (note) note.text = text;
  });
  const deleteNote = (id: string) => run(async () => {
    await service.deleteNote(id);
    state.notes = state.notes.filter(item => item.id !== id);
  });
  // Clearing the view retains the existing local-only semantics.
  const clearNotes = () => { state.notes = []; };

  return { state: publicState, loadNotes, addNote, updateNote, deleteNote, clearNotes };
});
