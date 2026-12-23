<script setup lang="ts">
import type { Column, FileTarget, Filters, Row, RecordsState } from '../../services/records/recordsTypes';
import { computed, useId, useTemplateRef } from 'vue';
import { ChevronDown, Paperclip, Pencil, Search, Table2, Trash2 } from 'lucide-vue-next';
import { attachmentCount, displayRecordValue, getRecordValue } from '../../utils/records.ts';
import { RECORDS_UNAVAILABLE_MESSAGE } from '../../../shared/constants/records.ts';
import { useRecordDetails } from '../../composables/useRecordDetails.ts';
import RecordsTableHeader from './RecordsTableHeader.vue';
import RecordDetailsRow from './RecordDetailsRow.vue';

const props = withDefaults(defineProps<{
  columns?: Column[];
  rows?: Row[];
  loading?: boolean;
  available?: boolean;
  error?: string;
  query?: string;
  filters?: Filters;
  sort?: RecordsState['sort'];
  page?: number;
  pageSize?: number;
  capabilities?: Partial<RecordsState['capabilities']>;
  pendingRows?: string[];
  pendingFiles?: string[];
}>(), {
  columns: () => [], rows: () => [], query: '', error: '', filters: () => ({}), sort: null,
  page: 1, pageSize: 25, capabilities: () => ({}), pendingRows: () => [], pendingFiles: () => [],
});
const emit = defineEmits<{
  sort: [key: string];
  'load-files': [row: Row];
  upload: [row: Row];
  download: [target: FileTarget];
  remove: [target: FileTarget];
  edit: [row: Row];
  delete: [row: Row];
}>();
const primaryKeys = new Set(['date', 'source_id', 'number', 'fio', 'initiator', 'executor', 'location']);
const tableId = useId();
const viewport = useTemplateRef<HTMLElement>('viewport');
const { viewportWidth, expandedId, toggleDetails } = useRecordDetails(
  props, row => emit('load-files', row), viewport,
);
const minimumColumnWidths: Record<string, number> = { date: 525, source_id: 890, number: 650 };
const primaryColumns = computed(() => {
  const summary = props.columns.filter(({ key }) =>
    primaryKeys.has(key) && viewportWidth.value > (minimumColumnWidths[key] ?? 0));
  return summary.length ? summary : props.columns.filter(({ key }) => key !== 'id').slice(0, 5);
});
const pendingRowIds = computed(() => new Set(props.pendingRows));
const hasRows = computed(() => props.rows.length > 0);
const hasSearchCriteria = computed(() => Boolean(props.query.trim() || Object.keys(props.filters).length));
const emptyMessage = computed(() => hasSearchCriteria.value ? 'Ничего не найдено' : 'В таблице пока нет записей');

function rowHighlight(row: Row) {
  if (String(getRecordValue(row, 'realization') ?? '').trim()) return 'records-row-realized';
  if (String(getRecordValue(row, 'executor') ?? '').trim()) return 'records-row-assigned';
  return '';
}

</script>

