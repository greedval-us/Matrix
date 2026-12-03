<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useId, watch } from 'vue';
import { ChevronLeft, ChevronRight, Expand, Maximize, Minus, Plus, Search, Shrink } from 'lucide-vue-next';
import { key as fieldLabels } from '../../../shared/constants/translateKey.js';
import { createReportGraphLayout, reportGraphEdgeShape } from '../../utils/reportGraphLayout.js';
import { reportGraphEdgeCaptions } from '../../utils/reportGraphCaptions.js';
import { edgeCaptionOffsets, placeReportGraphLabels, routeReportGraphEdge } from '../../utils/reportGraphLabels.js';
import { fitReportGraphViewport, rotateReportGraphPoint } from '../../utils/reportGraphViewport.js';
import ReportGraphTooltip from './ReportGraphTooltip.vue';

const props = defineProps({ graph: { type: Object, required: true } });
const NODES_PER_PAGE = 72;
const EDGE_LIMIT = 240;
const DENSE_NODE_COUNT = 24;
const DENSE_EDGE_COUNT = 32;
const RELATION_STEP = 12;
const SOURCE_STEP = 16;
const BADGE_HEIGHT = 23;
const TOOLTIP_LEAVE_DELAY = 160;
const MIN_ZOOM = 0.08;
const MAX_ZOOM = 3;
const formatNumber = new Intl.NumberFormat('ru-RU');

const query = shallowRef('');
const overviewPage = shallowRef(0);
const neighborhoodPage = shallowRef(0);
const neighborhoodId = shallowRef(null);
const selectedId = shallowRef(null);
const preview = shallowRef(null);
const relationLimit = shallowRef(RELATION_STEP);
const sourceLimit = shallowRef(SOURCE_STEP);
const expanded = shallowRef(false);
const inlineHeight = shallowRef(0);
const section = shallowRef(null);
const fullscreen = shallowRef(null);
const expandAction = shallowRef(null);
const fullscreenId = useId();
const headingId = useId();
const tooltipId = useId();
const viewport = shallowRef(null);
const size = shallowRef({ width: 800, height: 420 });
const camera = shallowRef({ x: 400, y: 210, scale: 1 });
const fittedScale = shallowRef(1);
const fontFamily = shallowRef('system-ui, sans-serif');
const textContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
const orientation = shallowRef({ angle: 0, spreadX: 1 });
const revision = shallowRef(0);
const dragging = shallowRef(false);
const layout = createReportGraphLayout();
let animation;
let observer;
let motionPreference;
let autoFit = true;
let gesture;
let previewTimeout;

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

function textWidth(text, size, weight) {
  if (!textContext) return Math.ceil(Array.from(text).length * size * 0.62);
  textContext.font = `${weight} ${size}px ${fontFamily.value}`;
  return Math.ceil(textContext.measureText(text).width);
}

const nodeCaptions = computed(() => new Map(visibleNodes.value.map((node) => {
  const value = nodeValue(node);
  const field = shorten(fieldName(node), 24);
  return [node.id, { value, field, valueWidth: textWidth(value, 13, 700), fieldWidth: textWidth(field, 11, 600) }];
})));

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
const denseScene = computed(() => visibleNodes.value.length >= DENSE_NODE_COUNT || scene.value.edges.length >= DENSE_EDGE_COUNT);
const denseReport = computed(() => props.graph.nodes.length >= DENSE_NODE_COUNT || props.graph.edges.length >= DENSE_EDGE_COUNT);
const edgeLabels = computed(() => scene.value.edges.map(({ from, to, sourceIds }) => {
  const names = sourceIds.map(sourceName);
  const numbers = sourceIds.map((id) => sourceNumbers.value.get(id));
  return {
    from, to, id: JSON.stringify([from, to]), sourceCount: sourceIds.length, names,
    sourceGroup: JSON.stringify([...sourceIds].sort()),
    captions: reportGraphEdgeCaptions(names, numbers, (text) => textWidth(text, 12, 600)),
  };
}));
const visibleSources = computed(() => {
  if (!denseScene.value && edgeLabels.value.every(({ names, captions }) => names.length === 1
    && captions.length === 1 && captions[0].text === names[0])) return [];
  const ids = new Set(scene.value.edges.flatMap(({ sourceIds }) => sourceIds));
  return [...ids].map((id) => ({ id, number: sourceNumbers.value.get(id), name: sourceName(id) }))
    .sort((left, right) => left.number - right.number);
});
const compactLegend = computed(() => denseScene.value && visibleSources.value.length > 8);
const projectedPoints = computed(() => {
  // Positions are mutable simulation state. This reactive revision publishes a whole frame.
  void revision.value;
  const { angle, spreadX } = orientation.value;
  return new Map(visibleNodes.value.map(({ id }) => {
    const position = layout.points.get(id);
    const { x, y } = rotateReportGraphPoint(position, angle);
    return [id, { x: x * spreadX, y }];
  }));
});
const point = (id) => projectedPoints.value.get(id);

