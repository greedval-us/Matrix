import { nextTick, shallowRef, watch, type ShallowRef } from 'vue';
import type { RecordsState, Row } from '../services/records/recordsTypes';

type TableContext = Pick<RecordsState, 'rows' | 'page' | 'query' | 'filters' | 'sort'> & { pageSize: number };

export function useRecordDetails(
  props: Readonly<TableContext>,
  loadFiles: (row: Row) => void,
  viewport: Readonly<ShallowRef<HTMLElement | null>>,
) {
  const viewportWidth = shallowRef(Infinity);
  const expandedId = shallowRef<string | null>(null);

  watch(viewport, (element, _, onCleanup) => {
    if (!element) return;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { viewportWidth.value = entry.contentRect.width; });
    });
    observer.observe(element);
    onCleanup(() => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    });
  });

  watch([() => props.page, () => props.pageSize, () => props.query, () => props.sort, () => props.filters], () => {
    expandedId.value = null;
    if (viewport.value) viewport.value.scrollTop = 0;
  });

  watch(() => props.rows.find(row => row.id === expandedId.value), row => {
    if (row?.fileCount) loadFiles(row);
  });

  async function toggleDetails(rowId: string, detailId: string) {
    expandedId.value = expandedId.value === rowId ? null : rowId;
    if (expandedId.value !== rowId) return;
    await nextTick();
    if (expandedId.value !== rowId) return;
    const pane = viewport.value;
    const detail = pane?.ownerDocument.getElementById(detailId);
    if (pane && detail) {
      const hidden = detail.getBoundingClientRect().top - pane.getBoundingClientRect().bottom + 80;
      if (hidden > 0) pane.scrollTop += hidden;
    }
  }

  return { viewportWidth, expandedId, toggleDetails };
}
