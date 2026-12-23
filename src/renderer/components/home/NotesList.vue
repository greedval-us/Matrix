<script setup lang="ts">
import { StickyNote } from 'lucide-vue-next';
import OrganizerSection from './OrganizerSection.vue';
import DeleteAction from '../ui/DeleteAction.vue';
import ItemTime from './ItemTime.vue';
import { useNotesStore } from '../../stores/notesStore';
import { useModalsStore } from '../../stores/modals';
const notesStore = useNotesStore();
const modals = useModalsStore();
</script>

<template>
  <OrganizerSection title="Заметки" :icon="StickyNote" :count="notesStore.state.notes.length"
    action="Добавить заметку" hint="Записать идею или результат поиска" @add="modals.openNoteModal()">
    <ul class="divide-y divide-matrix-border">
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
          <ItemTime class="mt-2" :date="note.createdAt" />
        </div>
        <DeleteAction label="Удалить заметку" :remove="() => notesStore.deleteNote(note.id)" />
      </li>
    </ul>
  </OrganizerSection>
</template>
