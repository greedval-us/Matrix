<script setup lang="ts">
import type { LucideIcon } from 'lucide-vue-next';

defineProps<{ label: string; icon: LucideIcon; compact?: boolean; danger?: boolean }>();
</script>

<template>
  <button type="button" class="mx-icon-button"
    :class="{ 'mx-icon-button-compact': compact, 'icon-danger': danger }"
    :aria-label="label" :title="label">
    <component :is="icon" aria-hidden="true" class="h-4 w-4" />
  </button>
</template>

<style scoped>
.icon-danger:hover:not(:disabled), .icon-danger:focus-visible {
  color: rgb(var(--mx-error-rgb));
  background: var(--mx-error-surface);
}
</style>
