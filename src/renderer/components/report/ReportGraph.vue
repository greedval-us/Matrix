<script setup>
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus, Search } from 'lucide-vue-next';
import { key as fieldLabels } from '../../../shared/constants/translateKey.js';
import { createReportGraphLayout, reportGraphEdgeShape } from '../../utils/reportGraphLayout.js';

const props = defineProps({ graph: { type: Object, required: true } });
const NODES_PER_PAGE = 72;
const EDGE_LIMIT = 240;
const RELATION_STEP = 12;
const SOURCE_STEP = 16;
const INLINE_SOURCE_NAME_LIMIT = 22;
const MIN_ZOOM = 0.08;
const MAX_ZOOM = 3;
const formatNumber = new Intl.NumberFormat('ru-RU');

const query = shallowRef('');
const overviewPage = shallowRef(0);
const neighborhoodPage = shallowRef(0);
const neighborhoodId = shallowRef(null);
const selectedId = shallowRef(null);
const hoveredEdge = shallowRef(null);
const relationLimit = shallowRef(RELATION_STEP);
const sourceLimit = shallowRef(SOURCE_STEP);
const viewport = shallowRef(null);
const size = shallowRef({ width: 800, height: 360 });
const camera = shallowRef({ x: 400, y: 180, scale: 1 });
const revision = shallowRef(0);
const dragging = shallowRef(false);
const layout = createReportGraphLayout();
let animation;
let observer;
let motionPreference;
let autoFit = true;
let gesture;

const fieldName = (node) => fieldLabels[node.field] || node.field;
const nodeName = (node) => `${fieldName(node)} — ${node.value}`;
const shorten = (value, length) => String(value).length > length
  ? String(value).slice(0, length - 1) + '…' : value;
const nodeValue = (node) => shorten(node.value, 24);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const nodesById = computed(() => new Map(props.graph.nodes.map((node) => [node.id, node])));
const sourceNames = computed(() => {
  const totalsByName = new Map();
  for (const { id, name = id } of props.graph.sources) {
    totalsByName.set(name, (totalsByName.get(name) || 0) + 1);
  }
  return new Map(props.graph.sources.map(({ id, name = id }) => [
    id, totalsByName.get(name) > 1 ? `${name} (${id})` : name,
  ]));
});
const sourceName = (id) => sourceNames.value.get(id) || id;
const sourceNumbers = computed(() => new Map(props.graph.sources.map(({ id }, index) => [id, index + 1])));
const neighborhoodNode = computed(() => nodesById.value.get(neighborhoodId.value));
const page = computed(() => neighborhoodNode.value ? neighborhoodPage.value : overviewPage.value);
const pageSize = computed(() => neighborhoodNode.value ? NODES_PER_PAGE - 1 : NODES_PER_PAGE);
const matchingNodes = computed(() => {
  if (neighborhoodNode.value) {
    const id = neighborhoodNode.value.id;
    const adjacent = new Set();
    for (const edge of props.graph.edges) {
      if (edge.from === edge.to) continue;
      if (edge.from === id) adjacent.add(edge.to);
      else if (edge.to === id) adjacent.add(edge.from);
    }
    return props.graph.nodes.filter((node) => adjacent.has(node.id));
  }
  const text = query.value.trim().toLowerCase();
  return text ? props.graph.nodes.filter((node) =>
    `${node.field} ${nodeName(node)}`.toLowerCase().includes(text)) : props.graph.nodes;
});
const pageCount = computed(() => Math.ceil(matchingNodes.value.length / pageSize.value));
const visibleNodes = computed(() => {
  const nodes = matchingNodes.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value);
  return neighborhoodNode.value ? [neighborhoodNode.value, ...nodes] : nodes;
});
const visibleIds = computed(() => new Set(visibleNodes.value.map(({ id }) => id)));
const selectedNode = computed(() => nodesById.value.get(selectedId.value));

