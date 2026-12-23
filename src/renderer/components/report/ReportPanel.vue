<script setup lang="ts">
import { computed } from 'vue';
import { FileText, LoaderCircle, Download, AlertCircle, CheckCircle2 } from 'lucide-vue-next';
import ReportCollectionStatus from './ReportCollectionStatus.vue';
import type { ReportTabState } from '../../services/report/reportTabWorkflow';
import ReportGraph from './ReportGraph.vue';
import ReportSummary from './ReportSummary.vue';

const props = defineProps<{ state: ReportTabState }>();
const emit = defineEmits<{ cancel: []; save: [] }>();
const report = computed(() => props.state.report);
const graph = computed(() => report.value?.graph || props.state.progress?.graph);
const stats = computed(() => report.value?.stats || props.state.progress?.stats);
const aggregateCount = computed(() => stats.value?.aggregates || report.value?.aggregates?.length || 0);
const warnings = computed(() => [...new Set(report.value?.warnings || props.state.progress?.warnings || [])]);
const partial = computed(() => report.value && !report.value.complete);
const title = computed(() => props.state.loading
  ? props.state.stopping ? 'Останавливаем сбор отчёта…' : 'Собираем отчёт'
  : report.value?.cancelled ? 'Сбор отчёта остановлен'
    : partial.value ? 'Отчёт собран частично' : report.value ? 'Отчёт готов' : 'Сбор отчёта');
const formatter = new Intl.NumberFormat('ru-RU');
const number = (value?: number) => formatter.format(value ?? 0);
</script>

<template>
  <section class="mx-panel report-panel min-w-0 space-y-3 p-4" aria-label="Сбор отчёта">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-3">
        <span :class="{ 'report-attention': partial || state.error }" class="report-heading-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <LoaderCircle v-if="state.loading" aria-hidden="true" class="h-5 w-5 animate-spin text-matrix-accent" />
          <AlertCircle v-else-if="partial || state.error" aria-hidden="true" class="h-5 w-5 text-matrix-accent" />
          <CheckCircle2 v-else-if="report" aria-hidden="true" class="h-5 w-5 text-matrix-accent" />
          <FileText v-else aria-hidden="true" class="h-5 w-5 text-matrix-accent" />
        </span>
        <div class="min-w-0">
          <h3 class="text-base font-semibold tracking-tight">{{ title }}</h3>
          <p v-if="graph" class="mt-0.5 text-xs tabular-nums text-matrix-muted">
            Вершин {{ number(graph.nodes.length) }} · Связей {{ number(graph.edges.length) }}
          </p>
        </div>
      </div>
      <button v-if="report && !state.loading" type="button" class="mx-button mx-button-primary report-save-action !py-2 text-xs"
        :disabled="state.saving" @click="emit('save')">
        <LoaderCircle v-if="state.saving" aria-hidden="true" class="h-3.5 w-3.5 animate-spin" />
        <Download v-else aria-hidden="true" class="h-3.5 w-3.5" />
        {{ state.saving ? 'Сохраняем…' : 'Сохранить DOCX' }}
      </button>
    </div>
    <ReportCollectionStatus v-if="state.loading" :progress="state.progress" :stopping="state.stopping" @cancel="emit('cancel')" />
    <div v-if="state.loading || report" class="report-progress">
      <dl class="report-statistics">
        <div><dt>Запросов</dt><dd>{{ number(stats?.queries) }}</dd></div>
        <div><dt>Записей</dt><dd>{{ number(stats?.records) }}</dd></div>
        <div><dt>Источников</dt><dd>{{ number(stats?.sources) }}</dd></div>
        <div><dt>Исключено дублей</dt><dd>{{ number(stats?.duplicates) }}</dd></div>
        <div v-if="aggregateCount"><dt>Сводок сервера</dt><dd>{{ number(aggregateCount) }}</dd></div>
      </dl>
    </div>
    <p v-if="state.error" class="mx-alert text-sm" role="alert">{{ state.error }}</p>
    <p v-if="state.notice" class="mx-alert mx-success text-sm" role="status">{{ state.notice }}</p>
    <div v-if="warnings.length || partial" class="report-warnings space-y-2 rounded-xl p-3 text-xs leading-5" role="status">
      <p v-if="partial" class="font-medium text-matrix-secondary">Сохранить можно уже найденные данные. Полнота сбора не подтверждена.</p>
      <ul v-if="warnings.length" class="list-inside list-disc space-y-1 text-matrix-muted">
        <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
      </ul>
    </div>
    <ReportGraph v-if="graph?.nodes.length" :graph="graph">
      <template #status>
        <ReportCollectionStatus v-if="state.loading" :progress="state.progress" :stopping="state.stopping" @cancel="emit('cancel')" />
        <p v-else-if="partial || state.error" class="mx-warning text-xs" role="status">{{ state.error || title }}</p>
      </template>
    </ReportGraph>
    <ReportSummary v-if="report" :report="report" />
  </section>
</template>

<style scoped>
.report-panel { border-color: rgb(var(--mx-accent-rgb) / 0.22); }
.report-heading-icon { background: rgb(var(--mx-accent-rgb) / 0.08); }
.report-attention { background: var(--mx-warning-surface); }
.report-attention svg { color: rgb(var(--mx-warning-rgb)); }
.report-statistics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(90px, 1fr));
  gap: 8px 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgb(var(--mx-raised-rgb) / .65);
}
.report-statistics > div { display: flex; flex-direction: column; justify-content: space-between; }
.report-statistics dt { color: rgb(var(--mx-muted-rgb)); font-size: 11px; line-height: 1.5; }
.report-statistics dd { margin-top: 2px; font-size: 17px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
.report-warnings { background: var(--mx-warning-surface); border: 1px solid var(--mx-warning-border); }
</style>
