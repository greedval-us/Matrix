<script setup lang="ts">
import { shallowRef } from 'vue';
import type { useReportGraphNavigation } from '../../composables/useReportGraphNavigation.ts';
import { fieldName, nodeName } from '../../composables/useReportGraphCaptions.ts';
import type { ReportGraph } from '../../services/report/reportTypes';

type Navigation = ReturnType<typeof useReportGraphNavigation>;
defineProps<{
  selectedNode: ReportGraph['nodes'][number];
  relations: Navigation['relations']['value'];
  canFocus: boolean;
  sourceName: (id: string) => string;
}>();
const emit = defineEmits<{ select: [id: number | null]; focus: [id: number] }>();
const RELATION_STEP = 12;
const relationLimit = shallowRef(RELATION_STEP);
</script>

<template>
  <div class="report-graph-selection">
    <div class="report-graph-selection-heading">
      <div class="min-w-0">
        <h5 class="break-words text-[13px] font-semibold text-matrix-secondary">{{ selectedNode.value }}</h5>
        <p class="text-xs text-matrix-muted">{{ fieldName(selectedNode) }}<span v-if="selectedNode.seed"> · Исходный запрос</span></p>
      </div>
      <div class="report-graph-selection-actions">
        <button v-if="canFocus" type="button"
          class="mx-button report-graph-subtle report-graph-focus-neighbors" @click="emit('focus', selectedNode.id)">Показать соседей</button>
        <button type="button" class="mx-button report-graph-subtle" @click="emit('select', null)">Снять выделение</button>
      </div>
    </div>
    <ul v-if="relations.length" class="report-graph-relations" aria-label="Связи значения по базам">
      <li v-for="edge in relations.slice(0, relationLimit)" :key="JSON.stringify([edge.from, edge.to])">
        <span>{{ edge.sourceIds.map(sourceName).join(', ') }}</span>
        <button v-if="edge.other" type="button" class="report-graph-relation-link"
          @click="emit('select', edge.other.id)">{{ nodeName(edge.other) }}</button>
        <span v-else class="text-matrix-muted">Найдено это значение</span>
      </li>
    </ul>
    <p v-else class="mt-2 text-xs text-matrix-muted">Нет подтверждённых совпадений в базах.</p>
    <button v-if="relations.length > relationLimit" type="button" class="mx-button report-graph-subtle mt-2"
      @click="relationLimit += RELATION_STEP">Показать ещё связи</button>
  </div>
</template>

<style scoped>
.report-graph-selection-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.report-graph-selection { border-top: 1px solid var(--mx-border); padding-top: 10px; }
.report-graph-selection-actions { display: flex; flex-wrap: wrap; gap: 5px; }
.report-graph-relations { margin-top: 8px; list-style: none; }
.report-graph-relations li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  align-items: baseline;
  gap: 4px 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--mx-border);
  color: rgb(var(--mx-secondary-rgb));
  font-size: 12px;
  overflow-wrap: anywhere;
}
.report-graph-relation-link {
  width: fit-content;
  text-align: left;
  color: var(--mx-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
