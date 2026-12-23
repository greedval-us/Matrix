<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search, Square, Download, LoaderCircle, Network } from 'lucide-vue-next';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI';
import { exportSearchResults, type EXPORT_FORMATS } from '../../services/export/exportFormats.ts';
const props = defineProps<{ tabId: number }>();
const searchUI = useSearchUIStore();
const exporting = ref(false);
type Format = typeof EXPORT_FORMATS[number]['id'];
const exportFormat = ref<Format>('csv');
const exportError = ref('');
const fields = computed(() => searchUI.getSelectedFields(props.tabId));
const loading = computed(() => searchUI.getLoading(props.tabId));
const results = computed(() => searchUI.getResults(props.tabId));
const largeResults = computed(() => searchUI.getLargeResults(props.tabId));
const reportState = computed(() => searchUI.getReportState(props.tabId));
const canCollectReport = computed(() => searchUI.canCollectReport(props.tabId));
const reportLoading = computed(() => Boolean(reportState.value?.loading));
const hasSearchValue = computed(() =>
  Object.values(fields.value).some((field) => String(field?.value || '').trim()),
);
const hasRecords = computed(() => largeResults.value ? largeResults.value.recordCount > 0 : results.value.some((item) => item.type === 'object_data'));
const diskFormat = computed(() => exportFormat.value === 'txt' ? 'txt' : 'csv');
const activeFormat = computed<Format>({
  get: () => largeResults.value ? diskFormat.value : exportFormat.value,
  set: value => { exportFormat.value = value; },
});
async function handleExport() {
  exportError.value = '';
  exporting.value = true;
  try {
    if (largeResults.value) {
      await searchUI.exportLargeResults(props.tabId, largeResults.value.token, diskFormat.value);
      return;
    }
    await exportSearchResults(results.value, exportFormat.value);
  } catch (error) {
    exportError.value = error instanceof Error && error.message || 'Не удалось сохранить файл';
  } finally {
    exporting.value = false;
  }
}
function handleSearch() {
  if (loading.value) searchUI.cancelSearch(props.tabId);
  else if (hasSearchValue.value) searchUI.search(props.tabId);
}
</script>

<template>
  <div class="query-actions">
    <button
      type="submit"
      class="mx-button mx-button-primary search-primary-action w-full"
      :disabled="(!hasSearchValue && !loading) || reportLoading"
      @click.prevent="handleSearch"
    >
      <Square aria-hidden="true" v-if="loading" class="h-3.5 w-3.5 fill-current" /><Search
        aria-hidden="true"
        v-else
        class="h-4 w-4"
      />
      {{ loading ? 'Остановить поиск' : 'Найти совпадения' }}
      <kbd
        v-if="!loading"
        class="search-enter-key ml-auto hidden rounded-md px-1.5 py-0.5 text-[11px] sm:inline"
        >Enter</kbd
      >
    </button>
    <button
      type="button"
      class="mx-button report-start-action w-full"
      title="Собрать отчёт и построить граф связей"
      :disabled="!canCollectReport || loading || reportLoading || Boolean(reportState?.saving)"
      @click="searchUI.collectReport(tabId)"
    >
      <LoaderCircle v-if="reportLoading" aria-hidden="true" class="h-4 w-4 animate-spin" />
      <Network v-else aria-hidden="true" class="h-4 w-4 text-matrix-accent" />
      {{ reportLoading ? 'Собираем отчёт…' : 'Собрать отчёт' }}
    </button>
    <p v-if="hasSearchValue && !canCollectReport && !reportLoading && !loading" class="text-xs leading-5 text-matrix-muted">
      Для отчёта нужен точный идентификатор, например телефон или ИНН.
    </p>
    <div v-if="hasRecords" class="search-export-controls flex items-center gap-2 pt-1">
      <select
        v-model="activeFormat"
        class="mx-input !w-24 !py-2 text-xs"
        aria-label="Формат экспорта"
      >
        <option value="csv">CSV</option>
        <option v-if="!largeResults" value="excel">Excel</option>
        <option v-if="!largeResults" value="pdf">PDF</option>
        <option value="txt">TXT</option>
      </select>
      <button
        type="button"
        class="mx-button flex-1 !py-2 text-xs"
        :disabled="!hasRecords || loading || exporting"
        @click="handleExport"
      >
        <LoaderCircle
          aria-hidden="true"
          v-if="exporting"
          class="h-3.5 w-3.5 animate-spin"
        /><Download aria-hidden="true" v-else class="h-3.5 w-3.5" />Экспорт
      </button>
    </div>
    <p v-if="exportError" role="alert" class="mx-alert text-xs">{{ exportError }}</p>
  </div>
</template>

<style scoped>
.query-actions { display: grid; gap: 10px; }
@media (min-width: 768px) and (max-width: 1023px) {
  .query-actions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .query-actions > p { grid-column: 1 / -1; }
  .search-export-controls { grid-column: 1 / -1; padding-top: 0; }
}
.search-primary-action, .report-start-action { min-height: calc(var(--mx-control-height) + 4px); }
.search-enter-key { background: rgb(var(--mx-on-accent-rgb) / 0.16); }
.search-export-controls .mx-input, .search-export-controls .mx-button { min-height: 38px; }
</style>
