<script setup lang="ts">
import { shallowRef, useTemplateRef, watch } from 'vue';
import { ArrowDown, ArrowUp, ArrowUpDown, Database, ChevronRight } from 'lucide-vue-next';
import { CATALOG_COLUMNS as columns, SORT_ASCENDING } from '../../utils/catalog.ts';
import SourceDetails from './SourceDetails.vue';
import SourceTrust from './SourceTrust.vue';
import { finishDialogLeave } from '../ui/AppDialog.vue';
import { formatResultCount } from '../../constants/resultPresentation.ts';
import type { CatalogRow } from '../../../shared/ipc/search';

type SortKey = typeof columns[number]['key'];
const props = withDefaults(defineProps<{
  rows: CatalogRow[];
  loading?: boolean;
  error?: string | null;
  filtered?: boolean;
  sortKey?: SortKey | null;
  sortDirection: 'asc' | 'desc';
}>(), { error: null, sortKey: null });
const emit = defineEmits<{ clear: []; sort: [key: SortKey] }>();
const selected = shallowRef<CatalogRow | null>(null);
const viewport = useTemplateRef<HTMLElement>('viewport');
watch(() => props.rows, () => {
  selected.value = null;
  if (viewport.value) viewport.value.scrollTop = 0;
}, { flush: 'post' });
</script>

<template>
  <div ref="viewport" class="catalog-table-viewport min-h-0 overflow-auto focus-visible:-outline-offset-2"
    tabindex="0" role="region" aria-label="Таблица источников" :aria-busy="loading">
    <table class="w-full min-w-[680px] text-left text-[13px]">
      <thead class="sticky top-0 z-10 bg-matrix-raised text-matrix-muted">
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            scope="col" class="px-3 py-2.5 text-xs font-semibold"
            :aria-sort="
              sortKey === column.key
                ? sortDirection === SORT_ASCENDING
                  ? 'ascending'
                  : 'descending'
                : 'none'
            "
          >
            <button
              class="group flex items-center gap-1.5 text-left transition-colors hover:text-matrix-accent"
              :class="{ 'text-matrix-accent': sortKey === column.key }"
              @click="emit('sort', column.key)"
            >
              {{ column.label
              }}<component
                aria-hidden="true"
                :is="sortKey !== column.key ? ArrowUpDown : sortDirection === SORT_ASCENDING ? ArrowUp : ArrowDown"
                class="h-3.5 w-3.5 shrink-0 transition-opacity"
                :class="{ 'opacity-40 group-hover:opacity-100': sortKey !== column.key }"
              />
            </button>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-matrix-border">
        <tr
          v-for="row in rows"
          :key="row.name_table"
          class="source-row"
        >
          <td class="min-w-[158px] max-w-[230px] [overflow-wrap:anywhere] px-3 py-3 font-medium text-matrix-text">
            <button type="button" class="source-open" aria-haspopup="dialog" @click="selected = row">
              <ChevronRight :size="14" class="shrink-0 text-matrix-muted" aria-hidden="true" />
              {{ row.name || row.name_table }}
            </button>
          </td>
          <td
            class="min-w-[140px] max-w-[350px] whitespace-pre-wrap [overflow-wrap:anywhere] px-3 py-3 leading-6 text-matrix-muted"
          >
            <span class="line-clamp-2">{{ row.info || '—' }}</span>
          </td>
          <td class="whitespace-nowrap px-3 py-3 text-matrix-muted">
            {{ row.relevance_date || 'Не указана' }}
          </td>
          <td class="max-w-[160px] break-words px-3 py-3 text-matrix-muted">{{ row.type || 'Не указан' }}</td>
          <td class="px-3 py-3 tabular-nums text-matrix-secondary">
            {{ formatResultCount(row.count) }}
          </td>
          <td class="px-3 py-3">
            <SourceTrust :trust="row.trust" />
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="loading" role="status" class="mx-empty">Загружаем каталог…</div>
    <div v-else-if="!rows.length && !error" class="mx-empty" role="status">
      <Database aria-hidden="true" class="mx-auto mb-3 h-6 w-6 text-matrix-muted" />
      <p>{{ filtered ? 'Источники не найдены' : 'В каталоге пока нет источников.' }}</p>
      <button v-if="filtered" type="button" class="mx-text-action mt-2" @click="emit('clear')">Сбросить фильтры</button>
    </div>
  </div>
  <Transition name="dialog" @after-leave="finishDialogLeave">
    <SourceDetails v-if="selected" :row="selected" @close="selected = null" />
  </Transition>
</template>

<style scoped>
.catalog-table-viewport { container-type: inline-size; }
th:not([aria-sort="none"]) { box-shadow: inset 0 -2px var(--mx-accent); }
.source-row { transition: background var(--mx-motion-fast); }
.source-row:is(:hover, :focus-within) { background: rgb(var(--mx-accent-rgb) / .045); }
.source-open { display: flex; align-items: center; gap: 5px; text-align: left; width: 100%; }
.source-open:is(:hover, :focus-visible) { color: var(--mx-accent); }
.source-open svg { transition: transform var(--mx-motion-standard); }
.source-open:hover svg { transform: translateX(2px); }
@container (max-width: 820px) {
  table { font-size: 13px; }
  th, td { padding: 10px 7px; }
  th button { gap: 3px; }
  td:nth-child(2) { min-width: 112px; line-height: 1.5; }
}
</style>
