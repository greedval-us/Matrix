import { type ComponentPublicInstance, computed, shallowReactive, shallowRef, type Ref, watch } from 'vue';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/vue-virtual';
import type { SearchResultsState } from './useSearchResults';
import type { SearchSource } from '../utils/searchResults';
import { searchBlocks } from '../utils/searchWindow.ts';

interface Block { key: string; base: SearchSource; start: number; end: number }

function estimateBlockSize({ base, start, end }: Block) {
  let height = start === 0 ? (base.info || base.count || base.trust ? 150 : 100) : 0;
  for (let index = start; index < end; index++) height += 82 + (base.data[index]?.length ?? 0) * 42;
  return height;
}

interface VirtualList {
  state: Pick<SearchResultsState, 'groups' | 'results'>;
  viewport: HTMLElement | null;
  scrollLead: HTMLElement | null;
}

type ElementRef = Readonly<Ref<HTMLElement | null>>;

export function useVirtualSearchResults(props: VirtualList, intro: ElementRef, list: ElementRef, tabular: Readonly<Ref<boolean>>) {
  const { groups, results } = props.state;
  const scrollMargin = shallowRef(0);
  const expandedSources = shallowReactive(new Set<string>());
  const focusedKey = shallowRef<string | null>(null);

  const layout = computed(() => {
    const blocks: Block[] = [];
    const sourcePositions = new Map<string, number>();
    for (const base of groups.value) {
      sourcePositions.set(base.source, blocks.length);
      for (const { start, end } of searchBlocks(base.data.length, true, tabular.value)) {
        blocks.push({ key: `${tabular.value}:${base.source}:${start}`, base, start, end });
      }
    }
    return { blocks, sourcePositions };
  });

  const virtualizer = useVirtualizer(computed(() => {
    const { blocks } = layout.value;
    const focusedIndex = focusedKey.value === null ? -1 : blocks.findIndex(block => block.key === focusedKey.value);
    return {
      count: blocks.length,
      getScrollElement: () => props.viewport ?? null,
      getItemKey: (index: number) => blocks[index]?.key ?? index,
      estimateSize(index: number) {
        const block = blocks[index];
        if (!block) return 0;
        if (!tabular.value) return estimateBlockSize(block);
        return (block.start === 0 ? 100 : 0) + 36 + (block.end - block.start) * 52;
      },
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

  watch(tabular, () => virtualizer.value.measure());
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
    const index = layout.value.sourcePositions.get(source);
    if (index !== undefined) virtualizer.value.scrollToIndex(index, { align: 'start' });
  }

  return {
    virtualizer, visibleBlocks, scrollMargin, focusedKey, expandedSources,
    setDetailsExpanded, measureBlock, onFocusOut, scrollToSource,
  };
}
