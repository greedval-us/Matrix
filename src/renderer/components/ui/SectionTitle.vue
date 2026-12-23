<script setup lang="ts">
import type { LucideIcon } from 'lucide-vue-next';
defineProps<{ icon: LucideIcon; title: string; count?: number }>();
</script>

<template>
  <h2 class="flex items-center gap-2.5 text-base font-semibold tracking-tight text-matrix-strong">
    <component :is="icon" aria-hidden="true" class="h-[19px] w-[19px] shrink-0 text-matrix-accent" />
    {{ title }}
    <span v-if="count" class="rounded-md bg-matrix-raised px-2 py-0.5 text-xs font-medium tabular-nums text-matrix-secondary">{{ count }}</span>
  </h2>
</template>
