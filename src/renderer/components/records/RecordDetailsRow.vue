<script setup lang="ts">
import type { Column, FileTarget, Row, RecordsState } from '../../services/records/recordsTypes';
import { computed } from 'vue';
import RecordAttachments from './RecordAttachments.vue';
import { displayRecordValue, getRecordValue } from '../../utils/records.ts';

const props = defineProps<{
  row: Row;
  columns: Column[];
  span: number;
  detailsId: string;
  capabilities: Partial<RecordsState['capabilities']>;
  pending: boolean;
  pendingFiles: string[];
}>();
const emit = defineEmits<{
  'load-files': [row: Row];
  upload: [row: Row];
  download: [target: FileTarget];
  remove: [target: FileTarget];
}>();
const wideDetailKeys = new Set(['note', 'realization', 'intersections']);
const details = computed(() => props.columns.filter(({ key }) => {
  const value = getRecordValue(props.row, key);
  return value != null && value !== '';
}));
</script>

<template>
  <tr class="record-details-row">
    <td :colspan="span">
      <section :id="detailsId" class="record-details" :aria-label="`Подробности записи ${row.id}`">
        <dl class="record-detail-grid">
          <div v-for="column in details" :key="column.key" :class="{ 'record-detail-wide': wideDetailKeys.has(column.key) }">
            <dt>{{ column.label }}</dt>
            <dd>{{ displayRecordValue(row, column.key) }}</dd>
          </div>
        </dl>
        <div class="record-detail-files">
          <h3>Файлы</h3>
          <div v-if="row.filesError" class="mx-alert text-sm" role="alert">
            {{ row.filesError }}
            <button type="button" class="mx-button" @click="emit('load-files', row)">Повторить</button>
          </div>
          <p v-else-if="row.fileCount" role="status" class="text-sm">Загружаем список файлов…</p>
          <RecordAttachments v-else :row="row" :capabilities="capabilities" :pending="pending"
            :pending-files="pendingFiles" @upload="emit('upload', $event)"
            @download="emit('download', $event)" @remove="emit('remove', $event)" />
        </div>
      </section>
    </td>
  </tr>
</template>

<style scoped>
.record-details { padding: 16px 18px; background: rgb(var(--mx-raised-rgb) / .5); border-bottom: 1px solid var(--mx-border); box-shadow: inset 2px 0 var(--mx-accent); }
.record-detail-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 20px; }
.record-detail-grid dt { color: var(--mx-muted); font-size: 12px; }
.record-detail-grid dd { margin-top: 3px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.record-detail-wide { grid-column: 1 / -1; }
.record-detail-files { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--mx-border); }
.record-detail-files h3 { margin-bottom: 6px; color: rgb(var(--mx-secondary-rgb)); font-size: 12px; font-weight: 600; }
@container (max-width: 615px) {
  .record-detail-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 360px) {
  .record-detail-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
