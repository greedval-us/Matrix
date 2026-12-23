<script setup lang="ts">
import { useTemplateRef } from 'vue';

defineEmits<{ submit: [] }>();
const form = useTemplateRef('form');

function submitShortcut(event: KeyboardEvent) {
  if (!event.repeat && !event.isComposing) form.value?.requestSubmit();
}
</script>

<template>
  <form ref="form" class="dialog-form" @submit.prevent="$emit('submit')"
    @keydown.ctrl.enter.prevent="submitShortcut">
    <div class="dialog-body">
      <slot />
    </div>
    <footer>
      <slot name="message" />
      <div class="dialog-actions"><slot name="actions" /></div>
    </footer>
  </form>
</template>

<style scoped>
.dialog-form { display: flex; flex-direction: column; min-height: 0; }
.dialog-body {
  display: grid;
  gap: 14px;
  padding: 16px 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scroll-padding-block: 14px;
}
footer { display: grid; gap: 10px; padding: 12px 20px; border-top: 1px solid var(--mx-border); }
.dialog-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
</style>
