<script setup lang="ts">
import BatchStatus from './BatchStatus.vue';
import SearchBox from '../ui/SearchBox.vue';
import type { BatchProgress } from '../../services/BatchProgress';
import SectionTitle from '../ui/SectionTitle.vue';
import { computed, ref, useTemplateRef, watch } from 'vue';
import { ChevronLeft, ChevronRight, ListChecks } from 'lucide-vue-next';
const props = defineProps<{ logs: readonly string[]; isRunning?: boolean; progress?: BatchProgress | null }>();
const query = ref('');
const matches = computed(() => {
  const text = query.value.trim().toLowerCase();
  return text ? props.logs.filter(line => line.toLowerCase().includes(text)) : props.logs;
});
const pageSize = 100;
// A null offset follows incoming events; an older page stays put while the batch runs.
const historyStart = ref<number | null>(null);
const lastStart = computed(() => Math.max(0, matches.value.length - pageSize));
const start = computed(() => Math.min(historyStart.value ?? lastStart.value, lastStart.value));
const visibleLogs = computed(() => matches.value.slice(start.value, start.value + pageSize));
watch([query, () => props.isRunning], () => { historyStart.value = null; });
const list = useTemplateRef<HTMLElement>('list');
watch([list, start, () => visibleLogs.value.length], () => {
  if (list.value) list.value.scrollTop = historyStart.value === null ? list.value.scrollHeight : 0;
}, { flush: 'post' });

function nextPage() {
  const next = start.value + pageSize;
  historyStart.value = next >= lastStart.value ? null : next;
}
</script>

<template>
  <section class="mx-panel mx-panel-body min-w-0">
    <div class="flex items-center gap-2">
      <SectionTitle :icon="ListChecks" :title="isRunning ? 'Ход выполнения' : 'Журнал событий'" />
    </div>
    <BatchStatus v-if="progress" :progress="progress" :running="Boolean(isRunning)" class="mt-3" />
    <p v-else-if="isRunning" role="status" class="mt-3 text-sm text-matrix-muted">Выберите папку для сохранения…</p>
    <SearchBox v-if="logs.length > 5" v-model="query" compact label="Поиск по журналу" class="mt-3" />
    <p v-if="query && !matches.length" class="mt-3 text-sm text-matrix-muted" role="status">Совпадений нет</p>
    <nav v-if="matches.length > pageSize" class="mt-3 flex flex-wrap items-center gap-2" aria-label="Страницы журнала">
      <span class="mr-auto text-xs tabular-nums text-matrix-muted">{{ start + 1 }}–{{ start + visibleLogs.length }} из {{ matches.length }}</span>
      <button type="button" class="mx-icon-button" aria-label="Предыдущие события" :disabled="start === 0"
        @click="historyStart = Math.max(0, start - pageSize)">
        <ChevronLeft aria-hidden="true" class="h-4 w-4" />
      </button>
      <button type="button" class="mx-icon-button" aria-label="Следующие события" :disabled="start === lastStart" @click="nextPage">
        <ChevronRight aria-hidden="true" class="h-4 w-4" />
      </button>
      <button v-if="start < lastStart" type="button" class="mx-button !py-1 text-xs" @click="historyStart = null">К последним</button>
    </nav>
    <ol v-if="matches.length" ref="list" :start="start + 1" class="mt-3 max-h-[clamp(180px,44vh,560px)] divide-y divide-matrix-border overflow-y-auto" aria-live="polite">
      <li
        v-for="(log, index) in visibleLogs"
        :key="start + index"
        class="[overflow-wrap:anywhere] py-2 text-[13px] leading-5 text-matrix-secondary"
      >
        {{ log }}
      </li>
    </ol>
  </section>
</template>
