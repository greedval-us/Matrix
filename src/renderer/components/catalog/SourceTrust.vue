<script setup lang="ts">
import { ShieldCheck, ShieldQuestion } from 'lucide-vue-next';
import { SOURCE_AVAILABLE_TRUST } from '../../constants/resultPresentation.ts';
defineProps<{ trust: string }>();
</script>

<template>
  <span class="trust" :class="{ 'verified': trust === SOURCE_AVAILABLE_TRUST }">
    <component :is="trust === SOURCE_AVAILABLE_TRUST ? ShieldCheck : ShieldQuestion" :size="15" aria-hidden="true" />
    {{ trust === SOURCE_AVAILABLE_TRUST ? 'Подтверждена' : 'Не подтверждена' }}
  </span>
</template>

<style scoped>
.trust { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; white-space: nowrap; color: var(--mx-muted); }
.verified { color: var(--mx-accent); }
</style>
