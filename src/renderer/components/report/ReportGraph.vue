<script setup lang="ts">
import { nextTick, onBeforeUnmount, shallowRef, useId } from 'vue';
import { ChevronLeft, ChevronRight, Expand, Maximize, Minus, Plus, Search, Shrink } from 'lucide-vue-next';
import ReportGraphTooltip from './ReportGraphTooltip.vue';
import { useReportGraphNavigation } from '../../composables/useReportGraphNavigation.ts';
import { useReportGraphPreview } from '../../composables/useReportGraphPreview.ts';
import { useReportGraphViewport, MIN_ZOOM, MAX_ZOOM } from '../../composables/useReportGraphViewport.ts';
import { useReportGraphCaptions, fieldName, nodeName } from '../../composables/useReportGraphCaptions.ts';
import { BADGE_HEIGHT } from '../../utils/reportGraphAnnotations.ts';
import type { ReportGraph } from '../../services/report/reportTypes';

const props = defineProps<{ graph: ReportGraph }>();
const RELATION_STEP = 12;
const SOURCE_STEP = 16;
const formatNumber = new Intl.NumberFormat('ru-RU');

const relationLimit = shallowRef(RELATION_STEP);
const sourceLimit = shallowRef(SOURCE_STEP);
const expanded = shallowRef(false);
const inlineHeight = shallowRef(0);
const section = shallowRef<HTMLElement | null>(null);
const fullscreen = shallowRef<HTMLDialogElement | null>(null);
const expandAction = shallowRef<HTMLButtonElement | null>(null);
const fullscreenId = useId();
const headingId = useId();
const tooltipId = useId();

const navigation = useReportGraphNavigation(() => props.graph, nodeName);
const {
  query, nodesById, page, pageCount, visibleNodes, visibleIds, scene,
  neighborhoodNode, neighborhoodId, selectedNode, selectedId, relations, relatedIds,
} = navigation;
const view = useReportGraphViewport(navigation, () => closePreview(), selectNode);
const {
  viewport, size, camera, dragging, point, toScreen, localPoint, hasGesture, navigate, resetView,
  zoom, onWheel, startGesture, moveGesture, finishGesture, keepFocusedNodeInView, panWithKeyboard,
} = view;
const {
  nodeCaptions, denseScene, denseReport, edgeLabels, edgeIsSelected, visibleSources, sourceName,
  compactLegend, visibleBadges, edgePaths, showField, inverseScale, labelPositions, nodeLabelTransform,
} = useReportGraphCaptions(() => props.graph, navigation, view);
const {
  preview, previewEdge, previewNodes, tooltipContent, tooltipAnchor, keepPreviewOpen, closePreview,
  showPointerPreview, schedulePreviewClose, leavePreviewTarget, focusPreview, blurNode,
} = useReportGraphPreview({
  viewport, edgeLabels, visibleIds, nodesById, fieldName, point, toScreen, localPoint,
  hasGesture,
});

onBeforeUnmount(() => {
  if (fullscreen.value?.open) fullscreen.value.close();
});

async function toggleGraphView() {
  if (expanded.value) return collapseGraphView();
  closePreview();
  // Preserve the report's scroll position while the same graph moves into the dialog.
  if (!section.value) return;
  inlineHeight.value = section.value.getBoundingClientRect().height;
  expanded.value = true;
  await nextTick();
  fullscreen.value?.showModal();
  expandAction.value?.focus({ preventScroll: true });
}

async function collapseGraphView() {
  closePreview();
  fullscreen.value?.close();
  expanded.value = false;
  await nextTick();
  expandAction.value?.focus({ preventScroll: true });
}

const changePage = (page: number) => navigate(() => navigation.changePage(page));
function changeQuery(event: Event) {
  const input = event.target;
  if (input instanceof HTMLInputElement) navigate(() => navigation.changeQuery(input.value));
}
const showNeighborhood = (id: number) => navigate(() => navigation.showNeighborhood(id), true);
const restoreOverview = () => navigate(navigation.restoreOverview);

