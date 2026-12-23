<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useVirtualSearchResults } from '../../composables/useVirtualSearchResults.ts';
import { Search } from 'lucide-vue-next';
import SearchResultsStatus from './SearchResultsStatus.vue';
import SearchSuggestions from './SearchSuggestions.vue';
import SearchSourceCard from './SearchSourceCard.vue';
import ReportPanel from '../report/ReportPanel.vue';
import LargeSearchResults from './LargeSearchResults.vue';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI.ts';

import type { SearchResultsState } from '../../composables/useSearchResults';
const props = defineProps<{
  tabId: number;
  state: SearchResultsState;
  viewport: HTMLElement | null;
  scrollLead: HTMLElement | null;
}>();
const searchUI = useSearchUIStore();
const reportState = computed(() => searchUI.getReportState(props.tabId));
const { largeResults, loading, error, meta, received, hasSearched, activeBase, bases, recordCount,
  suggestions, notice, copied, savedSources, savingSources, fieldLabel,
  searchRelated, copyValue, saveNote, retry } = props.state;
const intro = useTemplateRef('intro');
const list = useTemplateRef('list');
const largeList = useTemplateRef('largeList');
const {
  virtualizer, visibleBlocks, scrollMargin, focusedKey, expandedSources,
  setDetailsExpanded, measureBlock, onFocusOut, scrollToSource: scrollList,
} = useVirtualSearchResults(props, intro, list);

function scrollToSource(source: string) {
  if (largeResults.value) {
    largeList.value?.showSource();
    return;
  }
  scrollList(source);
}

defineExpose({ scrollToSource });
</script>

<template>
  <div class="mx-page search-results-page space-y-5">
    <div ref="intro" class="space-y-5">
      <h2 class="text-[26px] font-semibold tracking-tight">Результаты</h2>
      <button v-if="reportState?.expanded === false" type="button"
        class="mx-button report-show-action" @click="searchUI.expandReport(tabId)">
        {{ reportState.report ? 'Показать собранный отчёт' : 'Показать сведения об отчёте' }}
      </button>
      <ReportPanel v-else-if="reportState" :state="reportState"
        @cancel="searchUI.cancelReport(tabId)" @save="searchUI.saveCollectedReport(tabId)" />
      <SearchResultsStatus
        :has-searched="hasSearched" :loading="loading" :meta="meta" :error="error"
        :received="received" :record-count="recordCount" :large-results="Boolean(largeResults)" @retry="retry"
      />
      <p v-if="notice" role="alert" class="mx-alert text-sm">{{ notice }}</p>
      <SearchSuggestions
        v-if="!loading && suggestions.length" :suggestions="suggestions"
        :field-label="fieldLabel" @search="searchRelated"
      />
      <div
        v-if="!bases.length && !error && !loading && !meta?.cancelled && (hasSearched || !reportState)"
        class="search-results-empty flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-12 text-center"
      >
        <Search aria-hidden="true" class="h-6 w-6 text-matrix-muted" />
        <p class="text-sm text-matrix-muted">
          {{ hasSearched ? 'Совпадений нет. Попробуйте изменить запрос.' : 'Здесь появятся найденные записи.' }}
        </p>
      </div>
    </div>
    <LargeSearchResults v-if="largeResults" ref="largeList" :tab-id="tabId" :state="state" :viewport="viewport" />
    <div v-else-if="bases.length" ref="list" class="search-result-list relative"
      :style="{ height: `${virtualizer.getTotalSize()}px` }">
      <div v-for="{ item, block } in visibleBlocks" :key="block.key" :ref="measureBlock"
        :data-index="item.index" class="absolute inset-x-0 top-0"
        :class="{ 'pt-5': block.start === 0 && item.index > 0 }"
        :style="{ transform: `translateY(${item.start - scrollMargin}px)` }"
        @focusin="focusedKey = block.key"
        @focusout="onFocusOut">
        <SearchSourceCard :base="block.base" :start="block.start" :end="block.end"
          :active="activeBase === block.base.source" :saved="savedSources.has(block.base.source)"
          :saving="savingSources.has(block.base.source)" :expanded="expandedSources.has(block.base.source)"
          :copied="copied" :field-label="fieldLabel"
          @save="saveNote" @copy="copyValue" @toggle-details="setDetailsExpanded(block.base.source, $event)" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.search-results-page { max-width: 1100px; margin: 0 auto; }
.search-result-list { overflow-anchor: none; }
.search-results-empty {
  min-height: clamp(160px, 32vh, 300px);
  border: 1px dashed rgb(var(--mx-border-rgb));
}
</style>
