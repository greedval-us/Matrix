<script setup lang="ts">
import { computed } from 'vue';
import { resultColumns } from '../../../shared/utils/resultFields.ts';
import type { SearchSource } from '../../utils/searchResults';
import ResultCopyButton from './ResultCopyButton.vue';

const props = defineProps<{
  source: string;
  rows: SearchSource['data'];
  offset: number;
  fieldLabel: (key: string) => string;
  copied: string;
}>();
defineEmits<{ copy: [value: string] }>();

const columns = computed(() => resultColumns(props.rows));
// Several values can share a field name within one record.
const records = computed(() => props.rows.map(fields => Map.groupBy(fields, ([key]) => key)));
</script>

<template>
  <div class="result-grid" tabindex="0" role="region" :aria-label="'Записи · ' + source">
    <table>
      <caption class="sr-only">{{ source }}</caption>
      <thead>
        <tr>
          <th scope="col">№</th>
          <th v-for="key in columns" :key="key" scope="col">{{ fieldLabel(key) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(record, index) in records" :key="index" :data-record-number="offset + index + 1">
          <th scope="row">{{ offset + index + 1 }}</th>
          <td v-for="key in columns" :key="key">
            <span v-if="!record.has(key)" class="text-matrix-muted">—</span>
            <div v-for="([, value], position) in record.get(key)" :key="position" class="cell">
              <span>{{ value }}</span>
              <ResultCopyButton :label="fieldLabel(key)" :copied="value === copied" @click="$emit('copy', value)" />
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.result-grid { overflow-x: auto; border-top: 1px solid var(--mx-border); }
.result-grid:focus-visible { outline-offset: -2px; }
table { width: 100%; border-spacing: 0; border-collapse: separate; font-size: 13px; text-align: left; }
th, td { padding: 7px; vertical-align: top; }
th { color: rgb(var(--mx-secondary-rgb)); font-weight: 550; font-size: 12px; }
thead th { background: var(--mx-raised); white-space: nowrap; }
th:first-child { position: sticky; left: 0; border-right: 1px solid var(--mx-border); text-align: right; }
tbody tr { background: var(--mx-panel); }
tbody tr:is(:hover, :focus-within) { background: color-mix(in srgb, var(--mx-accent) 6%, var(--mx-panel)); }
tbody th, td { border-top: 1px solid var(--mx-border); font-variant-numeric: tabular-nums; }
tbody th { background: inherit; line-height: 28px; color: var(--mx-muted); }
.cell { display: flex; align-items: flex-start; gap: 3px; justify-content: space-between; min-width: 96px; }
.cell span { white-space: pre-wrap; overflow-wrap: break-word; max-width: 260px; padding-block: 4px; }
.cell button { width: 24px; height: 28px; border-radius: 6px; }
.cell:not(:hover, :focus-within) button { opacity: .55; }
</style>
