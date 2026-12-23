<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue';
import { ArrowDown, ChevronDown, Database } from 'lucide-vue-next';
import SearchBox from '../ui/SearchBox.vue';
import SearchIcons from './SearchIcons.vue';
import SearchInputs from './SearchInputs.vue';
import SearchButton from './SearchButton.vue';
import SearchResults from './SearchResults.vue';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI';
import { useSearchResults } from '../../composables/useSearchResults.ts';

const props = defineProps<{ tabId: number }>();
const searchUI = useSearchUIStore();
const tabContent = useTemplateRef('tabContent');
const inspector = useTemplateRef('inspector');
const resultsPane = useTemplateRef('resultsPane');
const results = useTemplateRef('results');
const wideLayout = shallowRef(false);
const viewport = computed(() => wideLayout.value ? resultsPane.value : tabContent.value);
const scrollLead = computed(() => wideLayout.value ? null : inspector.value);
const searchResults = useSearchResults({ tabId: () => props.tabId, searchUI });
const { bases: baseGroups, activeBase, hasSearched } = searchResults;
const sourceFilter = shallowRef('');
const visibleSources = computed(() => {
  const text = sourceFilter.value.trim().toLowerCase();
  return text ? baseGroups.value.filter(base => base.name.toLowerCase().includes(text)) : baseGroups.value;
});
const collecting = computed(() => searchUI.getReportState(props.tabId)?.loading);
watch(searchResults.loading, loading => {
  if (loading) sourceFilter.value = '';
});
watch(collecting, loading => {
  if (loading) {
    resultsPane.value?.scrollTo({ top: 0 });
    if (!wideLayout.value) showResults();
  }
}, { flush: 'post' });
let layoutMedia: MediaQueryList;

function updateLayout() {
  wideLayout.value = layoutMedia.matches;
}

function showResults() {
  resultsPane.value?.focus({ preventScroll: true });
  resultsPane.value?.scrollIntoView({ block: 'start' });
}

onMounted(() => {
  layoutMedia = window.matchMedia('(min-width: 1024px)');
  updateLayout();
  layoutMedia.addEventListener('change', updateLayout);
});
onUnmounted(() => layoutMedia?.removeEventListener('change', updateLayout));

function submitSearch(event: Event) {
  if (('submitter' in event && event.submitter) || searchUI.getLoading(props.tabId)) return;
  const fields = searchUI.getSelectedFields(props.tabId);
  if (Object.values(fields).some((field) => String(field.value).trim()))
    searchUI.search(props.tabId);
}
async function showSource(source: string) {
  // A resize changes the scroll container before the media query's change event runs.
  updateLayout();
  searchUI.setActiveBase(source, props.tabId);
  await nextTick();
  results.value?.scrollToSource(source);
}
</script>

<template>
  <div
    ref="tabContent"
    class="h-full min-h-0 min-w-0 overflow-auto lg:grid lg:grid-cols-[328px_minmax(0,1fr)] lg:overflow-hidden xl:grid-cols-[352px_minmax(0,1fr)]"
  >
    <aside
      ref="inspector"
      class="search-inspector space-y-3 border-b border-matrix-border px-4 py-4 lg:overflow-y-auto lg:border-b-0 lg:border-r xl:p-5"
    >
      <div>
        <div class="mb-3 flex items-center justify-between">
          <h1 class="text-xl font-semibold tracking-tight">Поля поиска</h1>
          <button v-if="!wideLayout && (hasSearched || collecting)" type="button" class="mx-text-action" @click="showResults">
            К результатам <ArrowDown aria-hidden="true" class="h-4 w-4" />
          </button>
        </div>
        <SearchIcons :tab-id="tabId" />
      </div>
      <form class="space-y-4" @submit.prevent="submitSearch">
        <SearchInputs :tab-id="tabId" />
        <SearchButton :tab-id="tabId" />
      </form>
      <details v-if="baseGroups.length" open class="border-t border-matrix-border pt-3">
        <summary
          class="source-toggle flex cursor-pointer items-center gap-2 text-[13px] font-medium text-matrix-secondary"
        >
          <Database aria-hidden="true" class="h-3.5 w-3.5" />Источники
          <span class="mx-badge ml-auto">{{ baseGroups.length }}</span
          ><ChevronDown aria-hidden="true" class="h-3 w-3" />
        </summary>
        <SearchBox v-if="baseGroups.length > 5" v-model="sourceFilter" compact class="mt-2"
          label="Найти источник" />
        <div class="source-links mt-2 space-y-1">
          <p v-if="!visibleSources.length" role="status" class="text-xs text-matrix-muted">Нет подходящих источников</p>
          <button
            v-for="base in visibleSources"
            :key="base.source"
            :aria-current="activeBase === base.source"
            type="button"
            :class="[
              'search-source-link flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-[13px]',
              activeBase === base.source
                ? 'bg-matrix-accent/10 text-matrix-accent'
                : 'text-matrix-muted hover:bg-matrix-raised',
            ]"
            @click="showSource(base.source)"
          >
            <span class="min-w-0 break-words">{{ base.name }}</span
            ><span class="shrink-0 text-matrix-muted">{{ 'recordCount' in base ? base.recordCount : base.data.length }}</span>
          </button>
        </div>
      </details>
    </aside>
    <section
      ref="resultsPane"
      tabindex="-1"
      class="min-h-0 min-w-0 focus-visible:-outline-offset-4 lg:overflow-y-auto"
      aria-label="Результаты поиска"
    >
      <SearchResults ref="results" :tab-id="tabId" :state="searchResults"
        :viewport="viewport" :scroll-lead="scrollLead" />
    </section>
  </div>
</template>

<style scoped>
.search-inspector { background: rgb(var(--mx-rail-rgb) / 0.46); }
@media (max-width: 1023px) {
  .source-links { max-height: 24vh; overflow-y: auto; }
}
.source-toggle { margin-left: 0; }
.source-toggle > svg:last-child { transition: transform var(--mx-motion-standard); }
details[open] > .source-toggle > svg:last-child { transform: rotate(180deg); }
.search-source-link { transition: background var(--mx-motion-fast), color var(--mx-motion-fast); }
</style>
