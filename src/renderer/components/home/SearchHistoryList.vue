<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { ArrowUpRight, History, Search } from 'lucide-vue-next';
import { useHistoryStore } from '../../stores/historyStore';
import { key as labels } from '../../../shared/constants/translateKey';
import { SEARCH_FIELD_OPTIONS } from '../../constants/searchFields';
import type { SearchField } from '../../../shared/ipc/search';
import ItemTime from './ItemTime.vue';
import SectionTitle from '../ui/SectionTitle.vue';
import SearchBox from '../ui/SearchBox.vue';
import DeleteAction from '../ui/DeleteAction.vue';

const fieldLabels: Readonly<Record<string, string>> = labels;
const historyStore = useHistoryStore();
const query = shallowRef('');
const history = computed(() => historyStore.state.history);
const rows = computed(() => history.value.map(entry => {
  const field = SEARCH_FIELD_OPTIONS.find(option => option.type === entry.key);
  const label = fieldLabels[entry.key] || field?.label || entry.key;
  const keywords = [entry.value, label, field?.label].join(' ').toLowerCase();
  return { ...entry, field, label, keywords };
}));
const entries = computed(() => {
  const term = query.value.trim().toLowerCase();
  return term ? rows.value.filter(row => row.keywords.includes(term)) : rows.value;
});
const emit = defineEmits<{ repeat: [type: SearchField, value: string] }>();
</script>

<template>
  <section>
    <div class="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
      <SectionTitle title="История запросов" :icon="History" :count="history.length" />
      <div v-if="history.length" class="flex items-center gap-2">
        <SearchBox v-model="query" label="Поиск по истории" compact />
        <DeleteAction label="Очистить историю" :remove="historyStore.clearHistory"
          description="Все запросы исчезнут из истории. Заметки и задачи сохранятся." />
      </div>
    </div>
    <p v-if="!history.length" class="rounded-xl bg-matrix-raised/60 px-4 py-4 text-sm text-matrix-muted">
      Здесь появятся запросы, которые можно повторить в один клик.
    </p>
    <p v-else-if="!entries.length" role="status" class="py-3 text-sm text-matrix-muted">В истории нет совпадений.</p>
    <ul v-else class="-mx-1.5 max-h-56 divide-y divide-matrix-border overflow-y-auto px-1.5">
      <li v-for="entry in entries" :key="entry.id">
        <button type="button" class="history-row group" title="Повторить поиск в новой вкладке"
          :disabled="!entry.field" @click="entry.field && emit('repeat', entry.field.type, entry.value)">
          <component :is="entry.field?.icon ?? Search" aria-hidden="true" class="h-4 w-4 shrink-0 text-matrix-muted group-hover:text-matrix-accent" />
          <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span class="text-sm font-medium text-matrix-strong [overflow-wrap:anywhere]">
              <span class="sr-only">Повторить поиск. </span>{{ entry.value }}
            </span>
            <span class="text-xs text-matrix-muted">{{ entry.label }}</span>
          </span>
          <ItemTime :date="entry.createdAt" />
          <ArrowUpRight aria-hidden="true" class="h-4 w-4 shrink-0 text-matrix-muted transition-transform group-hover:text-matrix-accent motion-safe:group-hover:translate-x-0.5" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.history-row {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 12px;
  padding: 12px 10px;
  text-align: left;
  border-radius: 10px;
  outline-offset: -3px;
  transition: background var(--mx-motion-fast);
}
.history-row:hover { background: var(--mx-raised); }
</style>
