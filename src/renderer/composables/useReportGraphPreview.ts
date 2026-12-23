import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';

import type { useReportGraphNavigation } from './useReportGraphNavigation';
import type { useReportGraphViewport } from './useReportGraphViewport';
import type { useReportGraphCaptions, fieldName } from './useReportGraphCaptions';

import type { Point } from '../utils/reportGraphGeometry.ts';
type Target = { kind: 'node'; id: number } | { kind: 'edge'; id: string };
type Preview = Target & { anchor?: Point };
type Dependencies = Pick<ReturnType<typeof useReportGraphNavigation>, 'visibleIds' | 'nodesById'>
  & Pick<ReturnType<typeof useReportGraphViewport>, 'viewport' | 'point' | 'toScreen' | 'localPoint' | 'hasGesture'>
  & Pick<ReturnType<typeof useReportGraphCaptions>, 'edgeLabels'>
  & { fieldName: typeof fieldName };

const TOOLTIP_LEAVE_DELAY = 160;

export function useReportGraphPreview({
  viewport, edgeLabels, visibleIds, nodesById, fieldName, point, toScreen, localPoint, hasGesture,
}: Dependencies) {
  const preview = shallowRef<Preview | null>(null);
  let previewTimeout: ReturnType<typeof setTimeout> | undefined;
  const previewEdge = computed(() => preview.value?.kind === 'edge'
    ? edgeLabels.value.find(({ id }) => id === preview.value?.id) : null);
  const previewNodes = computed(() => {
    if (previewEdge.value) return new Set([previewEdge.value.from, previewEdge.value.to]);
    return new Set(preview.value?.kind === 'node' ? [preview.value.id] : []);
  });
  const tooltipContent = computed(() => {
    if (previewEdge.value) return { title: 'Базы связи', lines: previewEdge.value.names };
    if (preview.value?.kind !== 'node' || !visibleIds.value.has(preview.value.id)) return null;
    const node = nodesById.value.get(preview.value.id);
    return node ? { title: fieldName(node), lines: [node.value] } : null;
  });
  const tooltipAnchor = computed(() => {
    if (preview.value?.anchor) return preview.value.anchor;
    const target = preview.value;
    if (target?.kind === 'node' && visibleIds.value.has(target.id)) return toScreen(point(target.id));
    return toScreen({ x: 0, y: 0 });
  });

  function keepPreviewOpen() {
    clearTimeout(previewTimeout);
  }

  function closePreview() {
    keepPreviewOpen();
    preview.value = null;
  }

  function showPointerPreview(target: Target, event: PointerEvent) {
    if (hasGesture() || event.pointerType === 'touch') return;
    keepPreviewOpen();
    preview.value = { ...target, anchor: localPoint(event) };
  }

  function schedulePreviewClose() {
    keepPreviewOpen();
    if (preview.value?.anchor) previewTimeout = setTimeout(closePreview, TOOLTIP_LEAVE_DELAY);
  }

  function leavePreviewTarget(kind: Preview['kind'], id: Preview['id']) {
    if (preview.value?.kind === kind && preview.value.id === id) schedulePreviewClose();
  }

  watch(() => Boolean(tooltipContent.value), (open, _, cleanup) => {
    if (!open) return;
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const modal = document.querySelector('dialog:modal');
      if (modal && !modal.contains(viewport.value)) return;
      event.preventDefault();
      event.stopPropagation();
      closePreview();
    }
    document.addEventListener('keydown', dismissOnEscape, true);
    cleanup(() => document.removeEventListener('keydown', dismissOnEscape, true));
  });

  function focusPreview(id: number) {
    keepPreviewOpen();
    preview.value = { kind: 'node', id };
  }

  function blurNode(id: number) {
    if (preview.value?.kind === 'node' && preview.value.id === id && !preview.value.anchor) closePreview();
  }
  onBeforeUnmount(closePreview);
  return {
    preview, previewEdge, previewNodes, tooltipContent, tooltipAnchor, keepPreviewOpen, closePreview,
    showPointerPreview, schedulePreviewClose, leavePreviewTarget, focusPreview, blurNode,
  };
}
