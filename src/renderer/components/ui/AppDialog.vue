<script lang="ts">
const dialogOpeners = new WeakMap<HTMLDialogElement, HTMLElement>();

export function finishDialogLeave(element: Element) {
  if (!(element instanceof HTMLDialogElement)) return;
  const opener = dialogOpeners.get(element);
  dialogOpeners.delete(element);
  element.close();
  // Vue removes the dialog before after-leave; restore focus explicitly after cleanup.
  if (opener?.isConnected && !document.querySelector('dialog[open]')) {
    opener.focus({ preventScroll: true });
  }
}
</script>

<script setup lang="ts">
import { ref, onMounted, useId } from 'vue';
import { X } from 'lucide-vue-next';
const props = defineProps({ title: { type: String, required: true }, busy: { type: Boolean, default: false } });
const emit = defineEmits<{ close: [] }>();
const dialog = ref<HTMLDialogElement | null>(null);
const titleId = useId();
onMounted(() => {
  if (!dialog.value) return;
  const opener = document.activeElement;
  if (opener instanceof HTMLElement) dialogOpeners.set(dialog.value, opener);
  dialog.value.showModal();
});
</script>

<template>
  <dialog
    ref="dialog"
    :aria-labelledby="titleId"
    class="mx-panel mx-dialog m-auto max-h-[85vh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto p-7 text-matrix-text"
    @cancel.prevent="!props.busy && emit('close')"
  >
    <header class="mb-5 flex items-center justify-between gap-4">
      <h2 :id="titleId" class="text-lg font-semibold tracking-tight">{{ title }}</h2>
      <button type="button" class="mx-icon-button" aria-label="Закрыть окно" :disabled="busy" @click="emit('close')">
        <X aria-hidden="true" class="h-4 w-4" />
      </button>
    </header>
    <slot />
  </dialog>
</template>
