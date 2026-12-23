<script setup lang="ts">
import { ShieldCheck, FilterX } from 'lucide-vue-next';
import IconButton from '../ui/IconButton.vue';
import SearchBox from '../ui/SearchBox.vue';
import { controlValue } from '../../formEvents.ts';
import { formatResultCount } from '../../constants/resultPresentation.ts';
withDefaults(defineProps<{
  query: string;
  verifiedOnly: boolean;
  filtered: boolean;
  types: string[];
  selectedType: string;
  rowCount: number;
  recordCount: number;
  showTotals?: boolean;
}>(), { showTotals: true });
const emit = defineEmits<{ verify: []; clear: []; filter: [type: string]; query: [value: string] }>();
</script>

<template>
  <div class="catalog-tools flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-matrix-border px-3 py-2.5">
    <div class="flex flex-wrap items-center gap-2">
      <SearchBox compact :model-value="query" label="Поиск по названию или описанию"
        class="w-[234px]" placeholder="Название или описание" @update:model-value="emit('query', $event)" />
      <label class="flex max-w-full items-center gap-2 text-sm">
        <span class="shrink-0 font-medium text-matrix-secondary">Тип</span>
        <select :value="selectedType" class="mx-input !min-h-9 !w-auto max-w-[170px] !py-1.5"
          @change="emit('filter', controlValue($event))">
          <option v-for="type in types" :key="type">{{ type }}</option>
        </select>
      </label>
      <button type="button" class="mx-button verified-toggle" :aria-pressed="verifiedOnly"
        title="Только источники с подтверждённой достоверностью" @click="emit('verify')">
        <ShieldCheck :size="16" aria-hidden="true" />Подтверждённые
      </button>
      <IconButton v-if="filtered" label="Сбросить фильтры" :icon="FilterX" @click="emit('clear')" />
    </div>
    <dl v-if="showTotals" aria-live="polite" class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-matrix-muted">
      <div class="flex gap-1.5">
        <dt>Источники</dt>
        <dd class="font-medium tabular-nums text-matrix-text">{{ formatResultCount(rowCount) }}</dd>
      </div>
      <div class="flex gap-1.5">
        <dt>Записи</dt>
        <dd class="font-medium tabular-nums text-matrix-text">{{ formatResultCount(recordCount) }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.verified-toggle { min-height: 36px; padding: 6px 10px; font-size: 13px; }
.verified-toggle[aria-pressed="true"] {
  color: var(--mx-accent);
  border-color: rgb(var(--mx-accent-rgb) / .45);
  background: rgb(var(--mx-accent-rgb) / .08);
}
</style>
