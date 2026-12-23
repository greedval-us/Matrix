<script setup lang="ts">
import { inspectBatchReportSeeds } from '../../services/report/batchReportRunner.ts';
import { formatFileCount, formatResultCount } from '../../constants/resultPresentation.ts';
import SegmentedChoice from '../ui/SegmentedChoice.vue';
import { checkboxValue } from '../../formEvents.ts';
import type { SearchField } from '../../../shared/ipc/search';
import { computed, useTemplateRef, watch } from 'vue';
import { FileUp, Search, Square, FileText, FolderOpen, Files, CircleAlert, LoaderCircle } from 'lucide-vue-next';
import { DEFAULT_SEARCH_FIELD, SEARCH_FIELDS } from '../../../shared/constants/searchItems.ts';
import { REPORT_IDENTIFIER_FIELD_IDS } from '../../../shared/constants/reportPolicy.ts';
import { getExportFormat } from '../../services/export/exportFormats.ts';
import { parseBatchQueries } from '../../utils/searchQuery.ts';
const props = defineProps<{ isRunning?: boolean; stopping?: boolean }>();
const form = useTemplateRef('form');
const values = useTemplateRef('values');
const modes = [
  { value: 'search', label: 'Обычный поиск', icon: Search },
  { value: 'report', label: 'Сбор отчётов', icon: FileText },
] as const;
const queryText = defineModel<string>('queryText', { required: true });
const searchField = defineModel<SearchField>('searchField', { required: true });
const formats = defineModel<Record<string, boolean>>('formats', { required: true });
const mode = defineModel<'search' | 'report'>('mode', { default: 'search' });
const emit = defineEmits<{ search: []; 'open-file': []; cancel: [] }>();
const queries = computed(() => parseBatchQueries(queryText.value));
const queryCount = computed(() => queries.value.length);
const formatCount = computed(() => Object.values(formats.value).filter(Boolean).length);
const reportMode = computed(() => mode.value === 'report');
const preview = computed(() => reportMode.value ? inspectBatchReportSeeds(searchField.value, queries.value) : null);
const fileCount = computed(() => preview.value?.count ?? queryCount.value * formatCount.value);

function selectInvalidLine() {
  const input = values.value;
  const invalid = preview.value?.firstInvalid;
  if (!input || !invalid) return;
  // Match a whole line in the textarea, whose line endings are always LF.
  const start = ('\n' + input.value + '\n').indexOf('\n' + invalid + '\n');
  if (start < 0) return;
  input.focus();
  input.setSelectionRange(start, start + invalid.length);
}

function submitShortcut(event: KeyboardEvent) {
  if (!event.repeat && !event.isComposing && !props.isRunning && fileCount.value) form.value?.requestSubmit();
}
const availableFields = computed(() => reportMode.value
  ? SEARCH_FIELDS.filter((field) => REPORT_IDENTIFIER_FIELD_IDS.includes(field.type)) : SEARCH_FIELDS);
watch(mode, () => {
  if (reportMode.value && !REPORT_IDENTIFIER_FIELD_IDS.includes(searchField.value)) searchField.value = DEFAULT_SEARCH_FIELD;
});
</script>

