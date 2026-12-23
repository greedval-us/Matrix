import type { Link } from '../utils/reportGraphGeometry.ts';
import { computed, shallowRef } from 'vue';

import type { ReportGraph } from '../services/report/reportTypes';

type Node = ReportGraph['nodes'][number];
type Edge = ReportGraph['edges'][number];

const NODES_PER_PAGE = 72;
const EDGE_LIMIT = 240;

export function useReportGraphNavigation(
  graph: () => Pick<ReportGraph, 'nodes' | 'edges'>,
  nodeName: (node: Node) => string,
) {
  const query = shallowRef('');
  const overviewPage = shallowRef(0);
  const neighborhoodPage = shallowRef(0);
  const neighborhoodId = shallowRef<number | null>(null);
  const selectedId = shallowRef<number | null>(null);
  const nodesById = computed(() => new Map(graph().nodes.map((node) => [node.id, node])));
  const neighborhoodNode = computed(() => neighborhoodId.value === null ? undefined : nodesById.value.get(neighborhoodId.value));
  const page = computed(() => neighborhoodNode.value ? neighborhoodPage.value : overviewPage.value);
  const pageSize = computed(() => neighborhoodNode.value ? NODES_PER_PAGE - 1 : NODES_PER_PAGE);
  const matchingNodes = computed(() => {
    if (neighborhoodNode.value) {
      const id = neighborhoodNode.value.id;
      const adjacent = new Set<number>();
      for (const edge of graph().edges) {
        if (edge.from === edge.to) continue;
        if (edge.from === id) adjacent.add(edge.to);
        else if (edge.to === id) adjacent.add(edge.from);
      }
      return graph().nodes.filter((node) => adjacent.has(node.id));
    }
    const text = query.value.trim().toLowerCase();
    return text ? graph().nodes.filter((node) =>
      `${node.field} ${nodeName(node)}`.toLowerCase().includes(text)) : graph().nodes;
  });
  const pageCount = computed(() => Math.ceil(matchingNodes.value.length / pageSize.value));
  const visibleNodes = computed(() => {
    const nodes = matchingNodes.value.slice(page.value * pageSize.value, (page.value + 1) * pageSize.value);
    return neighborhoodNode.value ? [neighborhoodNode.value, ...nodes] : nodes;
  });
  const visibleIds = computed(() => new Set(visibleNodes.value.map(({ id }) => id)));
  const selectedNode = computed(() => selectedId.value === null ? undefined : nodesById.value.get(selectedId.value));
  const scene = computed(() => {
    const primaryEdges: Edge[] = [];
    const otherEdges: Edge[] = [];
    for (const edge of graph().edges) {
      if (!visibleIds.value.has(edge.from) || !visibleIds.value.has(edge.to)) continue;
      const priority = edge.from === selectedId.value || edge.to === selectedId.value
        || edge.from === neighborhoodId.value || edge.to === neighborhoodId.value;
      const list = priority ? primaryEdges : otherEdges;
      if (list.length < EDGE_LIMIT) list.push(edge);
    }
    const edges = [...primaryEdges, ...otherEdges].slice(0, EDGE_LIMIT);
    return { edges, links: edges.filter(({ from, to }) => from !== to).map<Link>(({ from, to }) => [from, to]).sort() };
  });
  const relations = computed(() => {
    if (!selectedNode.value) return [];
    const id = selectedNode.value.id;
    return graph().edges.filter((edge) => edge.from === id || edge.to === id).map((edge) => {
      const otherId = edge.from === id ? edge.to : edge.from;
      return { ...edge, other: otherId === id ? null : nodesById.value.get(otherId) };
    });
  });
  const relatedIds = computed(() => new Set(relations.value.flatMap(({ other }) => other ? [other.id] : [])));

  function changePage(next: number) {
    if (neighborhoodNode.value) neighborhoodPage.value = next;
    else overviewPage.value = next;
    if (selectedId.value === null || !visibleIds.value.has(selectedId.value)) selectedId.value = neighborhoodId.value;
  }

  function restoreOverview() {
    neighborhoodId.value = null;
    selectedId.value = null;
  }

  function changeQuery(text: string) {
    restoreOverview();
    overviewPage.value = 0;
    query.value = text;
  }

  function showNeighborhood(id: number) {
    neighborhoodPage.value = 0;
    neighborhoodId.value = id;
  }

  function selectNode(id: number | null) {
    const visible = visibleIds.value;
    const focus = id !== null && neighborhoodId.value !== id && (!visible.has(id) ||
      graph().edges.some(({ from, to }) =>
        (from === id && !visible.has(to)) || (to === id && !visible.has(from))));
    if (focus) showNeighborhood(id);
    selectedId.value = id;
    return focus;
  }

  return {
    query, nodesById, page, pageCount, matchingNodes, visibleNodes, visibleIds, scene,
    neighborhoodId, neighborhoodNode, selectedId, selectedNode, relations, relatedIds,
    changePage, changeQuery, selectNode, showNeighborhood, restoreOverview,
  };
}
