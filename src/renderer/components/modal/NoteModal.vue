<script setup lang="ts">
import { Check, LoaderCircle } from 'lucide-vue-next';
import { ref } from 'vue';
import { useNotesStore } from '../../stores/notesStore';
import { useModalsStore } from '../../stores/modals';
import { escapeHtml } from '../../utils/searchResults';
import AppDialog from '../ui/AppDialog.vue';
const notes = useNotesStore();
const modals = useModalsStore();
const text = ref('');
const saving = ref(false);
const error = ref('');
async function save() {
  if (!text.value.trim() || saving.value) return;
  saving.value = true;
  error.value = '';
  try {
    await notes.addNote('<p class="whitespace-pre-wrap">' + escapeHtml(text.value) + '</p>');
    modals.closeNoteModal();
  } catch (reason) {
    error.value = reason instanceof Error && reason.message ? reason.message : 'Не удалось сохранить заметку';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <AppDialog :busy="saving" title="Новая заметка" @close="modals.closeNoteModal()">
    <form class="space-y-4" @submit.prevent="save" @keydown.ctrl.enter.prevent="save" @keydown.meta.enter.prevent="save">
      <label class="block space-y-2 text-sm"
        ><span class="block font-medium text-matrix-secondary">Текст заметки</span
        ><textarea
          v-model="text"
          rows="6"
          autofocus
          required
          class="mx-input resize-y leading-6"
          placeholder="Что нужно сохранить?"
        />
      </label>
      <p v-if="error" role="alert" class="mx-alert text-xs">{{ error }}</p>
      <button
        class="mx-button mx-button-primary w-full"
        type="submit" title="Сохранить (Ctrl + Enter)"
        :disabled="saving || !text.trim()"
      >
        <LoaderCircle v-if="saving" aria-hidden="true" class="h-4 w-4 animate-spin" />
        <Check v-else aria-hidden="true" class="h-4 w-4" />
        {{ saving ? 'Сохраняем…' : 'Сохранить заметку' }}
      </button>
    </form>
  </AppDialog>
</template>