<template>
  <form ref="form" class="package-form mx-panel mx-panel-body min-w-0"
    @keydown.ctrl.enter.prevent="submitShortcut" @submit.prevent="!isRunning && fileCount && emit('search')">
    <div class="package-options">
      <SegmentedChoice v-model="mode" name="package-mode" label="Режим" hide-label
        :options="modes" :disabled="isRunning" />
      <label class="flex items-center gap-3 text-sm">
        <span class="shrink-0 font-medium text-matrix-secondary">Тип данных</span>
        <select v-model="searchField" :disabled="isRunning" class="mx-input">
          <option v-for="field in availableFields" :key="field.type" :value="field.type">
            {{ field.label }}
          </option>
        </select>
      </label>
    </div>
    <div class="space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div class="flex flex-wrap items-baseline gap-x-2">
          <label for="package-query-values" class="text-sm font-medium text-matrix-secondary">Список значений</label>
          <span v-if="queryCount" class="mx-badge tabular-nums">Запросов: {{ formatResultCount(queryCount) }}</span>
        </div>
        <button type="button" class="mx-text-action" :disabled="isRunning" @click="emit('open-file')">
          <FileUp aria-hidden="true" class="h-4 w-4" />Загрузить TXT
        </button>
      </div>
      <textarea
        ref="values"
        id="package-query-values"
        v-model="queryText"
        :disabled="isRunning"
        spellcheck="false" rows="6" class="mx-input block !min-h-[100px] resize-y font-mono text-sm !leading-6"
        placeholder="Каждое значение — с новой строки"
      />
    </div>
    <div v-if="preview" class="report-plan space-y-1.5 text-sm text-matrix-secondary">
      <div v-if="preview.invalid || preview.duplicates" class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" role="status">
        <span v-if="preview.invalid" class="invalid-count inline-flex items-center gap-1">
          <CircleAlert :size="14" aria-hidden="true" />Будет пропущено {{ preview.invalid }}
        </span>
        <span v-if="preview.duplicates">Повторов {{ preview.duplicates }}</span>
        <button v-if="preview.invalid && !isRunning" type="button" class="mx-text-action find-invalid"
          @click="selectInvalidLine">Показать ошибку</button>
      </div>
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
        <label v-for="(selected, format) in formats" :key="format" class="mx-button package-format !py-2 text-sm">
          <input :checked="selected" type="checkbox" class="accent-matrix-accent"
            @change="formats = { ...formats, [format]: checkboxValue($event) }" />
          {{ getExportFormat(format).label }}
        </label>
      </div>
    </fieldset>
    <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-matrix-border pt-4">
      <div v-if="!isRunning" class="mr-auto text-xs text-matrix-muted" role="status">
        <p v-if="fileCount" class="mb-1 flex items-center gap-2 text-sm font-medium text-matrix-secondary">
          <Files :size="15" aria-hidden="true" />К сохранению · {{ formatFileCount(fileCount) }}
        </p>
        <p class="flex items-center gap-2">
          <FolderOpen aria-hidden="true" class="h-4 w-4" />
          <span v-if="!reportMode && !formatCount">Выберите хотя бы один формат.</span>
          <span v-else-if="queryCount && !fileCount">Нужен точный идентификатор.</span>
          <span v-else>Выберите папку после запуска.</span>
        </p>
      </div>
      <button v-if="isRunning" type="button" class="mx-button" :disabled="stopping" @click="emit('cancel')">
        <LoaderCircle v-if="stopping" aria-hidden="true" class="h-4 w-4 animate-spin" />
        <Square v-else aria-hidden="true" class="h-3 w-3 fill-current" />
        {{ stopping ? 'Останавливаем…' : reportMode ? 'Остановить сбор' : 'Остановить' }}
      </button>
      <button
        v-else
        type="submit"
        aria-keyshortcuts="Control+Enter"
        title="Ctrl + Enter"
        class="mx-button mx-button-primary"
        :disabled="!fileCount"
      >
        <FileText v-if="reportMode" aria-hidden="true" class="h-4 w-4" />
        <Search v-else aria-hidden="true" class="h-4 w-4" />{{ reportMode ? 'Собрать отчёты' : 'Начать поиск' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.report-plan { padding: 10px 12px; border-radius: 10px; background: var(--mx-raised); }
.invalid-count { color: rgb(var(--mx-warning-rgb)); }
.package-form { display: grid; gap: 16px; container-type: inline-size; }
.package-options { display: grid; align-items: center; gap: 16px; }
@container (min-width: 610px) {
  .package-options { grid-template-columns: minmax(330px, 1fr) minmax(250px, 35%); }
}
@media (max-height: 600px) {
  .package-form { gap: 10px; padding: 16px; }
  .package-form textarea { height: 100px; }
}
.package-format { cursor: pointer; }
.package-format:has(:focus-visible) { outline: 2px solid var(--mx-accent); outline-offset: 2px; }
.package-format:has(:checked) {
  background: rgb(var(--mx-accent-rgb) / .08);
  border-color: rgb(var(--mx-accent-rgb) / .5);
  color: var(--mx-accent);
}
.package-format:has(:disabled) { cursor: default; opacity: .7; }
</style>
