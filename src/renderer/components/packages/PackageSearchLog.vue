<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue';
import { ChevronLeft, ChevronRight, ListChecks } from 'lucide-vue-next';
const props = defineProps<{ logs: readonly string[]; isRunning?: boolean }>();
const pageSize = 100;
// A null offset follows incoming events; an older page stays put while the batch runs.
const historyStart = ref<number | null>(null);
const lastStart = computed(() => Math.max(0, props.logs.length - pageSize));
const start = computed(() => Math.min(historyStart.value ?? lastStart.value, lastStart.value));
const visibleLogs = computed(() => props.logs.slice(start.value, start.value + pageSize));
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
  <section class="mx-panel min-w-0 p-5">
    <div class="flex items-center gap-2">
      <ListChecks aria-hidden="true" class="h-4 w-4 text-matrix-accent" />
      <h2 class="text-sm font-semibold">Ход выполнения</h2>
      <span
        v-if="isRunning"
        class="ml-auto h-2 w-2 animate-pulse rounded-full bg-matrix-accent"
      ></span>
    </div>
    <p v-if="!logs.length" role="status" class="mt-3 text-sm text-matrix-muted">Подготовка…</p>
    <nav v-if="logs.length > pageSize" class="mt-3 flex flex-wrap items-center gap-2" aria-label="Страницы журнала">
      <span class="mr-auto text-xs tabular-nums text-matrix-muted">{{ start + 1 }}–{{ start + visibleLogs.length }} из {{ logs.length }}</span>
      <button type="button" class="mx-icon-button" aria-label="Предыдущие события" :disabled="start === 0"
        @click="historyStart = Math.max(0, start - pageSize)">
        <ChevronLeft aria-hidden="true" class="h-4 w-4" />
      </button>
      <button type="button" class="mx-icon-button" aria-label="Следующие события" :disabled="start === lastStart" @click="nextPage">
        <ChevronRight aria-hidden="true" class="h-4 w-4" />
      </button>
      <button v-if="start < lastStart" type="button" class="mx-button !py-1 text-xs" @click="historyStart = null">К последним</button>
    </nav>
    <ol v-if="logs.length" ref="list" :start="start + 1" class="mt-4 max-h-[600px] divide-y divide-matrix-border overflow-y-auto" aria-live="polite">
      <li
        v-for="(log, index) in visibleLogs"
        :key="start + index"
        class="break-words py-2.5 text-sm leading-5 text-matrix-secondary"
      >
        {{ log }}
      </li>
    </ol>
  </section>
</template>