const scene = computed(() => {
  const primaryEdges = [];
  const otherEdges = [];
  for (const edge of props.graph.edges) {
    if (!visibleIds.value.has(edge.from) || !visibleIds.value.has(edge.to)) continue;
    const priority = edge.from === selectedId.value || edge.to === selectedId.value
      || edge.from === neighborhoodId.value || edge.to === neighborhoodId.value;
    const list = priority ? primaryEdges : otherEdges;
    if (list.length < EDGE_LIMIT) list.push(edge);
  }
  const edges = [...primaryEdges, ...otherEdges].slice(0, EDGE_LIMIT);
  return { edges, links: edges.filter(({ from, to }) => from !== to).map(({ from, to }) => [from, to]).sort() };
});
const useSourceNumbers = computed(() => scene.value.edges.length > 5
  || scene.value.edges.some(({ sourceIds }) => sourceIds.length > 2
    || sourceIds.some((id) => sourceName(id).length > INLINE_SOURCE_NAME_LIMIT)));
const visibleSources = computed(() => {
  if (!useSourceNumbers.value) return [];
  const ids = new Set(scene.value.edges.flatMap(({ sourceIds }) => sourceIds));
  return [...ids].map((id) => ({ id, number: sourceNumbers.value.get(id), name: sourceName(id) }))
    .sort((left, right) => left.number - right.number);
});
const edgeLabels = computed(() => scene.value.edges.map(({ from, to, sourceIds }) => {
  const names = sourceIds.map(sourceName);
  const numbers = useSourceNumbers.value ? sourceIds.slice(0, 4).map((id) => sourceNumbers.value.get(id)) : [];
  const extra = sourceIds.length - numbers.length;
  const lines = useSourceNumbers.value
    ? [numbers.join(' · ') + (extra > 0 ? ` +${extra}` : '')]
    : names;
  return {
    from, to, id: JSON.stringify([from, to]), sourceCount: sourceIds.length,
    names: names.join(', '), lines, width: Math.max(...lines.map((line) => line.length)) * 6 + 10,
    height: lines.length * 12 + 5,
  };
}));
const point = (id) => {
  // Positions are mutable simulation state. This reactive revision publishes a whole frame.
  void revision.value;
  return layout.points.get(id);
};

function labelBounds(x, y, width, height) {
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

const drawableEdges = computed(() => {
  const avoidOverlap = edgeLabels.value.length <= 30;
  // For smaller views, move a badge along its line to keep nearby values and other badges legible.
  const occupied = avoidOverlap ? visibleNodes.value.flatMap((node) => {
    const { x, y } = point(node.id);
    const labelWidth = Math.max(nodeValue(node).length * 7, shorten(fieldName(node), 24).length * 5);
    return [labelBounds(x, y, 24, 24), labelBounds(x, y + 33, labelWidth + 8, 22)];
  }) : [];
  return edgeLabels.value.map((edge) => {
    const from = point(edge.from);
    const to = point(edge.to);
    const shape = reportGraphEdgeShape(from, to);
    let { x, y } = shape;
    if (avoidOverlap) {
      let leastOverlap = Infinity;
      for (const offset of from === to ? [0] : [0, -0.14, 0.14, -0.26, 0.26]) {
        const candidateX = shape.x + (to.x - from.x) * offset;
        const candidateY = shape.y + (to.y - from.y) * offset;
        const box = labelBounds(candidateX, candidateY, edge.width + 4, edge.height + 4);
        const overlap = occupied.reduce((area, other) => area
          + Math.max(0, Math.min(box.right, other.right) - Math.max(box.left, other.left))
            * Math.max(0, Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top)), 0);
        if (overlap < leastOverlap) {
          leastOverlap = overlap;
          x = candidateX;
          y = candidateY;
        }
        if (!overlap) break;
      }
      occupied.push(labelBounds(x, y, edge.width + 4, edge.height + 4));
    }
    return { ...edge, path: shape.path, x, y };
  });
});
const relations = computed(() => {
  if (!selectedNode.value) return [];
  const id = selectedNode.value.id;
  return props.graph.edges.filter((edge) => edge.from === id || edge.to === id).map((edge) => {
    const otherId = edge.from === id ? edge.to : edge.from;
    return { ...edge, other: otherId === id ? null : nodesById.value.get(otherId) };
  });
});
const relatedIds = computed(() => new Set(relations.value.map(({ other }) => other?.id)));

