<script setup>
import { formatResultCount } from '../../constants/resultPresentation.js';
defineProps({
  types: { type: Array, required: true },
  selectedType: { type: String, required: true },
  rowCount: { type: Number, required: true },
  recordCount: { type: Number, required: true },
  showTotals: { type: Boolean, default: true },
});
const emit = defineEmits(['filter']);
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-matrix-border px-4 py-3">
    <label class="flex max-w-full items-center gap-3 text-sm">
      <span class="shrink-0 font-medium text-matrix-secondary">Тип источника</span>
      <select :value="selectedType" class="mx-input !min-h-9 !w-auto max-w-full !py-1.5"
        @change="emit('filter', $event.target.value)">
        <option v-for="type in types" :key="type">{{ type }}</option>
      </select>
    </label>
    <dl v-if="showTotals" class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-matrix-muted">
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
