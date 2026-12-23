<script setup lang="ts">
import { useId } from 'vue';
import { Maximize, Minus, Plus } from 'lucide-vue-next';
import ReportGraphTooltip from './ReportGraphTooltip.vue';
import type { useReportGraphNavigation } from '../../composables/useReportGraphNavigation.ts';
import { useReportGraphPreview } from '../../composables/useReportGraphPreview.ts';
import { type useReportGraphViewport, MIN_ZOOM, MAX_ZOOM } from '../../composables/useReportGraphViewport.ts';
import { type useReportGraphCaptions, fieldName, nodeName } from '../../composables/useReportGraphCaptions.ts';
import { BADGE_HEIGHT } from '../../utils/reportGraphAnnotations.ts';

const props = defineProps<{
  navigation: ReturnType<typeof useReportGraphNavigation>;
  view: ReturnType<typeof useReportGraphViewport>;
  captions: ReturnType<typeof useReportGraphCaptions>;
}>();
const emit = defineEmits<{ select: [id: number] }>();
const { visibleNodes, visibleIds, nodesById, selectedId, selectedNode, relatedIds } = props.navigation;
const tooltipId = useId();
const {
  viewport, size, camera, dragging, point, toScreen, localPoint, hasGesture, resetView,
  zoom, onWheel, startGesture, moveGesture, finishGesture, keepFocusedNodeInView, panWithKeyboard,
} = props.view;
const {
  nodeCaptions, denseScene, edgeLabels, edgeIsSelected,
  visibleBadges, edgePaths, showField, inverseScale, labelPositions, nodeLabelTransform,
} = props.captions;
const {
  preview, previewEdge, previewNodes, tooltipContent, tooltipAnchor, keepPreviewOpen, closePreview,
  showPointerPreview, schedulePreviewClose, leavePreviewTarget, focusPreview, blurNode,
} = useReportGraphPreview({
  viewport, edgeLabels, visibleIds, nodesById, fieldName, point, toScreen, localPoint,
  hasGesture,
});
defineExpose({ closePreview });

function focusNode(id: number, event: FocusEvent) {
  keepFocusedNodeInView(id);
  if (!(event.currentTarget instanceof Element) || !event.currentTarget.matches(':focus-visible')) return;
  focusPreview(id);
}

function edgeClasses(edge: { id: string; from: number; to: number }) {
  const hovered = preview.value?.kind === 'node' ? preview.value.id : null;
  const active = edge.id === previewEdge.value?.id || edgeIsSelected(edge)
    || (hovered !== null && (edge.from === hovered || edge.to === hovered));
  return { 'is-active': active, 'is-muted': !active && Boolean(selectedNode.value || preview.value) };
}
</script>