function fitView() {
  const { width, height } = size.value;
  const points = visibleNodes.value.map(({ id }) => layout.points.get(id)).filter(Boolean);
  if (!points.length) {
    camera.value = { x: width / 2, y: height / 2, scale: 1 };
    return;
  }
  const left = Math.min(...points.map(({ x }) => x)) - 105;
  const right = Math.max(...points.map(({ x }) => x)) + 105;
  const hasLoops = scene.value.edges.some(({ from, to }) => from === to);
  const verticalPadding = hasLoops ? 96 : 75;
  const top = Math.min(...points.map(({ y }) => y)) - verticalPadding;
  const bottom = Math.max(...points.map(({ y }) => y)) + verticalPadding;
  const scale = clamp(Math.min(width / (right - left), height / (bottom - top)), MIN_ZOOM, 1.4);
  camera.value = {
    x: width / 2 - (left + right) / 2 * scale,
    y: height / 2 - (top + bottom) / 2 * scale,
    scale,
  };
}

function animateLayout() {
  animation = undefined;
  if (motionPreference?.matches) {
    if (gesture?.moved) return;
    while (layout.step(gesture?.nodeId)) { /* Resolve positions without intermediate frames. */ }
    revision.value++;
    if (autoFit) fitView();
  } else if (layout.step(gesture?.nodeId)) {
    revision.value++;
    requestLayout();
  } else if (autoFit) fitView();
}

function requestLayout() {
  if (motionPreference && animation === undefined) animation = requestAnimationFrame(animateLayout);
}

watch([visibleNodes, scene], ([nodes, { links }]) => {
  if (!layout.sync(nodes, links)) return;
  revision.value++;
  if (autoFit) fitView();
  requestLayout();
}, { immediate: true, flush: 'sync' });

onMounted(() => {
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width <= 0 || height <= 0) return;
    const current = size.value;
    size.value = { width, height };
    if (autoFit) fitView();
    else camera.value = {
      ...camera.value,
      x: camera.value.x + (width - current.width) / 2,
      y: camera.value.y + (height - current.height) / 2,
    };
  });
  observer.observe(viewport.value);
  requestLayout();
});

onBeforeUnmount(() => {
  observer?.disconnect();
  if (animation !== undefined) cancelAnimationFrame(animation);
});

function changePage(nextPage) {
  autoFit = true;
  hoveredEdge.value = null;
  if (neighborhoodNode.value) neighborhoodPage.value = nextPage;
  else overviewPage.value = nextPage;
  if (!visibleIds.value.has(selectedId.value)) selectedId.value = neighborhoodId.value;
  fitView();
}

function changeQuery(event) {
  autoFit = true;
  hoveredEdge.value = null;
  neighborhoodId.value = null;
  selectedId.value = null;
  overviewPage.value = 0;
  query.value = event.target.value;
  fitView();
}

function selectNode(id) {
  if (id !== null && neighborhoodId.value !== id) {
    const visible = visibleIds.value;
    const hasHiddenNeighbors = props.graph.edges.some(({ from, to }) =>
      (from === id && !visible.has(to)) || (to === id && !visible.has(from)));
    if (!visible.has(id) || hasHiddenNeighbors) {
      autoFit = true;
      hoveredEdge.value = null;
      neighborhoodPage.value = 0;
      neighborhoodId.value = id;
      fitView();
    }
  }
  relationLimit.value = RELATION_STEP;
  selectedId.value = id;
}

function restoreOverview() {
  autoFit = true;
  hoveredEdge.value = null;
  neighborhoodId.value = null;
  selectedId.value = null;
  fitView();
}

function resetView() {
  autoFit = true;
  fitView();
}

function zoom(factor, x = size.value.width / 2, y = size.value.height / 2) {
  autoFit = false;
  const current = camera.value;
  const scale = clamp(current.scale * factor, MIN_ZOOM, MAX_ZOOM);
  const ratio = scale / current.scale;
  camera.value = { x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio, scale };
}

