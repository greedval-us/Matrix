<script setup lang="ts">
import { computed } from 'vue';
import { X } from 'lucide-vue-next';
import type { Column, Filters } from '../../services/records/recordsTypes';

const props = defineProps<{ columns: Column[]; filters: Filters; disabled: boolean }>();
const emit = defineEmits<{ change: [filters: Filters] }>();
const criteria = computed(() => Object.entries(props.filters).map(([key, value]) => ({
  key, value, label: props.columns.find(column => column.key === key)?.label ?? key,
})));

function remove(key: string) {
  const remaining = { ...props.filters };
  delete remaining[key];
  emit('change', remaining);
}
</script>

<template>
  <div class="filter-bar" role="group" aria-label="Активные фильтры">
    <div class="criteria">
      <button v-for="{ key, label, value } in criteria" :key="key" type="button"
        class="filter-chip" :data-field="key" :disabled="disabled" :title="label + ' · ' + value"
        :aria-label="'Убрать фильтр «' + label + '» ' + value" @click="remove(key)">
        <span class="truncate">{{ label }} · {{ value }}</span>
        <X aria-hidden="true" :size="13" class="shrink-0" />
      </button>
    </div>
    <button type="button" class="mx-text-action shrink-0" :disabled="disabled" @click="emit('change', {})">Сбросить все</button>
  </div>
</template>

<style scoped>
.filter-bar, .criteria, .filter-chip { display: flex; align-items: center; gap: 6px; min-width: 0; }
.filter-bar { justify-content: space-between; margin-top: 8px; }
.criteria { overflow-x: auto; padding: 3px; }
.filter-chip {
  flex: none;
  max-width: min(260px, 100%);
  padding: 4px 8px;
  border: 1px solid rgb(var(--mx-accent-rgb) / .2);
  border-radius: 8px;
  color: var(--mx-accent);
  background: rgb(var(--mx-accent-rgb) / .07);
  font-size: 12px;
}
.filter-chip:hover:enabled { background: rgb(var(--mx-accent-rgb) / .14); }
</style>
