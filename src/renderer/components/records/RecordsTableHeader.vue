<script setup lang="ts">
import type { Column, RecordsState } from '../../services/records/recordsTypes';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-vue-next';

const props = defineProps<{ columns: Column[]; sort: RecordsState['sort']; loading: boolean }>();
const emit = defineEmits<{ sort: [key: string] }>();

function ariaSort(column: Column) {
  if (column.sortable === false || props.sort?.key !== column.key) return {};
  return { 'aria-sort': props.sort.direction === 'asc' ? 'ascending' : 'descending' } as const;
}

function sortIcon(column: Column) {
  if (props.sort?.key !== column.key) return ArrowUpDown;
  return props.sort.direction === 'asc' ? ArrowUp : ArrowDown;
}

function sortLabel(column: Column) {
  const nextDirection = props.sort?.key === column.key && props.sort.direction === 'asc'
    ? 'по убыванию'
    : 'по возрастанию';
  return `Сортировать «${column.label}» ${nextDirection}`;
}
</script>

<template>
  <thead class="records-table-head">
    <tr>
      <th
        v-for="column in columns"
        :key="`data:${column.key}`"
        scope="col"
        class="records-heading"
        :data-field="column.key"
        v-bind="ariaSort(column)"
      >
        <button
          v-if="column.sortable !== false"
          type="button"
          class="records-sort-button"
          :aria-label="sortLabel(column)"
          :disabled="loading"
          @click="emit('sort', column.key)"
        >
          <span class="records-heading-label">{{ column.label }}</span>
          <component
            :is="sortIcon(column)"
            aria-hidden="true"
            class="records-sort-icon"
            :class="{ 'records-sort-active': sort?.key === column.key }"
          />
        </button>
        <span v-else class="records-heading-label">{{ column.label }}</span>
      </th>
      <th scope="col" class="records-heading records-actions-heading">Действия</th>
    </tr>
  </thead>
</template>

<style scoped>
.records-heading { position: sticky; top: 0; z-index: 2; padding: 8px 10px; border-bottom: 1px solid var(--mx-border); background: var(--mx-raised); color: rgb(var(--mx-secondary-rgb)); font-size: 12px; font-weight: 600; vertical-align: middle; }
.records-heading-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.records-sort-button { display: flex; align-items: center; width: 100%; gap: 5px; padding: 3px 0; border-radius: 4px; text-align: left; }
.records-sort-icon { width: 12px; height: 12px; flex: none; color: var(--mx-muted); transition: opacity var(--mx-motion-fast); }
.records-heading[aria-sort] { color: var(--mx-accent); box-shadow: inset 0 -2px var(--mx-accent); }
.records-sort-button:hover:enabled { color: var(--mx-accent); }
.records-sort-active { color: var(--mx-accent); }
.records-heading[data-field="date"] { width: 96px; }
.records-heading[data-field="source_id"] { width: 112px; }
.records-heading[data-field="number"] { width: 124px; }
.records-heading[data-field="location"] { width: 128px; }
.records-actions-heading { width: 136px; text-align: right; }
@media (hover: hover) {
  .records-sort-button:not(:hover):not(:focus-visible) .records-sort-icon:not(.records-sort-active) { opacity: .45; }
}
@container (max-width: 470px) {
  .records-heading { padding-inline: 6px; }
}
</style>
