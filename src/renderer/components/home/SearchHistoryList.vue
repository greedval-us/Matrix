<script setup lang="ts">
import type { HistoryItem } from '../../../shared/ipc/desktop';
import { ArrowUpRight, Trash2, History } from 'lucide-vue-next';
import { useHistoryStore } from '../../stores/historyStore';
import { key as labels } from '../../../shared/constants/translateKey';
import { useRouter } from 'vue-router';
const fieldLabels: Readonly<Record<string, string>> = labels;
const historyStore = useHistoryStore();
const router = useRouter();
function repeatSearch(entry: HistoryItem) {
  router.push({ name: 'Search', query: { key: entry.key, value: entry.value } });
}
</script>

<template>
  <section>
    <div class="mb-3 flex min-h-9 items-center justify-between gap-3">
      <h2 class="flex items-baseline gap-2 text-base font-semibold text-matrix-strong">
        История запросов
        <span v-if="historyStore.state.history.length" class="text-sm font-normal tabular-nums text-matrix-muted">
          {{ historyStore.state.history.length }}
        </span>
      </h2>
      <button
        v-if="historyStore.state.history.length"
        class="mx-icon-button"
        aria-label="Очистить историю"
        title="Очистить историю"
        @click="historyStore.clearHistory"
      >
        <Trash2 aria-hidden="true" class="h-3.5 w-3.5" />
      </button>
    </div>
    <div
      v-if="!historyStore.state.history.length"
      class="flex items-center gap-3 rounded-xl bg-matrix-raised/60 px-4 py-5 text-sm text-matrix-muted"
    >
      <History aria-hidden="true" class="h-5 w-5 shrink-0" />
      <p>Здесь появятся ваши запросы.</p>
    </div>
    <ul v-else class="relative max-h-64 divide-y divide-matrix-border overflow-y-auto p-1.5">
      <li v-for="entry in historyStore.state.history" :key="entry.id">
        <button
          class="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-matrix-raised"
          title="Повторить поиск"
          @click="repeatSearch(entry)"
        >
          <span class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span class="min-w-0 break-words text-sm font-medium text-matrix-strong">
              <span class="sr-only">Повторить поиск. </span>{{ entry.value }}
            </span>
            <span class="flex flex-wrap gap-x-3 text-xs text-matrix-muted">
              <span>{{ fieldLabels[entry.key] || entry.key }}</span>
              <span>{{ new Date(entry.createdAt).toLocaleString('ru-RU') }}</span>
            </span>
          </span>
          <ArrowUpRight aria-hidden="true" class="h-4 w-4 shrink-0 text-matrix-muted" />
        </button>
      </li>
    </ul>
  </section>
</template>
