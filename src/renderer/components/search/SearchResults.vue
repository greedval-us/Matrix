<script setup lang="ts">
import { type ComponentPublicInstance, computed, shallowReactive, shallowRef, useTemplateRef, watch } from 'vue';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/vue-virtual';
import { Search } from 'lucide-vue-next';
import SearchResultsStatus from './SearchResultsStatus.vue';
import SearchSuggestions from './SearchSuggestions.vue';
import SearchSourceCard from './SearchSourceCard.vue';
import ReportPanel from '../report/ReportPanel.vue';
import LargeSearchResults from './LargeSearchResults.vue';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI.ts';

import type { SearchResultsState } from '../../composables/useSearchResults';
import type { SearchSource } from '../../utils/searchResults';

interface Block { key: string; base: SearchSource; start: number; end: number }
const RECORDS_PER_BLOCK = 6;
const props = defineProps<{
  tabId: number;
  state: SearchResultsState;
  viewport: HTMLElement | null;
  scrollLead: HTMLElement | null;
}>();
const searchUI = useSearchUIStore();
const reportState = computed(() => searchUI.getReportState(props.tabId));
const { results, largeResults, loading, error, meta, received, hasSearched, activeBase, groups, bases, recordCount,
  suggestions, notice, copied, savedSources, savingSources, fieldLabel,
  searchRelated, copyValue, saveNote, retry } = props.state;
const intro = useTemplateRef('intro');
const list = useTemplateRef('list');
const largeList = useTemplateRef('largeList');
const scrollMargin = shallowRef(0);
const expandedSources = shallowReactive(new Set<string>());
const focusedKey = shallowRef<string | null>(null);

const layout = computed(() => {
  const blocks: Block[] = [];
  const sourcePositions = new Map<string, number>();
  for (const base of groups.value) {
    sourcePositions.set(base.source, blocks.length);
    const blockCount = Math.max(1, Math.ceil(base.data.length / RECORDS_PER_BLOCK));
    for (let index = 0; index < blockCount; index++) {
      const start = index * RECORDS_PER_BLOCK;
      const end = Math.min(start + RECORDS_PER_BLOCK, base.data.length);
      blocks.push({ key: `${base.source}:${start}`, base, start, end });
    }
  }
  return { blocks, sourcePositions };
});

function estimateBlockSize({ base, start, end }: Block) {
  let height = start === 0 ? (base.info || base.count || base.trust ? 150 : 100) : 0;
  for (let index = start; index < end; index++) height += 82 + (base.data[index]?.length ?? 0) * 42;
  return height;
}

const virtualizer = useVirtualizer(computed(() => {
  const { blocks } = layout.value;
  const focusedIndex = focusedKey.value === null ? -1 : blocks.findIndex(block => block.key === focusedKey.value);
  return {
    count: blocks.length,
    getScrollElement: () => props.viewport ?? null,
    getItemKey: (index: number) => blocks[index]?.key ?? index,
    estimateSize: (index: number) => blocks[index] ? estimateBlockSize(blocks[index]) : 0,
    scrollMargin: scrollMargin.value,
    scrollPaddingStart: 16,
    useAnimationFrameWithResizeObserver: true,
    overscan: 2,
    // A streamed chunk can insert blocks above the current source.
    anchorTo: 'end' as const,
    rangeExtractor(range: Parameters<typeof defaultRangeExtractor>[0]) {
      const indexes = defaultRangeExtractor(range);
      // Keep keyboard focus even when scrolling the focused control out of view.
      if (focusedIndex >= 0 && !indexes.includes(focusedIndex)) {
        indexes.push(focusedIndex);
        indexes.sort((a, b) => a - b);
      }
      return indexes;
    },
  };
}));
const visibleBlocks = computed(() => virtualizer.value.getVirtualItems().flatMap(item => {
  const block = layout.value.blocks[item.index];
  return block ? [{ item, block }] : [];
}));

watch([() => props.viewport, () => props.scrollLead, intro, list], ([viewport, lead, header, element], _, cleanup) => {
  if (!viewport || !element) return;
  const updateMargin = () => {
    scrollMargin.value = element.getBoundingClientRect().top - viewport.getBoundingClientRect().top
      - viewport.clientTop + viewport.scrollTop;
  };
  updateMargin();
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(updateMargin);
  });
  for (const target of [viewport, lead, header]) if (target) observer.observe(target);
  cleanup(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  });
}, { flush: 'post' });

watch(results, () => {
  expandedSources.clear();
  focusedKey.value = null;
  virtualizer.value.measure();
});

function setDetailsExpanded(source: string, expanded: boolean) {
  if (expanded) expandedSources.add(source);
  else expandedSources.delete(source);
}

function onFocusOut(event: FocusEvent) {
  if (event.currentTarget instanceof Element && event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget)) return;
  focusedKey.value = null;
}

function measureBlock(element: Element | ComponentPublicInstance | null) {
  if (element !== null && !(element instanceof Element)) return;
  virtualizer.value.measureElement(element);
}

function scrollToSource(source: string) {
  if (largeResults.value) {
    largeList.value?.showSource();
    return;
  }
  const index = layout.value.sourcePositions.get(source);
  if (index !== undefined) virtualizer.value.scrollToIndex(index, { align: 'start' });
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
