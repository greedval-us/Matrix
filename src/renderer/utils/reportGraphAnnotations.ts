import { edgeCaptionOffsets, placeReportGraphLabels } from './reportGraphLabels.js';

export const BADGE_HEIGHT = 23;

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Caption = { text: string; width: number };
type Label = Point & Size & { id: number; priority: number };
type Edge = Point & {
  id: string; from: number; to: number; start: Point; end: Point; length: number;
  captions: Caption[]; sourceCount: number; sourceGroup: string; active: boolean;
};
type Badge = Point & Size & { id: string; group: string | null; caption: Caption; offsets: number[][] };

function labelDirections(nodes: Label[], edges: Edge[]) {
  const inward = new Map(nodes.map(({ id }) => [id, { x: 0, y: 0 }]));
  for (const { from, to, start, end, length } of edges) {
    const left = inward.get(from);
    const right = inward.get(to);
    if (!left || !right) continue;
    if (!length) {
      if (from === to) left.y--;
      continue;
    }
    const dx = (end.x - start.x) / length;
    const dy = (end.y - start.y) / length;
    left.x += dx;
    left.y += dy;
    right.x -= dx;
    right.y -= dy;
  }
  return inward;
}

function nodeOffsets({ width, height }: Size, direction: Point) {
  const dx = width / 2 + 18;
  const dy = height / 2 + 18;
  const offsets: [number, number][] = [[0, dy], [0, -dy], [dx, 0], [-dx, 0]];
  const towardEdges = ([x, y]: [number, number]) => (x * direction.x + y * direction.y) / Math.hypot(x, y);
  offsets.sort((left, right) => towardEdges(left) - towardEdges(right));
  offsets.push([dx, dy / 2], [-dx, dy / 2], [dx, -dy / 2], [-dx, -dy / 2]);
  return offsets;
}

function badgeOptions(edge: Edge, dense: boolean, overview: boolean) {
  const options: Badge[] = [];
  const group = overview && !edge.active ? edge.sourceGroup : null;
  const placements = !dense && edge.from !== edge.to ? [false, true] : [false];
  for (const bent of placements) {
    const offsets = edgeCaptionOffsets(edge.start, edge.end, bent);
    for (const caption of edge.captions) {
      // A loop near either side can meet the badge away from its center.
      const side = caption.width / 2 - 6;
      const anchors = edge.start === edge.end ? [[0, 0], [side, 0], [-side, 0]] : offsets;
      options.push({ x: edge.x, y: edge.y, id: edge.id, group, caption, offsets: anchors, width: caption.width, height: BADGE_HEIGHT });
    }
  }
  return options;
}

export function placeGraphAnnotations(
  nodes: Label[], connections: Edge[], size: Size,
  { dense, overview, hasSelection }: { dense: boolean; overview: boolean; hasSelection: boolean },
) {
  const { width, height } = size;
  const obstacles = [{ x: width - 58, y: height - 24, width: 108, height: 40 }];
  const inward = labelDirections(nodes, connections);
  const entries = nodes.map(node => {
    obstacles.push({ x: node.x, y: node.y, width: 26, height: 26 });
    return { ...node, offsets: nodeOffsets(node, inward.get(node.id) ?? { x: 0, y: 0 }) };
  }).sort((left, right) => left.priority - right.priority);
  // Hover changes only the paint. Reordering labels here would move their pointer targets.
  const edges = connections.filter(edge => !dense || !hasSelection || edge.active)
    .sort((a, b) => Number(b.active) - Number(a.active) || (overview ? b.length - a.length : a.length - b.length))
    .map(edge => ({ ...edge, options: badgeOptions(edge, dense, overview) }));
  const place = (options: Badge[][]) => placeReportGraphLabels([...entries, ...options.flat()], size, obstacles);
  const positions = place(edges.map(edge => edge.options));
  if (dense) return positions;
  const missing = new Set(edges.filter((edge) => !positions.has(edge.id)
    && edge.x >= 0 && edge.x <= width && edge.y >= 0 && edge.y <= height).map(({ id }) => id));
  if (!missing.size) return positions;

  // A long badge can consume the only free spot for a shorter neighboring edge.
  // Give the missing edges first choice, then pack the rest using compact captions.
  const reordered = [...edges].sort((a, b) => Number(missing.has(b.id)) - Number(missing.has(a.id)));
  const named = place(reordered.map(edge => edge.options));
  if (reordered.every(({ id }) => named.has(id))) return named;
  const compact = place(reordered.map(({ options, sourceCount }) => {
    return sourceCount > 1 ? [...options].sort((a, b) => a.width - b.width) : options;
  }));
  return [positions, named, compact].reduce((best, result) => result.size > best.size ? result : best);
}
