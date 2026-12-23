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
import { X, type LucideIcon } from 'lucide-vue-next';
import IconButton from './IconButton.vue';
const props = defineProps<{ title: string; busy?: boolean; formLayout?: boolean; icon?: LucideIcon }>();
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
    :class="{ 'form-dialog': formLayout }"
    :aria-labelledby="titleId"
    class="mx-panel mx-dialog m-auto max-h-[85vh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto p-7 text-matrix-text"
    @cancel.prevent="!props.busy && emit('close')"
  >
    <header class="mb-5 flex items-center justify-between gap-4">
      <h2 :id="titleId" class="flex items-center gap-2 text-lg font-semibold tracking-tight">
        <component :is="icon" v-if="icon" aria-hidden="true" class="text-matrix-accent" :size="19" />
        {{ title }}
      </h2>
      <IconButton :icon="X" label="Закрыть окно" :disabled="busy" @click="emit('close')" />
    </header>
    <slot />
  </dialog>
</template>

<style scoped>
.form-dialog[open] { display: flex; flex-direction: column; padding: 0; overflow: hidden; }
.form-dialog > header { margin: 0; padding: 12px 20px; border-bottom: 1px solid var(--mx-border); }
.form-dialog h2 { font-size: 16px; }
</style>
