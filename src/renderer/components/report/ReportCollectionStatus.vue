<script setup lang="ts">
import { computed } from 'vue';
import { Square } from 'lucide-vue-next';
import type { ReportProgress } from '../../services/report/reportTypes';
import { reportQueryLabel } from '../../utils/reportLabels';

const props = defineProps<{ progress: ReportProgress | null; stopping: boolean }>();
defineEmits<{ cancel: [] }>();

const stage = computed(() => {
  if (props.stopping) return 'Завершаем текущий запрос…';
  const progress = props.progress;
  if (progress?.type === 'finished') return 'Формируем отчёт…';
  if (progress?.type === 'query-completed') return 'Обновляем связи…';
  if (progress?.query) return reportQueryLabel(progress.query.query);
  return 'Подготавливаем запрос…';
});
</script>

<template>
  <div class="collection-status">
    <div class="min-w-0" role="status">
      <p class="break-words font-medium">{{ stage }}</p>
      <p class="mt-1 tabular-nums text-matrix-muted">В очереди {{ progress?.stats.pendingQueries ?? 0 }}</p>
    </div>
    <button type="button" class="mx-button report-cancel-action shrink-0 text-xs" :disabled="stopping"
      @click="$emit('cancel')">
      <Square aria-hidden="true" class="h-3 w-3 fill-current" />
      {{ stopping ? 'Останавливаем…' : 'Остановить сбор' }}
    </button>
  </div>
</template>

<style scoped>
.collection-status {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
  overflow: hidden;
  border-radius: 10px;
  padding: 10px 12px;
  background: rgb(var(--mx-accent-rgb) / .055);
  font-size: 12px;
}
.collection-status::after {
  content: '';
  position: absolute;
  inset: auto auto 0 0;
  height: 2px;
  width: 100%;
  background: var(--mx-accent);
}
@media (prefers-reduced-motion: no-preference) {
  .collection-status::after { width: 32%; animation: collecting 1.7s ease-in-out infinite alternate; }
}
@keyframes collecting { to { transform: translateX(213%); } }
</style>