function selectNode(id: number | null) {
  if (navigation.selectNode(id)) resetView();
  else closePreview();
  relationLimit.value = RELATION_STEP;
}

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
  <section ref="section" class="report-graph border-t border-matrix-border pt-4" aria-label="Граф связей"
    :style="expanded ? { height: `${inlineHeight}px` } : undefined">
    <dialog :id="fullscreenId" ref="fullscreen" class="report-graph-fullscreen" :aria-labelledby="headingId"
      @cancel.prevent="collapseGraphView" />
    <Teleport defer :to="`#${fullscreenId}`" :disabled="!expanded">
      <header class="report-graph-header">
        <div>
          <h4 :id="headingId" class="text-[13px] font-semibold text-matrix-secondary">Граф связей</h4>
          <p class="mt-1 text-xs leading-5 text-matrix-muted">Линия соединяет значения из одной записи. Наведите на неё, чтобы увидеть все базы.</p>
        </div>
        <div class="report-graph-header-actions">
          <label class="report-graph-search-wrap">
            <Search aria-hidden="true" :size="15" />
            <input class="mx-input report-graph-search" type="search" :value="query" @input="changeQuery"
              aria-label="Поиск по вершинам" placeholder="Найти значение" />
          </label>
          <button ref="expandAction" type="button" class="mx-button report-graph-expand" :aria-expanded="expanded"
            :aria-controls="fullscreenId" @click="toggleGraphView">
            <Shrink v-if="expanded" :size="15" aria-hidden="true" />
            <Expand v-else :size="15" aria-hidden="true" />
            {{ expanded ? 'Свернуть' : 'На всю страницу' }}
          </button>
        </div>
      </header>
      <div v-if="neighborhoodNode" class="report-graph-neighborhood">
        <p class="break-words text-xs text-matrix-muted">Соседи {{ nodeName(neighborhoodNode) }}</p>
        <button type="button" class="mx-button report-graph-subtle" @click="restoreOverview">Вернуться к обзору</button>
      </div>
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
              @click="selectNode(node.id)" @keydown.enter.prevent="selectNode(node.id)"
              @keydown.space.prevent="selectNode(node.id)">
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
      <p v-if="graph.compact" class="report-graph-compact mb-2 text-xs text-matrix-muted">В записях со множеством значений связи показаны через одну вершину.</p>
      <div class="report-graph-footer text-xs text-matrix-muted">
        <p>
          <span>Значения {{ formatNumber.format(visibleNodes.length) }} из {{ formatNumber.format(graph.nodes.length) }}</span>
          <span aria-hidden="true"> · </span>
          <span>Связи {{ formatNumber.format(scene.edges.length) }} из {{ formatNumber.format(graph.edges.length) }}</span>
        </p>
        <p v-if="denseScene">Приблизьте граф, чтобы увидеть больше подписей.</p>
        <div v-if="pageCount > 1" class="report-graph-pages" aria-label="Страницы графа" role="group">
          <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Предыдущие вершины"
            :disabled="page === 0" @click="changePage(page - 1)"><ChevronLeft :size="15" aria-hidden="true" /></button>
          <span>{{ page + 1 }} / {{ pageCount }}</span>
          <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Следующие вершины"
            :disabled="page === pageCount - 1" @click="changePage(page + 1)"><ChevronRight :size="15" aria-hidden="true" /></button>
        </div>
      </div>
      <component :is="compactLegend ? 'details' : 'div'" v-if="visibleSources.length" class="report-graph-legend"
        :class="{ 'report-graph-sources-details': compactLegend }" aria-label="Обозначения баз на рёбрах">
        <summary v-if="compactLegend" class="text-xs font-medium text-matrix-secondary">
          Базы на графе · {{ formatNumber.format(visibleSources.length) }}
        </summary>
        <p v-else class="text-xs font-medium text-matrix-secondary">Базы на графе</p>
        <ul>
          <li v-for="source in visibleSources.slice(0, sourceLimit)" :key="source.id">
            <span class="report-graph-source-number">{{ source.number }}</span>
            <span>{{ source.name }}</span>
          </li>
        </ul>
        <button v-if="visibleSources.length > sourceLimit" type="button" class="mx-button report-graph-subtle mt-2"
          @click="sourceLimit += SOURCE_STEP">Показать ещё базы</button>
      </component>
      <div v-if="selectedNode" class="report-graph-selection">
        <div class="report-graph-selection-heading">
          <div class="min-w-0">
            <h5 class="break-words text-[13px] font-semibold text-matrix-secondary">{{ selectedNode.value }}</h5>
            <p class="text-xs text-matrix-muted">{{ fieldName(selectedNode) }}<span v-if="selectedNode.seed"> · Исходный запрос</span></p>
          </div>
          <div class="report-graph-selection-actions">
            <button v-if="denseReport && relatedIds.size && neighborhoodId !== selectedId" type="button"
              class="mx-button report-graph-subtle report-graph-focus-neighbors" @click="showNeighborhood(selectedNode.id)">Показать соседей</button>
            <button type="button" class="mx-button report-graph-subtle" @click="selectNode(null)">Снять выделение</button>
          </div>
        </div>
        <ul v-if="relations.length" class="report-graph-relations" aria-label="Связи значения по базам">
          <li v-for="edge in relations.slice(0, relationLimit)" :key="JSON.stringify([edge.from, edge.to])">
            <span>{{ edge.sourceIds.map(sourceName).join(', ') }}</span>
            <button v-if="edge.other" type="button" class="report-graph-relation-link"
              @click="selectNode(edge.other.id)">{{ nodeName(edge.other) }}</button>
            <span v-else class="text-matrix-muted">Найдено это значение</span>
          </li>
        </ul>
        <p v-else class="mt-2 text-xs text-matrix-muted">Нет подтверждённых совпадений в базах.</p>
        <button v-if="relations.length > relationLimit" type="button" class="mx-button report-graph-subtle mt-2"
          @click="relationLimit += RELATION_STEP">Показать ещё связи</button>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.report-graph-header,
