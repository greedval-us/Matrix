import { computed, nextTick, onBeforeUnmount, shallowRef, type Ref, watch } from 'vue';
import { searchBlocks, searchWindowStart, SHIFT_ROWS, WINDOW_ROWS } from '../utils/searchWindow.ts';
import type { SearchResultsState } from './useSearchResults';
import type { SearchSource } from '../utils/searchResults';
import type { SearchService } from '../services/SearchService';

interface WindowOptions {
  tabId: number;
  tabular: boolean;
  state: Pick<SearchResultsState, 'largeResults' | 'activeBase'>;
  viewport: HTMLElement | null;
}
type ElementRef = Readonly<Ref<HTMLElement | null>>;

export function useSearchWindow(props: WindowOptions, read: SearchService['readResults'],
  { list, before, after }: { list: ElementRef; before: ElementRef; after: ElementRef }) {
  const { largeResults, activeBase } = props.state;
  const windowRows = shallowRef<SearchSource['data']>([]);
  const start = shallowRef(0);
  const expanded = shallowRef(false);
  const busy = shallowRef(false);
  const error = shallowRef('');
  const jump = shallowRef('');
  const source = computed(() => largeResults.value?.sources.find(item => item.source === activeBase.value)
    ?? largeResults.value?.sources[0]);
  const blocks = computed(() => {
    if (!source.value) return [];
    const result = [];
    for (const { start: offset, end } of searchBlocks(windowRows.value.length, false, props.tabular)) {
      result.push({
        position: start.value + offset,
        base: { ...source.value, data: windowRows.value.slice(offset, end) },
      });
    }
    return result;
  });
  const beforeAvailable = computed(() => start.value > 0);
  const afterAvailable = computed(() => start.value + windowRows.value.length < (source.value?.recordCount ?? 0));
  let request = 0;

  function visibleAnchor(direction: number) {
    if (!props.viewport) return null;
    const bounds = props.viewport.getBoundingClientRect();
    const cards = Array.from(list.value?.querySelectorAll<HTMLElement>('[data-position]') ?? []);
    const card = direction > 0
      ? cards.findLast(element => element.getBoundingClientRect().top < bounds.bottom)
      : cards.find(element => element.getBoundingClientRect().bottom > bounds.top);
    return card && { position: card.dataset.position, top: card.getBoundingClientRect().top };
  }

  interface LoadOptions { direction?: number; position?: number | null; scrollToStart?: boolean }

  async function load(nextStart: number, { direction = 0, position = null, scrollToStart = false }: LoadOptions = {}) {
    const token = largeResults.value?.token;
    const key = source.value?.source;
    if (!token || !key) return;
    const current = ++request;
    const anchor = direction ? visibleAnchor(direction) : null;
    busy.value = true;
    error.value = '';
    try {
      const rows = await read(props.tabId, token, key, nextStart, WINDOW_ROWS);
      if (current !== request) return;
      start.value = nextStart;
      windowRows.value = rows;
      await nextTick();
      if (current !== request) return;
      if (anchor && props.viewport) {
        const card = list.value?.querySelector(`[data-position="${anchor.position}"]`);
        if (card) props.viewport.scrollTop += card.getBoundingClientRect().top - anchor.top;
        else list.value?.scrollIntoView({ block: direction > 0 ? 'start' : 'end' });
      } else if (position !== null) {
        list.value?.querySelector(`[data-record-number="${position}"]`)?.scrollIntoView({ block: 'start' });
      } else if (scrollToStart) {
        list.value?.scrollIntoView({ block: 'start' });
      }
    } catch (failure) {
      if (current === request) error.value = failure instanceof Error && failure.message || 'Не удалось прочитать результаты';
    } finally {
      if (current === request) busy.value = false;
    }
  }

  function shift(direction: number) {
    if (busy.value || error.value) return;
    const nextStart = Math.max(0, start.value + direction * SHIFT_ROWS);
    if (nextStart !== start.value) void load(nextStart, { direction });
  }

  function jumpToRecord() {
    if (!source.value) return;
    const position = Number(jump.value);
    const offset = searchWindowStart(position, source.value.recordCount);
    if (offset !== null) void load(offset, { position });
  }

  function showSource() {
    void nextTick(() => load(0, { scrollToStart: true }));
  }

  watch([() => largeResults.value?.token, () => source.value?.source], ([token, key]) => {
    request += 1;
    start.value = 0;
    windowRows.value = [];
    busy.value = false;
    error.value = '';
    expanded.value = false;
    jump.value = '';
    if (token && key) void load(0);
  }, { immediate: true });

  watch([() => source.value?.recordCount, busy], ([count, isBusy]) => {
    if (!isBusy && !error.value && windowRows.value.length < Math.min(WINDOW_ROWS, (count ?? 0) - start.value)) {
      void load(start.value);
    }
  });

  watch([() => props.viewport, before, after, busy], ([viewport, previous, next, isBusy], _, cleanup) => {
    if (!viewport || isBusy || typeof IntersectionObserver !== 'function') return;
    const revision = request;
    const observer = new IntersectionObserver(entries => {
      if (revision !== request) return;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        shift(entry.target === previous ? -1 : 1);
      }
    }, { root: viewport, rootMargin: '200px 0px' });
    if (previous) observer.observe(previous);
    if (next) observer.observe(next);
    cleanup(() => observer.disconnect());
  }, { flush: 'post' });

  onBeforeUnmount(() => { request += 1; });
  return { source, start, expanded, blocks, busy, error, jump, beforeAvailable, afterAvailable, load, jumpToRecord, showSource };
}