function localPoint(event) {
  const rect = viewport.value.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function onWheel(event) {
  const { x, y } = localPoint(event);
  const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
  zoom(Math.exp(clamp(-delta * 0.0025, -0.5, 0.5)), x, y);
}

function startGesture(event, nodeId = null) {
  if (event.button !== 0 || gesture) return;
  const start = localPoint(event);
  const node = layout.points.get(nodeId);
  gesture = {
    pointerId: event.pointerId, nodeId, start, camera: camera.value,
    node: node ? { x: node.x, y: node.y } : null, moved: false,
  };
  viewport.value.setPointerCapture(event.pointerId);
}

function moveGesture(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  const { x, y } = localPoint(event);
  const dx = x - gesture.start.x;
  const dy = y - gesture.start.y;
  if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
  gesture.moved = true;
  dragging.value = true;
  autoFit = false;
  if (gesture.node) {
    const { scale } = gesture.camera;
    layout.move(gesture.nodeId, gesture.node.x + dx / scale, gesture.node.y + dy / scale);
    revision.value++;
    requestLayout();
  } else {
    const start = gesture.camera;
    camera.value = { ...start, x: start.x + dx, y: start.y + dy };
  }
}

function finishGesture(event) {
  if (gesture?.pointerId !== event.pointerId) return;
  const { nodeId, moved } = gesture;
  gesture = null;
  dragging.value = false;
  if (event.type === 'pointerup' && !moved) selectNode(nodeId);
  if (moved) requestLayout();
}

function keepFocusedNodeInView(id) {
  const { x, y, scale } = camera.value;
  const node = layout.points.get(id);
  const { width, height } = size.value;
  if (node.x * scale + x > 24 && node.x * scale + x < width - 24
    && node.y * scale + y > 24 && node.y * scale + y < height - 24) return;
  autoFit = false;
  camera.value = { x: width / 2 - node.x * scale, y: height / 2 - node.y * scale, scale };
}

function panWithKeyboard(event) {
  const offsets = { ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowUp: [0, 32], ArrowDown: [0, -32] };
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  autoFit = false;
  const current = camera.value;
  camera.value = { ...current, x: current.x + offset[0], y: current.y + offset[1] };
}

const edgeIsActive = (edge) => edge.id === hoveredEdge.value
  || (selectedId.value !== null && (selectedId.value === edge.from || selectedId.value === edge.to));
</script>

<template>
  <section class="report-graph border-t border-matrix-border pt-4" aria-label="Граф связей">
    <header class="report-graph-header">
      <div>
        <h4 class="text-[13px] font-semibold text-matrix-secondary">Граф связей</h4>
        <p class="mt-1 text-xs leading-5 text-matrix-muted">Ребро объединяет базы, где эти значения встретились в одной записи.</p>
      </div>
      <label class="report-graph-search-wrap">
        <Search aria-hidden="true" :size="15" />
        <input class="mx-input report-graph-search" type="search" :value="query" @input="changeQuery"
          aria-label="Поиск по вершинам" placeholder="Найти значение" />
      </label>
    </header>
    <div v-if="neighborhoodNode" class="report-graph-neighborhood">
      <p class="break-words text-xs text-matrix-muted">Соседи {{ nodeName(neighborhoodNode) }}</p>
      <button type="button" class="mx-button report-graph-subtle" @click="restoreOverview">Вернуться к обзору</button>
    </div>
    <div class="report-graph-surface">
      <svg ref="viewport" class="report-graph-viewport" :class="{ 'is-dragging': dragging }"
        :viewBox="`0 0 ${size.width} ${size.height}`" tabindex="0" role="group" aria-label="Область графа связей"
        @keydown.self="panWithKeyboard" @wheel.prevent="onWheel" @pointerdown="startGesture($event)"
        @pointermove="moveGesture" @pointerup="finishGesture" @pointercancel="finishGesture"
        @lostpointercapture="finishGesture">
        <g class="report-graph-world" :transform="`translate(${camera.x} ${camera.y}) scale(${camera.scale})`">
          <g v-for="edge in drawableEdges" :key="edge.id" class="report-graph-edge-group"
            :class="{ 'is-active': edgeIsActive(edge), 'is-muted': selectedNode && !edgeIsActive(edge) }"
            :data-from="edge.from" :data-to="edge.to" :data-source-count="edge.sourceCount"
            @pointerenter="hoveredEdge = edge.id" @pointerleave="hoveredEdge = null">
            <path class="report-graph-edge-target" :d="edge.path" aria-hidden="true" />
            <path class="report-graph-edge" :d="edge.path">
              <title>{{ edge.names }}</title>
            </path>
            <g :transform="`translate(${edge.x} ${edge.y})`" aria-hidden="true">
              <title>{{ edge.names }}</title>
              <rect class="report-graph-edge-badge" :x="-edge.width / 2" :y="-edge.height / 2"
                :width="edge.width" :height="edge.height" rx="5" />
              <text class="report-graph-edge-label" text-anchor="middle">
                <tspan v-for="(line, index) in edge.lines" :key="index" x="0"
                  :y="(index - (edge.lines.length - 1) / 2) * 12 + 3.5">{{ line }}</tspan>
              </text>
            </g>
          </g>
          <g v-for="node in visibleNodes" :key="node.id" class="report-graph-node"
            :class="{ 'is-seed': node.seed, 'is-selected': node.id === selectedId,
              'is-muted': selectedNode && node.id !== selectedId && !relatedIds.has(node.id) }"
            :transform="`translate(${point(node.id).x} ${point(node.id).y})`" role="button" tabindex="0"
            :data-node-id="node.id"
            :aria-label="node.seed ? `${nodeName(node)}, исходный запрос` : nodeName(node)"
            :aria-pressed="node.id === selectedId"
            @pointerdown.stop="startGesture($event, node.id)"
            @focus="keepFocusedNodeInView(node.id)"
            @click="selectNode(node.id)" @keydown.enter.prevent="selectNode(node.id)"
            @keydown.space.prevent="selectNode(node.id)">
            <title>{{ nodeName(node) }}</title>
            <circle class="report-graph-node-target" r="17" />
            <circle class="report-graph-node-halo" :r="node.seed ? 14 : 12" />
            <circle class="report-graph-node-dot" :r="node.seed ? 8 : 6" />
            <text class="report-graph-node-label" y="28" text-anchor="middle" aria-hidden="true">
              <tspan x="0">{{ nodeValue(node) }}</tspan>
              <tspan class="report-graph-field-label" x="0" dy="13">{{ shorten(fieldName(node), 24) }}</tspan>
            </text>
          </g>
        </g>
      </svg>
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
    <p v-if="graph.compact" class="mb-2 text-xs text-matrix-muted">В записях со множеством значений связи показаны через одну вершину.</p>
    <div class="report-graph-footer text-xs text-matrix-muted">
      <p>
        <span>Значения {{ formatNumber.format(visibleNodes.length) }} из {{ formatNumber.format(graph.nodes.length) }}</span>
        <span aria-hidden="true"> · </span>
        <span>Связи {{ formatNumber.format(scene.edges.length) }} из {{ formatNumber.format(graph.edges.length) }}</span>
      </p>
      <div v-if="pageCount > 1" class="report-graph-pages" aria-label="Страницы графа" role="group">
        <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Предыдущие вершины"
          :disabled="page === 0" @click="changePage(page - 1)"><ChevronLeft :size="15" aria-hidden="true" /></button>
        <span>{{ page + 1 }} / {{ pageCount }}</span>
        <button class="mx-icon-button mx-icon-button-compact" type="button" aria-label="Следующие вершины"
          :disabled="page === pageCount - 1" @click="changePage(page + 1)"><ChevronRight :size="15" aria-hidden="true" /></button>
      </div>
    </div>
    <div v-if="visibleSources.length" class="report-graph-legend" aria-label="Обозначения баз на рёбрах">
      <p class="text-xs font-medium text-matrix-secondary">Базы на графе</p>
      <ul>
        <li v-for="source in visibleSources.slice(0, sourceLimit)" :key="source.id">
          <span class="report-graph-source-number">{{ source.number }}</span>
          <span>{{ source.name }}</span>
        </li>
      </ul>
      <button v-if="visibleSources.length > sourceLimit" type="button" class="mx-button report-graph-subtle mt-2"
        @click="sourceLimit += SOURCE_STEP">Показать ещё базы</button>
    </div>
    <div v-if="selectedNode" class="report-graph-selection">
      <div class="report-graph-selection-heading">
        <div class="min-w-0">
          <h5 class="break-words text-[13px] font-semibold text-matrix-secondary">{{ selectedNode.value }}</h5>
          <p class="text-xs text-matrix-muted">{{ fieldName(selectedNode) }}<span v-if="selectedNode.seed"> · Исходный запрос</span></p>
        </div>
        <button type="button" class="mx-button report-graph-subtle" @click="selectNode(null)">Снять выделение</button>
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
.report-graph-search-wrap {
  display: flex;
  position: relative;
  align-items: center;
  width: min(100%, 220px);
  color: var(--mx-muted);
}
.report-graph-search-wrap svg { position: absolute; left: 10px; pointer-events: none; }
.report-graph-search { min-height: 34px; padding: 6px 10px 6px 32px; font-size: 12px; }
.report-graph-neighborhood { margin-top: 10px; }
.report-graph-surface {
  position: relative;
  margin-top: 10px;
  border: 1px solid var(--mx-border);
  border-radius: var(--mx-radius-control);
  background-color: rgb(var(--mx-input-rgb));
  background-image: radial-gradient(circle, rgb(var(--mx-control-rgb) / .24) 1px, transparent 1px);
  background-size: 19px 19px;
}
.report-graph-viewport {
  display: block;
  width: 100%;
  height: clamp(290px, 43vh, 450px);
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
.report-graph-edge-group.is-active .report-graph-edge { stroke: var(--mx-accent); stroke-width: 1.7; }
.report-graph-edge-group.is-muted .report-graph-edge { opacity: .32; }
.report-graph-edge-badge {
  fill: var(--mx-panel);
  stroke: var(--mx-border);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}
.report-graph-edge-group.is-active .report-graph-edge-badge { stroke: var(--mx-accent); }
.report-graph-edge-label {
  fill: rgb(var(--mx-secondary-rgb));
  font-size: 10px;
  font-weight: 600;
  pointer-events: none;
}
.report-graph-node-label {
  fill: rgb(var(--mx-strong-rgb));
  stroke: rgb(var(--mx-input-rgb));
  stroke-width: 3px;
  stroke-linejoin: round;
  paint-order: stroke;
  pointer-events: none;
}
.report-graph-node-label { font-size: 12px; font-weight: 650; }
.report-graph-field-label { fill: rgb(var(--mx-muted-rgb)); font-size: 9px; font-weight: 500; }
.report-graph-node { cursor: pointer; outline: none; }
.report-graph-node.is-muted:not(:focus-visible):not(:hover) .report-graph-node-dot { opacity: .5; }
.report-graph-node-target { fill: transparent; }
.report-graph-node-halo { fill: transparent; stroke: transparent; stroke-width: 2; vector-effect: non-scaling-stroke; }
.report-graph-node-dot { fill: rgb(var(--mx-secondary-rgb)); stroke: rgb(var(--mx-input-rgb)); stroke-width: 1.5; }
.report-graph-node.is-seed .report-graph-node-dot,
.report-graph-node.is-selected .report-graph-node-dot { fill: var(--mx-accent); }
.report-graph-node.is-seed .report-graph-node-halo { stroke: rgb(var(--mx-accent-rgb) / .4); }
.report-graph-node:hover .report-graph-node-halo,
.report-graph-node.is-selected .report-graph-node-halo,
.report-graph-node:focus-visible .report-graph-node-halo { stroke: var(--mx-accent); }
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
