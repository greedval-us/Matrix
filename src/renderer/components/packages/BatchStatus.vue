<script setup lang="ts">
import { computed } from 'vue';
import { CircleCheck, CirclePause, TriangleAlert, LoaderCircle } from 'lucide-vue-next';
import type { BatchProgress } from '../../services/BatchProgress';
import { formatFileCount, formatResultCount } from '../../constants/resultPresentation.ts';

const props = defineProps<{ progress: BatchProgress; running: boolean }>();
const status = computed(() => {
  const { stopped, failed, partial, interrupted } = props.progress;
  if (props.running) return { icon: LoaderCircle, label: stopped ? 'Останавливаем…' : 'Выполняется' };
  if (stopped) return { icon: CirclePause, label: 'Остановлено' };
  if (interrupted) return { icon: TriangleAlert, label: 'Выполнение прервано' };
  if (failed || partial) return { icon: TriangleAlert, label: 'Завершено с замечаниями' };
  return { icon: CircleCheck, label: 'Готово' };
});
</script>

<template>
  <div class="batch-status" :class="{ 'attention': progress.interrupted || progress.failed || progress.partial }">
    <div class="flex flex-wrap items-center justify-between gap-2 font-medium">
      <span class="inline-flex items-center gap-1.5" role="status">
        <component :is="status.icon" :size="15" aria-hidden="true" :class="{ 'animate-spin': running }" />
        {{ status.label }}
      </span>
      <span>{{ formatResultCount(progress.processed) }} из {{ formatResultCount(progress.total) }}</span>
    </div>
    <progress :value="progress.processed" :max="progress.total" aria-label="Обработано значений" />
    <div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-matrix-secondary">
      <span>Сохранено · {{ formatFileCount(progress.files) }}</span>
      <span v-if="progress.partial">Неполные данные {{ progress.partial }}</span>
      <span v-if="progress.failed">Ошибок {{ progress.failed }}</span>
    </div>
  </div>
</template>

<style scoped>
.batch-status { --tone: var(--mx-accent); color: var(--tone); font-size: 13px; font-variant-numeric: tabular-nums; }
.attention { --tone: rgb(var(--mx-warning-rgb)); }
progress { display: block; width: 100%; height: 6px; margin: 9px 0; appearance: none; }
progress::-webkit-progress-bar { border-radius: 6px; background: var(--mx-raised); }
progress::-webkit-progress-value { border-radius: 6px; background: var(--tone); transition: width var(--mx-motion-standard); }
</style>
