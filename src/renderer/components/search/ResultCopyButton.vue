<script setup lang="ts">
import { Check, Copy } from 'lucide-vue-next';

defineProps<{ label: string; copied: boolean }>();
</script>

<template>
  <button type="button" class="mx-icon-button mx-icon-button-compact search-copy-action shrink-0"
    :aria-label="copied ? 'Скопировано' : 'Скопировать ' + label"
    :title="copied ? 'Скопировано' : 'Скопировать значение'">
    <Check v-if="copied" aria-hidden="true" class="h-3.5 w-3.5 text-matrix-accent" />
    <Copy v-else aria-hidden="true" class="h-3.5 w-3.5" />
  </button>
</template>
