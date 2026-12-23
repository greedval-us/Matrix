<script setup lang="ts">
import { checkboxValue } from '../../formEvents.ts';
import type { SearchField } from '../../../shared/ipc/search';
import { computed, watch } from 'vue';
import { FileUp, Search, Square, FileText } from 'lucide-vue-next';
import { DEFAULT_SEARCH_FIELD, SEARCH_FIELDS } from '../../../shared/constants/searchItems.ts';
import { REPORT_IDENTIFIER_FIELD_IDS } from '../../../shared/constants/reportPolicy.ts';
import { getExportFormat } from '../../services/export/exportFormats.ts';
import { parseBatchQueries } from '../../utils/searchQuery.ts';
defineProps<{ isRunning?: boolean }>();
const queryText = defineModel<string>('queryText', { required: true });
const searchField = defineModel<SearchField>('searchField', { required: true });
const formats = defineModel<Record<string, boolean>>('formats', { required: true });
const mode = defineModel<'search' | 'report'>('mode', { default: 'search' });
const emit = defineEmits<{ search: []; 'open-file': []; cancel: [] }>();
const queryCount = computed(() => parseBatchQueries(queryText.value).length);
const hasFormats = computed(() => Object.values(formats.value).some(Boolean));
const reportMode = computed(() => mode.value === 'report');
const availableFields = computed(() => reportMode.value
  ? SEARCH_FIELDS.filter((field) => REPORT_IDENTIFIER_FIELD_IDS.includes(field.type)) : SEARCH_FIELDS);
watch(mode, () => {
  if (reportMode.value && !REPORT_IDENTIFIER_FIELD_IDS.includes(searchField.value)) searchField.value = DEFAULT_SEARCH_FIELD;
});
</script>

<template>
  <form class="mx-panel min-w-0 space-y-5 p-5 md:p-6" @submit.prevent="emit('search')">
    <fieldset :disabled="isRunning">
      <legend class="sr-only">Режим</legend>
      <div class="package-mode-selector grid grid-cols-2 gap-1 rounded-xl p-1">
        <label class="package-mode" :class="{ 'package-mode-selected': !reportMode }">
          <input v-model="mode" type="radio" name="package-mode" value="search" class="sr-only" />
          <Search aria-hidden="true" class="h-4 w-4" />
          Обычный поиск
        </label>
        <label class="package-mode" :class="{ 'package-mode-selected': reportMode }">
          <input v-model="mode" type="radio" name="package-mode" value="report" class="sr-only" />
          <FileText aria-hidden="true" class="h-4 w-4" />
          Сбор отчётов
        </label>
      </div>
    </fieldset>
    <label class="block space-y-2 text-sm"
      ><span class="block font-medium text-matrix-secondary">Тип данных</span
      ><select v-model="searchField" :disabled="isRunning" class="mx-input">
        <option v-for="field in availableFields" :key="field.type" :value="field.type">
          {{ field.label }}
        </option>
      </select></label
    >
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div class="flex flex-wrap items-baseline gap-x-2">
          <label for="package-query-values" class="text-sm font-medium text-matrix-secondary">Список значений</label>
          <span v-if="queryCount" class="text-xs tabular-nums text-matrix-muted">Запросов: {{ queryCount }}</span>
        </div>
        <button type="button" class="package-import inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm" :disabled="isRunning" @click="emit('open-file')">
          <FileUp aria-hidden="true" class="h-4 w-4" />Загрузить TXT
        </button>
      </div>
      <textarea
        id="package-query-values"
        v-model="queryText"
        :disabled="isRunning"
        class="mx-input block min-h-[180px] resize-y font-mono text-sm leading-6"
        placeholder="Каждое значение — с новой строки"
      />
    </div>
    <div v-if="reportMode" class="space-y-1.5 text-sm text-matrix-secondary">
      <p>Один отчёт DOCX на каждый точный идентификатор.</p>
      <p v-if="isRunning" class="text-xs leading-5 text-matrix-muted">При остановке текущий отчёт сохранится с уже найденными данными.</p>
      <details v-else class="text-xs leading-5 text-matrix-muted">
        <summary class="cursor-pointer">Как собираются отчёты</summary>
        <p class="mt-1">Связанные идентификаторы проверяются автоматически, повторы объединяются. ФИО, даты рождения и маски пропускаются.</p>
      </details>
    </div>
    <fieldset v-else :disabled="isRunning">
      <legend class="mb-2 text-sm font-medium text-matrix-secondary">Форматы сохранения</legend>
      <div class="flex flex-wrap gap-2">
        <label v-for="(selected, format) in formats" :key="format" class="mx-button !py-2 text-sm"
          ><input :checked="selected" @change="formats = { ...formats, [format]: checkboxValue($event) }" type="checkbox" class="accent-matrix-accent" />{{
            getExportFormat(format).label
          }}</label
        >
      </div>
    </fieldset>
    <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-matrix-border pt-4">
      <p v-if="!isRunning" class="mr-auto text-xs text-matrix-muted">При запуске выберите папку для файлов.</p>
      <button v-if="isRunning" type="button" class="mx-button" @click="emit('cancel')">
        <Square aria-hidden="true" class="h-3 w-3 fill-current" />{{ reportMode ? 'Остановить сбор' : 'Остановить' }}</button
      ><button
        v-else
        type="submit"
        class="mx-button mx-button-primary"
        :disabled="!queryCount || (!reportMode && !hasFormats)"
      >
        <FileText v-if="reportMode" aria-hidden="true" class="h-4 w-4" />
        <Search v-else aria-hidden="true" class="h-4 w-4" />{{ reportMode ? 'Собрать отчёты' : 'Начать поиск' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.package-mode-selector { background: var(--mx-raised); }
.package-mode {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  padding: 8px;
  min-height: 38px;
  border-radius: 9px;
  font-size: 14px;
  color: var(--mx-muted);
  transition: background var(--mx-motion-fast), color var(--mx-motion-fast);
}
.package-mode-selected { background: var(--mx-panel); color: rgb(var(--mx-strong-rgb)); font-weight: 600; box-shadow: 0 1px 3px rgb(0 0 0 / .12); }
.package-mode-selected svg { color: var(--mx-accent); }
.package-mode:has(:focus-visible) { outline: 3px solid var(--mx-accent); outline-offset: 1px; }
.package-mode:has(:disabled) { cursor: default; }
.package-import { color: var(--mx-accent); transition: background var(--mx-motion-fast); }
.package-import:hover:not(:disabled) { background: var(--mx-raised); }
</style>
