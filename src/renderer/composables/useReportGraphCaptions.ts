import { computed } from 'vue';
import { reportGraphEdgeShape } from '../utils/reportGraphLayout.js';
import { reportGraphEdgeCaptions } from '../utils/reportGraphCaptions.js';
import { routeReportGraphEdge } from '../utils/reportGraphLabels.js';
import { placeGraphAnnotations } from '../utils/reportGraphAnnotations.ts';
import { reportFieldLabel } from '../utils/reportLabels.ts';
import type { ReportGraph } from '../services/report/reportTypes';
import type { useReportGraphNavigation } from './useReportGraphNavigation';
import type { useReportGraphViewport } from './useReportGraphViewport';

type Node = ReportGraph['nodes'][number];
type Edge = { from: number; to: number };
const DENSE_NODE_COUNT = 24;
const DENSE_EDGE_COUNT = 32;

export const fieldName = (node: Node) => reportFieldLabel(node.field);
export const nodeName = (node: Node) => `${fieldName(node)} — ${node.value}`;
const shorten = (value: string, length: number) => String(value).length > length
  ? String(value).slice(0, length - 1) + '…' : value;
const nodeValue = (node: Node) => shorten(node.value, 24);

export function useReportGraphCaptions(
  graph: () => ReportGraph,
  { visibleNodes, scene, selectedId, selectedNode, relatedIds }: ReturnType<typeof useReportGraphNavigation>,
  { camera, fittedScale, size, fontFamily, point, toScreen, screenPoints }: ReturnType<typeof useReportGraphViewport>,
) {
  const textContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  const sourceNames = computed(() => {
    const totalsByName = new Map<string, number>();
    for (const { id, name = id } of graph().sources) {
      totalsByName.set(name, (totalsByName.get(name) || 0) + 1);
    }
    return new Map(graph().sources.map(({ id, name = id }) => [
      id, (totalsByName.get(name) ?? 0) > 1 ? `${name} (${id})` : name,
    ]));
  });
  const sourceName = (id: string) => sourceNames.value.get(id) || id;
  const sourceNumbers = computed(() => new Map(graph().sources.map(({ id }, index) => [id, index + 1])));

  function textWidth(text: string, size: number, weight: number) {
    if (!textContext) return Math.ceil(Array.from(text).length * size * 0.62);
    textContext.font = `${weight} ${size}px ${fontFamily.value}`;
    return Math.ceil(textContext.measureText(text).width);
  }

  const nodeCaptions = computed(() => new Map(visibleNodes.value.map((node) => {
    const value = nodeValue(node);
    const field = shorten(fieldName(node), 24);
    return [node.id, { value, field, valueWidth: textWidth(value, 13, 700), fieldWidth: textWidth(field, 11, 600) }];
  })));

  const denseScene = computed(() => visibleNodes.value.length >= DENSE_NODE_COUNT || scene.value.edges.length >= DENSE_EDGE_COUNT);
  const denseReport = computed(() => graph().nodes.length >= DENSE_NODE_COUNT || graph().edges.length >= DENSE_EDGE_COUNT);
  const edgeLabels = computed(() => scene.value.edges.map(({ from, to, sourceIds }) => {
    const names = sourceIds.map(sourceName);
    const numbers = sourceIds.map((id) => sourceNumbers.value.get(id) ?? 0);
    return {
      from, to, id: JSON.stringify([from, to]), sourceCount: sourceIds.length, names,
      sourceGroup: JSON.stringify([...sourceIds].sort()),
      captions: reportGraphEdgeCaptions(names, numbers, (text: string) => textWidth(text, 12, 600)),
    };
  }));
  const visibleSources = computed(() => {
    if (!denseScene.value && edgeLabels.value.every(({ names, captions }) => names.length === 1
      && captions.length === 1 && captions[0]?.text === names[0])) return [];
    const ids = new Set(scene.value.edges.flatMap(({ sourceIds }) => sourceIds));
    return [...ids].map((id) => ({ id, number: sourceNumbers.value.get(id) ?? 0, name: sourceName(id) }))
      .sort((left, right) => left.number - right.number);
  });
  const compactLegend = computed(() => denseScene.value && visibleSources.value.length > 8);
  const drawableEdges = computed(() => edgeLabels.value.map((edge) => {
    const start = screenPoints.value.get(edge.from);
    const end = screenPoints.value.get(edge.to);
    if (!start || !end) throw new Error('Missing visible report edge endpoint');
    return { ...edge, start, end, length: Math.hypot(end.x - start.x, end.y - start.y), ...reportGraphEdgeShape(start, end) };
  }));
  const edgeIsSelected = (edge: Edge) => selectedId.value !== null && (selectedId.value === edge.from || selectedId.value === edge.to);
  const showField = (node: Node) => (!denseScene.value && visibleNodes.value.length <= 18)
    || node.id === selectedId.value || relatedIds.value.has(node.id);
  const inverseScale = computed(() => 1 / camera.value.scale);

  const labelPositions = computed(() => {
    const nodes = visibleNodes.value.map(node => {
      const caption = nodeCaptions.value.get(node.id);
      const position = screenPoints.value.get(node.id);
      if (!caption || !position) throw new Error('Missing layout for visible report node');
      const field = showField(node);
      const width = Math.max(caption.valueWidth, field ? caption.fieldWidth : 0) + 6;
      const height = field ? 33 : 19;
      const priority = node.id === selectedId.value ? 0 : node.seed ? 1 : relatedIds.value.has(node.id) ? 2 : 3;
      return { ...position, id: node.id, width, height, priority };
    });
    const edges = drawableEdges.value.map(edge => ({ ...edge, active: edgeIsSelected(edge) }));
    const overview = denseScene.value && camera.value.scale < fittedScale.value * 1.15;
    return placeGraphAnnotations(nodes, edges, size.value, {
      dense: denseScene.value, overview, hasSelection: Boolean(selectedNode.value),
    });
  });

  function nodeLabelTransform(node: Node) {
    const position = labelPositions.value.get(node.id);
    if (!position) return '';
    const { x, y } = position;
    const anchor = toScreen(point(node.id));
    const scale = inverseScale.value;
    return `translate(${(x - anchor.x) * scale} ${(y - anchor.y) * scale}) scale(${scale})`;
  }

  const visibleBadges = computed(() => drawableEdges.value.flatMap((edge) => {
    const position = labelPositions.value.get(edge.id);
    return position?.caption ? [{ edge, ...position, caption: position.caption }] : [];
  }));
  const edgePaths = computed(() => drawableEdges.value.map((edge) => ({
    ...edge, path: routeReportGraphEdge(edge, labelPositions.value.get(edge.id)),
  })));

  return {
    nodeCaptions, denseScene, denseReport, edgeLabels, edgeIsSelected, visibleSources, sourceName,
    compactLegend, visibleBadges, edgePaths, showField, inverseScale, labelPositions, nodeLabelTransform,
  };
}
