<script setup lang="ts">
import { shallowRef } from 'vue';
import { Trash2 } from 'lucide-vue-next';
import AppDialog, { finishDialogLeave } from './AppDialog.vue';
import IconButton from './IconButton.vue';

const props = defineProps<{ label: string; remove: () => Promise<unknown>; description?: string }>();
const open = shallowRef(false);
const busy = shallowRef(false);
const error = shallowRef(false);

async function confirm() {
  if (busy.value) return;
  busy.value = true;
  error.value = false;
  try {
    await props.remove();
    open.value = false;
  } catch {
    error.value = true;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <IconButton :icon="Trash2" :label="label" compact danger aria-haspopup="dialog"
    @click="error = false; open = true" />
  <Transition name="dialog" @after-leave="finishDialogLeave">
    <AppDialog v-if="open" :title="label + '?'" :busy="busy" @close="open = false">
      <p class="text-sm text-matrix-secondary">{{ description || 'Восстановить данные после удаления не получится.' }}</p>
      <p v-if="error" role="alert" class="mx-alert mt-3 text-sm">Не удалось удалить данные. Повторите попытку.</p>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="mx-button" autofocus :disabled="busy" @click="open = false">Отмена</button>
        <button type="button" class="mx-button delete-button" :disabled="busy" @click="confirm">
          <Trash2 class="h-4 w-4" aria-hidden="true" />{{ busy ? 'Удаляем…' : 'Удалить' }}
        </button>
      </div>
    </AppDialog>
  </Transition>
</template>

<style scoped>
.delete-button { color: rgb(var(--mx-error-rgb)); background: var(--mx-error-surface); border-color: var(--mx-error-border); }
.delete-button:hover:not(:disabled) { border-color: currentColor; background: var(--mx-error-surface); }
</style>