.report-graph-neighborhood,
.report-graph-footer,
.report-graph-selection-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.report-graph-fullscreen {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: clamp(12px, 2.2vw, 28px);
  overflow: auto;
  background: var(--mx-panel);
  color: rgb(var(--mx-text-rgb));
}
.report-graph-fullscreen[open] { display: flex; flex-direction: column; }
.report-graph-fullscreen > :not(.report-graph-surface) { flex: none; }
.report-graph-fullscreen > .report-graph-header {
  position: sticky;
  top: 0;
  z-index: 1;
  padding-bottom: 6px;
  background: var(--mx-panel);
}
.report-graph-header-actions { display: flex; align-items: center; gap: 8px; max-width: 100%; min-width: 0; }
.report-graph-expand { min-height: 34px; padding: 6px 10px; font-size: 12px; white-space: nowrap; }
.report-graph-search-wrap {
  display: flex;
  position: relative;
  align-items: center;
  width: 180px;
  min-width: 0;
  color: var(--mx-muted);
}
.report-graph-search-wrap svg { position: absolute; left: 10px; pointer-events: none; }
.report-graph-search { min-height: 34px; min-width: 0; padding: 6px 10px 6px 32px; font-size: 12px; }
.report-graph-neighborhood { margin-top: 10px; }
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
.report-graph-fullscreen .report-graph-surface { flex: 1 0 clamp(260px, 46vh, 390px); }
.report-graph-fullscreen .report-graph-viewport { position: absolute; inset: 0; height: 100%; }
.report-graph-fullscreen > .report-graph-selection { max-height: 28vh; overflow-y: auto; }
@media (min-width: 960px) {
  .report-graph-fullscreen[open]:has(> .report-graph-selection) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(220px, 25vw, 320px);
    grid-template-rows: auto auto minmax(260px, 1fr) auto auto auto;
    column-gap: clamp(12px, 2vw, 24px);
  }
  .report-graph-fullscreen > :is(.report-graph-header, .report-graph-neighborhood) { grid-column: 1 / -1; }
  .report-graph-fullscreen > .report-graph-header { grid-row: 1; }
  .report-graph-fullscreen > .report-graph-neighborhood { grid-row: 2; }
  .report-graph-fullscreen > .report-graph-surface { grid-area: 3 / 1; }
  .report-graph-fullscreen > .report-graph-compact { grid-area: 4 / 1; }
  .report-graph-fullscreen > .report-graph-footer { grid-area: 5 / 1; }
  .report-graph-fullscreen > .report-graph-legend { grid-area: 6 / 1; }
  .report-graph-fullscreen > .report-graph-selection {
    grid-area: 3 / 2 / 7;
    max-height: none;
    min-height: 0;
    margin-top: 10px;
    padding: 0 0 0 14px;
    border: 0;
    border-left: 1px solid var(--mx-border);
  }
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
.report-graph-footer { min-height: 30px; margin-top: 4px; font-variant-numeric: tabular-nums; }
.report-graph-legend { margin: 2px 0 10px; }
.report-graph-sources-details summary { cursor: pointer; width: fit-content; }
.report-graph-legend ul { display: flex; flex-wrap: wrap; gap: 5px 16px; margin-top: 5px; }
.report-graph-legend li {
  display: inline-flex;
  align-items: baseline;
  min-width: 0;
  gap: 5px;
  color: rgb(var(--mx-secondary-rgb));
  font-size: 11px;
  overflow-wrap: anywhere;
}
.report-graph-source-number {
  min-width: 17px;
  padding: 0 3px;
  border: 1px solid var(--mx-border);
  border-radius: 4px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.report-graph-pages { display: flex; align-items: center; gap: 3px; }
.report-graph-selection { border-top: 1px solid var(--mx-border); padding-top: 10px; }
.report-graph-selection-actions { display: flex; flex-wrap: wrap; gap: 5px; }
.report-graph-subtle { min-height: 32px; padding: 5px 9px; font-size: 11px; }
.report-graph-relations { margin-top: 8px; list-style: none; }
.report-graph-relations li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  align-items: baseline;
  gap: 4px 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--mx-border);
  color: rgb(var(--mx-secondary-rgb));
  font-size: 12px;
  overflow-wrap: anywhere;
}
.report-graph-relation-link {
  width: fit-content;
  text-align: left;
  color: var(--mx-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