<template>
  <div class="report-graph-surface">
    <svg ref="viewport" class="report-graph-viewport"
      :class="{ 'is-dragging': dragging, 'is-dense': denseScene }"
      :viewBox="`0 0 ${size.width} ${size.height}`" tabindex="0" role="group" aria-label="Область графа связей"
      @keydown.self="panWithKeyboard" @wheel.prevent="onWheel" @pointerdown="startGesture($event)"
      @pointermove="moveGesture" @pointerup="finishGesture" @pointercancel="finishGesture"
      @lostpointercapture="finishGesture">
      <g>
        <g v-for="edge in edgePaths" :key="edge.id" class="report-graph-edge-group"
          :class="edgeClasses(edge)"
          :data-from="edge.from" :data-to="edge.to" :data-source-count="edge.sourceCount"
          v-bind="previewEdge?.id === edge.id ? { 'aria-describedby': tooltipId } : {}"
          @pointerenter="showPointerPreview({ kind: 'edge', id: edge.id }, $event)" @pointerleave="leavePreviewTarget('edge', edge.id)">
          <path class="report-graph-edge-target" :d="edge.path" aria-hidden="true" />
          <path class="report-graph-edge" :d="edge.path">
            <desc>{{ edge.names.join(', ') }}</desc>
          </path>
        </g>
      </g>
      <g class="report-graph-world" :transform="`translate(${camera.x} ${camera.y}) scale(${camera.scale})`">
        <g v-for="node in visibleNodes" :key="node.id" class="report-graph-node"
          :class="{ 'is-seed': node.seed, 'is-selected': node.id === selectedId,
            'is-related': relatedIds.has(node.id), 'is-preview': previewNodes.has(node.id),
            'is-muted': selectedNode && node.id !== selectedId && !relatedIds.has(node.id) && !previewNodes.has(node.id) }"
          :transform="`translate(${point(node.id).x} ${point(node.id).y})`" role="button" tabindex="0"
          :data-node-id="node.id"
          :aria-label="node.seed ? `${nodeName(node)}, исходный запрос` : nodeName(node)"
          :aria-pressed="node.id === selectedId"
          @pointerdown.stop="startGesture($event, node.id)"
          @pointerenter="showPointerPreview({ kind: 'node', id: node.id }, $event)" @pointerleave="leavePreviewTarget('node', node.id)"
          @focus="focusNode(node.id, $event)" @blur="blurNode(node.id)"
          @click="emit('select', node.id)" @keydown.enter.prevent="emit('select', node.id)"
          @keydown.space.prevent="emit('select', node.id)">
          <g :transform="`scale(${inverseScale})`">
            <circle class="report-graph-node-target" r="17" />
            <circle class="report-graph-node-halo" :r="node.seed ? 14 : 12" />
            <circle class="report-graph-node-dot" :r="node.seed ? 8 : 6" />
          </g>
          <text v-if="labelPositions.has(node.id)" class="report-graph-node-label"
            :transform="nodeLabelTransform(node)" :y="showField(node) ? -2 : 4"
            text-anchor="middle" aria-hidden="true">
            <tspan x="0">{{ nodeCaptions.get(node.id)?.value }}</tspan>
            <tspan v-if="showField(node)" class="report-graph-field-label" x="0" dy="14">{{ nodeCaptions.get(node.id)?.field }}</tspan>
          </text>
        </g>
      </g>
      <g v-for="{ edge, x, y, caption } in visibleBadges" :key="edge.id" class="report-graph-edge-caption"
        :class="edgeClasses(edge)"
        :transform="`translate(${x} ${y})`" :data-from="edge.from" :data-to="edge.to" aria-hidden="true"
        @pointerenter="showPointerPreview({ kind: 'edge', id: edge.id }, $event)" @pointerleave="leavePreviewTarget('edge', edge.id)">
        <rect class="report-graph-edge-badge" :x="-caption.width / 2" :y="-BADGE_HEIGHT / 2"
          :width="caption.width" :height="BADGE_HEIGHT" rx="7" />
        <text class="report-graph-edge-label" text-anchor="middle" y="4">{{ caption.text }}</text>
      </g>
    </svg>
    <ReportGraphTooltip v-if="tooltipContent" :id="tooltipId" :content="tooltipContent" :anchor="tooltipAnchor"
      :bounds="size" @enter="keepPreviewOpen" @leave="schedulePreviewClose" />
    <p v-if="!visibleNodes.length" class="report-graph-empty text-xs text-matrix-muted">По этому запросу нет вершин.</p>
    <div class="report-graph-zoom" role="group" aria-label="Масштаб графа">
      <button type="button" class="mx-icon-button mx-icon-button-compact" aria-label="Уменьшить"
        title="Уменьшить" @click="zoom(1 / 1.25)" :disabled="!visibleNodes.length || camera.scale <= MIN_ZOOM">
        <Minus :size="15" aria-hidden="true" />
      </button>
      <button type="button" class="mx-icon-button mx-icon-button-compact report-graph-zoom-in" aria-label="Увеличить"
        title="Увеличить" @click="zoom(1.25)" :disabled="!visibleNodes.length || camera.scale >= MAX_ZOOM">
        <Plus :size="15" aria-hidden="true" />
      </button>
      <button type="button" class="mx-icon-button mx-icon-button-compact report-graph-fit"
        aria-label="Показать граф целиком" title="Показать граф целиком" @click="resetView" :disabled="!visibleNodes.length">
        <Maximize :size="15" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.report-graph-surface {
  position: relative;
  isolation: isolate;
  margin-top: 10px;
  border: 1px solid var(--mx-border);
  border-radius: var(--mx-radius-control);
  background-color: rgb(var(--mx-input-rgb));
  background-image: radial-gradient(circle, rgb(var(--mx-control-rgb) / .14) .8px, transparent 1px);
  background-size: 24px 24px;
}
.report-graph-viewport {
  display: block;
  width: 100%;
  height: clamp(320px, 54vh, 560px);
  border-radius: inherit;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.report-graph-viewport.is-dragging, .is-dragging .report-graph-node { cursor: grabbing; }
.report-graph-edge {
  fill: none;
  stroke: rgb(var(--mx-control-rgb) / .76);
  stroke-width: 1.2;
  vector-effect: non-scaling-stroke;
}
.report-graph-edge-target { fill: none; stroke: transparent; stroke-width: 12; vector-effect: non-scaling-stroke; }
.report-graph-viewport.is-dense .report-graph-edge { stroke: rgb(var(--mx-control-rgb) / .47); stroke-width: 1; }
.report-graph-viewport.is-dense .report-graph-edge-group.is-muted .report-graph-edge { opacity: .25; }
.report-graph-viewport.is-dense .report-graph-edge-group.is-active .report-graph-edge { stroke: var(--mx-accent); stroke-width: 2.1; }
.report-graph-edge-group.is-active .report-graph-edge { stroke: var(--mx-accent); stroke-width: 2.1; }
.report-graph-edge-group.is-muted .report-graph-edge { opacity: .32; }
.report-graph-edge-badge {
  fill: var(--mx-panel);
  stroke: rgb(var(--mx-control-rgb) / .55);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
.report-graph-edge-caption { cursor: help; }
.report-graph-edge-caption.is-active .report-graph-edge-badge { stroke: var(--mx-accent); }
.report-graph-edge-label {
  fill: rgb(var(--mx-strong-rgb));
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
}
.report-graph-edge-caption.is-active .report-graph-edge-label { fill: var(--mx-accent); }
.report-graph-edge-caption.is-muted .report-graph-edge-label { fill: var(--mx-muted); }
.report-graph-node-label {
  fill: rgb(var(--mx-strong-rgb));
  stroke: rgb(var(--mx-input-rgb));
  stroke-width: 3px;
  stroke-linejoin: round;
  paint-order: stroke;
  pointer-events: visiblePainted;
}
.report-graph-node-label { font-size: 13px; font-weight: 650; }
.report-graph-field-label { fill: rgb(var(--mx-muted-rgb)); font-size: 11px; font-weight: 500; }
.report-graph-node { cursor: pointer; outline: none; }
.report-graph-node.is-muted:not(:focus-visible):not(:hover) .report-graph-node-dot { opacity: .5; }
.report-graph-node.is-muted .report-graph-node-label { fill: var(--mx-muted); }
.report-graph-node-target { fill: transparent; }
.report-graph-node-halo { fill: transparent; stroke: transparent; stroke-width: 2; vector-effect: non-scaling-stroke; }
.report-graph-node-dot { fill: rgb(var(--mx-secondary-rgb)); stroke: rgb(var(--mx-input-rgb)); stroke-width: 1.5; }
.report-graph-node.is-seed .report-graph-node-dot,
.report-graph-node:is(.is-selected, .is-related, .is-preview) .report-graph-node-dot { fill: var(--mx-accent); }
.report-graph-node.is-seed .report-graph-node-halo { stroke: rgb(var(--mx-accent-rgb) / .4); }
.report-graph-node.is-related .report-graph-node-halo { stroke: rgb(var(--mx-accent-rgb) / .68); }
.report-graph-node.is-preview .report-graph-node-halo,
.report-graph-node.is-selected .report-graph-node-halo,
.report-graph-node:focus-visible .report-graph-node-halo { stroke: var(--mx-accent); }
.report-graph-node:is(.is-selected, .is-related, .is-preview) :is(.report-graph-node-label, .report-graph-field-label) {
  fill: var(--mx-accent);
}
.report-graph-node:focus-visible .report-graph-node-halo { stroke-width: 3; }
.report-graph-empty { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.report-graph-zoom {
  display: flex;
  position: absolute;
  right: 8px;
  bottom: 8px;
  border: 1px solid var(--mx-border);
  border-radius: 10px;
  background: var(--mx-panel);
}
</style>