function toScreen({ x, y }) {
  const view = camera.value;
  return { x: view.x + x * view.scale, y: view.y + y * view.scale };
}

const screenPoints = computed(() => new Map([...projectedPoints.value].map(([id, position]) => [id, toScreen(position)])));
const drawableEdges = computed(() => edgeLabels.value.map((edge) => {
  const start = screenPoints.value.get(edge.from);
  const end = screenPoints.value.get(edge.to);
  return { ...edge, start, end, length: Math.hypot(end.x - start.x, end.y - start.y), ...reportGraphEdgeShape(start, end) };
}));
const hasLoops = computed(() => scene.value.edges.some(({ from, to }) => from === to));
const relations = computed(() => {
  if (!selectedNode.value) return [];
  const id = selectedNode.value.id;
  return props.graph.edges.filter((edge) => edge.from === id || edge.to === id).map((edge) => {
    const otherId = edge.from === id ? edge.to : edge.from;
    return { ...edge, other: otherId === id ? null : nodesById.value.get(otherId) };
  });
});
const relatedIds = computed(() => new Set(relations.value.flatMap(({ other }) => other ? [other.id] : [])));
const previewEdge = computed(() => preview.value?.kind === 'edge'
  ? edgeLabels.value.find(({ id }) => id === preview.value.id) : null);
const previewNodes = computed(() => {
  if (previewEdge.value) return new Set([previewEdge.value.from, previewEdge.value.to]);
  return new Set(preview.value?.kind === 'node' ? [preview.value.id] : []);
});
const tooltipContent = computed(() => {
  if (previewEdge.value) return { title: 'Базы связи', lines: previewEdge.value.names };
  if (preview.value?.kind !== 'node' || !visibleIds.value.has(preview.value.id)) return null;
  const node = nodesById.value.get(preview.value.id);
  return { title: fieldName(node), lines: [node.value] };
});
const tooltipAnchor = computed(() => {
  if (preview.value?.anchor) return preview.value.anchor;
  const node = point(preview.value?.id);
  return toScreen(node ?? { x: 0, y: 0 });
});

function keepPreviewOpen() {
  clearTimeout(previewTimeout);
}

function closePreview() {
  keepPreviewOpen();
  preview.value = null;
}

function showPointerPreview(kind, id, event) {
  if (gesture || event.pointerType === 'touch') return;
  keepPreviewOpen();
  preview.value = { kind, id, anchor: localPoint(event) };
}

function schedulePreviewClose() {
  keepPreviewOpen();
  if (preview.value?.anchor) previewTimeout = setTimeout(closePreview, TOOLTIP_LEAVE_DELAY);
}

function leavePreviewTarget(kind, id) {
  if (preview.value?.kind === kind && preview.value.id === id) schedulePreviewClose();
}