<template>
  <section class="records-table-section" aria-label="Записи и файлы">
    <div v-if="loading" class="records-loading" role="status">Загружаем записи…</div>
    <div
      v-if="available && (hasRows || columns.length)"
      ref="viewport"
      class="records-table-viewport"
      :aria-busy="loading"
      tabindex="0"
      role="region"
      aria-label="Прокручиваемая таблица записей"
    >
      <table class="records-table">
        <caption class="sr-only">Данные записей и прикреплённые к каждой записи файлы</caption>
        <RecordsTableHeader :columns="primaryColumns" :loading="loading" :sort="sort" @sort="emit('sort', $event)" />
        <tbody>
          <template v-for="(row, index) in rows" :key="row.id">
            <tr class="records-row" :class="[rowHighlight(row), { 'records-row-expanded': expandedId === row.id }]">
              <td v-for="column in primaryColumns" :key="column.key" class="records-cell" :data-field="column.key">
                <span class="records-value" :title="displayRecordValue(row, column.key)">{{ displayRecordValue(row, column.key) }}</span>
              </td>
              <td class="records-cell records-actions-cell">
                <div class="record-row-actions">
                  <button type="button" class="mx-icon-button mx-icon-button-compact record-details-toggle"
                    :aria-expanded="expandedId === row.id"
                    v-bind="expandedId === row.id ? { 'aria-controls': `${tableId}-details-${index}` } : {}"
                    :aria-label="`${expandedId === row.id ? 'Свернуть' : 'Открыть'} запись ${row.id}`"
                    :title="attachmentCount(row) ? `Подробности записи · файлов ${attachmentCount(row)}` : 'Подробности записи'"
                    @click="toggleDetails(row.id, `${tableId}-details-${index}`)">
                    <template v-if="attachmentCount(row)">
                      <Paperclip aria-hidden="true" class="h-3.5 w-3.5" />
                      <span aria-hidden="true">{{ attachmentCount(row) }}</span>
                    </template>
                    <ChevronDown v-else aria-hidden="true" class="h-4 w-4" :class="{ 'rotate-180': expandedId === row.id }" />
                  </button>
                  <button type="button" class="mx-icon-button mx-icon-button-compact" :disabled="pendingRowIds.has(row.id) || capabilities.update !== true" :aria-label="`Редактировать запись ${row.id}`" :title="capabilities.update ? 'Редактировать запись' : 'Редактирование недоступно на этом сервере'" @click="emit('edit', row)"><Pencil aria-hidden="true" class="h-4 w-4" /></button>
                  <button type="button" class="mx-icon-button mx-icon-button-compact record-row-delete" :disabled="pendingRowIds.has(row.id) || capabilities.delete !== true" :aria-label="`Удалить запись ${row.id}`" :title="!capabilities.delete ? 'Удаление записей недоступно на этом сервере' : attachmentCount(row) ? 'Сначала удалите прикреплённые файлы' : 'Удалить запись'" @click="emit('delete', row)"><Trash2 aria-hidden="true" class="h-4 w-4" /></button>
                </div>
              </td>
            </tr>
            <RecordDetailsRow v-if="expandedId === row.id" :row="row" :columns="columns"
              :span="primaryColumns.length + 1" :details-id="`${tableId}-details-${index}`"
              :capabilities="capabilities" :pending="pendingRowIds.has(row.id)" :pending-files="pendingFiles"
              @load-files="emit('load-files', $event)" @upload="emit('upload', $event)"
              @download="emit('download', $event)" @remove="emit('remove', $event)" />
          </template>
        </tbody>
      </table>
      <div v-if="!hasRows && !loading && !error" class="mx-empty records-empty">
        <Search v-if="hasSearchCriteria" aria-hidden="true" class="records-empty-icon" />
        <Table2 v-else aria-hidden="true" class="records-empty-icon" />
        <p class="records-empty-title">{{ emptyMessage }}</p>
        <p v-if="hasSearchCriteria">Измените условия поиска.</p>
      </div>
    </div>
    <div v-else-if="!loading && !error" class="mx-empty records-empty" v-bind="available ? {} : { role: 'status' }">
      <Table2 aria-hidden="true" class="records-empty-icon" />
      <p class="records-empty-title">{{ available ? emptyMessage : 'Таблица ожидает подключения' }}</p>
      <p v-if="!available">{{ capabilities.message || RECORDS_UNAVAILABLE_MESSAGE }}</p>
    </div>
  </section>
</template>

<style scoped>
.records-table-section { position: relative; display: flex; flex: 1; flex-direction: column; min-height: 0; min-width: 0; }
.records-loading { position: absolute; right: 10px; bottom: 10px; z-index: 3; border: 1px solid var(--mx-border); border-radius: 8px; padding: 7px 10px; background: var(--mx-panel); color: var(--mx-muted); font-size: 12px; pointer-events: none; }
.records-table-viewport { container-type: inline-size; flex: 1; min-height: 0; min-width: 0; overflow: auto; isolation: isolate; }
.records-table-viewport:focus-visible { outline-offset: -2px; }
.records-table { border-collapse: separate; border-spacing: 0; width: 100%; table-layout: fixed; text-align: left; font-size: 13px; }
.records-row { background-color: var(--records-row-surface, transparent); }
.records-row-assigned { --records-row-surface: var(--mx-warning-surface); }
.records-row-realized { --records-row-surface: var(--mx-success-surface); }
.records-row:focus-within, .records-row:hover, .records-row-expanded {
  background-color: color-mix(in srgb, var(--records-row-surface, var(--mx-panel)) 74%, var(--mx-raised));
}
.records-row-expanded > :first-child, .records-row:focus-within > :first-child { box-shadow: inset 3px 0 var(--mx-accent); }
.records-cell { padding: 4px 10px; border-bottom: 1px solid rgb(var(--mx-border-rgb) / .7); vertical-align: middle; }
.records-value { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.45; }
.records-cell[data-field="fio"] { font-weight: 550; }
.records-cell[data-field="date"], .records-cell[data-field="source_id"],
.records-cell[data-field="number"] { font-variant-numeric: tabular-nums; }
.record-row-actions { display: flex; align-items: center; justify-content: flex-end; gap: 1px; }
.record-details-toggle { width: auto; min-width: 32px; padding-inline: 4px; gap: 2px; color: var(--mx-accent); font-size: 11px; }
.record-details-toggle[aria-expanded="true"] { background: var(--mx-raised); }
.record-details-toggle .lucide-chevron-down { transition: transform var(--mx-motion-standard) var(--mx-ease); }
.record-row-delete:hover:not(:disabled) { color: rgb(var(--mx-error-rgb)); background: var(--mx-error-surface); }
.records-empty { min-height: 144px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; }
.records-table-section > .records-empty { flex: 1; }
.records-empty-icon { width: 28px; height: 28px; margin-bottom: 10px; color: var(--mx-muted); }
.records-empty-title { color: rgb(var(--mx-text-rgb)); font-size: 15px; font-weight: 550; }
@container (max-width: 470px) {
  .records-cell { padding-inline: 6px; }
}
</style>
