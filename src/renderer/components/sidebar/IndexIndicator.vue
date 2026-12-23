<script setup lang="ts">
import { computed } from 'vue';
import { Server } from 'lucide-vue-next';
import { useSearchStore } from '../../stores/searchStore.ts';
import { formatIndexStatus } from '../../composables/useIndexStatus.ts';

defineProps<{ collapsed: boolean }>();
const search = useSearchStore();
const state = computed(() => search.state.indexStatus?.status.toLowerCase());
const summary = computed(() => {
  if (!search.state.lastCheck) return 'Проверить индекс';
  return state.value ? formatIndexStatus(state.value) : 'Ошибка проверки';
});
const lastCheck = computed(() => search.state.lastCheck
  ? 'Последняя проверка ' + new Date(search.state.lastCheck).toLocaleString('ru-RU') : '');
</script>

<template>
  <router-link to="/info" class="index-link" aria-label="Состояние системы"
    :aria-description="summary" :title="['Состояние системы', summary, lastCheck].filter(Boolean).join(' · ')">
    <span class="relative grid h-9 w-10 shrink-0 place-items-center">
      <Server class="h-[18px] w-[18px]" aria-hidden="true" />
      <span class="signal" :data-status="state || (search.state.lastCheck ? 'failed' : 'unknown')" />
    </span>
    <span v-if="!collapsed" class="min-w-0 text-left">
      <span class="block truncate text-[13px] font-semibold">Состояние системы</span>
      <span class="block truncate text-xs text-matrix-muted">{{ summary }}</span>
    </span>
  </router-link>
</template>

<style scoped>
.index-link {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  align-items: center;
  color: rgb(var(--mx-secondary-rgb));
  border-radius: 9px;
  outline-offset: -2px;
  transition: background var(--mx-motion-fast);
}
.index-link:hover { background: var(--mx-raised); }
.index-link.router-link-active { color: var(--mx-accent); background: rgb(var(--mx-accent-rgb) / .09); }
.signal {
  position: absolute;
  bottom: 6px;
  right: 7px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid rgb(var(--mx-rail-rgb));
  background: rgb(var(--mx-warning-rgb));
}
.signal[data-status="unknown"] { background: var(--mx-muted); }
.signal:is([data-status="ready"], [data-status="completed"]) { background: var(--mx-accent); }
.signal[data-status="failed"] { background: rgb(var(--mx-error-rgb)); }
</style>
