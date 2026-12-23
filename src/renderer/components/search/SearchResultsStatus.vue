<script setup lang="ts">
import type { SearchMeta } from '../../../shared/ipc/search';
import { LoaderCircle, Database, AlertTriangle, CircleCheck, Timer } from 'lucide-vue-next';
import { computed } from 'vue';
import { formatResultCount } from '../../constants/resultPresentation.ts';
import { describeSearchCoverage, getSearchCoverage } from '../../utils/searchCoverage.ts';
const props = withDefaults(defineProps<{
  hasSearched?: boolean;
  loading?: boolean;
  meta?: SearchMeta | null;
  error?: string;
  received?: number;
  recordCount?: number;
  largeResults?: boolean;
}>(), { meta: null, error: '', received: 0, recordCount: 0 });
const emit = defineEmits<{ retry: [] }>();
const statusLabel = computed(() => {
  if (props.loading) return 'Получение данных…';
  if (props.meta?.cancelled) return 'Поиск остановлен';
  return props.error ? 'Запрос не завершён' : 'Запрос завершён';
});
const coverage = computed(() => getSearchCoverage(props.meta));
const notice = computed(() => props.meta && !props.meta.cancelled && !props.loading
  ? describeSearchCoverage(coverage.value) : '');
const showReceived = computed(() => props.received && props.received !== props.recordCount && coverage.value.hitStatus !== 'limited');
</script>

<template>
    <div
      v-if="hasSearched"
      class="search-result-status flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl px-4 py-2.5"
      role="status"
    >
      <div class="flex items-center gap-2.5">
        <LoaderCircle
          aria-hidden="true"
          v-if="loading"
          class="h-4 w-4 animate-spin text-matrix-accent"
        /><Database aria-hidden="true" v-else class="h-4 w-4 text-matrix-accent" />
        <div class="flex items-baseline gap-2">
          <span class="text-sm font-medium text-matrix-secondary">{{ largeResults ? 'Записей' : 'Уникальных записей' }}</span>
          <span class="text-lg font-semibold tabular-nums text-matrix-strong">{{
            formatResultCount(recordCount)
          }}</span>
        </div>
      </div>
      <span class="inline-flex items-center gap-1.5 text-sm text-matrix-secondary">
        <CircleCheck v-if="!loading && !meta?.cancelled && !error && !notice" aria-hidden="true" class="h-4 w-4 text-matrix-accent" />
        {{ statusLabel }}
      </span>
      <div v-if="showReceived || meta?.took_ms != null"
        class="flex flex-wrap items-baseline gap-x-4 text-xs tabular-nums text-matrix-muted">
        <span v-if="showReceived">Получено от сервера: {{ formatResultCount(received) }}</span>
        <span v-if="meta?.took_ms != null" class="inline-flex items-center gap-1">
          <Timer aria-hidden="true" class="h-3.5 w-3.5" />{{ formatResultCount(meta.took_ms) }} мс</span>
      </div>
    </div>
    <div
      v-if="notice"
      class="mx-warning flex items-start gap-3 px-4 py-3 text-sm leading-5"
      role="status"
    >
      <AlertTriangle aria-hidden="true" class="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <strong>{{ coverage.reportedPartial || coverage.incompleteIndex || coverage.hitStatus === 'limited'
          ? 'Частичная выдача' : 'Полнота выдачи' }}</strong>
        <p>{{ notice }}</p>
      </div>
    </div>
    <div v-if="error" class="mx-alert space-y-3" role="alert">
      <p>{{ error }}</p>
      <div class="flex flex-wrap gap-2">
        <button
          class="mx-button !py-1.5 text-sm"
          :disabled="loading"
          @click="emit('retry')"
        >
          Повторить запрос</button
        ><router-link to="/settings" class="mx-button !py-1.5 text-sm"
          >Настройки сервера</router-link
        >
      </div>
    </div>
</template>

<style scoped>
.search-result-status {
  border: 1px solid rgb(var(--mx-border-rgb) / 0.6);
  background: rgb(var(--mx-panel-rgb) / 0.65);
}
</style>
