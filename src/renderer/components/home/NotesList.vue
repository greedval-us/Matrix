<script setup lang="ts">
import { Trash2, Plus } from 'lucide-vue-next';
import { useNotesStore } from '../../stores/notesStore';
import { useModalsStore } from '../../stores/modals';
const notesStore = useNotesStore();
const modals = useModalsStore();
</script>

<template>
  <section>
    <div class="mb-3 flex min-h-9 items-center justify-between gap-2">
      <h2 class="flex items-baseline gap-2 text-base font-semibold text-matrix-strong">
        Заметки
        <span v-if="notesStore.state.notes.length" class="text-sm font-normal tabular-nums text-matrix-muted">
          {{ notesStore.state.notes.length }}
        </span>
      </h2>
      <button
        class="flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-matrix-secondary transition-colors hover:bg-matrix-raised hover:text-matrix-strong"
        aria-label="Добавить заметку"
        @click="modals.openNoteModal()"
      >
        <Plus aria-hidden="true" class="h-4 w-4" />Добавить
      </button>
    </div>
    <p v-if="!notesStore.state.notes.length" class="pb-2 text-sm text-matrix-muted">
      Пока нет заметок.
    </p>
    <ul v-else class="divide-y divide-matrix-border">
      <li
        v-for="note in notesStore.state.notes"
        :key="note.id"
        class="flex items-start gap-3 py-3"
      >
        <div class="min-w-0 flex-1">
          <div
            class="break-words text-sm leading-6 text-matrix-secondary [&_dd]:mb-2 [&_dd]:break-all [&_dt]:text-matrix-muted [&_h2]:font-semibold"
            v-html="note.text"
          ></div>
          <p class="mt-3 text-xs text-matrix-muted">
            {{ new Date(note.createdAt).toLocaleString('ru-RU') }}
          </p>
        </div>
        <button
          class="mx-icon-button mx-icon-button-compact"
          title="Удалить заметку"
          aria-label="Удалить заметку"
          @click="notesStore.deleteNote(note.id)"
        >
          <Trash2 aria-hidden="true" class="h-3.5 w-3.5" />
        </button>
      </li>
    </ul>
  </section>
</template>