watch(() => Boolean(tooltipContent.value), (open, _, cleanup) => {
  if (!open) return;
  function dismissOnEscape(event) {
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

function fitView(adaptive = false) {
  const points = visibleNodes.value.map(({ id }) => layout.points.get(id)).filter(Boolean);
  const { x, y, scale, angle, spreadX } = fitReportGraphViewport(points, size.value, {
    ...orientation.value,
    adaptive,
    hasLoops: hasLoops.value,
  });
  orientation.value = { angle, spreadX };
  camera.value = { x, y, scale };
  fittedScale.value = scale;
}

function animateLayout() {
  animation = undefined;
  if (motionPreference?.matches) {
    if (gesture?.moved) return;
    while (layout.step(gesture?.nodeId)) { /* Resolve positions without intermediate frames. */ }
    revision.value++;
    if (autoFit) fitView(true);
  } else if (layout.step(gesture?.nodeId)) {
    revision.value++;
    requestLayout();
  } else if (autoFit) fitView(true);
}

function requestLayout() {
  if (motionPreference && animation === undefined) animation = requestAnimationFrame(animateLayout);
}

watch([visibleNodes, scene, hasLoops], ([nodes, { links }, loops], previous) => {
  const changed = layout.sync(nodes, links);
  if (changed) {
    revision.value++;
    requestLayout();
  }
  if (autoFit && (changed || loops !== previous[2])) fitView(true);
}, { immediate: true, flush: 'sync' });

onMounted(() => {
  fontFamily.value = getComputedStyle(viewport.value).fontFamily;
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (width <= 0 || height <= 0) return;
    const current = size.value;
    size.value = { width, height };
    if (autoFit) fitView(true);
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
  if (fullscreen.value?.open) fullscreen.value.close();
  closePreview();
});

async function toggleGraphView() {
  if (expanded.value) return collapseGraphView();
  closePreview();
  // Preserve the report's scroll position while the same graph moves into the dialog.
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

function changePage(nextPage) {
  autoFit = true;
  closePreview();
  if (neighborhoodNode.value) neighborhoodPage.value = nextPage;
  else overviewPage.value = nextPage;
  if (!visibleIds.value.has(selectedId.value)) selectedId.value = neighborhoodId.value;
  fitView();
}

function changeQuery(event) {
  autoFit = true;
  closePreview();
  neighborhoodId.value = null;
  selectedId.value = null;
  overviewPage.value = 0;
  query.value = event.target.value;
  fitView();
}

function selectNode(id) {
  closePreview();
  if (id !== null && neighborhoodId.value !== id) {
    const visible = visibleIds.value;
    const hasHiddenNeighbors = props.graph.edges.some(({ from, to }) =>
      (from === id && !visible.has(to)) || (to === id && !visible.has(from)));
    if (!visible.has(id) || hasHiddenNeighbors) showNeighborhood(id);
  }
  relationLimit.value = RELATION_STEP;
  selectedId.value = id;
}

function showNeighborhood(id) {
  autoFit = true;
  closePreview();
  neighborhoodPage.value = 0;
  neighborhoodId.value = id;
  fitView(true);
}

function restoreOverview() {
  autoFit = true;
  closePreview();
  neighborhoodId.value = null;
  selectedId.value = null;
  fitView();
}

function resetView() {
  autoFit = true;
  closePreview();
  fitView(true);
}

function zoom(factor, x = size.value.width / 2, y = size.value.height / 2) {
  autoFit = false;
  closePreview();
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
  closePreview();
  const start = localPoint(event);
  const node = layout.points.get(nodeId);
  gesture = {
    pointerId: event.pointerId, nodeId, start, camera: camera.value, orientation: orientation.value,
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
    const { angle, spreadX } = gesture.orientation;
    const delta = rotateReportGraphPoint({ x: dx / scale / spreadX, y: dy / scale }, -angle);
    layout.move(gesture.nodeId, gesture.node.x + delta.x, gesture.node.y + delta.y);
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
  const node = point(id);
  const { width, height } = size.value;
  if (node.x * scale + x > 24 && node.x * scale + x < width - 24
    && node.y * scale + y > 24 && node.y * scale + y < height - 24) return;
  autoFit = false;
  camera.value = { x: width / 2 - node.x * scale, y: height / 2 - node.y * scale, scale };
}

function focusNode(id, event) {
  keepFocusedNodeInView(id);
  if (!event.currentTarget.matches(':focus-visible')) return;
  keepPreviewOpen();
  preview.value = { kind: 'node', id };
}

function blurNode(id) {
  if (preview.value?.kind === 'node' && preview.value.id === id && !preview.value.anchor) closePreview();
}

function panWithKeyboard(event) {
  const offsets = { ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowUp: [0, 32], ArrowDown: [0, -32] };
  const offset = offsets[event.key];
  if (!offset) return;
  event.preventDefault();
  autoFit = false;
  closePreview();
  const current = camera.value;
  camera.value = { ...current, x: current.x + offset[0], y: current.y + offset[1] };
}

const edgeIsSelected = (edge) => selectedId.value !== null && (selectedId.value === edge.from || selectedId.value === edge.to);
function edgeClasses(edge) {
  const hovered = preview.value?.kind === 'node' ? preview.value.id : null;
  const active = edge.id === previewEdge.value?.id || edgeIsSelected(edge)
    || (hovered !== null && (edge.from === hovered || edge.to === hovered));
  return { 'is-active': active, 'is-muted': !active && Boolean(selectedNode.value || preview.value) };
}
const showField = (node) => (!denseScene.value && visibleNodes.value.length <= 18)
  || node.id === selectedId.value || relatedIds.value.has(node.id);
const inverseScale = computed(() => 1 / camera.value.scale);
const labelPositions = computed(() => {
  const { width, height } = size.value;
  const obstacles = [{ x: width - 58, y: height - 24, width: 108, height: 40 }];
  const inward = new Map(visibleNodes.value.map(({ id }) => [id, { x: 0, y: 0 }]));
  for (const { from, to, start, end, length } of drawableEdges.value) {
    if (!length) {
      if (from === to) inward.get(from).y--;
      continue;
    }
    const dx = (end.x - start.x) / length;
    const dy = (end.y - start.y) / length;
    inward.get(from).x += dx;
    inward.get(from).y += dy;
    inward.get(to).x -= dx;
    inward.get(to).y -= dy;
  }
  const entries = visibleNodes.value.map((node) => {
    const position = screenPoints.value.get(node.id);
    obstacles.push({ ...position, width: 26, height: 26 });
    const caption = nodeCaptions.value.get(node.id);
    const field = showField(node);
    const labelWidth = Math.max(caption.valueWidth, field ? caption.fieldWidth : 0) + 6;
    const labelHeight = field ? 33 : 19;
    const dx = labelWidth / 2 + 18;
    const dy = labelHeight / 2 + 18;
    const direction = inward.get(node.id);
    const offsets = [[0, dy], [0, -dy], [dx, 0], [-dx, 0]];
    const towardEdges = ([x, y]) => (x * direction.x + y * direction.y) / Math.hypot(x, y);
    offsets.sort((left, right) => towardEdges(left) - towardEdges(right));
    offsets.push([dx, dy / 2], [-dx, dy / 2], [dx, -dy / 2], [-dx, -dy / 2]);
    const priority = node.id === selectedId.value ? 0 : node.seed ? 1 : relatedIds.value.has(node.id) ? 2 : 3;
    return { ...position, id: node.id, width: labelWidth, height: labelHeight, priority, offsets };
  });
  entries.sort((left, right) => left.priority - right.priority);
  const overview = denseScene.value && camera.value.scale < fittedScale.value * 1.15;
  // Hover changes only the paint. Reordering labels here would move their pointer targets.
  const edges = [...drawableEdges.value].sort((a, b) => Number(edgeIsSelected(b)) - Number(edgeIsSelected(a))
    || (overview ? b.length - a.length : a.length - b.length));
  const optionsByEdge = new Map();
  for (const edge of edges) {
    const active = edgeIsSelected(edge);
    if (denseScene.value && selectedNode.value && !active) continue;
    const group = overview && !active ? edge.sourceGroup : null;
    const options = [];
    optionsByEdge.set(edge.id, options);
    const placements = !denseScene.value && edge.from !== edge.to ? [false, true] : [false];
    for (const bent of placements) {
      const offsets = edgeCaptionOffsets(edge.start, edge.end, bent);
      for (const caption of edge.captions) {
        // A loop near either side can meet the badge away from its center.
        const side = caption.width / 2 - 6;
        const anchors = edge.start === edge.end ? [[0, 0], [side, 0], [-side, 0]] : offsets;
        options.push({ x: edge.x, y: edge.y, id: edge.id, group, caption, offsets: anchors, width: caption.width, height: BADGE_HEIGHT });
      }
    }
  }
  const place = (options) => placeReportGraphLabels(entries.concat(options.flat()), size.value, obstacles);
  const positions = place([...optionsByEdge.values()]);
  if (denseScene.value) return positions;
  const missing = new Set(edges.filter((edge) => !positions.has(edge.id)
    && edge.x >= 0 && edge.x <= width && edge.y >= 0 && edge.y <= height).map(({ id }) => id));
  if (!missing.size) return positions;

  // A long badge can consume the only free spot for a shorter neighboring edge.
  // Give the missing edges first choice, then pack the rest using compact captions.
  const reordered = [...edges].sort((a, b) => Number(missing.has(b.id)) - Number(missing.has(a.id)));
  const named = place(reordered.map(({ id }) => optionsByEdge.get(id)));
  if (reordered.every(({ id }) => named.has(id))) return named;
  const compact = place(reordered.map(({ id, sourceCount }) => {
    const options = optionsByEdge.get(id);
    return sourceCount > 1 ? [...options].sort((a, b) => a.width - b.width) : options;
  }));
  return [positions, named, compact].reduce((best, result) => result.size > best.size ? result : best);
});

function nodeLabelTransform(node) {
  const { x, y } = labelPositions.value.get(node.id);
  const anchor = toScreen(point(node.id));
  const scale = inverseScale.value;
  return `translate(${(x - anchor.x) * scale} ${(y - anchor.y) * scale}) scale(${scale})`;
}

const visibleBadges = computed(() => drawableEdges.value.flatMap((edge) => {
  const position = labelPositions.value.get(edge.id);
  return position ? [{ edge, ...position }] : [];
}));
const edgePaths = computed(() => drawableEdges.value.map((edge) => ({
  ...edge, path: routeReportGraphEdge(edge, labelPositions.value.get(edge.id)),
})));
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
              :aria-describedby="previewEdge?.id === edge.id ? tooltipId : undefined"
              @pointerenter="showPointerPreview('edge', edge.id, $event)" @pointerleave="leavePreviewTarget('edge', edge.id)">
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
              @pointerenter="showPointerPreview('node', node.id, $event)" @pointerleave="leavePreviewTarget('node', node.id)"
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
                <tspan x="0">{{ nodeCaptions.get(node.id).value }}</tspan>
                <tspan v-if="showField(node)" class="report-graph-field-label" x="0" dy="14">{{ nodeCaptions.get(node.id).field }}</tspan>
              </text>
            </g>
          </g>
          <g v-for="{ edge, x, y, caption } in visibleBadges" :key="edge.id" class="report-graph-edge-caption"
            :class="edgeClasses(edge)"
            :transform="`translate(${x} ${y})`" :data-from="edge.from" :data-to="edge.to" aria-hidden="true"
            @pointerenter="showPointerPreview('edge', edge.id, $event)" @pointerleave="leavePreviewTarget('edge', edge.id)">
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
              class="mx-button report-graph-subtle report-graph-focus-neighbors" @click="showNeighborhood(selectedId)">Показать соседей</button>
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
