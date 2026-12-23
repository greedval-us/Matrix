<script setup lang="ts">
import { useTemplateRef, watch } from 'vue';
import { ArrowDown, ArrowUp, Database } from 'lucide-vue-next';
import { CATALOG_COLUMNS as columns, SORT_ASCENDING } from '../../utils/catalog.ts';
import { SOURCE_AVAILABLE_TRUST, formatResultCount } from '../../constants/resultPresentation.ts';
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
const emit = defineEmits<{ sort: [key: SortKey] }>();
const viewport = useTemplateRef<HTMLElement>('viewport');
watch(() => props.rows, () => { if (viewport.value) viewport.value.scrollTop = 0; }, { flush: 'post' });
</script>

<template>
  <div ref="viewport" class="catalog-table-viewport min-h-0 overflow-auto focus-visible:-outline-offset-2"
    tabindex="0" role="region" aria-label="Таблица источников" :aria-busy="loading">
    <table class="w-full min-w-[800px] text-left text-sm">
      <thead class="sticky top-0 z-10 bg-matrix-raised text-matrix-muted">
        <tr>
          <th
            v-for="column in columns"
            :key="column.key"
            class="px-4 py-3 font-medium"
            :aria-sort="
              sortKey === column.key
                ? sortDirection === SORT_ASCENDING
                  ? 'ascending'
                  : 'descending'
                : 'none'
            "
          >
            <button
              class="flex items-center gap-2 text-left"
              @click="emit('sort', column.key)"
            >
              {{ column.label
              }}<component
                v-if="sortKey === column.key"
                :is="sortDirection === SORT_ASCENDING ? ArrowUp : ArrowDown"
                class="h-3 w-3"
              />
            </button>
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-matrix-border">
        <tr
          v-for="row in rows"
          :key="row.name_table"
          class="hover:bg-matrix-raised/50"
        >
          <td class="max-w-[230px] break-words px-4 py-3 font-medium text-matrix-text">
            {{ row.name }}
          </td>
          <td
            class="max-w-[350px] whitespace-pre-wrap break-words px-4 py-3 leading-6 text-matrix-muted"
          >
            {{ row.info }}
          </td>
          <td class="whitespace-nowrap px-4 py-3 text-matrix-muted">
            {{ row.relevance_date || 'Не указана' }}
          </td>
          <td class="px-4 py-3 text-matrix-muted">{{ row.type || 'Не указан' }}</td>
          <td class="px-4 py-3 tabular-nums text-matrix-secondary">
            {{ formatResultCount(row.count) }}
          </td>
          <td class="px-4 py-3">
            <span class="inline-flex items-center gap-2 whitespace-nowrap text-xs text-matrix-secondary">
              <span aria-hidden="true" class="h-2 w-2 rounded-full border border-current"
                :class="row.trust === SOURCE_AVAILABLE_TRUST ? 'border-matrix-accent bg-matrix-accent' : 'text-matrix-muted'" />
              {{ row.trust === SOURCE_AVAILABLE_TRUST ? 'Подтверждена' : 'Не подтверждена' }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="loading" role="status" class="mx-empty">Загружаем каталог…</div>
    <div v-else-if="!rows.length && !error" class="mx-empty" role="status">
      <Database aria-hidden="true" class="mx-auto mb-3 h-6 w-6 text-matrix-muted" />
      {{ filtered ? 'Нет источников выбранного типа.' : 'В каталоге пока нет источников.' }}
    </div>
  </div>
</template>
