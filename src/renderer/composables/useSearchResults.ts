import { resultFieldLabel } from '../../shared/utils/resultFields.ts';
import { type MaybeRefOrGetter, computed, readonly, ref, shallowRef, toValue, watch } from 'vue';
import { useTabStore } from '../stores/tabStore.ts';
import { useSearchUIStore } from '../stores/uistore/serchStoreUI.ts';
import { useNotesStore } from '../stores/notesStore.ts';
import { SEARCH_FIELD_IDS } from '../../shared/constants/searchItems.ts';
import { groupSearchResults, getSearchSuggestions, buildResultNote, type SearchPreload, type SearchSource } from '../utils/searchResults.ts';

interface Dependencies {
  tabId: MaybeRefOrGetter<number>;
  searchUI?: Pick<ReturnType<typeof useSearchUIStore>, 'getResults' | 'getLargeResults' | 'getLoading' | 'getError' |
    'getMeta' | 'getReceived' | 'getActiveBase' | 'getSelectedFields' | 'getFieldLabel' | 'quickSearch' | 'search'>;
  tabStore?: Pick<ReturnType<typeof useTabStore>, 'getSearchState' | 'addTab'>;
  notesStore?: Pick<ReturnType<typeof useNotesStore>, 'addNote'>;
  clipboard?: Pick<Clipboard, 'writeText'>;
}

export type SearchResultsState = ReturnType<typeof useSearchResults>;

export function useSearchResults({ tabId, searchUI = useSearchUIStore(),
  tabStore = useTabStore(), notesStore = useNotesStore(), clipboard = globalThis.navigator?.clipboard }: Dependencies) {
  const searchableTypes = new Set(SEARCH_FIELD_IDS);
  const results = computed(() => searchUI.getResults(toValue(tabId)));
  const largeResults = computed(() => searchUI.getLargeResults(toValue(tabId)));
  const loading = computed(() => searchUI.getLoading(toValue(tabId)));
  const error = computed(() => searchUI.getError(toValue(tabId)));
  const meta = computed(() => searchUI.getMeta(toValue(tabId)));
  const received = computed(() => searchUI.getReceived(toValue(tabId)));
  const hasSearched = computed(() => tabStore.getSearchState(toValue(tabId))?.hasSearched ?? false);
  const activeBase = computed(() => searchUI.getActiveBase(toValue(tabId)));
  const groups = computed(() => largeResults.value ? [] : groupSearchResults(results.value));
  const bases = computed(() => largeResults.value?.sources ?? groups.value);
  const fieldLabels = computed(() => largeResults.value?.fieldLabels ?? groups.value.find((base) => base.fieldLabels)?.fieldLabels);
  const recordCount = computed(() => largeResults.value?.recordCount ?? groups.value.reduce((count, base) => count + base.data.length, 0));
  const suggestions = computed(() => getSearchSuggestions(
    largeResults.value ? [{ type: 'object_add_search', fields: largeResults.value.suggestions }] : results.value,
    searchUI.getSelectedFields(toValue(tabId)), searchableTypes,
  ));
  const notice = shallowRef('');
  const copied = shallowRef('');
  const savedSources = ref(new Set<string>());
  const savingSources = ref(new Set<string>());

  let copyRequest = 0;
  watch([results, () => largeResults.value?.token], () => {
    copyRequest++;
    copied.value = '';
    savedSources.value = new Set();
    savingSources.value = new Set();
    notice.value = '';
  }, { flush: 'sync' });

  function fieldLabel(key: string) {
    const labels = fieldLabels.value;
    if (!labels) return searchUI.getFieldLabel(key);
    return resultFieldLabel(key, labels);
  }

  function searchRelated(preload: SearchPreload) {
    return searchUI.quickSearch(tabStore.addTab(), preload);
  }

  async function copyValue(value: string) {
    const request = ++copyRequest;
    notice.value = '';
    try {
      await clipboard.writeText(String(value));
      if (request === copyRequest) copied.value = String(value);
    } catch {
      if (request === copyRequest) notice.value = 'Не удалось скопировать. Выделите значение и скопируйте вручную.';
    }
  }

  async function saveNote(base: SearchSource) {
    const pending = savingSources.value;
    if (pending.has(base.source)) return;
    pending.add(base.source);
    notice.value = '';
    try {
      await notesStore.addNote(buildResultNote(base, fieldLabel));
      if (pending === savingSources.value) savedSources.value.add(base.source);
    } catch (reason) {
      if (pending === savingSources.value) notice.value = reason instanceof Error && reason.message || 'Не удалось сохранить заметку';
    } finally {
      pending.delete(base.source);
    }
  }

  return { results, largeResults, loading, error, meta, received, hasSearched, activeBase, groups, bases, recordCount, suggestions,
    notice: readonly(notice), copied: readonly(copied),
    savedSources: readonly(savedSources), savingSources: readonly(savingSources),
    fieldLabel, searchRelated, copyValue, saveNote,
    retry: () => searchUI.search(toValue(tabId)) };
}
