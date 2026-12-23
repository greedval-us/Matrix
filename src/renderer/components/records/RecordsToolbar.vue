<script setup lang="ts">
import SearchBox from '../ui/SearchBox.vue';
import { controlValue } from '../../formEvents.ts';
import type { Column, RecordsState } from '../../services/records/recordsTypes';
import { computed } from 'vue';
import { ArrowDown, ArrowUp, ListFilter, Plus, RefreshCw } from 'lucide-vue-next';
import { RECORDS_QUERY_MAX_LENGTH } from '../../../shared/constants/records.ts';

const props = withDefaults(defineProps<{
  query?: string;
  loading?: boolean;
  available?: boolean;
  canCreate?: boolean;
  canFilter?: boolean;
  activeFilterCount?: number;
  columns?: Column[];
  sort?: RecordsState['sort'];
}>(), { query: '', activeFilterCount: 0, columns: () => [], sort: null });
const emit = defineEmits<{ query: [query: string]; sort: [key: string]; refresh: []; create: []; filters: [] }>();
const sortableColumns = computed(() => props.columns.filter(column => column.sortable !== false));
</script>

<template>
  <form class="records-toolbar" role="search" @submit.prevent="emit('refresh')">
    <SearchBox class="records-search-input" label="Поиск по таблице" :model-value="query"
      :disabled="!available" :maxlength="RECORDS_QUERY_MAX_LENGTH" @update:model-value="emit('query', $event)" />
    <button v-if="canFilter" type="button" class="mx-button records-filters-toggle" :class="{ 'records-filter-active': activeFilterCount }"
      :disabled="!available || !columns.length" aria-haspopup="dialog" @click="emit('filters')">
      <ListFilter aria-hidden="true" class="h-4 w-4" />Фильтры<span v-if="activeFilterCount">({{ activeFilterCount }})</span>
    </button>
    <div v-if="sortableColumns.length" class="records-sort-control">
      <select class="mx-input records-sort-select" aria-label="Поле сортировки" :value="sort?.key ?? ''"
        :disabled="loading" @change="emit('sort', controlValue($event))">
        <option value="" disabled>Сортировка</option>
        <option v-for="column in sortableColumns" :key="column.key" :value="column.key">{{ column.label }}</option>
      </select>
      <button type="button" class="mx-icon-button mx-icon-button-compact" :disabled="loading || !sort"
        aria-label="Изменить направление сортировки" :title="sort?.direction === 'desc' ? 'По убыванию' : 'По возрастанию'"
        @click="sort && emit('sort', sort.key)">
        <component :is="sort?.direction === 'desc' ? ArrowDown : ArrowUp" aria-hidden="true" class="h-4 w-4" />
      </button>
    </div>
    <button type="submit" class="mx-button records-refresh" aria-label="Обновить" title="Обновить" :disabled="loading">
      <RefreshCw aria-hidden="true" class="h-4 w-4" :class="{ 'animate-spin': loading }" />
      <span>{{ loading ? 'Обновляем…' : 'Обновить' }}</span>
    </button>
    <button type="button" class="mx-button mx-button-primary" :disabled="!available || !canCreate" :title="canCreate ? 'Создать запись' : 'Создание записей недоступно на этом сервере'" @click="emit('create')">
      <Plus aria-hidden="true" class="h-4 w-4" />Новая запись
    </button>
  </form>
</template>

<style scoped>
.records-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; }
.records-toolbar > .search-box { flex: 1 1 190px; max-width: 560px; }
.records-filter-active { color: var(--mx-accent); border-color: var(--mx-accent); }
.records-sort-control { display: flex; align-items: center; min-width: 0; gap: 2px; }
.records-sort-select { width: clamp(112px, 17vw, 154px); padding: 7px; font-size: 12px; }
.records-refresh { flex-shrink: 0; }
@media (max-width: 1030px) {
  .records-refresh span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .records-refresh { padding-inline: 12px; }
}
@media (max-width: 560px) {
  .records-toolbar > .search-box { flex-basis: 100%; max-width: none; }
}
</style>
