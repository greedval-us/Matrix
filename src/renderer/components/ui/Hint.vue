<script setup lang="ts">
import { ref, useId, watch } from 'vue';
import { Info } from 'lucide-vue-next';
defineProps({ tooltip: { type: String, required: true } });
const open = ref(false);
const tooltipId = useId();
let pinned = false;

function close() {
  open.value = false;
  pinned = false;
}
function toggle() {
  if (pinned) return close();
  open.value = true;
  pinned = true;
}
function leave(event: Event) {
  if (event.currentTarget instanceof Node && !event.currentTarget.contains(document.activeElement)) close();
}
watch(open, (visible, _, cleanup) => {
  if (!visible) return;
  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') close();
  }
  document.addEventListener('keydown', onKey);
  cleanup(() => document.removeEventListener('keydown', onKey));
});
</script>

<template>
  <span class="relative inline-flex" @mouseenter="open = true" @mouseleave="leave">
    <button
      type="button"
      class="mx-icon-button mx-icon-button-compact"
      aria-label="Подсказка по формату"
      :aria-expanded="open"
      v-bind="open ? { 'aria-describedby': tooltipId } : {}"
      @click="toggle"
      @focus="open = true"
      @blur="close"
    >
      <Info aria-hidden="true" class="h-3.5 w-3.5" />
    </button>
    <span
      v-if="open"
      :id="tooltipId"
      role="tooltip"
      class="absolute right-0 top-full z-30 block w-[min(240px,60vw)] pt-1"
    >
      <span class="block whitespace-pre-line rounded-lg border border-matrix-border bg-matrix-panel p-3 text-left text-xs leading-5 text-matrix-secondary shadow-lg">{{ tooltip }}</span>
    </span>
  </span>
</template>
